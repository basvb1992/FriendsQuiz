import { createRoot } from 'react-dom/client';
import './fonts';
import { AppearanceProvider } from './Appearance';
import { english, tr } from './language';
import { Promotion } from './promotion';

document.documentElement.lang = english ? 'en' : 'nl';
document.title = tr('Roundmates — quiz voor vriendengroepen', 'Roundmates — quiz for groups of friends');
createRoot(document.getElementById('root')!).render(<AppearanceProvider><Promotion /></AppearanceProvider>);
