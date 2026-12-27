import { useEffect, useState } from 'react';
import { type Game, type MiniGameAction, type MiniGameView, type Player } from './api';
import { tr } from './language';
import { TeamScores } from './EveningOverview';
import { AvatarIcon } from './AnswerChoices';
import { Check, Chevron, Crown } from './Icons';
import { wearsCrown } from './Moments';
import { MiniGameArt } from './MiniGameArt';
import './minigame.css';

const objects = [
  ['🍌', 'Banaan', 'Banana', 'Plátano'], ['🧦', 'Sok', 'Sock', 'Calcetín'], ['🍕', 'Pizza', 'Pizza', 'Pizza'], ['🦆', 'Eend', 'Duck', 'Pato'],
  ['👑', 'Kroon', 'Crown', 'Corona'], ['🚀', 'Raket', 'Rocket', 'Cohete'], ['🐸', 'Kikker', 'Frog', 'Rana'],
  ['🍞', 'Brood', 'Bread', 'Pan'], ['🧀', 'Kaas', 'Cheese', 'Queso'], ['🥒', 'Augurk', 'Pickle', 'Pepinillo'],
] as const;
const objectName = (value: number) => {
  const object = objects[value];
  return object ? tr(object[1], object[2], object[3]) : tr('Leeg vakje', 'Empty hole', "Agujero vacío");
};
const playingHints: Record<string, [string, string, string]> = {
  banana: ['Tik zodra de banaan verschijnt.', 'Tap as soon as the banana appears.', 'Toca en cuanto aparezca el plátano.'],
  clock: ['Tel in je hoofd en tik na zeven seconden.', 'Count in your head and tap after seven seconds.', 'Cuenta mentalmente y toca después de siete segundos.'],
  parade: ['Onthoud de optocht en tik daarna de voorwerpen op volgorde.', 'Remember the parade, then tap the objects in order.', 'Recuerda el desfile y después toca los objetos en orden.'],
  color: ['Kies de kleur van de inkt, niet het woord.', 'Choose the ink color, not the word.', 'Elige el color de la tinta, no la palabra.'],
  odd: ['Tik het voorwerp dat anders is.', 'Tap the object that is different.', 'Toca el objeto diferente.'],
  mole: ['Tik op de eend, niet op een leeg gat.', 'Tap the duck, not an empty hole.', 'Toca al pato, no un agujero vacío.'],
  socks: ['Draai twee kaartjes om en vind de paren.', 'Turn over two cards and find the pairs.', 'Gira dos cartas y encuentra las parejas.'],
  maze: ['Vind de weg naar het feest rechtsonder.', 'Find your way to the party at the bottom right.', 'Encuentra el camino a la fiesta, abajo a la derecha.'],
  luggage: ['Zet de koffers van licht naar zwaar.', 'Arrange the suitcases from lightest to heaviest.', 'Ordena las maletas de la más ligera a la más pesada.'],
  sandwich: ['Volg het recept en tik het volgende ingrediënt.', 'Follow the recipe and tap the next ingredient.', 'Sigue la receta y toca el siguiente ingrediente.'],
  price: ['Basisprijs plus extra, min korting. Schat het totaal in hele euro’s.', 'Base price plus extra, minus discount. Estimate the whole-euro total.', 'Precio base más extra, menos descuento. Calcula el total en euros enteros.'],
  blitz: ['Zet de gebeurtenissen van vroeger naar later.', 'Order the events from earliest to latest.', 'Ordena los acontecimientos del más antiguo al más reciente.'],
};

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

