import { lazy, Suspense } from 'react';
import { tr } from './language';

// The System tab is for the administrator only, so its code and styles load when the tab opens and stay out of the main bundle.
const AdminSystem = lazy(() => import('./AdminSystem'));

export function AdminSystemTab() {
  return <Suspense fallback={<p role="status" className="muted">{tr('Laden…', 'Loading…', 'Cargando…')}</p>}><AdminSystem /></Suspense>;
}
