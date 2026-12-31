import { createRoot } from 'react-dom/client';
import './fonts';
import { AppearanceProvider } from './Appearance';
import { Borrel } from './borrel';
import { language } from './language';
import { NoticeMount } from './NoticeMount';

document.documentElement.lang = language;
createRoot(document.getElementById('root')!).render(<AppearanceProvider><NoticeMount /><Borrel /></AppearanceProvider>);
