import { useEffect, useState } from 'react';
import { type Game, type MiniGameAction, type MiniGameView } from './api';
import { english, tr } from './language';
import { TeamScores } from './EveningOverview';

const objects = [
  ['🍌', 'Banaan', 'Banana'], ['🧦', 'Sok', 'Sock'], ['🍕', 'Pizza', 'Pizza'], ['🦆', 'Eend', 'Duck'],
  ['👑', 'Kroon', 'Crown'], ['🚀', 'Raket', 'Rocket'], ['🐸', 'Kikker', 'Frog'],
  ['🍞', 'Brood', 'Bread'], ['🧀', 'Kaas', 'Cheese'], ['🥒', 'Augurk', 'Pickle'],
] as const;
const colors = [tr('Rood', 'Red'), tr('Blauw', 'Blue'), tr('Groen', 'Green'), tr('Paars', 'Purple')];
const objectName = (value: number) => objects[value]?.[english ? 2 : 1] ?? tr('Leeg vakje', 'Empty hole');

export function MiniGameRound({ game, observedAt, remaining, busy, onPlay, onRefresh }: {
  game: Game; observedAt: number; remaining: number | null; busy: boolean;
  onPlay: (action: MiniGameAction) => Promise<boolean>; onRefresh: () => void;
}) {
  const [joker, setJoker] = useState(false);
  const [pendingStep, setPendingStep] = useState<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const view = game.miniGame;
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

  if (!view) return <p role="status">{tr('Minigame laden...', 'Loading mini-game...')}</p>;
  const { definition } = view;
  const active = game.phase === 'QuestionActive' && remaining !== 0;
  const disabled = busy || !active || pendingStep === view.step;
  async function send(action: Omit<MiniGameAction, 'questionNumber' | 'step'>) {
    if (disabled || !view) return;
    setPendingStep(view.step);
    if (!await onPlay({ ...action, questionNumber: game.questionNumber, step: view.step })) setPendingStep(null);
  }

  return <section className="panel mini-round">
    <p className="eyebrow">{tr('Minigame', 'Mini-game')} · {game.roundName} · {game.questionNumber}/{game.questionCount}</p>
    <h1>{game.question || (english ? definition.englishName : definition.name)}</h1>
    <p className="mt-3">{english ? definition.englishDescription : definition.description}</p>
    <p className="muted mt-2">{tr('0–3 basispunten', '0–3 base points')} · {game.multiplier}× {
      game.doublePoints && tr(' · dubbele punten', ' · double points')
    }{game.myJokerPlayed && tr(' · joker ingezet', ' · joker played')}</p>
    {definition.id !== 'clock' || !game.myPlayerId
      ? remaining !== null && <p className="mini-time">{tr('Resterende rondetijd', 'Round time remaining')}: {remaining}s</p>
      : <p className="muted mt-2">{tr('De klok blijft verborgen. Iedereen start op de eigen telefoon.', 'The clock stays hidden. Everyone starts on their own phone.')}</p>}
    {game.phase === 'ResultsRevealed' && game.result?.miniGame ? <>
      <h2 className="mt-4">{tr('Speluitslag', 'Game results')}</h2>
      <p>{game.result.miniGame.completed}/{game.result.miniGame.participants} {tr('pogingen afgerond', 'attempts finished')} · {
        game.result.miniGame.points} {tr('punten verdiend', 'points earned')}</p>
      {game.myPlayerId && <p className="mini-award" role="status">+{game.myPoints} {tr('punten voor jou', 'points for you')}</p>}
      <ol className="mini-scores">{game.result.leaderboard.map(player =>
        <li key={player.playerId}><span>{player.rank}. {player.name}</span><strong>{player.score}</strong></li>)}</ol>
      <TeamScores rows={game.teamLeaderboard} />
    </> : <>
      <p className="mini-turnout" role="status">{game.voteCount}/{game.eligibleCount} {tr('spelers klaar', 'players finished')}</p>
      {game.phase === 'Paused' ? <p className="notice">{tr('De quizmaster heeft gepauzeerd. Je poging blijft bewaard. Na vijf minuten sluit de ronde altijd.',
        'The quizmaster paused the game. Your attempt is saved. The round always closes after five minutes.')}</p>
        : !active ? <p className="notice">{tr('Het spel is gesloten. Wacht op de onthulling.', 'The game is closed. Wait for the reveal.')}</p>
          : view.stage === 'watch' ? <p className="notice">{game.myPlayerId && !game.mayVote
            ? tr('Je kunt vanaf de volgende vraag meedoen.', 'You can participate starting with the next question.')
            : tr('De spelers spelen op hun eigen telefoon. Hun opdrachten en punten blijven privé tot de onthulling.',
              'Players play on their own phones. Their challenges and points stay private until the reveal.')}</p>
            : view.stage === 'ready' ? <>
              {game.canUseJoker && <label className="check mt-4"><input type="checkbox" checked={joker} disabled={disabled}
                onChange={event => setJoker(event.target.checked)} />{tr('Zet mijn joker in (dubbele punten)', 'Play my joker (double points)')}</label>}
              <button className="button primary mt-4" disabled={disabled} onClick={() => void send({ action: 'start', joker })}>
                {tr('Start mijn spel', 'Start my game')}
              </button>
            </> : view.stage === 'done' ? <p className="notice">{tr('Klaar! Je poging is opgeslagen. Punten verschijnen bij de onthulling.',
              'Done! Your attempt is saved. Points appear at the reveal.')}</p>
              : <>
                <p className="mini-progress">{view.progress}/{definition.goal} · {view.correct} {tr('goed', 'correct')}</p>
                {definition.id === 'banana' ? <button className={`mini-reaction ${signaled ? 'go' : ''}`}
                  disabled={disabled} onClick={() => void send({ action: 'tap' })}>
                  {signaled ? '🍌 ' + tr('TIK!', 'TAP!') : tr('Wacht op de banaan…', 'Wait for the banana…')}
                </button>
                  : definition.id === 'clock' ? <button className="mini-reaction" disabled={disabled}
                    onClick={() => void send({ action: 'tap' })}>{tr('STOP — zeven seconden?', 'STOP — seven seconds?')}</button>
                    : definition.id === 'maze' ? <Maze view={view} disabled={disabled} choose={choice => void send({ action: 'choose', choice })} />
                      : definition.id === 'luggage' ? <Luggage view={view} disabled={disabled} submit={order => void send({ action: 'order', order })} />
                        : <>
                          {view.stage === 'memorize' && <div className="mini-sequence" aria-label={tr('Onthoud de optocht', 'Remember the parade')}>
                            {view.sequence?.map((value, index) => <span key={index} title={objectName(value)}>{objects[value][0]}<small>{objectName(value)}</small></span>)}
                          </div>}
                          {definition.id === 'sandwich' && <ol className="mini-recipe" aria-label={tr('Recept', 'Recipe')}>
                            {view.sequence?.map((value, index) => <li key={index} aria-current={index === view.progress ? 'step' : undefined}>
                              {objects[value][0]} {objectName(value)}{index < view.progress && ' ✓'}
                            </li>)}
                          </ol>}
                          {definition.id === 'color' && view.cue !== null && view.ink !== null && <p className={`mini-color ink-${view.ink}`} aria-label={
                            tr(`Woord: ${colors[view.cue]}. Kies de zichtbare inktkleur.`, `Word: ${colors[view.cue]}. Choose the visible ink color.`)}>
                            {colors[view.cue]}
                          </p>}
                          {view.stage === 'cover' && <p role="status">{tr('Onthoud ze… de kaartjes gaan weer dicht.', 'Remember them… the cards will turn over.')}</p>}
                          <div className={`mini-grid ${definition.id === 'socks' ? 'pairs' : ''}`}
                            aria-label={tr('Spelbord', 'Game board')}>
                            {view.tiles?.map((value, index) => <button key={index} type="button" className="mini-tile"
                              disabled={disabled || view.stage === 'memorize' || view.stage === 'cover' || Boolean(view.matched?.includes(index))}
                              aria-label={definition.id === 'color' ? colors[value] : definition.id === 'socks'
                                ? `${tr('Kaart', 'Card')} ${index + 1}${value < 0 ? '' : ': ' + objectName(value)}`
                                : `${objectName(value)} ${index + 1}`}
                              onClick={() => void send({ action: 'choose', choice: definition.id === 'parade' ||
                                definition.id === 'color' || definition.id === 'sandwich' ? value : index })}>
                              {definition.id === 'color' ? colors[value] : value < 0 ? (definition.id === 'socks' ? '?' : '·') : objects[value][0]}
                              {definition.id !== 'color' && value >= 0 && <small>{objectName(value)}</small>}
                            </button>)}
                          </div>
                        </>}
                <button type="button" className="button mt-4" disabled={disabled} onClick={() => {
                  if (window.confirm(tr('Je poging nu afronden? Je kunt daarna niet verder spelen.',
                    'Finish your attempt now? You cannot continue afterwards.'))) void send({ action: 'finish' });
                }}>{tr('Poging afronden', 'Finish attempt')}</button>
              </>}
    </>}
  </section>;
}

