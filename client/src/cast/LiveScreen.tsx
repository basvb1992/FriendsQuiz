import { AppearanceProvider } from '../Appearance';
import { App } from '../App';

// The existing read-only presentation view. Loaded only after a TV pairing succeeded.
export default function LiveScreen() {
  return <AppearanceProvider><App /></AppearanceProvider>;
}
