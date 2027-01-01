import { useState, type CSSProperties } from 'react';
import type { ConcreteAnswerStyle, Player } from './api';
import { tr } from './language';
import { Mate, playerFills } from './Mates';
import { answerGlyph } from './presentation';

function fillFor(seed: string) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  return playerFills[(hash >>> 0) % playerFills.length];
}

export function AvatarIcon({ avatar, seed, size = 28 }: { avatar: string; seed?: string; size?: number }) {
  // A photo arrives as a link in a room view and as a data URL while it is being chosen.
  const photo = /^(data:image\/(jpeg|webp);base64,|\/api\/rooms\/)/.test(avatar);
  return <span className="avatar" aria-hidden="true">{photo
    ? <img src={avatar} alt="" width={size} height={size} className="avatar-photo" />
    : <Mate id={avatar} fill={fillFor(seed ?? avatar)} size={size} />}</span>;
}

type Choice = Pick<Player, 'id' | 'name' | 'avatar'>;

type Badge = { kind: 'pending' | 'correct' | 'wrong' | 'picked'; picked: boolean };

function badgeText({ kind, picked }: Badge) {
  if (kind === 'pending') return tr('Versturen…', 'Sending…', 'Enviando…');
  if (kind === 'correct') return picked ? tr('Juist · Jouw keuze', 'Correct · Your pick', 'Correcta · Tu elección') : tr('Juist', 'Correct', 'Correcta');
  if (kind === 'wrong') return tr('Fout · Jouw keuze', 'Wrong · Your pick', 'Incorrecta · Tu elección');
  return tr('Jouw keuze', 'Your pick', 'Tu elección');
}

function Content({ style, choice, index, badge, faceless }: { style: ConcreteAnswerStyle; choice: Choice; index: number; badge?: Badge; faceless?: boolean }) {  const glyph = answerGlyph(style, index);
  return <>
    {style === 'wanted' && <span className="answer-tag" aria-hidden="true">{tr('Gezocht', 'Wanted', 'Se busca')}</span>}
    {glyph && <span className="answer-glyph" aria-hidden="true">{glyph}</span>}
    {!faceless && <AvatarIcon avatar={choice.avatar} seed={choice.id} />}
    <span className="answer-name">{choice.name}</span>
    {badge && <span className="answer-picked"><span aria-hidden="true">{badge.kind === 'wrong' ? '✗ ' : badge.kind === 'pending' ? '… ' : '✓ '}</span>{badgeText(badge)}</span>}
  </>;
}

// Long texts do not fit in a circle, so bubbles fall back to pills.
const fitStyle = (style: ConcreteAnswerStyle, answers: Choice[]): ConcreteAnswerStyle =>
  style === 'bubbles' && answers.some(answer => answer.name.length > 18) ? 'classic' : style;

// After voting the list stays on screen with the pick marked. While voting is open (changeable) another tile replaces it.
// A tapped tile shows "sending" at once; at a trivia reveal the correct tile and a wrong pick are marked in words and icon, not only colour.
export function AnswerChoices({ style, answers, busy, chosenId, correctIds, changeable, onPick }: {
  style: ConcreteAnswerStyle; answers: Choice[]; busy: boolean; chosenId?: string | null; correctIds?: string[]; changeable?: boolean;
  onPick: (id: string) => Promise<unknown> | void;
}) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const voted = Boolean(chosenId);
  const shown = pendingId ?? chosenId;
  const pick = (id: string) => {
    if (pendingId || id === chosenId) return;
    setPendingId(id);
    void Promise.resolve(onPick(id)).finally(() => setPendingId(null));
  };
  style = fitStyle(style, answers);
  return <div className={`answer-grid answer-${style}`} aria-busy={pendingId ? true : undefined}>
    {answers.map((answer, index) => {
      const picked = answer.id === shown;
      const correct = correctIds?.includes(answer.id) ?? false;
      const kind: Badge['kind'] | undefined = correctIds && voted ? (correct ? 'correct' : picked ? 'wrong' : undefined)
        : picked ? (answer.id === pendingId ? 'pending' : 'picked') : undefined;
      return <button key={answer.id} className={`answer${kind === 'correct' || kind === 'wrong' ? ` is-${kind}` : ''}`} style={{ '--i': index } as CSSProperties}
        aria-pressed={shown ? picked : undefined} disabled={busy || (voted && !changeable) || Boolean(pendingId)}
        onClick={() => pick(answer.id)}><Content style={style} choice={answer} index={index} badge={kind && { kind, picked }} /></button>;
    })}
  </div>;
}

// Read-only version for the TV and for previews: the same look without something to tap.
export function AnswerDisplay({ style, answers, people }: { style: ConcreteAnswerStyle; answers: Choice[]; people?: Player[] }) {
  style = fitStyle(style, answers);
  return <ul className={`answer-grid answer-static answer-${style}`} aria-label={tr('Antwoorden', 'Answers', 'Respuestas')}>
    {answers.map((answer, index) => <li key={answer.id} className="answer" style={{ '--i': index } as CSSProperties}>
      <Content style={style} choice={answer} index={index} faceless={people !== undefined && !people.some(person => person.name === answer.name)} /></li>)}
  </ul>;
}
