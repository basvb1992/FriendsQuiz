import { useEffect, useId, useRef, useState } from 'react';
import type { Game } from './api';
import { locale, tr } from './language';
import { guideStepIds, useStartGuideState, type GuideStepId, type TvChoice } from './startGuideState';
import { JoinStep, ReadyStep, RulesStep, SoundStep, TeamsStep, TvStep, stepLabel, stepTitle, type GuideContext } from './StartGuideSteps';
import './startguide.css';

export type Pairing = { pairingCode: string; expiresUtc: string };

// The steps a host sees: the screen, joining, the rules and the final check always, sound and teams only when they matter.
function activeSteps(game: Game, tv: TvChoice | null): GuideStepId[] {
  const hasMedia = (game.hostOutline ?? []).some(question => question.mediaKind);
  const musicOn = (game.lobbyMusic?.mode ?? 'default') !== 'off';
  const wanted = new Set<GuideStepId>(['tv', 'join', 'rules', 'ready']);
  if ((tv !== null && tv !== 'phones') || hasMedia || musicOn) wanted.add('sound');
  if (game.teams.length > 0) wanted.add('teams');
  return guideStepIds.filter(id => wanted.has(id));
}

// A saved step can disappear when the quiz changes (teams removed, music switched off): carry on with the next step that is still active.
function resolveStep(steps: GuideStepId[], step: GuideStepId): GuideStepId {
  if (steps.includes(step)) return step;
  const from = guideStepIds.indexOf(step);
  return steps.find(id => guideStepIds.indexOf(id) > from) ?? steps[steps.length - 1];
}

export function PairingNotice({ code, pairing, onHide }: { code: string; pairing: Pairing; onHide: () => void }) {
  return <div className="notice mt-4" role="status">
    <p>{tr('Open op de tv', 'On the TV, open', "En el televisor, abre")} <a className="underline" href="/tv" target="_blank" rel="noreferrer">{location.origin}/tv</a>.</p>
    <p>{tr('Kamercode', 'Room code', "Código de sala")}: <strong>{code}</strong> · {tr('Eenmalige tv-code', 'One-time TV code', "Código de TV de un solo uso")}: <strong>{pairing.pairingCode}</strong></p>
    <p>{tr('Geldig tot', 'Expires at', "Caduca a las")} {new Date(pairing.expiresUtc).toLocaleTimeString(locale)}.</p>
    <button type="button" className="button mt-2" onClick={onHide}>{tr('Code verbergen', 'Hide code', "Ocultar código")}</button>
  </div>;
}

type FocusTarget = 'guide' | 'reopen' | null;

// Renders the guide while it is open and a slim reopen row once it is skipped or finished. The pairing notice always shows exactly once.
export function StartGuideSlot({ game, code, token, joinUrl, screenHref, pairing, onHidePairing, onCreatePairing, busy }: {
  game: Game; code: string; token: string; joinUrl: string; screenHref: string | null;
  pairing: Pairing | null; onHidePairing: () => void; onCreatePairing: () => Promise<void>; busy: boolean;
}) {
  const [state, update] = useStartGuideState(code);
  const [focusTarget, setFocusTarget] = useState<FocusTarget>(null);
  const steps = activeSteps(game, state.tv);
  const step = resolveStep(steps, state.step);
  const notice = pairing ? <PairingNotice code={code} pairing={pairing} onHide={onHidePairing} /> : null;

  if (!state.open) {
    return <>
      <ReopenRow focusOnMount={focusTarget === 'reopen'} onOpen={() => { setFocusTarget('guide'); update({ open: true }); }} />
      {notice}
    </>;
  }

  const inlineNotice = step === 'tv' && state.tv === 'browser';
  const context: GuideContext = { game, code, token, joinUrl, screenHref, busy, notice: inlineNotice ? notice : null, onCreatePairing };
  return <>
    <StartGuide context={context} steps={steps} step={step} tv={state.tv} focusOnMount={focusTarget === 'guide'}
      onStep={next => update({ step: next })}
      onChoose={choice => update({ tv: choice })}
      onClose={finished => { setFocusTarget('reopen'); update(finished ? { open: false, step: 'tv' } : { open: false }); }} />
    {!inlineNotice && notice}
  </>;
}

