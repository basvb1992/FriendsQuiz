import type { MiniGameAction, MiniGameDifficulty, MiniGameView } from './api';
import { tr } from './language';
import { findMiniGame, miniGameLevel } from './miniGameCatalog';

// A client-side port of the single-player rules in server/MiniGames.cs. The practice sandbox plays the real
// MiniGameRound against it, so nothing is sent to or stored on the server.

export class SandboxError extends Error {}

export type SandboxAttempt = {
  step: number; difficulty: MiniGameDifficulty; goal: number; boardSize: number; moveLimit: number;
  progress: number; correct: number; points: number; done: boolean; startedAt: number; delay: number;
  solutions: number[]; decorations: number[]; board: number[]; matched: number[]; flipped: number[];
  coverUntil: number | null; position: number; moves: number; estimate: number | null; seed: number;
};

type Clue = { dutch: string; english: string; spanish: string };
const clue = (dutch: string, english: string, spanish: string): Clue => ({ dutch, english, spanish });

const priceItems = [
  clue('Een discokroon voor je badeend', 'A disco crown for your rubber duck', 'Una corona de discoteca para tu pato de goma'),
  clue('Een mini-rode loper voor je kat', 'A tiny red carpet for your cat', 'Una alfombra roja diminuta para tu gato'),
  clue('Een gouden sokkenhouder voor de feesttafel', 'A golden sock holder for the party table', 'Un portacalcetines dorado para la mesa de fiesta'),
  clue('Een opblaasbaar podium voor een cactus', 'An inflatable stage for a cactus', 'Un escenario hinchable para un cactus'),
];
const events: { clue: Clue; year: number }[] = [
  { clue: clue('Eerste bemande maanlanding', 'First crewed Moon landing', 'Primera llegada tripulada a la Luna'), year: 1969 },
  { clue: clue('Eerste moderne Olympische Spelen', 'First modern Olympic Games', 'Primeros Juegos Olímpicos modernos'), year: 1896 },
  { clue: clue('Eerste iPhone verschijnt', 'First iPhone released', 'Lanzamiento del primer iPhone'), year: 2007 },
  { clue: clue('Berlijnse Muur valt', 'Berlin Wall falls', 'Caída del Muro de Berlín'), year: 1989 },
  { clue: clue('Eerste publieke spoorlijn met stoomtreinen', 'First public railway using steam trains', 'Primer ferrocarril público con trenes de vapor'), year: 1825 },
  { clue: clue('Eerste aangedreven vlucht van de Wrights', "Wrights' first powered flight", 'Primer vuelo a motor de los hermanos Wright'), year: 1903 },
  { clue: clue('Eerste mens in de ruimte', 'First human in space', 'Primera persona en el espacio'), year: 1961 },
  { clue: clue('Eerste Harry Potter-boek verschijnt', 'First Harry Potter book published', 'Publicación del primer libro de Harry Potter'), year: 1997 },
];

const below = (maximum: number) => Math.floor(Math.random() * maximum);
const between = (minimum: number, maximumExclusive: number) => minimum + below(maximumExclusive - minimum);
const randomValues = (count: number, maximum: number) => Array.from({ length: count }, () => below(maximum));
const range = (count: number, from = 0) => Array.from({ length: count }, (_, index) => from + index);
function shuffled(values: number[]) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = below(index + 1);
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}
const orderedBy = (count: number, key: (index: number) => number) => range(count).sort((a, b) => key(a) - key(b));

