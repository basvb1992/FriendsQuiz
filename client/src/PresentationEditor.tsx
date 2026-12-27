import { useState } from 'react';
import type { AnswerStyle, ConcreteAnswerStyle, ConcreteRevealStyle, Quiz, QuizQuestion, RevealStyle, Theme } from './api';
import { AnswerDisplay } from './AnswerChoices';
import { tr } from './language';
import { answerStyleOptions, revealStyleOptions, sampleAnswers, sampleEntries } from './presentation';
import { prefersReducedMotion, RevealStage, type StagedStyle } from './RevealStage';

const stagedStyles: StagedStyle[] = ['drumroll', 'race', 'podium', 'flip', 'slots'];

type StylePreset = { id: string; label: string; description: string; theme: Theme; answerStyle: ConcreteAnswerStyle; revealStyle: ConcreteRevealStyle };

const stylePresets: StylePreset[] = [
  { id: 'late-night', label: 'Late night', description: tr('Neon, arcade-antwoorden en een fruitkastfinale.', 'Neon, arcade answers and a slot-machine reveal.'),
    theme: 'neon', answerStyle: 'arcade', revealStyle: 'slots' },
  { id: 'huisfeest', label: tr('Huisfeest', 'House party'), description: tr('Feestkleuren, speelse bellen en een drumroll.', 'Party colours, playful bubbles and a drumroll.'),
    theme: 'party', answerStyle: 'bubbles', revealStyle: 'drumroll' },
  { id: 'retro-tv', label: 'Retro TV', description: tr('Klassieke studiokleuren, antwoordtegels en een podium.', 'Classic studio colours, answer tiles and a podium.'),
    theme: 'classic', answerStyle: 'gameshow', revealStyle: 'podium' },
];

function DevicePreview({ preset, device }: { preset: StylePreset; device: 'phone' | 'tv' }) {
  return <div className={`preset-device appearance-preview${device === 'tv' ? ' screen' : ''}`} data-device={device} data-theme={preset.theme}>
    <span className="preset-device-label">{device === 'phone' ? tr('TELEFOON', 'PHONE') : 'TV · 16:9'}</span>
    <p className="preset-device-question">{tr('Welke snack wint vanavond?', 'Which snack wins tonight?')}</p>
    <AnswerDisplay style={preset.answerStyle} answers={sampleAnswers} />
  </div>;
}

function PresetPreview({ preset }: { preset: StylePreset }) {
  return <section className="preset-preview" aria-label={tr('Voorbeeld op telefoon en tv', 'Phone and TV preview')}>
    <div className="preset-preview-heading">
      <div><h3>{tr('Zo ziet het eruit', 'Preview')}: {preset.label}</h3><p className="muted">{preset.description}</p></div>
    </div>
    <div className="preset-preview-pair">
      <DevicePreview preset={preset} device="phone" />
      <DevicePreview preset={preset} device="tv" />
    </div>
  </section>;
}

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
  const matchingPreset = stylePresets.find(preset =>
    preset.theme === quiz.theme && preset.answerStyle === quiz.answerStyle && preset.revealStyle === quiz.revealStyle);
  const [selectedPreset, setSelectedPreset] = useState(() => matchingPreset ?? stylePresets[1]);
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
    <div className="style-presets">
      <h3>{tr('Kies een stijlvoorinstelling', 'Choose a style preset')}</h3>
      <div className="style-preset-options" role="group" aria-label={tr('Stijlvoorinstellingen', 'Style presets')}>
        {stylePresets.map(preset => <button key={preset.id} type="button" className="style-preset-option"
          aria-pressed={selectedPreset.id === preset.id} onClick={() => setSelectedPreset(preset)}>
          <strong>{preset.label}</strong><span>{preset.description}</span>
        </button>)}
      </div>
      <PresetPreview preset={selectedPreset} />
      <button type="button" className="button primary" onClick={() => setQuiz({
        ...quiz, theme: selectedPreset.theme, answerStyle: selectedPreset.answerStyle, revealStyle: selectedPreset.revealStyle,
      })}>{tr('Pas stijl toe op deze quiz', 'Apply preset to this quiz')}</button>
      <p className="muted preset-note">{tr('Alleen de quizstandaard verandert; afwijkende instellingen per vraag blijven staan. Hoog contrast en je beheerdershuisstijl blijven beschikbaar.',
        'Only the quiz defaults change; per-question overrides stay in place. High contrast and your administrator appearance remain available.')}</p>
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
