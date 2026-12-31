import type { CSSProperties } from 'react';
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
  const photo = /^data:image\/(jpeg|webp);base64,/.test(avatar);
  return <span className="avatar" aria-hidden="true">{photo
    ? <img src={avatar} alt="" width={size} height={size} className="avatar-photo" />
    : <Mate id={avatar} fill={fillFor(seed ?? avatar)} size={size} />}</span>;
}

type Choice = Pick<Player, 'id' | 'name' | 'avatar'>;

function Content({ style, choice, index, picked, faceless }: { style: ConcreteAnswerStyle; choice: Choice; index: number; picked?: boolean; faceless?: boolean }) {
  const glyph = answerGlyph(style, index);
  return <>
    {style === 'wanted' && <span className="answer-tag" aria-hidden="true">{tr('Gezocht', 'Wanted', 'Se busca')}</span>}
    {glyph && <span className="answer-glyph" aria-hidden="true">{glyph}</span>}
    {!faceless && <AvatarIcon avatar={choice.avatar} seed={choice.id} />}
    <span className="answer-name">{choice.name}</span>
    {picked && <span className="answer-picked"><span aria-hidden="true">✓ </span>{tr('Jouw keuze', 'Your pick', 'Tu elección')}</span>}
  </>;
}

// After voting the list stays on screen: the pick is marked and the other options are disabled.
export function AnswerChoices({ style, answers, busy, chosenId, onPick }: {
  style: ConcreteAnswerStyle; answers: Choice[]; busy: boolean; chosenId?: string | null; onPick: (id: string) => void;
}) {
  const voted = Boolean(chosenId);
  return <div className={`answer-grid answer-${style}`}>
    {answers.map((answer, index) => <button key={answer.id} className="answer" style={{ '--i': index } as CSSProperties}
      aria-pressed={voted ? answer.id === chosenId : undefined} disabled={busy || voted}
      onClick={() => onPick(answer.id)}><Content style={style} choice={answer} index={index} picked={voted && answer.id === chosenId} /></button>)}
  </div>;
}

// Read-only version for the TV and for previews: the same look without something to tap.
export function AnswerDisplay({ style, answers, people }: { style: ConcreteAnswerStyle; answers: Choice[]; people?: Player[] }) {
  return <ul className={`answer-grid answer-static answer-${style}`} aria-label={tr('Antwoorden', 'Answers', 'Respuestas')}>
    {answers.map((answer, index) => <li key={answer.id} className="answer" style={{ '--i': index } as CSSProperties}>
      <Content style={style} choice={answer} index={index} faceless={people !== undefined && !people.some(person => person.name === answer.name)} /></li>)}
  </ul>;
}