// Small seeded generator so the duck's route can be recomputed from the start time, like the server does.
function seeded(seed: number) {
  let state = seed >>> 0;
  return (minimum: number, maximumExclusive: number) => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return minimum + Math.floor(((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296 * (maximumExclusive - minimum));
  };
}

const directions = [{ offset: -5, wall: 1, opposite: 4 }, { offset: 1, wall: 2, opposite: 8 }, { offset: 5, wall: 4, opposite: 1 }, { offset: -1, wall: 8, opposite: 2 }];
const neighbor = (cell: number, direction: number) => direction === 0 && cell >= 5 ? cell - 5
  : direction === 1 && cell % 5 < 4 ? cell + 1 : direction === 2 && cell < 20 ? cell + 5
    : direction === 3 && cell % 5 > 0 ? cell - 1 : null;

function maze() {
  const walls = Array<number>(25).fill(15);
  const visited = new Set([0]);
  const stack = [0];
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const choices = range(4).filter(direction => {
      const next = neighbor(cell, direction);
      return next !== null && !visited.has(next);
    });
    if (choices.length === 0) { stack.pop(); continue; }
    const direction = choices[below(choices.length)];
    const next = cell + directions[direction].offset;
    walls[cell] &= ~directions[direction].wall;
    walls[next] &= ~directions[direction].opposite;
    visited.add(next);
    stack.push(next);
  }
  return walls;
}

function shortestRoute(walls: number[]) {
  const queue: [number, number][] = [[0, 0]];
  const visited = new Set([0]);
  for (let head = 0; head < queue.length; head++) {
    const [cell, distance] = queue[head];
    if (cell === 24) return distance;
    for (let direction = 0; direction < 4; direction++) {
      const next = neighbor(cell, direction);
      if (!(walls[cell] & directions[direction].wall) && next !== null && !visited.has(next)) {
        visited.add(next);
        queue.push([next, distance + 1]);
      }
    }
  }
  throw new SandboxError('Generated maze has no exit.');
}

const definitionOf = (id: string) => {
  const definition = findMiniGame(id);
  if (!definition) throw new SandboxError(tr('Kies een minigame uit de bibliotheek.', 'Choose a mini-game from the library.', 'Elige un minijuego de la biblioteca.'));
  return definition;
};

export function startAttempt(id: string, difficulty: MiniGameDifficulty, now: number): SandboxAttempt {
  const level = miniGameLevel(definitionOf(id), difficulty);
  const attempt: SandboxAttempt = {
    step: 1, difficulty: level.id, goal: level.goal, boardSize: level.boardSize, moveLimit: level.moveLimit,
    progress: 0, correct: 0, points: 0, done: false, startedAt: now, delay: 0,
    solutions: [], decorations: [], board: [], matched: [], flipped: [], coverUntil: null, position: 0, moves: 0, estimate: null, seed: 0,
  };
  const cells = attempt.boardSize * attempt.boardSize;
  switch (id) {
    case 'banana': attempt.delay = between(level.minimumDelayMilliseconds, level.maximumDelayMilliseconds + 1); break;
    case 'clock': attempt.delay = 7_000; break;
    case 'parade':
      attempt.solutions = shuffled(range(10)).slice(0, attempt.goal);
      attempt.delay = level.minimumDelayMilliseconds;
      break;
    case 'color':
      attempt.solutions = randomValues(attempt.goal, 4);
      attempt.decorations = attempt.solutions.map(ink => (ink + between(1, 4)) % 4);
      break;
    case 'odd':
      attempt.solutions = randomValues(attempt.goal, cells);
      attempt.decorations = randomValues(attempt.goal, 10);
      attempt.board = shuffled([...range(10), ...randomValues(Math.max(0, attempt.goal - 10), 10)]);
      break;
    case 'mole':
      attempt.board = [below(cells)];
      attempt.seed = below(2 ** 31 - 1);
      break;
    case 'socks': attempt.board = shuffled(range(attempt.goal).flatMap(value => [value, value])); break;
    case 'maze':
      attempt.board = maze();
      attempt.solutions = [shortestRoute(attempt.board)];
      break;
    case 'luggage':
      attempt.board = shuffled(range(99, 1)).slice(0, attempt.goal);
      attempt.solutions = orderedBy(attempt.goal, index => attempt.board[index]);
      break;
    case 'sandwich': attempt.solutions = randomValues(attempt.goal, 10); break;
    case 'price':
      attempt.decorations = [below(priceItems.length)];
      attempt.board = [between(10, 101), between(5, 31), between(1, 10)];
      attempt.solutions = [attempt.board[0] + attempt.board[1] - attempt.board[2]];
      break;
    case 'blitz':
      attempt.board = shuffled(range(events.length)).slice(0, attempt.goal);
      attempt.solutions = orderedBy(attempt.goal, index => events[attempt.board[index]].year);
      break;
  }
  return attempt;
}

