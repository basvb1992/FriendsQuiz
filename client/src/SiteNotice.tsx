import { useEffect, useState, type ReactNode } from 'react';
import { language, tr } from './language';
import { maintenanceText } from './maintenanceText';
import type { PublicSite } from './siteSettings';
import './noticebar.css';

/** Where the visitor is, which decides what applies: a quizmaster's page, a running evening of a quizmaster, a player, or any other page. */
export type NoticeContext = 'host' | 'evening' | 'player' | 'page';

/** The context of the current address, or null where nothing may ever be shown: the TV, the scoreboard, the builder preview and the practice round. */
export function noticeContext(route = new URLSearchParams(location.search), path = location.pathname): NoticeContext | null {
  if (route.get('preview') === 'frame' || route.get('demo') === '1' || route.has('minigame') || route.has('screen') || route.has('scoreboard') || route.has('tv')) return null;
  if (path.replace(/\/+$/, '') === '/tv') return null;
  const host = route.get('host');
  if (host) return ['dashboard', 'admin', 'minigames', 'new'].includes(host) ? 'host' : 'evening';
  return route.has('room') || route.get('join') === '1' ? 'player' : 'page';
}

const dismissedKey = 'roundmates:notice';
const readDismissed = () => { try { return localStorage.getItem(dismissedKey) ?? ''; } catch { return ''; } };
const rememberDismissed = (revision: string) => { try { localStorage.setItem(dismissedKey, revision); } catch { /* the notice stays closed for this visit only */ } };

/** One strip of the banner. The admin console previews with the very same component. */
export function NoticeStrip({ kind, severity, children, onDismiss }: { kind: 'announcement' | 'maintenance'; severity: 'info' | 'warning'; children: ReactNode; onDismiss?: () => void }) {
  return <div className="noticebar" role="status" data-notice={kind} data-severity={severity}>
    <p className="noticebar-text">{children}</p>
    {onDismiss && <button type="button" className="noticebar-close" onClick={onDismiss} aria-label={tr('Melding sluiten', 'Dismiss notice', 'Cerrar aviso')}><span aria-hidden="true">×</span></button>}
  </div>;
}

const audienceMatches = (audience: string, context: NoticeContext) =>
  audience === 'everyone' || (audience === 'quizmasters' && (context === 'host' || context === 'evening')) || (audience === 'players' && context === 'player');

/** The announcement and the maintenance notice at the top of the page, in normal flow so it can never cover the fixed bottom bars. */
export function SiteNoticeBar({ load, refresh }: { load: () => Promise<PublicSite | null>; refresh: () => Promise<PublicSite | null> }) {
  const context = noticeContext();
  const [site, setSite] = useState<PublicSite | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  useEffect(() => {
    if (!context) return;
    let current = true;
    const read = (again: boolean) => void (again ? refresh() : load()).then(value => { if (current && value) setSite(value); });
    read(false);
    const timer = setInterval(() => { if (!document.hidden) read(true); }, 60_000);
    return () => { current = false; clearInterval(timer); };
  }, [context, load, refresh]);
  if (!context || !site) return null;

  const now = Date.now();
  const notice = site.notice;
  const text = notice && (notice.text[language] || notice.text.nl);
  const announcement = notice && text && notice.revision !== dismissed && audienceMatches(notice.audience, context) &&
    (!notice.endsUtc || Date.parse(notice.endsUtc) > now) ? notice : null;
  const maintenance = site.maintenance && (context === 'host' || context === 'page') && (!site.maintenance.untilUtc || Date.parse(site.maintenance.untilUtc) > now)
    ? site.maintenance : null;
  if (!announcement && !maintenance) return null;
  return <aside className="noticebar-stack" aria-label={tr('Mededelingen', 'Notices', 'Avisos')}>
    {maintenance && <NoticeStrip kind="maintenance" severity="warning">{maintenanceText(maintenance.untilUtc)}</NoticeStrip>}
    {announcement && <NoticeStrip kind="announcement" severity={announcement.severity}
      onDismiss={() => { rememberDismissed(announcement.revision); setDismissed(announcement.revision); }}>{text}</NoticeStrip>}
  </aside>;
}
