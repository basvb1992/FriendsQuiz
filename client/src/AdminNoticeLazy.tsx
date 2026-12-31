import { lazy, Suspense } from 'react';

// The announcement tab loads when it is opened, so the public bundle never carries the form.
const Notice = lazy(() => import('./AdminNotice').then(module => ({ default: module.AdminNotice })));

export const AdminNotice = () => <Suspense fallback={null}><Notice /></Suspense>;
