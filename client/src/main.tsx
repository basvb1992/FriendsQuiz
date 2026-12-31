import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts';
import { App } from './App';
import { language } from './language';
import { AppearanceProvider } from './Appearance';
import { NoticeMount } from './NoticeMount';
import './styles.css';
import './presentation.css';
import './room.css';
import './moments.css';

const PreviewFrame = lazy(() => import('./PreviewFrame'));
// The builder's preview renders the real stage and phone screens inside iframes of this same page.
const previewFrame = new URLSearchParams(location.search).get('preview') === 'frame';
// The practice round makes no API call at all, so the shared appearance request is skipped there too.
const practiceRound = new URLSearchParams(location.search).get('demo') === '1';

document.documentElement.lang = language;
// The service worker only shows offline.html when a page cannot be loaded (public/sw.js).
if (import.meta.env.PROD && !previewFrame && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
createRoot(document.getElementById('root')!).render(<StrictMode><AppearanceProvider remote={!practiceRound}>{previewFrame
  ? <Suspense fallback={null}><PreviewFrame /></Suspense>
  : <><NoticeMount /><App /></>}</AppearanceProvider></StrictMode>);
