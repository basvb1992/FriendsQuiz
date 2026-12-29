import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { tr } from './language';
import { frameTag, previewGame, remainingSeconds, type FrameEvent, type FrameState, type PreviewChoice, type PreviewPlan, type PreviewStep, type PreviewView } from './previewState';
import './preview.css';

const sizes: Record<PreviewView, { width: number; height: number }> = { tv: { width: 1280, height: 720 }, phone: { width: 390, height: 780 } };

function Viewport({ view, state, title, onEvent }: {
  view: PreviewView; state: FrameState; title: string; onEvent: (view: PreviewView, event: FrameEvent) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef(state);
  const [scale, setScale] = useState(.5);
  const size = sizes[view];
  latest.current = state;

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const update = () => setScale(Math.max(.1, Math.min(1, element.clientWidth / size.width)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [size.width]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const data = event.data as FrameEvent | null;
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow || data?.tag !== frameTag) return;
      if (data.type === 'ready') frame.current?.contentWindow?.postMessage(latest.current, location.origin);
      else onEvent(view, data);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [view, onEvent]);

  useEffect(() => {
    frame.current?.contentWindow?.postMessage(state, location.origin);
  }, [state]);

  return <div className="preview-viewport" data-view={view} ref={box}
    style={{ aspectRatio: `${size.width} / ${size.height}`, '--scale': scale } as CSSProperties}>
    <iframe ref={frame} title={title} src={`/?preview=frame&view=${view}`} sandbox="allow-scripts allow-same-origin"
      style={{ width: size.width, height: size.height }} />
  </div>;
}

// The TV and phone iframes load this same app in preview-frame mode and render the real screens from the synthetic state below.
export function PreviewSurface({ plan, step, progress, replay = 0, layout = 'both', label, compact }: {
  plan: PreviewPlan; step: PreviewStep; progress: number; replay?: number; layout?: 'both' | 'tv' | 'phone'; label: string; compact?: boolean;
}) {
  const resetKey = `${step.kind}:${step.number}:${step.sub ?? 0}:${replay}`;
  const [picked, setPicked] = useState<{ key: string; value: PreviewChoice }>({ key: '', value: {} });
  const [narrow, setNarrow] = useState<PreviewView>('tv');
  const choice = picked.key === resetKey ? picked.value : {};
  const choiceRef = useRef({ key: resetKey, choice });
  choiceRef.current = { key: resetKey, choice };

  const remaining = remainingSeconds(plan, step, progress);
  const tvState = useMemo<FrameState>(() => ({ tag: frameTag, type: 'state', game: previewGame(plan, step, progress, 'tv'), remaining, key: resetKey }),
    [plan, step, progress, remaining, resetKey]);
  const phoneState = useMemo<FrameState>(() => ({ tag: frameTag, type: 'state', game: previewGame(plan, step, progress, 'phone', choice), remaining, key: resetKey }),
    [plan, step, progress, remaining, resetKey, choice]);

  const onEvent = useRef((view: PreviewView, event: FrameEvent) => {
    if (view !== 'phone') return;
    const { key, choice: current } = choiceRef.current;
    if (event.type === 'vote') setPicked({ key, value: { ...current, vote: event.choice } });
    else if (event.type === 'type') setPicked({ key, value: { ...current, typed: event.text } });
    else if (event.type === 'play') setPicked({ key, value: { ...current, played: true } });
  }).current;

  const tvTitle = tr('Voorbeeld van het tv-scherm', 'Preview of the TV screen', 'Vista previa de la pantalla de TV');
  const phoneTitle = tr('Voorbeeld van de telefoon van een speler', 'Preview of a player’s phone', 'Vista previa del teléfono de un participante');
  const both = layout === 'both';
  return <div className="preview-surface" data-layout={layout} data-compact={compact || undefined} aria-label={label} role="group">
    {both && <div className="preview-switch" role="group" aria-label={tr('Kies het scherm', 'Choose the screen', 'Elige la pantalla')}>
      {(['tv', 'phone'] as const).map(view => <button key={view} type="button" className="button" aria-pressed={narrow === view} onClick={() => setNarrow(view)}>
        {view === 'tv' ? tr('Tv-scherm', 'TV screen', 'Pantalla de TV') : tr('Telefoon', 'Phone', 'Teléfono')}</button>)}
    </div>}
    <div className="preview-panes">
      {layout !== 'phone' && <figure className="preview-pane" data-view="tv" data-active={!both || narrow === 'tv'}>
        <Viewport view="tv" state={tvState} title={tvTitle} onEvent={onEvent} />
        <figcaption>{tr('Tv-scherm', 'TV screen', 'Pantalla de TV')}</figcaption>
      </figure>}
      {layout !== 'tv' && <figure className="preview-pane" data-view="phone" data-active={!both || narrow === 'phone'}>
        <Viewport view="phone" state={phoneState} title={phoneTitle} onEvent={onEvent} />
        <figcaption>{tr('Telefoon van een speler', 'A player’s phone', 'Teléfono de un participante')}</figcaption>
      </figure>}
    </div>
  </div>;
}
