import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { AnswerStyle, ConcreteAnswerStyle, ConcreteRevealStyle, Quiz, QuizQuestion, RevealStyle, Theme } from './api';
import { AnswerDisplay } from './AnswerChoices';
import { tr } from './language';
import { answerStyleOptions, revealStyleOptions, sampleAnswers } from './presentation';
import { useSite } from './siteSettings';

const StylePreview = lazy(() => import('./StylePreview'));

// The preview frames load the whole app, so they only start once the preview is scrolled near the screen (and never while a closed section hides it).
function LiveStyle({ quiz, question }: { quiz: Quiz; question?: QuizQuestion }) {
  const slot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = slot.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: '240px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div className="style-live-slot" ref={slot}>{near && <Suspense fallback={null}><StylePreview quiz={quiz} question={question} /></Suspense>}</div>;
}

type StylePreset = { id: string; label: string; description: string; theme: Theme; answerStyle: ConcreteAnswerStyle; revealStyle: ConcreteRevealStyle };

const stylePresets: StylePreset[] = [
  { id: 'late-night', label: tr('Late night', 'Late night', 'Noche tardía'), description: tr('Neon, arcade-antwoorden en een fruitkastfinale.', 'Neon, arcade answers and a slot-machine reveal.', "Neón, respuestas arcade y resultados de tragaperras."),
    theme: 'neon', answerStyle: 'arcade', revealStyle: 'slots' },
  { id: 'huisfeest', label: tr('Huisfeest', 'House party', "Fiesta en casa"), description: tr('Feestkleuren, speelse bellen en een drumroll.', 'Party colours, playful bubbles and a drumroll.', "Colores festivos, burbujas y redoble de tambor."),
    theme: 'party', answerStyle: 'bubbles', revealStyle: 'drumroll' },
  { id: 'retro-tv', label: tr('Retro TV', 'Retro TV', 'TV retro'), description: tr('Klassieke studiokleuren, antwoordtegels en een podium.', 'Classic studio colours, answer tiles and a podium.', "Colores clásicos de estudio, casillas de respuestas y podio."),
    theme: 'classic', answerStyle: 'gameshow', revealStyle: 'podium' },
];

function DevicePreview({ preset, device }: { preset: StylePreset; device: 'phone' | 'tv' }) {
  return <div className={`preset-device appearance-preview${device === 'tv' ? ' screen' : ''}`} data-device={device} data-theme={preset.theme}>
    <span className="preset-device-label">{device === 'phone' ? tr('TELEFOON', 'PHONE', "TELÉFONO") : 'TV · 16:9'}</span>
    <p className="preset-device-question">{tr('Welke snack wint vanavond?', 'Which snack wins tonight?', "¿Qué aperitivo gana esta noche?")}</p>
    <AnswerDisplay style={preset.answerStyle} answers={sampleAnswers} />
  </div>;
}

function PresetPreview({ preset }: { preset: StylePreset }) {
  return <section className="preset-preview" aria-label={tr('Voorbeeld op telefoon en tv', 'Phone and TV preview', "Vista previa de teléfono y TV")}>
    <div className="preset-preview-heading">
      <div><h3>{tr('Zo ziet het eruit', 'Preview', "Vista previa")}: {preset.label}</h3><p className="muted">{preset.description}</p></div>
    </div>
    <div className="preset-preview-pair">
      <DevicePreview preset={preset} device="phone" />
      <DevicePreview preset={preset} device="tv" />
    </div>
  </section>;
}

