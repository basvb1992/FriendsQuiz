import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { MiniGameDefinition, Quiz } from './api';
import { tr } from './language';
import { PreviewSurface } from './PreviewSurface';
import { previewPlan, stepLabel } from './previewState';
import { prefersReducedMotion } from './RevealStage';
import './preview.css';

const answerMilliseconds = 6000;
const tick = 200;

function dwell(kind: string) {
  return kind === 'answering' || kind === 'collecting' ? answerMilliseconds + 2500 : kind === 'reveal' ? 9000 : kind === 'recap' ? 5000 : 4000;
}

const short = (text: string) => text.length > 48 ? `${text.slice(0, 47)}…` : text;

export default function QuizPreview({ quiz, miniGames, start, onClose }: {
  quiz: Quiz; miniGames: MiniGameDefinition[]; start: { round: number; question: number } | null; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const plan = useMemo(() => previewPlan(quiz, miniGames), [quiz, miniGames]);
  const { steps, questions } = plan;
  const first = useMemo(() => {
    const target = start ? questions.find(item => item.round === start.round && item.index === start.question) : null;
    const found = target ? steps.findIndex(step => step.number === target.number && step.kind !== 'round') : -1;
    return Math.max(0, found);
  }, [start, questions, steps]);
  const [index, setIndex] = useState(first);
  const [clock, setClock] = useState({ index: first, elapsed: 0 });
  const [replay, setReplay] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduced = prefersReducedMotion();
  const step = steps[index];
  const elapsed = clock.index === index ? clock.elapsed : 0;
  const timed = step.kind === 'answering' || step.kind === 'collecting';
  const running = playing || (timed && !reduced && elapsed < answerMilliseconds);
  const progress = timed ? (reduced ? 1 : Math.min(1, elapsed / answerMilliseconds)) : 1;
  const last = steps.length - 1;
  const finaleAt = steps.findIndex(item => item.kind === 'finale');
  const questionStart = useMemo(() => questions.map(item => steps.findIndex(candidate => candidate.number === item.number)), [questions, steps]);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (element && !element.open) element.showModal();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setClock(current => ({ index: current.index, elapsed: current.elapsed + tick })), tick);
    return () => window.clearInterval(timer);
  }, [running]);

  const go = (target: number) => {
    const next = Math.min(last, Math.max(0, target));
    setIndex(next);
    setClock({ index: next, elapsed: 0 });
  };

  useEffect(() => {
    if (!playing || elapsed < dwell(step.kind)) return;
    if (index < last) go(index + 1);
    else setPlaying(false);
  }, [playing, elapsed, step.kind, index, last]);

  const inQuestions = step.kind !== 'lobby' && step.kind !== 'finale' && step.kind !== 'bonus' && step.kind !== 'recap';
  const nextQuestion = inQuestions || step.kind === 'lobby' ? (questionStart[step.number + 1] ?? finaleAt) : -1;
  const previousQuestion = !inQuestions && step.kind !== 'lobby' ? questionStart[questions.length - 1]
    : index > (questionStart[step.number] ?? 0) ? questionStart[step.number] : step.number > 0 ? questionStart[step.number - 1] : 0;
  const selected = step.kind === 'lobby' ? 0 : inQuestions ? questionStart[step.number] : finaleAt;

  function keys(event: ReactKeyboardEvent) {
    if (event.target instanceof HTMLSelectElement || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1); }
  }

  const rounds = quiz.rounds.map((round, number) => ({ number, name: round.name.trim() || `${tr('Ronde', 'Round', 'Ronda')} ${number + 1}`,
    items: questions.filter(item => item.round === number) })).filter(round => round.items.length > 0);

  return <dialog ref={dialog} className="quiz-preview" aria-labelledby="quiz-preview-title" onClose={onClose} onKeyDown={keys}>
    <div className="preview-shell">
      <header className="preview-head">
        <div className="preview-title">
          <span className="preview-badge">{tr('Voorbeeld', 'Preview', 'Vista previa')}</span>
          <h2 id="quiz-preview-title">{tr('Proefrun van je quiz', 'Dry run of your quiz', 'Ensayo de tu concurso')}</h2>
        </div>
        <button type="button" className="icon-button" onClick={() => dialog.current?.close()} aria-label={tr('Voorbeeld sluiten', 'Close preview', 'Cerrar vista previa')}>✕</button>
      </header>
      <p className="preview-note">{tr('Met nepspelers. Er is geen kamer; niets wordt opgeslagen of verstuurd.',
        'With fake players. There is no room; nothing is saved or sent.', 'Con participantes ficticios. No hay sala; no se guarda ni se envía nada.')}</p>
      {questions.length === 0
        ? <p className="notice" role="status">{tr('Voeg eerst een vraag toe om een voorbeeld te zien.', 'Add a question first to see a preview.', 'Añade primero una pregunta para ver una vista previa.')}</p>
        : <>
          <PreviewSurface plan={plan} step={step} progress={progress} replay={replay}
            label={tr('Wat de tv en een telefoon tonen', 'What the TV and a phone show', 'Lo que muestran la TV y un teléfono')} />
          <div className="preview-controls">
            <p className="preview-step" role="status" aria-live={playing ? 'off' : 'polite'}>
              <strong>{tr('Stap', 'Step', 'Paso')} {index + 1} {tr('van', 'of', 'de')} {steps.length}</strong> · {stepLabel(plan, step)}
            </p>
            <div className="preview-row">
              <button type="button" className="button" disabled={index === 0} onClick={() => go(index - 1)} aria-keyshortcuts="ArrowLeft">{tr('Vorige stap', 'Previous step', 'Paso anterior')}</button>
              <button type="button" className="button primary" disabled={index === last} onClick={() => go(index + 1)} aria-keyshortcuts="ArrowRight">{tr('Volgende stap', 'Next step', 'Siguiente paso')}</button>
              <button type="button" className="button" onClick={() => setPlaying(value => !value)}>
                {playing ? tr('Pauzeer', 'Pause', 'Pausar') : tr('Afspelen', 'Play', 'Reproducir')}</button>
            </div>
            <div className="preview-row">
              <button type="button" className="button" disabled={step.kind === 'lobby' && index === 0} onClick={() => go(previousQuestion)}>{tr('Vorige vraag', 'Previous question', 'Pregunta anterior')}</button>
              <button type="button" className="button" disabled={nextQuestion < 0 || nextQuestion <= index} onClick={() => go(nextQuestion)}>{tr('Volgende vraag', 'Next question', 'Siguiente pregunta')}</button>
              <button type="button" className="button" onClick={() => { setClock({ index, elapsed: 0 }); setReplay(value => value + 1); }}>
                {tr('Stap opnieuw', 'Replay step', 'Repetir paso')}</button>
              <button type="button" className="button" onClick={() => { setPlaying(false); go(0); setReplay(value => value + 1); }}>{tr('Opnieuw beginnen', 'Start over', 'Empezar de nuevo')}</button>
            </div>
            <label className="preview-jump">{tr('Ga naar', 'Jump to', 'Ir a')}
              <select value={selected} onChange={event => { setPlaying(false); go(Number(event.target.value)); }}>
                <option value={0}>{tr('Lobby', 'Lobby', 'Sala de espera')}</option>
                {rounds.map(round => <optgroup key={round.number} label={round.name}>
                  {round.items.map(item => <option key={item.number} value={questionStart[item.number]}>{round.number + 1}.{item.index + 1} {short(item.text)}</option>)}
                </optgroup>)}
                {finaleAt >= 0 && <option value={finaleAt}>{tr('Finale en hoogtepunten', 'Finale and highlights', 'Final y momentos destacados')}</option>}
              </select>
            </label>
            <p className="preview-hint muted">{tr('Tip: bladeren kan ook met de pijltjestoetsen. Tik of klik in de telefoon om zelf te antwoorden.',
              'Tip: you can also browse with the arrow keys. Tap or click inside the phone to answer yourself.',
              'Consejo: también puedes navegar con las flechas. Toca o haz clic en el teléfono para responder tú.')}</p>
          </div>
        </>}
    </div>
  </dialog>;
}