function moleState(attempt: SandboxAttempt, now: number) {
  const level = miniGameLevel(definitionOf('mole'), attempt.difficulty);
  const cells = attempt.boardSize * attempt.boardSize;
  const random = seeded(attempt.seed);
  const pause = () => random(level.minimumDelayMilliseconds, level.maximumDelayMilliseconds + 1);
  let position = attempt.board[0];
  let next = attempt.startedAt + pause();
  while (now >= next) {
    position = (position + random(1, cells)) % cells;
    next += pause();
  }
  return { position, next };
}

export function viewAttempt(id: string, difficulty: MiniGameDifficulty, attempt: SandboxAttempt | null, now: number, revealed = false): MiniGameView {
  const definition = definitionOf(id);
  const selected = miniGameLevel(definition, attempt?.difficulty ?? difficulty);
  const view: MiniGameView = {
    definition, stage: 'ready', step: 0, progress: 0, correct: 0, tiles: null, sequence: null, cue: null, ink: null, signalUtc: null,
    matched: null, position: 0, moves: 0, difficulty: selected.id, goal: selected.goal, boardSize: selected.boardSize, moveLimit: selected.moveLimit,
  };
  if (!attempt) return view;
  const boardSize = attempt.boardSize > 0 ? attempt.boardSize : selected.boardSize;
  const memoryTime = attempt.delay > 0 ? attempt.delay : 5_000;
  let signal: number | null = null;
  view.stage = attempt.done ? 'done' : 'playing';
  if (!attempt.done) {
    switch (id) {
      case 'banana': signal = attempt.startedAt + attempt.delay; break;
      case 'parade':
        signal = attempt.startedAt + memoryTime;
        if (now < signal) { view.stage = 'memorize'; view.sequence = attempt.solutions; }
        view.tiles = range(10);
        break;
      case 'color':
        view.cue = attempt.decorations[attempt.progress];
        view.ink = attempt.solutions[attempt.progress];
        view.tiles = [0, 1, 2, 3];
        break;
      case 'odd': view.tiles = Array<number>(boardSize * boardSize).fill(attempt.decorations[attempt.progress]); break;
      case 'mole': {
        const { position, next } = moleState(attempt, now);
        view.tiles = Array<number>(boardSize * boardSize).fill(-1);
        view.tiles[position] = 3;
        signal = next;
        break;
      }
      case 'socks': {
        const showing = attempt.coverUntil === null || now < attempt.coverUntil;
        view.tiles = attempt.board.map((value, index) => attempt.matched.includes(index) || (showing && attempt.flipped.includes(index)) ? value : -1);
        if (attempt.coverUntil !== null && now < attempt.coverUntil) { view.stage = 'cover'; signal = attempt.coverUntil; }
        break;
      }
      case 'maze': case 'luggage': case 'price': view.tiles = attempt.board; break;
      case 'sandwich': view.tiles = range(10); view.sequence = attempt.solutions; break;
    }
  }
  return {
    ...view, step: attempt.step, progress: attempt.progress, correct: attempt.correct, signalUtc: signal === null ? null : new Date(signal).toISOString(),
    matched: id === 'socks' ? [...attempt.matched] : null, position: attempt.position, moves: attempt.moves, difficulty: attempt.difficulty,
    goal: attempt.goal > 0 ? attempt.goal : selected.goal, boardSize, moveLimit: attempt.moveLimit > 0 ? attempt.moveLimit : selected.moveLimit,
    clues: id === 'price' ? [priceItems[attempt.decorations[0]]] : id === 'blitz' ? attempt.board.map(index => events[index].clue) : null,
    target: revealed && id === 'price' ? attempt.solutions[0] : null,
    estimate: revealed && id === 'price' ? attempt.estimate : null,
    correctOrder: revealed && id === 'blitz' ? attempt.solutions.map(index => events[attempt.board[index]].clue) : null,
    visualVariant: id === 'odd' && !attempt.done ? attempt.board[attempt.progress] : null,
    oddTile: id === 'odd' && !attempt.done ? attempt.solutions[attempt.progress] : null,
  };
}