export function QuizPresentation({ quiz, setQuiz }: { quiz: Quiz; setQuiz: (quiz: Quiz) => void }) {
  const site = useSite();
  const matchingPreset = stylePresets.find(preset =>
    preset.theme === quiz.theme && preset.answerStyle === quiz.answerStyle && preset.revealStyle === quiz.revealStyle);
  const [selectedPreset, setSelectedPreset] = useState(() => matchingPreset ?? stylePresets[1]);
  const answerStyle = quiz.answerStyle ?? 'classic';
  const revealStyle = quiz.revealStyle ?? 'bars';
  // A style the administrator switched off is no longer offered, unless this quiz already uses it.
  const answerOptions = answerStyleOptions.filter(option => !site?.answerStylesOff.includes(option.id) || option.id === answerStyle);
  const revealOptions = revealStyleOptions.filter(option => !site?.revealStylesOff.includes(option.id) || option.id === revealStyle);
  const presets = stylePresets.filter(preset => !site?.answerStylesOff.includes(preset.answerStyle) && !site?.revealStylesOff.includes(preset.revealStyle));
  const answerHint = answerStyleOptions.find(option => option.id === answerStyle)?.hint;
  const revealHint = revealStyleOptions.find(option => option.id === revealStyle)?.hint;
  return <fieldset className="editor-block">
    <legend>{tr('Weergave en onthulling', 'Display and reveal', "Presentación y revelación")}</legend>
    <div className="editor-grid">
      <label>{tr('Antwoordweergave', 'Answer display', "Presentación de respuestas")}
        <select value={answerStyle} onChange={event => setQuiz({ ...quiz, answerStyle: event.target.value as AnswerStyle })}>
          {answerOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <small className="muted">{answerHint}</small>
      </label>
      <label>{tr('Onthulanimatie', 'Reveal animation', "Animación de revelación")}
        <select value={revealStyle} onChange={event => setQuiz({ ...quiz, revealStyle: event.target.value as RevealStyle })}>
          {revealOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <small className="muted">{revealHint}</small>
      </label>
    </div>
    {presets.length > 0 && <div className="style-presets">
      <h3>{tr('Kies een stijlvoorinstelling', 'Choose a style preset', "Elige un estilo predefinido")}</h3>
      <div className="style-preset-options" role="group" aria-label={tr('Stijlvoorinstellingen', 'Style presets', "Estilos predefinidos")}>
        {presets.map(preset => <button key={preset.id} type="button" className="style-preset-option"
          aria-pressed={selectedPreset.id === preset.id} onClick={() => setSelectedPreset(preset)}>
          <strong>{preset.label}</strong><span>{preset.description}</span>
        </button>)}
      </div>
      <PresetPreview preset={presets.find(preset => preset.id === selectedPreset.id) ?? presets[0]} />
      <button type="button" className="button primary" onClick={() => {
        const chosen = presets.find(preset => preset.id === selectedPreset.id) ?? presets[0];
        setQuiz({ ...quiz, theme: chosen.theme, answerStyle: chosen.answerStyle, revealStyle: chosen.revealStyle });
      }}>{tr('Pas stijl toe op deze quiz', 'Apply preset to this quiz', "Aplicar estilo a este concurso")}</button>
      <p className="muted preset-note">{tr('Alleen de quizstandaard verandert; afwijkende instellingen per vraag blijven staan. Hoog contrast en je beheerdershuisstijl blijven beschikbaar.',
        'Only the quiz defaults change; per-question overrides stay in place. High contrast and your administrator appearance remain available.', "Solo cambian los ajustes predeterminados del concurso; los de cada pregunta se mantienen. El alto contraste y la apariencia del administrador siguen disponibles.")}</p>
    </div>}
    <LiveStyle quiz={quiz} />
    <p className="muted block-hint">{tr('Je kunt dit per vraag aanpassen. Minigames hebben hun eigen weergave.',
      'You can change this per question. Mini-games have their own look.', "Puedes cambiarlo por pregunta. Los minijuegos tienen su propio aspecto.")}</p>
  </fieldset>;
}

export function QuestionPresentation({ question, change, answerDisplay = true, quiz }: {
  question: QuizQuestion; change: (question: QuizQuestion) => void; answerDisplay?: boolean; quiz?: Quiz;
}) {
  const site = useSite();
  const answerOptions = answerStyleOptions.filter(option => !site?.answerStylesOff.includes(option.id) || option.id === question.answerStyle);
  const revealOptions = revealStyleOptions.filter(option => !site?.revealStylesOff.includes(option.id) || option.id === question.revealStyle);
  return <details className="editor-more" open={Boolean(question.answerStyle || question.revealStyle) || undefined}>
    <summary>{answerDisplay ? tr('Weergave en onthulling van deze vraag', 'Display and reveal for this question', "Presentación y revelación de esta pregunta")
      : tr('Onthulling van deze vraag', 'Reveal for this question', "Revelación de esta pregunta")}</summary>
    <div className="editor-grid more-body">
      {answerDisplay && <label>{tr('Antwoordweergave', 'Answer display', "Presentación de respuestas")}
        <select value={question.answerStyle ?? ''} onChange={event => change({ ...question, answerStyle: (event.target.value || null) as AnswerStyle | null })}>
          <option value="">{tr('Quizstandaard', 'Quiz default', "Predeterminado del concurso")}</option>
          {answerOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>}
      <label>{tr('Onthulanimatie', 'Reveal animation', "Animación de revelación")}
        <select value={question.revealStyle ?? ''} onChange={event => change({ ...question, revealStyle: (event.target.value || null) as RevealStyle | null })}>
          <option value="">{tr('Quizstandaard', 'Quiz default', "Predeterminado del concurso")}</option>
          {revealOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
    </div>
    {quiz && <QuestionLive quiz={quiz} question={question} />}
  </details>;
}

function QuestionLive({ quiz, question }: { quiz: Quiz; question: QuizQuestion }) {
  const [open, setOpen] = useState(false);
  return <div className="more-body">
    <button type="button" className="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? tr('Verberg live voorbeeld', 'Hide live preview', 'Ocultar vista previa en vivo') : tr('Toon live voorbeeld', 'Show live preview', 'Mostrar vista previa en vivo')}</button>
    {open && <LiveStyle quiz={quiz} question={question} />}
  </div>;
}
