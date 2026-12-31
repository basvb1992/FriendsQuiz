import { lazy, Suspense } from 'react';

// The settings screen is large (every field has a label and explanation in three languages), so it loads when the tab is opened.
const Settings = lazy(() => import('./AdminSettings').then(module => ({ default: module.AdminSettings })));
const AuditList = lazy(() => import('./AdminSettings').then(module => ({ default: module.SiteAuditList })));

export const AdminSettings = () => <Suspense fallback={null}><Settings /></Suspense>;
export const SiteAuditList = () => <Suspense fallback={null}><AuditList /></Suspense>;
