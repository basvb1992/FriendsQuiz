import { createRoot } from 'react-dom/client';
import './fonts';
import { AppearanceProvider } from './Appearance';
import { english } from './language';
import { Promotion } from './promotion';

document.documentElement.lang = english ? 'en' : 'nl';
createRoot(document.getElementById('root')!).render(<AppearanceProvider><Promotion /></AppearanceProvider>);
