import { useEffect, useState } from 'react';

/** What every visitor may know about the site settings: what is switched off. Never an account, a limit or a count. */
export type PublicSite = {
  miniGamesOff: string[]; answerStylesOff: string[]; revealStylesOff: string[];
  reactions: boolean; cast: boolean; contactForm: boolean; pilotFeedback: boolean;
  pauseRooms: boolean; pauseJoining: boolean; pauseMiniGames: boolean;
  notice: PublicNotice | null; maintenance: { untilUtc: string | null } | null;
};

/** The announcement that is live right now, as every visitor may read it: plain texts per language, no admin data. */
export type PublicNotice = { text: Record<string, string>; severity: 'info' | 'warning'; audience: 'quizmasters' | 'players' | 'everyone'; endsUtc: string | null; revision: string };

let loading: Promise<PublicSite | null> | undefined;

/** One small read per page load. `no-cache` makes the browser ask again after a change instead of reusing the short server cache. */
export function loadSite() {
  return loading ??= fetch('/api/site', { cache: 'no-cache', referrerPolicy: 'no-referrer' })
    .then(response => response.ok ? response.json() as Promise<PublicSite> : null)
    .catch(() => null)
    .then(site => { if (!site) loading = undefined; return site; });
}

export function refreshSite() {
  loading = undefined;
  return loadSite();
}

/** Null until known (and when the read fails): callers treat that as "everything on", which is what the server enforces anyway. */
export function useSite() {
  const [site, setSite] = useState<PublicSite | null>(null);
  useEffect(() => {
    let current = true;
    void loadSite().then(value => { if (current) setSite(value); });
    return () => { current = false; };
  }, []);
  return site;
}
