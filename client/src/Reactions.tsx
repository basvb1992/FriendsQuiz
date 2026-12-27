import { useEffect, useRef, useState } from 'react';
import { tr } from './language';
import type { Phase } from './api';
import './reactions.css';

export type ReactionKind = 'clap' | 'cheer' | 'wow' | 'heart';
export type ReactionEvent = { kind: ReactionKind; sequence: number };
const reactions: { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: 'clap', emoji: '👏', label: tr('Applaus', 'Applause') },
  { kind: 'cheer', emoji: '🎉', label: tr('Feest', 'Celebrate') },
  { kind: 'wow', emoji: '😮', label: tr('Verrast', 'Surprised') },
  { kind: 'heart', emoji: '💛', label: tr('Hartje', 'Heart') },
];
const allowed: Phase[] = ['RoundIntroduction', 'ResultsRevealed', 'Leaderboard', 'GameFinished', 'Highlights'];
export const isReactionKind = (kind: unknown): kind is ReactionKind => reactions.some(item => item.kind === kind);
export const isReactionPhase = (phase: Phase) => allowed.includes(phase);

export function ReactionBar({ code, token, phase, live }: { code: string; token: string; phase: Phase; live: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!isReactionPhase(phase)) return null;

  async function send(kind: ReactionKind) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(code)}/reaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-FriendsQuiz-Request': '1', 'X-FriendsQuiz-Room': token },
        referrerPolicy: 'strict-origin',
        body: JSON.stringify({ kind }),
      });
      if (!response.ok) throw new Error(response.status === 429
        ? tr('Even rustig aan: probeer straks opnieuw.', 'Slow down a little and try again shortly.')
        : tr('Reactie niet verzonden. Probeer opnieuw.', 'Reaction not sent. Please try again.'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : tr('Reactie niet verzonden.', 'Reaction not sent.'));
    } finally {
      setBusy(false);
    }
  }

  return <section className="reaction-bar" aria-label={tr('Stuur een reactie', 'Send a reaction')}>
    <p>{tr('Laat van je horen', 'Show how you feel')}</p>
    <div>{reactions.map(item => <button type="button" className="reaction-button" key={item.kind}
      aria-label={item.label} title={item.label} disabled={busy || !live} onClick={() => void send(item.kind)}>
      <span aria-hidden="true">{item.emoji}</span>
    </button>)}</div>
    {!live && <p role="status">{tr('Reacties zijn beschikbaar zodra je weer verbonden bent.', 'Reactions are available when you reconnect.')}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

export function ReactionDisplay({ event, enabled }: { event: ReactionEvent | null; enabled: boolean }) {
  const [visible, setVisible] = useState<ReactionEvent | null>(null);
  const nextAllowed = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const seen = useRef(0);
  useEffect(() => {
    if (!event || event.sequence <= seen.current) return;
    seen.current = event.sequence;
    if (!enabled || Date.now() < nextAllowed.current) return;
    nextAllowed.current = Date.now() + 2000;
    setVisible(event);
    timer.current = window.setTimeout(() => setVisible(null), 2000);
  }, [event, enabled]);
  useEffect(() => {
    if (!enabled) setVisible(null);
  }, [enabled]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const item = reactions.find(reaction => reaction.kind === visible?.kind);
  return enabled && item ? <div className="reaction-display" aria-hidden="true" key={visible?.sequence}>{item.emoji}</div> : null;
}
