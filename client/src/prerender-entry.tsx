import { renderToString } from 'react-dom/server';
import { AppearanceProvider } from './Appearance';
import { Occasion } from './occasion';
import { Promotion } from './promotion';

// Used by scripts/prerender-public-home.mjs at build time only; the browser bundles never import this file.
export const renderPublicHome = () => renderToString(<AppearanceProvider remote={false}><Promotion /></AppearanceProvider>);
export const renderOccasion = () => renderToString(<AppearanceProvider remote={false}><Occasion /></AppearanceProvider>);
