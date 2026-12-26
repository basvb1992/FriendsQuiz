import type { CSSProperties } from 'react';
import type { ConcreteAnswerStyle, Player } from './api';
import { avatars, tr } from './language';
import { answerGlyph } from './presentation';

export function AvatarIcon({ avatar }: { avatar: string }) {
  return <span aria-hidden="true">{avatar.startsWith('data:image/jpeg;base64,')
    ? <img src={avatar} alt="" width={32} height={32} style={{ display: 'inline-block', borderRadius: '50%', marginRight: 8 }} />
    : avatars[avatar]}</span>;
}

type Choice = Pick<Player, 'id' | 'name' | 'avatar'>;

function Content({ style, choice, index }: { style: ConcreteAnswerStyle; choice: Choice; index: number }) {
  const glyph = answerGlyph(style, index);
  return <>
    {style === 'wanted' && <span className="answer-tag" aria-hidden="true">{tr('Gezocht', 'Wanted')}</span>}
    {glyph && <span className="answer-glyph" aria-hidden="true">{glyph}</span>}
    <AvatarIcon avatar={choice.avatar} />{choice.name}
  </>;
}

export function AnswerChoices({ style, answers, busy, onPick }: {
  style: ConcreteAnswerStyle; answers: Choice[]; busy: boolean; onPick: (id: string) => void;
}) {
  return <div className={`answer-grid answer-${style}`}>
    {answers.map((answer, index) => <button key={answer.id} className="answer" style={{ '--i': index } as CSSProperties}
      disabled={busy} onClick={() => onPick(answer.id)}><Content style={style} choice={answer} index={index} /></button>)}
  </div>;
}

// Read-only version for the TV and for previews: the same look without something to tap.
export function AnswerDisplay({ style, answers }: { style: ConcreteAnswerStyle; answers: Choice[] }) {
  return <ul className={`answer-grid answer-static answer-${style}`} aria-label={tr('Antwoorden', 'Answers')}>
    {answers.map((answer, index) => <li key={answer.id} className="answer" style={{ '--i': index } as CSSProperties}>
      <Content style={style} choice={answer} index={index} /></li>)}
  </ul>;
}
