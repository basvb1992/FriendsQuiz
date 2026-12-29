import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Game, MiniGameAction, MiniGameDefinition, MiniGameDifficulty } from './api';
import { language, tr } from './language';
import { miniGameLevel, miniGameLevels } from './miniGameCatalog';
import { SandboxError, playAttempt, startAttempt, viewAttempt, type SandboxAttempt } from './miniGameSandbox';
import { MiniGameRound } from './MiniGameRound';
import './minigame-lab.css';

export const levelName = (level: MiniGameDifficulty) => tr(
  level === 'easy' ? 'Basis' : level === 'hard' ? 'Uitdagend' : 'Standaard',
  level === 'easy' ? 'Easy' : level === 'hard' ? 'Challenging' : 'Standard',
  level === 'easy' ? 'Fácil' : level === 'hard' ? 'Difícil' : 'Estándar');

export const gameName = (game: MiniGameDefinition) => tr(game.name, game.englishName, game.spanishName ?? game.englishName);
export const gameDescription = (game: MiniGameDefinition) =>
  tr(game.description, game.englishDescription, game.spanishDescription ?? game.englishDescription);

export function LevelPicker({ definition, level, onChange, describe = true, name }: {
  definition: MiniGameDefinition; level: MiniGameDifficulty; onChange: (level: MiniGameDifficulty) => void; describe?: boolean; name?: string;
}) {
  const fallback = useId();
  const group = name ?? fallback;
  const info = miniGameLevel(definition, level);
  return <fieldset className="lab-levels">
    <legend>{tr('Niveau', 'Level', 'Nivel')}</legend>
    <div className="lab-level-options">
      {miniGameLevels.map(option => <label key={option} className="lab-level">
        <input type="radio" name={group} value={option} checked={option === level} onChange={() => onChange(option)} />
        <span>{levelName(option)}</span>
      </label>)}
    </div>
    {describe && <p className="lab-level-note">{tr(info.description.dutch, info.description.english, info.description.spanish)}</p>}
  </fieldset>;
}

const stamp = () => ({ wall: Date.now(), perf: performance.now() });

