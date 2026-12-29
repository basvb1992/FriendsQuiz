import { useCallback, useRef, useState } from 'react';

export type TvChoice = 'phones' | 'browser' | 'tab' | 'chromecast';
export type GuideStepId = 'tv' | 'join' | 'sound' | 'teams' | 'rules' | 'ready';
export type StartGuideState = { open: boolean; step: GuideStepId; tv: TvChoice | null };

export const tvChoices: readonly TvChoice[] = ['phones', 'browser', 'tab', 'chromecast'];
export const guideStepIds: readonly GuideStepId[] = ['tv', 'join', 'sound', 'teams', 'rules', 'ready'];

const storageKey = (code: string) => `roundmates:startguide:${code}`;
const closedGuide: StartGuideState = { open: false, step: 'tv', tv: null };

function parse(raw: string | null): StartGuideState | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { open, step, tv } = value as Record<string, unknown>;
    return {
      open: open === true,
      step: guideStepIds.find(id => id === step) ?? 'tv',
      tv: tvChoices.find(id => id === tv) ?? null,
    };
  } catch {
    return null;
  }
}

export function readStartGuide(code: string): StartGuideState | null {
  try { return parse(sessionStorage.getItem(storageKey(code))); } catch { return null; }
}

function writeStartGuide(code: string, state: StartGuideState) {
  try { sessionStorage.setItem(storageKey(code), JSON.stringify(state)); } catch { /* private mode: the guide just won't remember its place */ }
}

// A host entering a room gets the guide once per tab. After it is skipped or finished it stays closed until the host reopens it.
export function offerStartGuide(code: string) {
  if (readStartGuide(code) === null) writeStartGuide(code, { open: true, step: 'tv', tv: null });
}

export function useStartGuideState(code: string) {
  const [state, setState] = useState(() => readStartGuide(code) ?? closedGuide);
  const latest = useRef(state);
  const update = useCallback((patch: Partial<StartGuideState>) => {
    latest.current = { ...latest.current, ...patch };
    writeStartGuide(code, latest.current);
    setState(latest.current);
  }, [code]);
  return [state, update] as const;
}
