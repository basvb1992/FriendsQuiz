import { type RefObject, useLayoutEffect } from 'react';

const smallest = .4;

// A TV cannot scroll. When a phase is taller or wider than the stage, the content is scaled down until all of it is on screen.
export function useFitStage(main: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>, active: boolean) {
  useLayoutEffect(() => {
    const stage = main.current;
    const body = content.current;
    if (!active || !stage || !body) return;
    let frame = 0;
    const waiting = new Set<Animation>();
    const fits = () => stage.scrollHeight <= stage.clientHeight + 1 && stage.scrollWidth <= stage.clientWidth + 1;
    const fit = () => {
      frame = 0;
      // Moving content counts as overflow while it moves, so measure again once it has settled.
      for (const animation of stage.getAnimations({ subtree: true })) {
        if (waiting.has(animation) || animation.effect?.getTiming().iterations === Infinity) continue;
        waiting.add(animation);
        void animation.finished.then(() => schedule(), () => undefined).finally(() => waiting.delete(animation));
      }
      body.style.zoom = '';
      if (fits()) return;
      let low = smallest;
      let high = 1;
      for (let step = 0; step < 6; step++) {
        const middle = (low + high) / 2;
        body.style.zoom = String(middle);
        if (fits()) low = middle;
        else high = middle;
      }
      body.style.zoom = String(low);
    };
    const schedule = () => { frame ||= requestAnimationFrame(fit); };
    const resize = new ResizeObserver(schedule);
    resize.observe(stage);
    // The countdown changes every second without moving anything.
    const mutation = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('.countdown'))) schedule();
    });
    mutation.observe(stage, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'data-playing', 'data-length', 'class', 'open'] });
    const events = ['load', 'loadedmetadata', 'transitionend'];
    for (const event of events) stage.addEventListener(event, schedule, true);
    void document.fonts.ready.then(schedule);
    fit();
    return () => {
      cancelAnimationFrame(frame);
      frame = -1;
      resize.disconnect();
      mutation.disconnect();
      for (const event of events) stage.removeEventListener(event, schedule, true);
      body.style.zoom = '';
    };
  }, [main, content, active]);
}
