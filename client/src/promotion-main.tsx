import { createRoot } from 'react-dom/client';
import './fonts';
import { AppearanceProvider } from './Appearance';
import { language } from './language';
import { Promotion } from './promotion';

document.documentElement.lang = language;
createRoot(document.getElementById('root')!).render(<AppearanceProvider><Promotion /></AppearanceProvider>);
