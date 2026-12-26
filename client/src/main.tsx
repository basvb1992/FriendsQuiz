import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { english } from './language';
import { AppearanceProvider } from './Appearance';
import './styles.css';
import './presentation.css';

document.documentElement.lang = english ? 'en' : 'nl';
createRoot(document.getElementById('root')!).render(<StrictMode><AppearanceProvider><App /></AppearanceProvider></StrictMode>);
