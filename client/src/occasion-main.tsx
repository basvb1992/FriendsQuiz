import { createRoot } from 'react-dom/client';
import './fonts';
import { AppearanceProvider } from './Appearance';
import { opensApp } from './appParameters';
import { language, rememberRouteLanguage } from './language';
import { Occasion } from './occasion';

rememberRouteLanguage();
// Like /en/ and /es/, the occasion pages are public pages only: a room or app parameter belongs to the app, which lives on /.
if (opensApp(location.search)) {
  location.replace(`/${location.search}${location.hash}`);
} else {
  document.documentElement.lang = language;
  createRoot(document.getElementById('root')!).render(<AppearanceProvider><Occasion /></AppearanceProvider>);
}
