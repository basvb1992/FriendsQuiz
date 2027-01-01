import { useEffect, useRef, useState } from 'react';
import { type Game, type MiniGameAction, type MiniGameView, type Player } from './api';
import { tr } from './language';
import { confirmDialog } from './confirm';
import { TeamScores } from './EveningOverview';
import { AvatarIcon } from './AnswerChoices';
import { Check, Chevron, Crown } from './Icons';
import { wearsCrown } from './Moments';
import { MiniGameArt } from './MiniGameArt';
import { MiniGameExample } from './MiniGameExample';
import { GameIcon } from './GameIcon';
import './minigame.css';

const objects = [
  ['banana', 'Banaan', 'Banana', 'Plátano'], ['sock', 'Sok', 'Sock', 'Calcetín'], ['pizza', 'Pizza', 'Pizza', 'Pizza'], ['duck', 'Eend', 'Duck', 'Pato'],
  ['crown', 'Kroon', 'Crown', 'Corona'], ['rocket', 'Raket', 'Rocket', 'Cohete'], ['frog', 'Kikker', 'Frog', 'Rana'],
  ['bread', 'Brood', 'Bread', 'Pan'], ['cheese', 'Kaas', 'Cheese', 'Queso'], ['pickle', 'Augurk', 'Pickle', 'Pepinillo'],
] as const;
const objectName = (value: number) => {
  const object = objects[value];
  return object ? tr(object[1], object[2], object[3]) : tr('Leeg vakje', 'Empty hole', "Agujero vacío");
};
const oddPatterns = [
  { marks: [[15, 15], [32, 15], [49, 15], [15, 32], [32, 32], [49, 32], [15, 49], [32, 49], [49, 49]], kind: 'square', at: 4 },
  { marks: [[18, 18], [32, 18], [46, 18], [18, 32], [32, 32], [46, 32], [18, 46], [32, 46], [46, 46]], kind: 'small', at: 1 },
  { marks: [[16, 17], [32, 17], [48, 17], [16, 32], [32, 32], [48, 32], [16, 47], [32, 47], [48, 47]], kind: 'shift', at: 7 },
  { marks: [[14, 14], [32, 14], [50, 14], [14, 32], [32, 32], [50, 32], [14, 50], [32, 50], [50, 50]], kind: 'hollow', at: 3 },
  { marks: [[17, 17], [32, 17], [47, 17], [17, 32], [32, 32], [47, 32], [17, 47], [32, 47], [47, 47]], kind: 'rotate', at: 5 },
  { marks: [[16, 16], [32, 16], [48, 16], [16, 32], [32, 32], [48, 32], [16, 48], [32, 48], [48, 48]], kind: 'notch', at: 2 },
  { marks: [[14, 17], [32, 17], [50, 17], [14, 32], [32, 32], [50, 32], [14, 47], [32, 47], [50, 47]], kind: 'short', at: 0 },
  { marks: [[17, 14], [32, 14], [47, 14], [17, 32], [32, 32], [47, 32], [17, 50], [32, 50], [47, 50]], kind: 'ellipse', at: 6 },
  { marks: [[15, 16], [32, 16], [49, 16], [15, 32], [32, 32], [49, 32], [15, 48], [32, 48], [49, 48]], kind: 'diamond', at: 8 },
  { marks: [[17, 17], [32, 17], [47, 17], [17, 32], [32, 32], [47, 32], [17, 47], [32, 47], [47, 47]], kind: 'tiny', at: 4 },
] as const;

function OddPattern({ variant, different }: { variant: number; different: boolean }) {
  const pattern = oddPatterns[variant] ?? oddPatterns[0];
  return <svg className="odd-pattern" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    {pattern.marks.map(([x, y], index) => {
      const changed = different && index === pattern.at;
      if (pattern.kind === 'short') return <line key={index} x1={x - 4} x2={x + (changed ? -1 : 4)} y1={y} y2={y} />;
      if (pattern.kind === 'ellipse' && changed) return <ellipse key={index} cx={x} cy={y} rx="5.5" ry="2" />;
      if (pattern.kind === 'diamond' && changed) return <rect key={index} x={x - 4} y={y - 4} width="8" height="8" rx="1" transform={`rotate(45 ${x} ${y})`} />;
      if (changed && pattern.kind === 'square') return <rect key={index} x={x - 4} y={y - 4} width="8" height="8" />;
      if (changed && pattern.kind === 'small') return <circle key={index} cx={x} cy={y} r="1.7" />;
      if (changed && pattern.kind === 'shift') return <circle key={index} cx={x + 4} cy={y - 4} r="3.5" />;
      if (changed && pattern.kind === 'hollow') return <circle key={index} className="odd-pattern-hollow" cx={x} cy={y} r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />;
      if (pattern.kind === 'rotate') return <rect key={index} x={x - 3.5} y={y - 3.5} width="7" height="7" rx="0.5"
        transform={changed ? `rotate(45 ${x} ${y})` : undefined} />;
      if (changed && pattern.kind === 'notch') return <g key={index}><circle cx={x} cy={y} r="3.5" /><circle cx={x} cy={y} r="1.8" className="odd-pattern-cutout" /></g>;
      if (changed && pattern.kind === 'tiny') return <circle key={index} cx={x} cy={y} r="1.9" />;
      return <circle key={index} cx={x} cy={y} r="3.5" />;
    })}
  </svg>;
}