export function MiniGameRound({ game, observedAt, remaining, busy, onPlay, onRefresh }: {
  game: Game; observedAt: number; remaining: number | null; busy: boolean;
  onPlay: (action: MiniGameAction) => Promise<boolean>; onRefresh: () => void;
}) {
  const [joker, setJoker] = useState(false);
  const [pendingStep, setPendingStep] = useState<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const view = game.miniGame;
  const colors = [tr('Rood', 'Red', "Rojo"), tr('Blauw', 'Blue', "Azul"), tr('Groen', 'Green', "Verde"), tr('Paars', 'Purple', "Morado")];
  const signal = view?.signalUtc;
  const serverTime = Date.parse(game.serverNow) + Math.max(0, now - observedAt);
  const signaled = Boolean(signal && serverTime >= Date.parse(signal));

  useEffect(() => {
    if (!signal || game.phase !== 'QuestionActive') return;
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, [signal, game.phase]);
  useEffect(() => {
    if (signaled && game.phase === 'QuestionActive' && (view?.stage === 'memorize' || view?.stage === 'cover')) onRefresh();
  }, [signaled, game.phase, view?.stage, onRefresh]);

  if (!view) return <p role="status">{tr('Minigame laden...', 'Loading mini-game...', "Cargando minijuego...")}</p>;
  const { definition } = view;
  const active = game.phase === 'QuestionActive' && remaining !== 0;
  const disabled = busy || !active || pendingStep === view.step;
  const results = game.phase === 'ResultsRevealed' ? game.result?.miniGame : null;
  const stage = view.stage;
  const playing = active && (stage === 'playing' || stage === 'memorize' || stage === 'cover');
  const wait = stage === 'memorize' || stage === 'cover';
  const defaultTitle = tr(definition.name, definition.englishName, definition.spanishName ?? definition.englishName);
  const title = !game.question || [definition.name, definition.englishName, definition.spanishName].includes(game.question)
    ? defaultTitle : game.question;
  const description = tr(definition.description, definition.englishDescription, definition.spanishDescription ?? definition.englishDescription);
  const [rule, more] = splitRules(description);
  const timer = game.phase === 'Paused' && game.pausedMilliseconds !== null ? Math.ceil(game.pausedMilliseconds / 1000) : remaining;
  const hiddenClock = definition.id === 'clock' && Boolean(game.myPlayerId);
  const showTimer = (game.phase === 'QuestionActive' || game.phase === 'Paused') && timer !== null && !hiddenClock;
  const fill = timer !== null && game.questionSeconds > 0 ? Math.max(0, Math.min(1, timer / game.questionSeconds)) : 0;
  const jokerOn = game.myJokerPlayed || (stage === 'ready' && joker);
  const maxPoints = 3 * game.multiplier * (game.doublePoints ? 2 : 1) * (jokerOn ? 2 : 1);
  const me = game.players.find(player => player.id === game.myPlayerId);
  const switchIn = signal ? Math.max(0, Math.ceil((Date.parse(signal) - serverTime) / 1000)) : null;
  async function send(action: Omit<MiniGameAction, 'questionNumber' | 'step'>) {
    if (disabled || !view) return;
    setPendingStep(view.step);
    if (!await onPlay({ ...action, questionNumber: game.questionNumber, step: view.step })) setPendingStep(null);
  }

  return <section className="panel mini-round" data-game={definition.id} data-stage={results ? 'results' : stage}>
    <header className="mini-head">
      <div className="round-meta">
        <p className="eyebrow">{[tr('Minigame', 'Mini-game', "Minijuego"), game.roundName, `${game.questionNumber}/${game.questionCount}`].filter(Boolean).join(' · ')}</p>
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
      <p className="mini-summary">{tr(`${results.completed} van ${results.participants} spelers hebben het spel uitgespeeld`,
        `${results.completed} of ${results.participants} players finished the game`, `${results.completed} de ${results.participants} participantes han terminado el juego`)} · {
        results.points} {tr('punten verdiend', 'points earned', "puntos obtenidos")}</p>
      {game.myPlayerId && <p className="mini-award" role="status"><strong>+{game.myPoints}</strong> {tr('punten voor jou', 'points for you', "puntos para ti")}</p>}
      {view.target != null && <p className="notice">{tr('Fictieve prijs', 'Fictional price', "Precio ficticio")}: €{view.target}
        {view.estimate != null && <> · {tr('Jouw schatting', 'Your estimate', "Tu estimación")}: €{view.estimate}</>}</p>}
      {view.correctOrder && <div className="notice"><strong>{tr('Juiste tijdlijn', 'Correct timeline', "Cronología correcta")}</strong>
        <ol>{view.correctOrder.map(clue => <li key={clue.dutch}>{tr(clue.dutch, clue.english, clue.spanish ?? clue.english)}</li>)}</ol></div>}
      <div className="mini-standings">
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
      </div>
      <TeamScores rows={game.teamLeaderboard} />
    </> : <>
      {!playing && stage !== 'done' && <p className="mini-rule">{rule}</p>}
      {playing && playingHints[definition.id] && <p className="mini-hint">{tr(...playingHints[definition.id])}</p>}
      <div className="chips mini-chips" aria-label={tr('Puntentelling', 'Scoring', "Puntuación")}>
        <span><strong>{tr(`Tot ${maxPoints} punten`, `Up to ${maxPoints} points`, `Hasta ${maxPoints} puntos`)}</strong></span>
        {game.multiplier > 1 && <span>{tr('Ronde', 'Round', "Ronda")} ×{game.multiplier}</span>}
        {game.doublePoints && <span>{tr('Dubbele punten', 'Double points', "Puntos dobles")}</span>}
        {game.myJokerPlayed && <span>{tr('Joker ingezet', 'Joker played', "Comodín usado")}</span>}
        {!game.myJokerPlayed && stage === 'ready' && joker && <span>{tr('Joker: dubbel', 'Joker: double', "Comodín: el doble")}</span>}
      </div>
      {hiddenClock && <p className="mini-note">{tr('De klok blijft verborgen. Iedereen start op de eigen telefoon.', 'The clock stays hidden. Everyone starts on their own phone.', "El reloj permanece oculto. Cada uno empieza en su propio teléfono.")}</p>}
      {stage === 'watch' && <MiniGameArt id={definition.id} className="mini-stage-art" />}
      {!playing && <Turnout game={game} />}
      {game.phase === 'Paused' ? <p className="notice">{tr('De quizmaster heeft gepauzeerd. Je poging blijft bewaard. Na vijf minuten sluit de ronde altijd.',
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
              <p>{tr('Klaar! Je poging is opgeslagen. Punten verschijnen bij de onthulling.',
                'Done! Your attempt is saved. Points appear at the reveal.', "¡Terminado! Tu intento se ha guardado. Los puntos aparecerán al revelar los resultados.")}</p>
            </div>
              : <>
                {definition.goal > 1 && definition.id !== 'luggage' && definition.id !== 'blitz' && <div className="mini-progress">
                  <p><strong>{view.progress}/{definition.goal}</strong> · {view.correct} {tr('goed', 'correct', "aciertos")}</p>
                  <span className="mini-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, view.progress / definition.goal * 100)}%` }} /></span>
                </div>}
                {definition.id === 'banana' ? <button className={`mini-reaction ${signaled ? 'go' : ''}`}
                  disabled={disabled} onClick={() => void send({ action: 'tap' })}>
                  {signaled ? '🍌 ' + tr('TIK!', 'TAP!', "¡TOCA!") : tr('Wacht op de banaan…', 'Wait for the banana…', "Espera al plátano…")}
                </button>
                  : definition.id === 'clock' ? <button className="mini-reaction go" disabled={disabled}
                    onClick={() => void send({ action: 'tap' })}>{tr('STOP — zeven seconden?', 'STOP — seven seconds?', "PARA — ¿siete segundos?")}</button>
                    : definition.id === 'maze' ? <Maze view={view} me={me} disabled={disabled} choose={choice => void send({ action: 'choose', choice })} />
                      : definition.id === 'luggage' || definition.id === 'blitz' ? <OrderGame view={view} disabled={disabled} submit={order => void send({ action: 'order', order })} />
                        : definition.id === 'price' ? <PriceGame view={view} disabled={disabled} submit={choice => void send({ action: 'estimate', choice })} />
                        : <>
                          {stage === 'memorize' && <div className="mini-sequence" role="group" aria-label={tr('Onthoud de optocht', 'Remember the parade', "Recuerda el desfile")}>
                            {view.sequence?.map((value, index) => <span key={index} title={objectName(value)}>{objects[value][0]}<small>{objectName(value)}</small></span>)}
                          </div>}
                          {definition.id === 'sandwich' && <ol className="mini-recipe" aria-label={tr('Recept', 'Recipe', "Receta")}>
                            {view.sequence?.map((value, index) => <li key={index} aria-current={index === view.progress ? 'step' : undefined}
                              data-done={index < view.progress || undefined}>
                              {index < view.progress && <><Check /><span className="sr-only">{tr('klaar', 'done', "completado")}</span></>}
                              <span aria-hidden="true">{objects[value][0]}</span> {objectName(value)}
                            </li>)}
                          </ol>}
                          {definition.id === 'color' && view.cue !== null && view.ink !== null && <p className={`mini-color ink-${view.ink}`} aria-label={
                            tr(`Woord: ${colors[view.cue]}. Kies de zichtbare inktkleur.`, `Word: ${colors[view.cue]}. Choose the visible ink color.`, `Palabra: ${colors[view.cue]}. Elige el color visible de la tinta.`)}>
                            {colors[view.cue]}
                          </p>}
                          {wait && <p className="mini-cover" role="status">{tr('Onthoud ze… de kaartjes gaan weer dicht.', 'Remember them… the cards will turn over.', "Recuérdalas… las cartas se darán la vuelta.")}
                            {switchIn !== null && <span aria-hidden="true"> {tr(`Nog ${switchIn} s`, `${switchIn} s left`, `Quedan ${switchIn} s`)}</span>}</p>}
                          {!(definition.id === 'parade' && stage === 'memorize') && <div className={`mini-grid ${definition.id === 'socks' ? 'pairs' : ''} ${definition.id === 'parade' || definition.id === 'sandwich' ? 'catalog' : ''}`}
                            aria-label={tr('Spelbord', 'Game board', "Tablero de juego")}>
                            {view.tiles?.map((value, index) => {
                              const matched = Boolean(view.matched?.includes(index));
                              return <button key={index} type="button" className="mini-tile" data-wait={wait || undefined} data-matched={matched || undefined}
                                disabled={disabled || wait || matched}
                                aria-label={definition.id === 'color' ? colors[value] : definition.id === 'socks'
                                  ? `${tr('Kaart', 'Card', "Carta")} ${index + 1}${value < 0 ? '' : ': ' + objectName(value)}`
                                  : `${objectName(value)} ${index + 1}`}
                                onClick={() => void send({ action: 'choose', choice: definition.id === 'parade' ||
                                  definition.id === 'color' || definition.id === 'sandwich' ? value : index })}>
                                {definition.id === 'color' ? <span className="mini-word">{colors[value]}</span>
                                  : <span className="mini-glyph">{value < 0 ? (definition.id === 'socks' ? '?' : '·') : objects[value][0]}</span>}
                                {definition.id !== 'color' && value >= 0 && <small>{objectName(value)}</small>}
                                {matched && <Check />}
                              </button>;
                            })}
                          </div>}
                        </>}
                <div className="mini-foot">
                  <Turnout game={game} />
                  <button type="button" className="button button-quiet" disabled={disabled} onClick={() => {
                    if (window.confirm(tr('Je poging nu afronden? Je kunt daarna niet verder spelen.',
                      'Finish your attempt now? You cannot continue afterwards.', "¿Terminar tu intento ahora? No podrás continuar después."))) void send({ action: 'finish' });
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
      }}>{view.position === index ? (me ? <AvatarIcon avatar={me.avatar} seed={me.id} size={40} /> : '🦆') : index === 24 ? '🎉' : ''}</span>)}
    </div>
    <p className="mini-moves"><strong>{view.moves}</strong>/80 {tr('stappen', 'moves', "movimientos")}</p>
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
    <p className="mini-price-item">{clue && tr(clue.dutch, clue.english, clue.spanish ?? clue.english)}</p>
    <p className="muted">{tr('Verzonnen feestwinkel, geen echte prijzen of aankopen.', 'Fictional party shop, no real prices or purchases.', "Tienda de fiesta ficticia, sin precios ni compras reales.")}</p>
    <dl className="mini-price-clues">{view.tiles?.map((amount, index) => <div key={index}>
      <dt>{[tr('Basisprijs', 'Base price', "Precio base"), tr('Extra', 'Extra', "Extra"), tr('Korting', 'Discount', "Descuento")][index]}</dt><dd>€{amount}</dd>
    </div>)}</dl>
    <label>{tr('Jouw schatting in euro’s', 'Your estimate in euros', "Tu estimación en euros")}
      <input name="estimate" type="number" min={1} max={500} step={1} required disabled={disabled} inputMode="numeric" />
    </label>
    <button className="button primary" type="submit" disabled={disabled}>{tr('Prijs insturen', 'Submit estimate', "Enviar estimación")}</button>
  </form>;
}

function OrderGame({ view, disabled, submit }: { view: MiniGameView; disabled: boolean; submit: (order: number[]) => void }) {
  const timeline = view.definition.id === 'blitz';
  const [order, setOrder] = useState(() => (timeline ? view.clues : view.tiles)?.map((_, index) => index) ?? []);
  function move(index: number, offset: number) {
    const next = [...order];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setOrder(next);
  }
  return <div className="mini-board">
    <ol className={`mini-luggage${timeline ? ' mini-timeline' : ''}`}>{order.map((tile, index) => {
      const clue = view.clues?.[tile];
      const label = timeline ? clue && tr(clue.dutch, clue.english, clue.spanish ?? clue.english) : String(view.tiles?.[tile]);
      return <li key={tile}>
      <span className="mini-slot" aria-hidden="true">{index + 1}</span>
      <span className="mini-weight">{timeline ? label : <><b>{label}</b> kg</>}</span>
      <button className="button" disabled={disabled || index === 0} aria-label={timeline ? tr(`${label} omhoog`, `Move ${label} up`, `Subir ${label}`) : tr(`Koffer ${label} omhoog`, `Move suitcase ${label} up`, `Subir maleta ${label}`)}
        onClick={() => move(index, -1)}><Chevron direction="up" /></button>
      <button className="button" disabled={disabled || index === order.length - 1} aria-label={timeline ? tr(`${label} omlaag`, `Move ${label} down`, `Bajar ${label}`) : tr(`Koffer ${label} omlaag`, `Move suitcase ${label} down`, `Bajar maleta ${label}`)}
        onClick={() => move(index, 1)}><Chevron direction="down" /></button>
    </li>; })}</ol>
    <button className="button primary mini-submit" disabled={disabled} onClick={() => submit(order)}>{timeline ? tr('Tijdlijn insturen', 'Submit timeline', "Enviar cronología") : tr('Koffers insturen', 'Submit suitcases', "Enviar maletas")}</button>
  </div>;
}
