import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { english } from './language';
import './styles.css';

document.documentElement.lang = english ? 'en' : 'nl';
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
