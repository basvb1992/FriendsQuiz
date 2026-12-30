import { useState } from 'react';
import { tr } from './language';
import './theme-selector.css';

type ColorMode = 'light' | 'dark';

export function ThemeSelector() {
  const [mode, setMode] = useState<ColorMode>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

  function change(next: ColorMode) {
    localStorage.setItem('roundmates:color-mode', next);
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#2A1230' : '#FBF3E4');
    setMode(next);
  }

  return <label className="theme-selector">
    <span>{tr('Weergave', 'Appearance', 'Apariencia')}</span>
    <select value={mode} onChange={event => change(event.target.value === 'dark' ? 'dark' : 'light')}>
      <option value="light">{tr('Licht', 'Light', 'Claro')}</option>
      <option value="dark">{tr('Donker', 'Dark', 'Oscuro')}</option>
    </select>
  </label>;
}
