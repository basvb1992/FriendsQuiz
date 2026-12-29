import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type { ConcreteRevealStyle, Game } from './api';
import { tr } from './language';
import { Crown } from './Icons';

type Entry = NonNullable<Game['result']>['distribution'][number];
export type StagedStyle = Exclude<ConcreteRevealStyle, 'bars'>;

export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const vars = (values: Record<string, string | number>) => values as CSSProperties;

function useTimeout(ms: number | null, action: () => void, token: unknown = null) {
  const latest = useRef(action);
  useEffect(() => { latest.current = action; });
  useEffect(() => {
    if (ms === null) return;
    const timer = window.setTimeout(() => latest.current(), ms);
    return () => window.clearTimeout(timer);
  }, [ms, token]);
}

function Confetti() {
  return <div className="confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, index) =>
    <i key={index} style={{ left: `${5.5 * index}%`, animationDelay: `${(index % 6) * 80}ms` }} />)}</div>;
}

// Everything below is decoration: the written result is shown by <Results> as soon as `onDone` fires.
export function RevealStage({ style, entries, trivia, herd = false, onDone }: {
  style: StagedStyle; entries: Entry[]; trivia: boolean; herd?: boolean; onDone: () => void;
}) {
  const ranked = useMemo(() => [...entries].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name)).slice(0, 8), [entries]);
  const winners = entries.filter(entry => entry.winner).map(entry => entry.name).join(' & ');
  const label = trivia ? tr('Het juiste antwoord is…', 'The correct answer is…', 'La respuesta correcta es…')
    : herd ? tr('Het meest gegeven antwoord is…', 'The most common answer is…', 'La respuesta más común es…')
      : tr('De winnaar is…', 'And the winner is…', 'El ganador es…');
  const stage = { entries: ranked, onDone };
  return <div className={`reveal-stage reveal-${style}`} aria-hidden="true">
    {style === 'drumroll' && <Drumroll label={label} winners={winners} onDone={onDone} />}
    {style === 'slots' && <Slots label={label} names={ranked.map(entry => entry.name)} winners={winners} onDone={onDone} />}
    {style === 'race' && <Race {...stage} />}
    {style === 'podium' && <Podium {...stage} />}
    {style === 'flip' && <Flip {...stage} />}
  </div>;
}

function Drumroll({ label, winners, onDone }: { label: string; winners: string; onDone: () => void }) {
  const [beat, setBeat] = useState(3);
  useTimeout(beat > 0 ? 700 : null, () => setBeat(current => current - 1), beat);
  useTimeout(beat === 0 ? 1400 : null, onDone);
  return beat > 0
    ? <div className="drum"><span key={beat} className="drum-count">{beat}</span><span className="drum-kit" /></div>
    : <div className="spotlight"><p>{label}</p><strong>{winners}</strong><Confetti /></div>;
}

const slotDelays = [...Array<number>(12).fill(70), 110, 110, 110, 110, 170, 230, 300, 400];

function Slots({ label, names, winners, onDone }: { label: string; names: string[]; winners: string; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const landed = step >= slotDelays.length;
  useTimeout(landed ? null : slotDelays[step], () => setStep(current => current + 1), step);
  useTimeout(landed ? 900 : null, onDone);
  return <div className="slot-machine">
    <p>{landed ? label : tr('Aan het draaien…', 'Spinning…', 'Girando…')}</p>
    <div className={`slot-window ${landed ? 'landed' : ''}`}>
      <span key={step} className="slot-name">{landed ? winners : names[step % names.length]}</span>
    </div>
    {landed && <Confetti />}
  </div>;
}

function Race({ entries, onDone }: { entries: Entry[]; onDone: () => void }) {
  const most = Math.max(1, ...entries.map(entry => entry.votes));
  useTimeout(3200, onDone);
  return <ol className="race-track">{entries.map(entry => <li key={entry.playerId} className={entry.winner ? 'is-winner' : ''}
    style={vars({ '--p': entry.votes / most })}>
    <span className="race-name">{entry.name}</span>
    <span className="race-lane"><span className="race-runner" />{entry.winner && <span className="race-trophy"><Crown /></span>}</span>
    <strong>{entry.votes}</strong>
  </li>)}</ol>;
}

function Podium({ entries, onDone }: { entries: Entry[]; onDone: () => void }) {
  const shown = entries.slice(0, 6);
  const most = Math.max(1, ...shown.map(entry => entry.votes));
  const step = Math.min(420, 1800 / shown.length);
  useTimeout((shown.length - 1) * step + 1300, onDone);
  return <ol className="podium-columns">{shown.map((entry, rank) => <li key={entry.playerId} className={entry.winner ? 'is-winner' : ''}
    style={vars({ '--h': entry.votes / most, '--d': `${(shown.length - 1 - rank) * step}ms` })}>
    <strong>{entry.votes}</strong><span className="column" /><span className="column-name">{entry.name}</span>
  </li>)}</ol>;
}

function Flip({ entries, onDone }: { entries: Entry[]; onDone: () => void }) {
  const step = Math.min(420, 2200 / entries.length);
  useTimeout((entries.length - 1) * step + 1500, onDone);
  return <ul className="flip-cards">{entries.map((entry, rank) => <li key={entry.playerId} className={entry.winner ? 'is-winner' : ''}
    style={vars({ '--d': `${(entries.length - 1 - rank) * step}ms` })}>
    <span className="flip-inner"><span className="flip-front">?</span>
      <span className="flip-back"><strong>{entry.name}</strong><small>{entry.votes}</small></span></span>
  </li>)}</ul>;
}