const playingHints: Record<string, [string, string, string]> = {
  banana: ['Tik pas als je de banaan ziet. Te vroeg is 0 punten.', 'Tap only when you see the banana. Too early scores 0.', 'Toca solo cuando veas el plátano. Antes de tiempo son 0 puntos.'],
  clock: ['De tijd loopt al. Tel zeven seconden en tik op STOP.', 'The time is running. Count seven seconds, then tap STOP.', 'El tiempo ya corre. Cuenta siete segundos y pulsa PARA.'],
  parade: ['Tik de voorwerpen in dezelfde volgorde als de optocht.', 'Tap the objects in the same order as the parade.', 'Toca los objetos en el mismo orden que el desfile.'],
  color: ['Welke kleur hebben de letters? Let niet op het woord.', 'Which color are the letters? Ignore the word.', '¿De qué color son las letras? No hagas caso a la palabra.'],
  odd: ['Eén vakje is anders dan de rest. Tik dat vakje aan.', 'One tile differs from the rest. Tap that tile.', 'Una casilla es distinta a las demás. Tócala.'],
  mole: ['Tik op de eend. Elke tik telt, alleen raak is goed.', 'Tap the duck. Every tap counts; only hits score.', 'Toca al pato. Cada toque cuenta; solo valen los aciertos.'],
  socks: ['Tik twee kaartjes. Twee dezelfde vormen een paar.', 'Tap two cards. Two matching ones make a pair.', 'Toca dos cartas. Dos iguales forman una pareja.'],
  maze: ['Loop met de pijlen naar het feest rechtsonder.', 'Use the arrows to reach the party at the bottom right.', 'Usa las flechas para llegar a la fiesta, abajo a la derecha.'],
  luggage: ['Tik de koffers aan van licht naar zwaar.', 'Tap the suitcases from lightest to heaviest.', 'Toca las maletas de la más ligera a la más pesada.'],
  sandwich: ['Tik het ingrediënt dat nu in het recept oplicht.', 'Tap the ingredient highlighted in the recipe.', 'Toca el ingrediente resaltado en la receta.'],
  price: ['Bereken de totaalprijs: basisprijs + extra kosten − korting.', 'Work out the total: base price + extra charge − discount.', 'Calcula el total: precio base + suplemento − descuento.'],
  blitz: ['Tik de gebeurtenissen aan van oud naar nieuw.', 'Tap the events from oldest to newest.', 'Toca los acontecimientos del más antiguo al más reciente.'],
};
const stepGames = ['parade', 'color', 'odd', 'mole', 'sandwich'];

// One rule line (two when the first is very short) stays visible; the rest of the description folds away.
function splitRules(text: string) {
  const sentences = text.match(/[^]+?[.!?](?=\s+\p{Lu}|$)|[^]+$/gu)?.map(part => part.trim()).filter(Boolean) ?? [text];
  const two = sentences.length > 1 && sentences[0].length < 40 && sentences[0].length + sentences[1].length < 110;
  const count = two ? 2 : 1;
  return [sentences.slice(0, count).join(' '), sentences.slice(count).join(' ')] as const;
}

function Turnout({ game }: { game: Game }) {
  return <div className="mini-turnout">
    <p role="status"><strong>{game.voteCount}/{game.eligibleCount}</strong> <span className="mini-turnout-label">{tr('spelers klaar', 'players finished', "participantes han terminado")}</span></p>
    <span className="voter-dock" aria-hidden="true">{Array.from({ length: Math.min(game.eligibleCount, 24) }, (_, index) =>
      <i key={index} className={index < game.voteCount ? 'is-in' : undefined} />)}</span>
  </div>;
}

