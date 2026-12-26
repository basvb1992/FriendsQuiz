import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts';
import { App } from './App';
import { english } from './language';
import { AppearanceProvider } from './Appearance';
import './styles.css';
import './presentation.css';
import './room.css';
import './moments.css';

document.documentElement.lang = english ? 'en' : 'nl';
createRoot(document.getElementById('root')!).render(<StrictMode><AppearanceProvider><App /></AppearanceProvider></StrictMode>);
