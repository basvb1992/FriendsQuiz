import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts';
import { App } from './App';
import { language } from './language';
import { AppearanceProvider } from './Appearance';
import './styles.css';
import './presentation.css';
import './room.css';
import './moments.css';

const PreviewFrame = lazy(() => import('./PreviewFrame'));
// The builder's preview renders the real stage and phone screens inside iframes of this same page.
const previewFrame = new URLSearchParams(location.search).get('preview') === 'frame';

document.documentElement.lang = language;
createRoot(document.getElementById('root')!).render(<StrictMode><AppearanceProvider>{previewFrame
  ? <Suspense fallback={null}><PreviewFrame /></Suspense>
  : <App />}</AppearanceProvider></StrictMode>);