function choose(attempt: SandboxAttempt, choice: number, length: number, solution: number) {
  if (choice < 0 || choice >= length) throw new SandboxError(tr('Kies een bestaand vakje.', 'Choose an existing tile.', 'Elige una casilla existente.'));
  if (choice === solution) attempt.correct++;
  attempt.progress++;
}

function flip(attempt: SandboxAttempt, choice: number, now: number) {
  if (!Number.isInteger(choice) || choice < 0 || choice >= attempt.board.length || attempt.matched.includes(choice))
    throw new SandboxError(tr('Kies een dicht kaartje.', 'Choose a face-down card.', 'Elige una carta boca abajo.'));
  if (attempt.coverUntil !== null) {
    if (now < attempt.coverUntil) throw new SandboxError(tr('Onthoud het paar; de kaartjes gaan zo dicht.', 'Remember the pair; the cards will turn over shortly.', 'Recuerda la pareja; las cartas se darán la vuelta enseguida.'));
    attempt.flipped = [];
    attempt.coverUntil = null;
  }
  if (attempt.flipped.includes(choice)) throw new SandboxError(tr('Kies een ander kaartje.', 'Choose a different card.', 'Elige otra carta.'));
  attempt.flipped.push(choice);
  attempt.moves++;
  if (attempt.flipped.length === 2) {
    if (attempt.board[attempt.flipped[0]] === attempt.board[attempt.flipped[1]]) {
      attempt.matched.push(...attempt.flipped);
      attempt.correct++;
      attempt.progress++;
      attempt.flipped = [];
    } else attempt.coverUntil = now + 1_200;
  }
  attempt.done = attempt.moves >= (attempt.moveLimit > 0 ? attempt.moveLimit : 24);
}

function move(attempt: SandboxAttempt, direction: number) {
  if (!Number.isInteger(direction) || direction < 0 || direction > 3 || attempt.board[attempt.position] & directions[direction].wall)
    throw new SandboxError(tr('Daar staat een muur.', 'There is a wall there.', 'Ahí hay una pared.'));
  attempt.position += directions[direction].offset;
  attempt.moves++;
  if (attempt.position === 24) {
    attempt.progress = 1;
    attempt.correct = 1;
    attempt.done = true;
    attempt.points = attempt.moves <= attempt.solutions[0] + 4 ? 3 : attempt.moves <= attempt.solutions[0] + 12 ? 2 : 1;
  }
  attempt.done ||= attempt.moves >= (attempt.moveLimit > 0 ? attempt.moveLimit : 80);
}

const invalid = () => new SandboxError(tr('Gebruik een geldige spelactie.', 'Use a valid game action.', 'Usa una acción de juego válida.'));