function ReopenRow({ focusOnMount, onOpen }: { focusOnMount: boolean; onOpen: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (focusOnMount) button.current?.focus(); }, []);
  return <div className="guide-reopen">
    <p>{tr('Scherm, geluid en spelregels op een rij.', 'Screen, sound and rules in order.', 'Pantalla, sonido y reglas en orden.')}</p>
    <button type="button" className="button" ref={button} onClick={onOpen}>{tr('Open de startgids', 'Open the start-up guide', 'Abrir la guía de inicio')}</button>
  </div>;
}

function StartGuide({ context, steps, step, tv, focusOnMount, onStep, onChoose, onClose }: {
  context: GuideContext; steps: GuideStepId[]; step: GuideStepId; tv: TvChoice | null; focusOnMount: boolean;
  onStep: (step: GuideStepId) => void; onChoose: (choice: TvChoice) => void; onClose: (finished: boolean) => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => { if (focusOnMount) heading.current?.focus(); }, []);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus();
  }, [step]);

  const index = steps.indexOf(step);
  const last = index === steps.length - 1;
  const needsChoice = step === 'tv' && tv === null;
  const stateText = (position: number) => position < index
    ? tr('afgerond', 'done', 'completado')
    : position === index ? tr('huidige stap', 'current step', 'paso actual') : tr('nog te doen', 'still to do', 'pendiente');

  return <section className="panel start-guide" aria-labelledby={`${id}-title`}>
    <header className="guide-head">
      <p className="eyebrow">{tr('Startgids', 'Start-up guide', 'Guía de inicio')}</p>
      <h2 id={`${id}-title`}>{tr('Voordat jullie beginnen', 'Before you begin', 'Antes de empezar')}</h2>
      <p className="muted">{tr('Een paar korte stappen. Sla over wat je niet nodig hebt.', 'A few short steps. Skip what you don’t need.', 'Unos pasos breves. Omite lo que no necesites.')}</p>
    </header>
    <ol className="guide-progress" aria-label={tr('Stappen van de startgids', 'Start-up guide steps', 'Pasos de la guía de inicio')}>
      {steps.map((stepId, position) => <li key={stepId} data-state={position < index ? 'done' : position === index ? 'current' : 'todo'}
        aria-current={position === index ? 'step' : undefined}>
        <span className="guide-marker" aria-hidden="true">{position < index ? '✓' : position + 1}</span>
        <span className="guide-chip-label">{stepLabel(stepId)}<span className="sr-only"> ({stateText(position)})</span></span>
      </li>)}
    </ol>
    <div className="guide-body">
      <h3 ref={heading} tabIndex={-1}>
        <span className="guide-count">{tr(`Stap ${index + 1} van ${steps.length}`, `Step ${index + 1} of ${steps.length}`, `Paso ${index + 1} de ${steps.length}`)}</span>
        {stepTitle(step)}
      </h3>
      {step === 'tv' && <TvStep context={context} tv={tv} onChoose={onChoose} />}
      {step === 'join' && <JoinStep context={context} tv={tv} />}
      {step === 'sound' && <SoundStep context={context} tv={tv} />}
      {step === 'teams' && <TeamsStep context={context} />}
      {step === 'rules' && <RulesStep context={context} />}
      {step === 'ready' && <ReadyStep context={context} tv={tv} />}
    </div>
    <div className="guide-actions">
      {index > 0 && <button type="button" className="button" onClick={() => onStep(steps[index - 1])}>{tr('Vorige stap', 'Previous step', 'Paso anterior')}</button>}
      {last
        ? <button type="button" className="button primary" onClick={() => onClose(true)}>{tr('Klaar, naar de lobby', 'Done, to the lobby', 'Listo, a la sala')}</button>
        : <button type="button" className="button primary" disabled={needsChoice} aria-describedby={needsChoice ? `${id}-hint` : undefined}
          onClick={() => onStep(steps[index + 1])}>{tr('Volgende stap', 'Next step', 'Siguiente paso')}</button>}
      <button type="button" className="guide-skip" onClick={() => onClose(false)}>{tr('Sla de startgids over', 'Skip the guide', 'Omitir la guía')}</button>
      {needsChoice && <p id={`${id}-hint`} className="muted guide-hint">{tr('Kies eerst hoe de tv meedoet.', 'First choose how the TV joins in.', 'Primero elige cómo se suma la tele.')}</p>}
    </div>
  </section>;
}
