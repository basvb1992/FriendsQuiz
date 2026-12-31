import { createRoot } from 'react-dom/client';
import './fonts';
import { AppearanceProvider } from './Appearance';
import { opensApp } from './appParameters';
import { language, rememberRouteLanguage } from './language';
import { NoticeMount } from './NoticeMount';
import { Promotion } from './promotion';

rememberRouteLanguage();
// /en/ and /es/ are public pages only: a room or app parameter belongs to the app, which lives on /.
if (/^\/(en|es)\/?$/i.test(location.pathname) && opensApp(location.search)) {
  location.replace(`/${location.search}${location.hash}`);
} else {
  document.documentElement.lang = language;
  createRoot(document.getElementById('root')!).render(<AppearanceProvider><NoticeMount /><Promotion /></AppearanceProvider>);
}