// Everything lives in this component's state: no request is made and nothing is written to storage.
export function MiniGameSandbox({ definition, level, timed }: { definition: MiniGameDefinition; level: MiniGameDifficulty; timed: boolean }) {
  const [attempt, setAttempt] = useState<SandboxAttempt | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [round, setRound] = useState(0);
  const [moment, setMoment] = useState(stamp);
  const deadline = useRef<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const revealButton = useRef<HTMLButtonElement>(null);
  const started = attempt !== null;
  const done = attempt?.done === true;

  const refresh = useCallback(() => setMoment(stamp()), []);

  const play = useCallback(async (action: MiniGameAction) => {
    const now = Date.now();
    try {
      if (action.action === 'start') {
        deadline.current = timed ? now + definition.seconds * 1000 : null;
        setRemaining(timed ? definition.seconds : null);
        setAttempt(startAttempt(definition.id, level, now));
      } else {
        if (!attempt) return false;
        const next = structuredClone(attempt);
        playAttempt(definition.id, next, action, now);
        setAttempt(next);
        if (next.done) {
          setRemaining(null);
          setAnnouncement(tr('Klaar! Kies Bekijk uitslag.', 'Done! Choose See the result.', '¡Terminado! Elige Ver el resultado.'));
        }
      }
      setError('');
      setMoment(stamp());
      return true;
    } catch (failure) {
      setError(failure instanceof SandboxError ? failure.message
        : tr('Er ging iets mis in de oefenmodus.', 'Something went wrong in practice mode.', 'Algo salió mal en el modo de práctica.'));
      setMoment(stamp());
      return false;
    }
  }, [attempt, definition.id, definition.seconds, level, timed]);

  useEffect(() => {
    if (!started || done || revealed || deadline.current === null) return;
    const limit = deadline.current;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((limit - Date.now()) / 1000));
      if (left > 0) { setRemaining(left); return; }
      setRemaining(0);
      setAttempt(current => current && { ...current, done: true });
      setRevealed(true);
      setAnnouncement(tr('Tijd is om. Hier is je uitslag.', 'Time is up. Here is your result.', 'Se acabó el tiempo. Aquí está tu resultado.'));
      setMoment(stamp());
    }, 250);
    return () => window.clearInterval(timer);
  }, [started, done, revealed]);

  useEffect(() => {
    if (done && !revealed) revealButton.current?.focus();
  }, [done, revealed]);
  useEffect(() => {
    if (!revealed) return;
    const heading = root.current?.querySelector<HTMLElement>('.mini-round h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [revealed]);
  useEffect(() => {
    if (round > 0) root.current?.querySelector<HTMLElement>('.mini-start')?.focus();
  }, [round]);

  function restart() {
    deadline.current = null;
    setAttempt(null);
    setRevealed(false);
    setRemaining(null);
    setError('');
    setAnnouncement('');
    setMoment(stamp());
    setRound(count => count + 1);
  }

  const view = viewAttempt(definition.id, level, attempt, moment.wall, revealed);
  const me = { id: 'practice', name: tr('Jij', 'You', 'Tú'), avatar: 'mate-02' };
  const game: Game = {
    code: 'OEFEN', quizLanguage: language, phase: revealed ? 'ResultsRevealed' : 'QuestionActive', question: null, players: [me], voteCount: 0,
    doublePoints: false, unanimityBonus: false, serverNow: new Date(moment.wall).toISOString(), deadlineUtc: null, pausedMilliseconds: null,
    myPlayerId: me.id, myVote: null,
    result: revealed ? {
      distribution: [], leaderboard: [], unanimous: false, individualVotes: null, correctOrder: null, correctCount: null, speedBonusCount: 0,
      miniGame: { participants: 1, completed: done ? 1 : 0, points: attempt?.points ?? 0 },
    } : null,
    title: gameName(definition), theme: 'party', roundName: tr('Oefenen', 'Practice', 'Práctica'), roundDescription: null, roundNumber: 1, roundCount: 1,
    questionNumber: 1, questionCount: 1, multiplier: 1, eligibleCount: 1, mayVote: true, answers: [], hostVotes: false, prepared: false, anonymous: false,
    myPoints: attempt?.points ?? 0, leaderboard: null, highlights: null, excluded: null, canExclude: false, connectedPlayers: null,
    highlightsStartedUtc: null, questionMode: 'minigame', suggestions: null, suggestionCount: 0, hasSubmitted: false, hasRanked: false,
    speedBonus: false, media: null, teams: [], teamLeaderboard: null, canUseJoker: false, myJokerPlayed: false, evening: null, answerHistory: null,
    miniGame: view, miniGameBriefing: false, answerStyle: 'classic', revealStyle: 'bars', questionSeconds: definition.seconds,
    joiningLocked: false, readyPlayers: [], hostOutline: null, conversationPrompts: null, conversation: null,
  };

  return <div className="practice" ref={root}>
    <p className="notice practice-notice">{tr('Oefenmodus: er wordt niets opgeslagen en er worden geen punten geteld.',
      'Practice mode: nothing is saved and no points are counted.', 'Modo de práctica: no se guarda nada y no se cuentan puntos.')}</p>
    {error && <p className="error" role="alert">{error}</p>}
    <MiniGameRound key={round} practice game={game} screen={false} observedAt={moment.perf} remaining={remaining} busy={false}
      onPlay={play} onRefresh={refresh} />
    <p className="sr-only" role="status">{announcement}</p>
    {started && <div className="actions practice-actions">
      {done && !revealed && <button ref={revealButton} type="button" className="button primary" onClick={() => setRevealed(true)}>
        {tr('Bekijk uitslag', 'See the result', 'Ver el resultado')}</button>}
      {revealed && <button type="button" className="button primary" onClick={restart}>{tr('Nog een keer', 'Play again', 'Otra vez')}</button>}
      {!revealed && !done && <button type="button" className="button button-quiet" onClick={restart}>{tr('Opnieuw beginnen', 'Start over', 'Empezar de nuevo')}</button>}
    </div>}
  </div>;
}
