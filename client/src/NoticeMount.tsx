import { lazy, Suspense } from 'react';
import { loadSite, refreshSite } from './siteSettings';

// Every public entry mounts the notice banner through this lazy wrapper, so it never counts toward the initial bundle of any page.
// The site read is passed in so the lazy chunk does not pull the shared settings module into a chunk of its own.
const Bar = lazy(() => import('./SiteNotice').then(module => ({ default: module.SiteNoticeBar })));

export const NoticeMount = () => <Suspense fallback={null}><Bar load={loadSite} refresh={refreshSite} /></Suspense>;