function Maze({ view, disabled, choose }: { view: MiniGameView; disabled: boolean; choose: (direction: number) => void }) {
  const walls = view.tiles;
  const directions = [tr('Omhoog', 'Up'), tr('Rechts', 'Right'), tr('Omlaag', 'Down'), tr('Links', 'Left')];
  return <div>
    <div className="mini-maze" role="img" aria-label={tr(`Doolhof. Je staat in rij ${Math.floor(view.position / 5) + 1}, kolom ${view.position % 5 + 1}. Het feest is rechtsonder.`,
      `Maze. You are in row ${Math.floor(view.position / 5) + 1}, column ${view.position % 5 + 1}. The party is at the bottom right.`)}>
      {walls?.map((wall, index) => <span key={index} style={{
        borderTopWidth: wall & 1 ? 3 : 0, borderRightWidth: wall & 2 ? 3 : 0,
        borderBottomWidth: wall & 4 ? 3 : 0, borderLeftWidth: wall & 8 ? 3 : 0,
      }}>{view.position === index ? '🦆' : index === 24 ? '🎉' : ''}</span>)}
    </div>
    <p>{view.moves}/80 {tr('stappen', 'moves')}</p>
    <div className="mini-directions">{directions.map((label, direction) => <button className="button" key={label}
      disabled={disabled || !walls || Boolean(walls[view.position] & (1 << direction))}
      onClick={() => choose(direction)}>{['↑', '→', '↓', '←'][direction]} {label}</button>)}</div>
  </div>;
}

function Luggage({ view, disabled, submit }: { view: MiniGameView; disabled: boolean; submit: (order: number[]) => void }) {
  const [order, setOrder] = useState(() => view.tiles?.map((_, index) => index) ?? []);
  function move(index: number, offset: number) {
    const next = [...order];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setOrder(next);
  }
  return <div>
    <ol className="mini-luggage">{order.map((tile, index) => <li key={tile}>
      <span>🧳 {view.tiles?.[tile]} kg</span>
      <button className="button" disabled={disabled || index === 0} aria-label={tr(`Koffer ${view.tiles?.[tile]} omhoog`, `Move suitcase ${view.tiles?.[tile]} up`)}
        onClick={() => move(index, -1)}>↑</button>
      <button className="button" disabled={disabled || index === order.length - 1} aria-label={tr(`Koffer ${view.tiles?.[tile]} omlaag`, `Move suitcase ${view.tiles?.[tile]} down`)}
        onClick={() => move(index, 1)}>↓</button>
    </li>)}</ol>
    <button className="button primary mt-3" disabled={disabled} onClick={() => submit(order)}>{tr('Koffers insturen', 'Submit suitcases')}</button>
  </div>;
}
