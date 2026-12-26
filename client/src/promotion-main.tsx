import { createRoot } from 'react-dom/client';
import { AppearanceProvider } from './Appearance';
import { english, tr } from './language';
import { Promotion } from './promotion';

document.documentElement.lang = english ? 'en' : 'nl';
document.title = tr('Friends Quiz — Wie kent jullie écht?', 'Friends Quiz — Who knows you best?');
createRoot(document.getElementById('root')!).render(<AppearanceProvider><Promotion /></AppearanceProvider>);
