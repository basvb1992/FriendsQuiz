import { useId, useMemo, useState } from 'react';
import type { Quiz, QuizQuestion } from './api';
import { tr } from './language';
import { sampleAnswers } from './presentation';
import { PreviewSurface } from './PreviewSurface';
import { concreteAnswerStyles, concreteRevealStyles, effectiveStyle, previewPlan, type PreviewStep } from './previewState';
import { prefersReducedMotion } from './RevealStage';
import './preview.css';

const sampleQuestion = (): QuizQuestion => ({ text: tr('Welke snack wint vanavond?', 'Which snack wins tonight?', '¿Qué aperitivo gana esta noche?'),
  seconds: 20, doublePoints: false, unanimityBonus: false, answers: sampleAnswers.map(answer => answer.name), excludedNames: [], mode: 'majority' });

// A one-question quiz that follows the builder's current theme and styles. With a question, that question's own settings are shown.
export default function StylePreview({ quiz, question }: { quiz: Quiz; question?: QuizQuestion }) {
  const id = useId();
  const [view, setView] = useState<'question' | 'reveal'>('question');
  const [plays, setPlays] = useState(0);
  const answerKey = `${question?.answerStyle ?? ''}|${quiz.answerStyle ?? ''}`;
  const revealKey = `${question?.revealStyle ?? ''}|${quiz.revealStyle ?? ''}`;
  const [seen, setSeen] = useState({ answerKey, revealKey });
  if (seen.answerKey !== answerKey || seen.revealKey !== revealKey) {
    setView(seen.revealKey !== revealKey ? 'reveal' : 'question');
    setSeen({ answerKey, revealKey });
  }
  const surprising = (question?.answerStyle ?? quiz.answerStyle) === 'surprise' || (question?.revealStyle ?? quiz.revealStyle) === 'surprise';
  const reduced = prefersReducedMotion();

  const plan = useMemo(() => {
    const base = question ? { ...question, media: null } : sampleQuestion();
    const concrete: QuizQuestion = { ...base,
      answerStyle: effectiveStyle(base.answerStyle, quiz.answerStyle, concreteAnswerStyles, plays),
      revealStyle: effectiveStyle(base.revealStyle, quiz.revealStyle, concreteRevealStyles, plays) };
    return previewPlan({ ...quiz, teams: [], bonusFinale: null, lobbyMusic: null, doubleFinale: false,
      rounds: [{ name: tr('Ronde 1', 'Round 1', 'Ronda 1'), description: '', multiplier: 1, questions: [concrete] }] }, []);
  }, [quiz, question, plays]);

  const step: PreviewStep = { kind: view === 'question' ? 'answering' : 'reveal', round: 0, question: 0, number: 0 };
  const choose = (next: 'question' | 'reveal') => <button type="button" className="button" aria-pressed={view === next} onClick={() => setView(next)}>
    {next === 'question' ? tr('Toon vraag', 'Show question', 'Mostrar pregunta') : tr('Toon uitslag', 'Show result', 'Mostrar resultado')}</button>;

  return <section className="style-live" aria-labelledby={id}>
    <h3 id={id}>{tr('Live stijlvoorbeeld', 'Live style preview', 'Vista previa del estilo')} <span className="preview-badge">{tr('Voorbeeld', 'Preview', 'Vista previa')}</span></h3>
    <div className="style-live-bar">
      {choose('question')}
      {choose('reveal')}
      <button type="button" className="button" onClick={() => { setView('reveal'); setPlays(count => count + 1); }}>
        {plays === 0 ? tr('Speel onthulling af', 'Play the reveal', 'Reproducir revelación') : tr('Opnieuw afspelen', 'Replay', 'Repetir')}</button>
    </div>
    <PreviewSurface plan={plan} step={step} progress={.75} replay={plays} layout="both" compact
      label={tr('Wat de tv en een telefoon tonen met deze stijl', 'What the TV and a phone show with this style', 'Lo que muestran la TV y un teléfono con este estilo')} />
    <p className="muted style-live-note">{tr('Met nepspelers; niets wordt opgeslagen. Het voorbeeld volgt je thema, antwoordweergave en onthulanimatie.',
      'With fake players; nothing is saved. The preview follows your theme, answer display and reveal animation.',
      'Con participantes ficticios; no se guarda nada. La vista previa sigue tu tema, presentación de respuestas y animación de revelación.')}</p>
    {surprising && <p className="muted style-live-note">{tr('Verrassing kiest per vraag een andere stijl; elke herhaling toont de volgende.',
      'Surprise picks a different style per question; each replay shows the next one.', 'Sorpresa elige un estilo distinto por pregunta; cada repetición muestra el siguiente.')}</p>}
    {reduced && <p className="muted style-live-note">{tr('Je apparaat staat op minder beweging, dus onthullingen worden direct getoond.',
      'Your device is set to reduced motion, so reveals are shown instantly.', 'Tu dispositivo tiene activado el movimiento reducido, por lo que los resultados aparecen al instante.')}</p>}
  </section>;
}