export function MiniGameRound({ game, screen, observedAt, remaining, busy, onPlay, onRefresh, practice = false }: {
  game: Game; screen: boolean; observedAt: number; remaining: number | null; busy: boolean;
  onPlay: (action: MiniGameAction) => Promise<boolean>; onRefresh: () => void; practice?: boolean;
}) {
  const [joker, setJoker] = useState(false);
  const [pendingStep, setPendingStep] = useState<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const view = game.miniGame;
  const colors = [tr('Rood', 'Red', "Rojo"), tr('Blauw', 'Blue', "Azul"), tr('Groen', 'Green', "Verde"), tr('Paars', 'Purple', "Morado")];
  const signal = view?.signalUtc;
  const serverTime = Date.parse(game.serverNow) + Math.max(0, now - observedAt);
  const signaled = Boolean(signal && serverTime >= Date.parse(signal));
  const [hit, setHit] = useState<boolean | null>(null);
  const previous = useRef({ progress: 0, correct: 0 });
  const progress = view?.progress ?? 0, correct = view?.correct ?? 0;

  useEffect(() => {
    const last = previous.current;
    previous.current = { progress, correct };
    if (progress > last.progress) setHit(correct > last.correct);
    else if (progress < last.progress) setHit(null);
  }, [progress, correct]);
  useEffect(() => {
    if (!signal || game.phase !== 'QuestionActive') return;
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, [signal, game.phase]);
  useEffect(() => {
    if (signaled && game.phase === 'QuestionActive' &&
      (view?.stage === 'memorize' || view?.stage === 'cover' || (view?.definition.id === 'mole' && view.stage === 'playing'))) onRefresh();
  }, [signaled, game.phase, view?.stage, view?.definition.id, onRefresh]);

  if (!view) return <p role="status">{tr('Minigame laden...', 'Loading mini-game...', "Cargando minijuego...")}</p>;
  const { definition } = view;
  const active = game.phase === 'QuestionActive' && remaining !== 0;
  const disabled = busy || !active || pendingStep === view.step || (view.definition.id === 'mole' && signaled);
  const results = game.phase === 'ResultsRevealed' ? game.result?.miniGame : null;
  const stage = view.stage;
  const playing = active && (stage === 'playing' || stage === 'memorize' || stage === 'cover');
  const wait = stage === 'memorize' || stage === 'cover';
  const showExample = game.miniGameBriefing && (screen || Boolean(game.myPlayerId));
  const movesLeft = Math.max(0, (view.moveLimit || 0) - view.moves);
  const defaultTitle = tr(definition.name, definition.englishName, definition.spanishName ?? definition.englishName);
  const difficulty = view.difficulty ?? 'medium';
  const levelInfo = definition.levels?.find(level => level.id === difficulty);
  const difficultyName = tr(difficulty === 'easy' ? 'Basis' : difficulty === 'hard' ? 'Uitdagend' : 'Standaard',
    difficulty === 'easy' ? 'Easy' : difficulty === 'hard' ? 'Challenging' : 'Standard',
    difficulty === 'easy' ? 'Fácil' : difficulty === 'hard' ? 'Difícil' : 'Estándar');
  const goal = view.goal || definition.goal;
  const title = !game.question || [definition.name, definition.englishName, definition.spanishName].includes(game.question)
    ? defaultTitle : game.question;
  const description = tr(definition.description, definition.englishDescription, definition.spanishDescription ?? definition.englishDescription);
  const [rule, more] = splitRules(description);
  const timer = game.phase === 'Paused' && game.pausedMilliseconds !== null ? Math.ceil(game.pausedMilliseconds / 1000) : remaining;
  const hiddenClock = definition.id === 'clock';
  const showTimer = (game.phase === 'QuestionActive' || game.phase === 'Paused') && timer !== null && !hiddenClock && !game.miniGameBriefing;
  const fill = timer !== null && game.questionSeconds > 0 ? Math.max(0, Math.min(1, timer / game.questionSeconds)) : 0;
  const jokerOn = game.myJokerPlayed || (stage === 'ready' && joker);
  const maxPoints = 3 * game.multiplier * (game.doublePoints ? 2 : 1) * (jokerOn ? 2 : 1);
  const me = game.players.find(player => player.id === game.myPlayerId);
  const switchIn = signal ? Math.max(0, Math.ceil((Date.parse(signal) - serverTime) / 1000)) : null;
  async function send(action: Omit<MiniGameAction, 'questionNumber' | 'step'>) {
    if (disabled || !view) return;
    setPendingStep(view.step);
    if (!await onPlay({ ...action, questionNumber: game.questionNumber, step: view.step,
      ...(view.definition.id === 'mole' && action.action === 'choose' && view.signalUtc ? { signalUtc: view.signalUtc } : {}) })) setPendingStep(null);
  }

  return <section className="panel mini-round" data-game={definition.id} data-difficulty={difficulty} data-stage={results ? 'results' : stage}
    data-briefing={game.miniGameBriefing || undefined}>
    <header className="mini-head">
      <div className="round-meta">
        <p className="eyebrow">{[tr('Minigame', 'Mini-game', "Minijuego"), game.roundName, practice ? '' : `${game.questionNumber}/${game.questionCount}`].filter(Boolean).join(' · ')}</p>
        {showTimer && <span className="countdown" aria-label={tr(`${timer} seconden over`, `${timer} seconds left`, `Quedan ${timer} segundos`)}>{timer}s</span>}
      </div>
      {showTimer && <div className="timer-bar" aria-hidden="true"><i style={{ transform: `scaleX(${fill})` }} /></div>}
      <div className="mini-title">
        <h1 className="question" data-length={title.length > 90 ? 'long' : title.length > 50 ? 'medium' : 'short'}>{title}</h1>
        <MiniGameArt id={definition.id} className="mini-mark" />
      </div>
    </header>
    {results ? <>
      <h2>{tr('Speluitslag', 'Game results', "Resultados del juego")}</h2>
      {!practice && <p className="mini-summary">{tr(`${results.completed} van ${results.participants} spelers hebben het spel uitgespeeld`,
        `${results.completed} of ${results.participants} players finished the game`, `${results.completed} de ${results.participants} participantes han terminado el juego`)} · {
        results.points} {tr('punten verdiend', 'points earned', "puntos obtenidos")}</p>}
      {game.myPlayerId && <p className="mini-award" role="status"><strong>+{game.myPoints}</strong> {tr('punten voor jou', 'points for you', "puntos para ti")}</p>}
      {view.target != null && <div className="mini-price-result notice">
        <p><strong>{tr('Fictieve prijs', 'Fictional price', "Precio ficticio")}: €{view.target}</strong>
          {view.estimate != null && <> · {tr('Jouw schatting', 'Your estimate', "Tu estimación")}: €{view.estimate}</>}</p>
        {view.estimate != null && <p>{view.estimate === view.target
          ? tr('Precies goed!', 'Exactly right!', '¡Exactamente!')
          : tr(`Je zat er €${Math.abs(view.estimate - view.target)} naast.`,
            `You were €${Math.abs(view.estimate - view.target)} off.`,
            `Tu respuesta difería en ${Math.abs(view.estimate - view.target)} €.`)}</p>}
      </div>}
      {view.correctOrder && <div className="notice"><strong>{tr('Juiste tijdlijn', 'Correct timeline', "Cronología correcta")}</strong>
        <ol>{view.correctOrder.map(clue => <li key={clue.dutch}>{tr(clue.dutch, clue.english, clue.spanish ?? clue.english)}</li>)}</ol></div>}
      {!practice && <div className="mini-standings">
        <h3>{tr('Tussenstand', 'Standings', "Clasificación")}</h3>
        <ol className="leaderboard mini-scores">{game.result!.leaderboard.map(entry => {
          const person = game.players.find(player => player.id === entry.playerId);
          const leader = entry.rank === 1 && entry.score > 0;
          const crown = wearsCrown(entry, game.result!.leaderboard);
          const mine = entry.playerId === game.myPlayerId;
          return <li key={entry.playerId} data-rank={entry.rank} data-leader={leader || undefined} data-you={mine || undefined}>
            <span className="rank">{entry.rank}</span>
            {person ? <AvatarIcon avatar={person.avatar} seed={person.id} size={32} /> : <span />}
            <span className="mini-who">{entry.name}{crown && <Crown />}{mine && <em className="you-tag">{tr('Jij', 'You', "Tú")}</em>}</span>
            <strong>{entry.score} pt</strong>
          </li>;
        })}</ol>
        {game.result!.leaderboard.length > 6 && <p className="mini-more muted">{tr(`en nog ${game.result!.leaderboard.length - 6} anderen`,
          `and ${game.result!.leaderboard.length - 6} more`, `y ${game.result!.leaderboard.length - 6} más`)}</p>}
      </div>}
      {!practice && <TeamScores rows={game.teamLeaderboard} />}
    </> : <>
      {!playing && stage !== 'done' && <div className="mini-briefing-text">
        <p className="mini-rule">{rule}</p>
        {game.miniGameBriefing && more && <p className="mini-rule">{more}</p>}
      </div>}
      {showExample && <MiniGameExample id={definition.id} />}
      {playing && playingHints[definition.id] && <p className="mini-hint">{stage === 'memorize'
        ? tr('Kijk goed en onthoud de volgorde!', 'Look closely and remember the order!', '¡Mira bien y recuerda el orden!')
        : tr(...playingHints[definition.id])}</p>}
      {!playing && <div className="chips mini-chips" aria-label={tr('Puntentelling', 'Scoring', "Puntuación")}>
        <span><strong>{tr(`Tot ${maxPoints} punten`, `Up to ${maxPoints} points`, `Hasta ${maxPoints} puntos`)}</strong></span>
        <span>{tr('Niveau', 'Level', "Nivel")}: {difficultyName}</span>
        {game.multiplier > 1 && <span>{tr('Ronde', 'Round', "Ronda")} ×{game.multiplier}</span>}
        {game.doublePoints && <span>{tr('Dubbele punten', 'Double points', "Puntos dobles")}</span>}
        {game.myJokerPlayed && <span>{tr('Joker ingezet', 'Joker played', "Comodín usado")}</span>}
        {!game.myJokerPlayed && stage === 'ready' && joker && <span>{tr('Joker: dubbel', 'Joker: double', "Comodín: el doble")}</span>}
      </div>}
      {levelInfo && !playing && view.stage !== 'watch' &&
        <p className="mini-level-note">{tr(levelInfo.description.dutch, levelInfo.description.english, levelInfo.description.spanish)}</p>}
      {hiddenClock && game.myPlayerId && <p className="mini-note">{practice ? tr('De klok blijft verborgen.', 'The clock stays hidden.', "El reloj permanece oculto.")
        : tr('De klok blijft verborgen. Iedereen start op de eigen telefoon.', 'The clock stays hidden. Everyone starts on their own phone.', "El reloj permanece oculto. Cada uno empieza en su propio teléfono.")}</p>}
      {definition.id === 'luggage' && (stage === 'watch' || stage === 'ready') && !showExample ? <LuggageScene />
        : stage === 'watch' && <MiniGameArt id={definition.id} className="mini-stage-art" />}
      {!playing && !practice && <Turnout game={game} />}
      {game.miniGameBriefing ? <>
        <p className="notice" role="status">{tr('De quizmaster legt het spel uit. Wacht tot het spel wordt gestart.',
          'The quizmaster is explaining the game. Wait until it starts.',
          'El anfitrión está explicando el juego. Espera a que empiece.')}</p>
        {stage === 'ready' && <button className="button primary mini-start" disabled>
          {tr('Start mijn spel', 'Start my game', 'Empezar mi juego')}
        </button>}
      </> : game.phase === 'Paused' ? <p className="notice">{tr('De quizmaster heeft gepauzeerd. Je poging blijft bewaard. Na vijf minuten sluit de ronde altijd.',
        'The quizmaster paused the game. Your attempt is saved. The round always closes after five minutes.', "El anfitrión ha pausado el juego. Tu intento se ha guardado. La ronda siempre se cierra a los cinco minutos.")}</p>
        : !active ? <p className="notice">{tr('Het spel is gesloten. Wacht op de onthulling.', 'The game is closed. Wait for the reveal.', "El juego ha terminado. Espera a que se revelen los resultados.")}</p>
          : stage === 'watch' ? <p className="notice">{game.myPlayerId && !game.mayVote
            ? tr('Je kunt vanaf de volgende vraag meedoen.', 'You can participate starting with the next question.', "Podrás participar a partir de la siguiente pregunta.")
            : tr('De spelers spelen op hun eigen telefoon. Hun opdrachten en punten blijven privé tot de onthulling.',
              'Players play on their own phones. Their challenges and points stay private until the reveal.', "Los participantes juegan en sus propios teléfonos. Sus retos y puntos son privados hasta que se revelan los resultados.")}</p>
            : stage === 'ready' ? <div className="mini-ready">
              {game.canUseJoker && <label className="check mini-joker"><input type="checkbox" checked={joker} disabled={disabled}
                onChange={event => setJoker(event.target.checked)} />{tr('Zet mijn joker in (dubbele punten)', 'Play my joker (double points)', "Usar mi comodín (puntos dobles)")}</label>}
              <button className="button primary mini-start" disabled={disabled} onClick={() => void send({ action: 'start', joker })}>
                {tr('Start mijn spel', 'Start my game', "Empezar mi juego")}
              </button>
              {more && <details className="mini-help"><summary>{tr('Meer uitleg', 'More about this game', "Más sobre este juego")}</summary><p>{more}</p></details>}
            </div> : stage === 'done' ? <div className="mini-done">
              {me && <span className="mini-done-badge"><AvatarIcon avatar={me.avatar} seed={me.id} size={80} /><Check /></span>}
              <p>{practice ? tr('Klaar! Dit was oefenen: er is niets opgeslagen. Bekijk hieronder hoe je het deed.',
                'Done! This was practice: nothing was saved. See how you did below.', "¡Terminado! Esto era una práctica: no se ha guardado nada. Mira abajo cómo te ha ido.")
                : tr('Klaar! Je poging is opgeslagen. Punten verschijnen bij de onthulling.',
                  'Done! Your attempt is saved. Points appear at the reveal.', "¡Terminado! Tu intento se ha guardado. Los puntos aparecerán al revelar los resultados.")}</p>
            </div>
              : <>
                {goal > 1 && definition.id !== 'luggage' && definition.id !== 'blitz' && <div className="mini-progress">
                  <p>{definition.id === 'socks' ? <><strong>{view.progress}/{goal}</strong> {tr('paren', 'pairs', 'parejas')} · {tr(`nog ${movesLeft} kaartjes`, `${movesLeft} flips left`, `quedan ${movesLeft} giros`)}</>
                    : <><strong>{view.progress}/{goal}</strong> · {view.correct} {tr('goed', 'correct', "aciertos")}</>}
                    {stepGames.includes(definition.id) && hit !== null && <span key={view.progress} className="mini-hit" data-hit={hit} role="status">
                      {hit ? tr('Goed!', 'Correct!', '¡Bien!') : tr('Mis!', 'Missed!', '¡Fallo!')}</span>}</p>
                  <span className="mini-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, view.progress / goal * 100)}%` }} /></span>
                </div>}
                {definition.id === 'banana' ? <button className={`mini-reaction ${signaled ? 'go' : ''}`}
                  disabled={disabled} onClick={() => void send({ action: 'tap' })}>
                  {signaled ? <><GameIcon name="banana" />{tr('TIK!', 'TAP!', "¡TOCA!")}</> : tr('Wacht op de banaan…', 'Wait for the banana…', "Espera al plátano…")}
                </button>
                  : definition.id === 'clock' ? <button className="mini-reaction go" disabled={disabled}
                    onClick={() => void send({ action: 'tap' })}>{tr('STOP — zeven seconden?', 'STOP — seven seconds?', "PARA — ¿siete segundos?")}</button>
                    : definition.id === 'maze' ? <Maze view={view} me={me} disabled={disabled} choose={choice => void send({ action: 'choose', choice })} />
                      : definition.id === 'luggage' || definition.id === 'blitz' ? <OrderGame view={view} disabled={disabled}
                        closing={active && remaining !== null && remaining <= 1} submit={order => void send({ action: 'order', order })} />
                        : definition.id === 'price' ? <PriceGame view={view} disabled={disabled} submit={choice => void send({ action: 'estimate', choice })} />
                        : <>
                          {stage === 'memorize' && <div className="mini-sequence" role="group" aria-label={tr('Onthoud de optocht', 'Remember the parade', "Recuerda el desfile")}>
                            {view.sequence?.map((value, index) => <span key={index} title={objectName(value)}><GameIcon name={objects[value][0]} /><small>{objectName(value)}</small></span>)}
                          </div>}
                          {definition.id === 'sandwich' && <ol className="mini-recipe" aria-label={tr('Recept', 'Recipe', "Receta")}>
                            {view.sequence?.map((value, index) => <li key={index} aria-current={index === view.progress ? 'step' : undefined}
                              data-done={index < view.progress || undefined}>
                              {index < view.progress && <><Check /><span className="sr-only">{tr('klaar', 'done', "completado")}</span></>}
                              <GameIcon name={objects[value][0]} /> {objectName(value)}
                            </li>)}
                          </ol>}
                          {definition.id === 'color' && view.cue !== null && view.ink !== null && <p className={`mini-color ink-${view.ink}`} aria-label={
                            tr(`Woord: ${colors[view.cue]}. Kies de zichtbare inktkleur.`, `Word: ${colors[view.cue]}. Choose the visible ink color.`, `Palabra: ${colors[view.cue]}. Elige el color visible de la tinta.`)}>
                            {colors[view.cue]}
                          </p>}
                          {wait && <p className="mini-cover" role="status">{definition.id === 'parade'
                            ? tr('De optocht verdwijnt zo.', 'The parade is about to disappear.', 'El desfile desaparecerá enseguida.')
                            : tr('Onthoud ze… de kaartjes gaan weer dicht.', 'Remember them… the cards will turn over.', "Recuérdalas… las cartas se darán la vuelta.")}
                            {switchIn !== null && <span aria-hidden="true"> {tr(`Nog ${switchIn} s`, `${switchIn} s left`, `Quedan ${switchIn} s`)}</span>}</p>}
                          {!(definition.id === 'parade' && stage === 'memorize') && <div className={`mini-grid ${definition.id === 'socks' ? 'pairs' : ''} ${definition.id === 'parade' || definition.id === 'sandwich' ? 'catalog' : ''} ${definition.id === 'odd' ? 'odd' : ''} ${definition.id === 'mole' ? 'mole' : ''}`}
                            style={definition.id === 'odd' || definition.id === 'mole'
                              ? { gridTemplateColumns: `repeat(${view.boardSize || 4}, minmax(0, 1fr))` } : undefined}
                            data-visual-variant={definition.id === 'odd' ? view.visualVariant : undefined}
                            aria-label={tr('Spelbord', 'Game board', "Tablero de juego")}>
                            {view.tiles?.map((value, index) => {
                              const matched = Boolean(view.matched?.includes(index));
                              const odd = definition.id === 'odd' && view.oddTile === index;
                              return <button key={index} type="button" className="mini-tile" data-wait={wait || undefined} data-matched={matched || undefined}
                                data-odd={odd || undefined}
                                disabled={disabled || wait || matched}
                                aria-label={definition.id === 'color' ? colors[value] : definition.id === 'socks'
                                  ? `${tr('Kaart', 'Card', "Carta")} ${index + 1}${value < 0 ? '' : ': ' + objectName(value)}`
                                  : definition.id === 'odd' ? `${tr('Vakje', 'Tile', "Casilla")} ${index + 1}`
                                    : `${objectName(value)} ${index + 1}`}
                                onClick={() => void send({ action: 'choose', choice: definition.id === 'parade' ||
                                  definition.id === 'color' || definition.id === 'sandwich' ? value : index })}>
                                {definition.id === 'color' ? <span className="mini-word">{colors[value]}</span>
                                  : definition.id === 'odd' ? <OddPattern variant={view.visualVariant ?? 0} different={odd} />
                                  : <span className="mini-glyph">{value < 0 ? (definition.id === 'socks' ? '?' : '·') : <GameIcon name={objects[value][0]} />}</span>}
                                {definition.id !== 'color' && definition.id !== 'odd' && value >= 0 && <small>{objectName(value)}</small>}
                                {matched && <Check />}
                              </button>;
                            })}
                          </div>}
                        </>}
                <div className="mini-foot">
                  {!practice && <Turnout game={game} />}
                  <button type="button" className="button button-quiet" disabled={disabled} onClick={() => {
                    void confirmDialog(tr('Je poging nu afronden? Je kunt daarna niet verder spelen.',
                      'Finish your attempt now? You cannot continue afterwards.', "¿Terminar tu intento ahora? No podrás continuar después."),
                      tr('Poging afronden', 'Finish attempt', "Terminar intento")).then(ok => ok ? send({ action: 'finish' }) : undefined);
                  }}>{tr('Poging afronden', 'Finish attempt', "Terminar intento")}</button>
                </div>
                <details className="mini-help"><summary>{tr('Spelregels', 'Rules', "Reglas")}</summary><p>{description}</p></details>
              </>}
    </>}
  </section>;
}

function Maze({ view, me, disabled, choose }: { view: MiniGameView; me?: Player; disabled: boolean; choose: (direction: number) => void }) {
  const walls = view.tiles;
  const directions = [tr('Omhoog', 'Up', "Arriba"), tr('Rechts', 'Right', "Derecha"), tr('Omlaag', 'Down', "Abajo"), tr('Links', 'Left', "Izquierda")];
  return <div className="mini-board">
    <div className="mini-maze" role="img" aria-label={tr(`Doolhof. Je staat in rij ${Math.floor(view.position / 5) + 1}, kolom ${view.position % 5 + 1}. Het feest is rechtsonder.`,
      `Maze. You are in row ${Math.floor(view.position / 5) + 1}, column ${view.position % 5 + 1}. The party is at the bottom right.`, `Laberinto. Estás en la fila ${Math.floor(view.position / 5) + 1}, columna ${view.position % 5 + 1}. La fiesta está abajo a la derecha.`)}>
      {walls?.map((wall, index) => <span key={index} data-me={view.position === index || undefined} data-goal={index === 24 || undefined} style={{
        borderTopWidth: wall & 1 ? 3 : 0, borderRightWidth: wall & 2 ? 3 : 0,
        borderBottomWidth: wall & 4 ? 3 : 0, borderLeftWidth: wall & 8 ? 3 : 0,
      }}>{view.position === index ? (me ? <AvatarIcon avatar={me.avatar} seed={me.id} size={40} /> : <GameIcon name="duck" />) : index === 24 ? <GameIcon name="party" /> : ''}</span>)}
    </div>
    <p className="mini-moves"><strong>{view.moves}</strong>/{view.moveLimit || 80} {tr('stappen', 'moves', "movimientos")}</p>
    <div className="mini-directions">{directions.map((label, direction) => <button className="button" key={label}
      data-direction={['up', 'right', 'down', 'left'][direction]}
      disabled={disabled || !walls || Boolean(walls[view.position] & (1 << direction))}
      onClick={() => choose(direction)}>{['↑', '→', '↓', '←'][direction]} {label}</button>)}</div>
  </div>;
}

function PriceGame({ view, disabled, submit }: { view: MiniGameView; disabled: boolean; submit: (estimate: number) => void }) {
  const clue = view.clues?.[0];
  return <form className="mini-price" onSubmit={event => {
    event.preventDefault();
    const amount = event.currentTarget.elements.namedItem('estimate');
    if (amount instanceof HTMLInputElement) submit(amount.valueAsNumber);
  }}>
    <div className="mini-price-product">
      <MiniGameArt id="price" className="mini-price-tag" />
      <div><p className="mini-price-kicker">{tr('De verzonnen feestwinkel', 'The fictional party shop', 'La tienda de fiesta ficticia')}</p>
        <p className="mini-price-item">{clue && tr(clue.dutch, clue.english, clue.spanish ?? clue.english)}</p></div>
    </div>
    <div className="mini-price-receipt">
      <p className="mini-price-receipt-title">{tr('Bereken het totaal', 'Work out the total', 'Calcula el total')}</p>
      <dl className="mini-price-clues">{view.tiles?.map((amount, index) => <div key={index}>
        <dt><span className="mini-price-sign" aria-hidden="true">{['€', '+', '−'][index]}</span>
          {[tr('Basisprijs', 'Base price', 'Precio base'), tr('Extra kosten erbij', 'Add extra charge', 'Sumar suplemento'),
            tr('Korting eraf', 'Subtract discount', 'Restar descuento')][index]}</dt>
        <dd>€{amount}</dd>
      </div>)}
        <div className="mini-price-total"><dt>{tr('Totaal', 'Total', 'Total')}</dt><dd aria-hidden="true">€ ?</dd></div>
      </dl>
    </div>
    <label>{tr('Jouw schatting in euro’s', 'Your estimate in euros', "Tu estimación en euros")}
      <input name="estimate" type="number" min={1} max={500} step={1} required disabled={disabled} inputMode="numeric" aria-describedby="mini-price-help" />
    </label>
    <p id="mini-price-help" className="mini-price-help">{tr('Vul het totaal in hele euro’s in (1–500). Je kunt maar één keer insturen.',
      'Enter the total in whole euros (1–500). You can submit only once.',
      'Introduce el total en euros enteros (1–500). Solo puedes enviarlo una vez.')}</p>
    <button className="button primary" type="submit" disabled={disabled}>{tr('Prijs insturen', 'Submit estimate', "Enviar estimación")}</button>
    <p className="mini-price-disclaimer">{tr('Verzonnen prijzen; je koopt niets.', 'Fictional prices; you are not buying anything.', 'Precios ficticios; no estás comprando nada.')}</p>
  </form>;
}

function Suitcase({ variant, weight }: { variant: number; weight?: number }) {
  return <span className="mini-case" data-variant={variant % 3}>
    <span className="mini-case-handle" aria-hidden="true" />
    <span className="mini-case-shell">
      <span className="mini-case-tag mini-weight">{weight === undefined ? <span aria-hidden="true">?</span> : <><b>{weight}</b> kg</>}</span>
    </span>
    <span className="mini-case-wheel" aria-hidden="true" />
    <span className="mini-case-wheel" aria-hidden="true" />
  </span>;
}

function LuggageScene() {
  return <div className="mini-baggage-scene" aria-hidden="true">
    {[0, 1, 2].map(variant => <Suitcase key={variant} variant={variant} />)}
  </div>;
}

function OrderGame({ view, disabled, closing, submit }: { view: MiniGameView; disabled: boolean; closing: boolean; submit: (order: number[]) => void }) {
  const timeline = view.definition.id === 'blitz';
  const [order, setOrder] = useState(() => (timeline ? view.clues : view.tiles)?.map((_, index) => index) ?? []);
  const [moved, setMoved] = useState<{ tile: number; position: number } | null>(null);
  const [placed, setPlaced] = useState(0);
  const touched = useRef(false);
  const sent = useRef(false);
  function update(next: number[], tile: number, position: number) {
    touched.current = true;
    setOrder(next);
    if (!timeline) setMoved({ tile, position });
  }
  function move(index: number, offset: number) {
    if (disabled || index + offset < 0 || index + offset >= order.length) return;
    const next = [...order];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    update(next, order[index], index + offset + 1);
  }
  // Tapping puts an item in the next open position; tapping a placed one reopens from there.
  function place(index: number) {
    if (disabled) return;
    if (index < placed) { setPlaced(index); return; }
    const next = [...order];
    const [tile] = next.splice(index, 1);
    next.splice(placed, 0, tile);
    setPlaced(placed + 1);
    update(next, tile, placed + 1);
  }
  useEffect(() => {
    if (!closing || disabled || !touched.current || sent.current) return;
    sent.current = true;
    submit(order);
  }, [closing, disabled, order, submit]);
  return <div className={`mini-board${timeline ? '' : ' mini-baggage-board'}`}>
    {!timeline && <div className="mini-baggage-heading">
      <strong>{tr('Bagageband', 'Baggage belt', 'Cinta de equipaje')}</strong>
      <span>{tr('Licht → zwaar', 'Light → heavy', 'Ligero → pesado')}</span>
    </div>}
    <ol className={`mini-luggage${timeline ? ' mini-timeline' : ' mini-conveyor'}`}
      aria-label={timeline ? undefined : tr('Koffervolgorde van licht naar zwaar', 'Suitcases from lightest to heaviest', 'Maletas de la más ligera a la más pesada')}>{order.map((tile, index) => {
      const clue = view.clues?.[tile];
      const label = timeline ? clue && tr(clue.dutch, clue.english, clue.spanish ?? clue.english) : String(view.tiles?.[tile]);
      const item = timeline ? label : tr(`koffer ${label}`, `suitcase ${label}`, `maleta ${label}`);
      return <li key={tile} data-moved={moved?.tile === tile || undefined} data-placed={index < placed || undefined}>
      <span className="mini-slot" aria-hidden="true">{index + 1}</span>
      <button type="button" className="mini-pick" disabled={disabled} aria-pressed={index < placed} onClick={() => place(index)}
        aria-label={index < placed ? tr(`Plek ${index + 1}: ${item}. Opnieuw kiezen`, `Position ${index + 1}: ${item}. Choose again`, `Posición ${index + 1}: ${item}. Elegir de nuevo`)
          : tr(`Zet ${item} op plek ${placed + 1}`, `Put ${item} in position ${placed + 1}`, `Colocar ${item} en la posición ${placed + 1}`)}>
        {timeline ? <span className="mini-weight">{label}</span> : <Suitcase key={index} variant={tile} weight={view.tiles?.[tile]} />}
      </button>
      <button type="button" className="button" disabled={disabled || index === 0} aria-label={timeline ? tr(`${label} omhoog`, `Move ${label} up`, `Subir ${label}`) : tr(`Koffer ${label} omhoog`, `Move suitcase ${label} up`, `Subir maleta ${label}`)}
        onClick={() => move(index, -1)}><Chevron direction="up" /></button>
      <button type="button" className="button" disabled={disabled || index === order.length - 1} aria-label={timeline ? tr(`${label} omlaag`, `Move ${label} down`, `Bajar ${label}`) : tr(`Koffer ${label} omlaag`, `Move suitcase ${label} down`, `Bajar maleta ${label}`)}
        onClick={() => move(index, 1)}><Chevron direction="down" /></button>
    </li>; })}</ol>
    {!timeline && <p className="mini-baggage-feedback" role="status">{moved
      ? tr(`Koffer ${view.tiles?.[moved.tile]} kg staat nu op plek ${moved.position}.`,
        `Suitcase ${view.tiles?.[moved.tile]} kg is now in position ${moved.position}.`,
        `La maleta de ${view.tiles?.[moved.tile]} kg está ahora en la posición ${moved.position}.`)
      : tr('Aantikken zet een koffer op de volgende plek. Pijlen werken ook.',
        'Tapping moves a suitcase to the next position. Arrows work too.',
        'Al tocar, la maleta pasa a la siguiente posición. Las flechas también funcionan.')}</p>}
    <button type="button" className="button primary mini-submit" disabled={disabled} onClick={() => submit(order)}>{timeline ? tr('Tijdlijn insturen', 'Submit timeline', "Enviar cronología") : tr('Koffers insturen', 'Submit suitcases', "Enviar maletas")}</button>
  </div>;
}
