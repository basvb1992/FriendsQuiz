import { createRoot } from 'react-dom/client';
import './fonts';
import './promotion.css';
import { AppearanceProvider } from './Appearance';
import { language } from './language';
import { NoticeMount } from './NoticeMount';
import { LegalPage, legalPageFor } from './LegalPage';

document.documentElement.lang = language;
const page = legalPageFor(location.pathname) ?? 'privacy';
createRoot(document.getElementById('root')!).render(<AppearanceProvider><NoticeMount /><LegalPage page={page} /></AppearanceProvider>);
