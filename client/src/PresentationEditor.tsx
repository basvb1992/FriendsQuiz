import { useState } from 'react';
import type { AnswerStyle, ConcreteAnswerStyle, Quiz, QuizQuestion, RevealStyle } from './api';
import { AnswerDisplay } from './AnswerChoices';
import { tr } from './language';
import { answerStyleOptions, revealStyleOptions, sampleAnswers, sampleEntries } from './presentation';
import { prefersReducedMotion, RevealStage, type StagedStyle } from './RevealStage';

const stagedStyles: StagedStyle[] = ['drumroll', 'race', 'podium', 'flip', 'slots'];

function Preview({ answerStyle, revealStyle }: { answerStyle: AnswerStyle; revealStyle: RevealStyle }) {
  const [plays, setPlays] = useState(0);
  const staged: StagedStyle | null = revealStyle === 'bars' ? null
    : revealStyle === 'surprise' ? stagedStyles[plays % stagedStyles.length] : revealStyle;
  const answers: ConcreteAnswerStyle = answerStyle === 'surprise' ? 'gameshow' : answerStyle;
  const reduced = prefersReducedMotion();
  return <div className="mt-3">
    <AnswerDisplay style={answers} answers={sampleAnswers} />
    {staged && !reduced && <div className="mt-3">
      <button type="button" className="button" onClick={() => setPlays(current => current + 1)}>
        {plays === 0 ? tr('Speel onthulling af', 'Play the reveal') : tr('Opnieuw afspelen', 'Replay')}</button>
      {plays > 0 && <RevealStage key={plays} style={staged} entries={sampleEntries} trivia={false} onDone={() => undefined} />}
    </div>}
    {staged && reduced && <p className="muted mt-2">{tr('Je apparaat staat op minder beweging, dus onthullingen worden direct getoond.',
      'Your device is set to reduced motion, so reveals are shown instantly.')}</p>}
  </div>;
}

export function QuizPresentation({ quiz, setQuiz }: { quiz: Quiz; setQuiz: (quiz: Quiz) => void }) {
  const answerStyle = quiz.answerStyle ?? 'classic';
  const revealStyle = quiz.revealStyle ?? 'bars';
  const answerHint = answerStyleOptions.find(option => option.id === answerStyle)?.hint;
  const revealHint = revealStyleOptions.find(option => option.id === revealStyle)?.hint;
  return <fieldset className="editor-block">
    <legend>{tr('Weergave en onthulling', 'Display and reveal')}</legend>
    <div className="editor-grid">
      <label>{tr('Antwoordweergave', 'Answer display')}
        <select value={answerStyle} onChange={event => setQuiz({ ...quiz, answerStyle: event.target.value as AnswerStyle })}>
          {answerStyleOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <small className="muted">{answerHint}</small>
      </label>
      <label>{tr('Onthulanimatie', 'Reveal animation')}
        <select value={revealStyle} onChange={event => setQuiz({ ...quiz, revealStyle: event.target.value as RevealStyle })}>
          {revealStyleOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <small className="muted">{revealHint}</small>
      </label>
    </div>
    <Preview answerStyle={answerStyle} revealStyle={revealStyle} />
    <p className="muted block-hint">{tr('Je kunt dit per vraag aanpassen. Minigames hebben hun eigen weergave.',
      'You can change this per question. Mini-games have their own look.')}</p>
  </fieldset>;
}

export function QuestionPresentation({ question, change }: { question: QuizQuestion; change: (question: QuizQuestion) => void }) {
  return <details className="editor-more" open={Boolean(question.answerStyle || question.revealStyle) || undefined}>
    <summary>{tr('Weergave en onthulling van deze vraag', 'Display and reveal for this question')}</summary>
    <div className="editor-grid more-body">
      <label>{tr('Antwoordweergave', 'Answer display')}
        <select value={question.answerStyle ?? ''} onChange={event => change({ ...question, answerStyle: (event.target.value || null) as AnswerStyle | null })}>
          <option value="">{tr('Quizstandaard', 'Quiz default')}</option>
          {answerStyleOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      <label>{tr('Onthulanimatie', 'Reveal animation')}
        <select value={question.revealStyle ?? ''} onChange={event => change({ ...question, revealStyle: (event.target.value || null) as RevealStyle | null })}>
          <option value="">{tr('Quizstandaard', 'Quiz default')}</option>
          {revealStyleOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
    </div>
  </details>;
}