export function playAttempt(id: string, attempt: SandboxAttempt, request: MiniGameAction, now: number) {
  if (attempt.done || request.step !== attempt.step)
    throw new SandboxError(tr('Deze spelactie is al verwerkt.', 'This move was already processed.', 'Esta acción ya se ha procesado.'));
  if (request.action === 'finish') attempt.done = true;
  else if (id === 'price') {
    const estimate = request.choice;
    if (request.action !== 'estimate' || request.order || estimate === undefined || !Number.isInteger(estimate) || estimate < 1 || estimate > 500)
      throw new SandboxError(tr('Gebruik één bedrag van 1 tot 500 hele euro\'s.', 'Use one amount from 1 to 500 whole euros.', 'Usa una cantidad de 1 a 500 euros enteros.'));
    const target = attempt.solutions[0];
    const [three, two, one] = attempt.difficulty === 'easy' ? [15, 35, 60] : attempt.difficulty === 'hard' ? [5, 15, 30] : [10, 25, 50];
    const error = Math.abs(estimate - target);
    attempt.points = error * 100 <= target * three ? 3 : error * 100 <= target * two ? 2 : error * 100 <= target * one ? 1 : 0;
    attempt.estimate = estimate;
    attempt.correct = attempt.points === 3 ? 1 : 0;
    attempt.progress = 1;
    attempt.done = true;
  } else if (id === 'luggage' || id === 'blitz') {
    const order = request.order;
    if (request.action !== 'order' || request.choice !== undefined || !order || order.length !== attempt.goal
      || new Set(order).size !== attempt.goal || order.some(index => !Number.isInteger(index) || index < 0 || index >= attempt.goal))
      throw new SandboxError(tr('Zet elk onderdeel precies één keer in de volgorde.', 'Put every item in the order exactly once.', 'Coloca cada elemento exactamente una vez en el orden.'));
    attempt.correct = order.filter((value, index) => value === attempt.solutions[index]).length;
    attempt.progress = attempt.goal;
    attempt.done = true;
  } else if (id === 'banana' || id === 'clock') {
    if (request.action !== 'tap' || request.choice !== undefined || request.order) throw new SandboxError(tr('Gebruik de stopknop.', 'Use the stop button.', 'Usa el botón de parar.'));
    const elapsed = now - attempt.startedAt;
    const error = id === 'clock' ? Math.abs(elapsed - 7_000) : elapsed - attempt.delay;
    const [three, two, one] = id === 'clock'
      ? attempt.difficulty === 'easy' ? [1_500, 2_500, 4_000] : attempt.difficulty === 'hard' ? [350, 700, 1_200] : [700, 1_400, 2_500]
      : attempt.difficulty === 'easy' ? [2_000, 3_000, 4_500] : attempt.difficulty === 'hard' ? [750, 1_500, 2_500] : [1_500, 2_500, 4_000];
    attempt.points = error < 0 ? 0 : error <= three ? 3 : error <= two ? 2 : error <= one ? 1 : 0;
    attempt.correct = attempt.points > 0 ? 1 : 0;
    attempt.progress = 1;
    attempt.done = true;
  } else {
    const choice = request.choice;
    if (request.action !== 'choose' || request.order || choice === undefined || !Number.isInteger(choice)) throw invalid();
    switch (id) {
      case 'parade':
        if (now < attempt.startedAt + (attempt.delay > 0 ? attempt.delay : 5_000)) throw new SandboxError(tr('Bekijk eerst de optocht.', 'Study the parade first.', 'Observa primero el desfile.'));
        choose(attempt, choice, 10, attempt.solutions[attempt.progress]);
        break;
      case 'sandwich': choose(attempt, choice, 10, attempt.solutions[attempt.progress]); break;
      case 'color': choose(attempt, choice, 4, attempt.solutions[attempt.progress]); break;
      case 'odd': choose(attempt, choice, attempt.boardSize * attempt.boardSize, attempt.solutions[attempt.progress]); break;
      case 'mole': {
        const { position, next } = moleState(attempt, now);
        if (!request.signalUtc || Date.parse(request.signalUtc) !== next)
          throw new SandboxError(tr('De eend is versprongen. Probeer opnieuw.', 'The duck moved. Try again.', 'El pato se ha movido. Inténtalo de nuevo.'));
        const cells = attempt.boardSize * attempt.boardSize;
        choose(attempt, choice, cells, position);
        attempt.board = [(position + between(1, cells)) % cells];
        attempt.seed = below(2 ** 31 - 1);
        attempt.startedAt = now;
        break;
      }
      case 'socks': flip(attempt, choice, now); break;
      case 'maze': move(attempt, choice); break;
      default: throw invalid();
    }
    attempt.done ||= attempt.progress >= attempt.goal;
  }
  if (id !== 'banana' && id !== 'clock' && id !== 'maze' && id !== 'price')
    attempt.points = attempt.correct === attempt.goal ? 3 : attempt.correct * 10 >= attempt.goal * 7 ? 2 : attempt.correct * 10 >= attempt.goal * 3 ? 1 : 0;
  attempt.step++;
}
