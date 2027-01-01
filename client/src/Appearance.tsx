import { createContext, type CSSProperties, type ReactNode, useContext, useEffect, useState } from 'react';
import { errorMessage, hostApi } from './api';
import { tr } from './language';
import { syncThemeColor } from './themeColor';

export type Appearance = {
  background: string; surface: string; text: string; muted: string; accent: string; accentText: string; border: string;
  font: 'sans' | 'serif' | 'rounded'; radius: number; density: 'comfortable' | 'compact';
};
export type SavedAppearance = { settings: Appearance; version: string };
export const defaultAppearance: Appearance = { background: '#FBF3E4', surface: '#FFFDF8', text: '#2A1230', muted: '#5B5168',
  accent: '#B11F4B', accentText: '#FFFFFF', border: '#E4D8C4', font: 'sans', radius: 10, density: 'comfortable' };
const previousDefaultColors = ['#f7f4ef', '#ffffff', '#242424', '#5c5c5c', '#b11f4b', '#ffffff', '#dedede'];
const colorFields = ['background', 'surface', 'text', 'muted', 'accent', 'accentText', 'border'] as const;
/** The saved colours are the house palette (current or previous default): the stylesheet then owns colours, dark stage and Nacht/Klassiek. */
export function isHouse(settings: Appearance) {
  const values = colorFields.map(field => settings[field].toLowerCase());
  return [colorFields.map(field => defaultAppearance[field].toLowerCase()), previousDefaultColors]
    .some(palette => palette.every((color, index) => color === values[index]));
}
const customFonts = {
  serif: 'Georgia, "Times New Roman", serif',
  rounded: '"Trebuchet MS", "Segoe UI", sans-serif',
};
function colorStyle(settings: Appearance): Record<string, string> {
  const semantic = (light: string, dark: string) => [light, dark].find(color =>
    contrast(color, settings.background) >= 5 && contrast(color, settings.surface) >= 5) ?? settings.text;
  return {
    '--cp-bg': settings.background, '--cp-surface': settings.surface,
    '--cp-text': settings.text, '--cp-text-muted': settings.muted,
    '--cp-accent': settings.accent, '--cp-accent-fg': settings.accentText,
    '--appearance-accent-ink': contrast(settings.accent, settings.background) >= 5 &&
      contrast(settings.accent, settings.surface) >= 5 ? settings.accent : settings.text,
    '--cp-border': settings.border, '--cp-border-strong': settings.muted,
    '--cp-ok': semantic('#0B7A4B', '#5BD39A'),
    '--cp-bad': semantic('#AB2529', '#FF9A6B'),
    '--cp-you': semantic('#3036B5', '#9AA5FF'),
    '--ctl-border': settings.text,
    'color-scheme': luminance(settings.background) < 0.2 ? 'dark' : 'only light',
  };
}
function shapeStyle(settings: Appearance): Record<string, string> {
  const shape: Record<string, string> = { '--app-radius': `${settings.radius}px`,
    '--app-padding': settings.density === 'compact' ? '1.25rem' : '2rem' };
  if (settings.font !== 'sans') {
    shape['--font-body'] = customFonts[settings.font];
    shape['--font-display'] = customFonts[settings.font];
  }
  return shape;
}
/** Inline tokens for the preview; derived tokens (soft, hover, highlight) come from the stylesheet. */
export function appearanceStyle(settings: Appearance): CSSProperties {
  const { 'color-scheme': colorScheme, ...rest } = colorStyle(settings);
  return { ...rest, colorScheme, ...shapeStyle(settings) } as CSSProperties;
}

function applyAppearance(settings: Appearance) {
  const root = document.documentElement;
  const house = isHouse(settings);
  for (const [property, value] of Object.entries(colorStyle(settings)))
    house ? root.style.removeProperty(property) : root.style.setProperty(property, value);
  for (const property of ['--font-body', '--font-display']) root.style.removeProperty(property);
  for (const [property, value] of Object.entries(shapeStyle(settings))) root.style.setProperty(property, value);
  root.toggleAttribute('data-custom', !house);
  syncThemeColor();
}
function luminance(color: string) {
  const channels = [1, 3, 5].map(start => {
    const c = parseInt(color.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const first = luminance(a), second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
function readable(settings: Appearance) {
  return [contrast(settings.text, settings.background), contrast(settings.text, settings.surface),
    contrast(settings.muted, settings.background), contrast(settings.muted, settings.surface),
    contrast(settings.accent, settings.accentText)].every(ratio => ratio >= 4.5) &&
    [contrast(settings.accent, settings.background), contrast(settings.accent, settings.surface)].every(ratio => ratio >= 3);
}

const AppearanceContext = createContext<{ saved: SavedAppearance | null; loadError: string; update(saved: SavedAppearance): void }>({ saved: null, loadError: '', update: () => {} });
export function AppearanceProvider({ children, remote = true }: { children: ReactNode; remote?: boolean }) {
  const [saved, setSaved] = useState<SavedAppearance | null>(null);
  const [loadError, setLoadError] = useState('');
  function update(next: SavedAppearance) { setSaved(next); setLoadError(''); applyAppearance(next.settings); }
  useEffect(() => {
    if (!remote) return;
    const controller = new AbortController();
    void hostApi.appearance(controller.signal).then(next => {
      if (!controller.signal.aborted) update(next);
    }).catch(reason => {
      if (!controller.signal.aborted) setLoadError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [remote]);
  return <AppearanceContext.Provider value={{ saved, loadError, update }}>{children}</AppearanceContext.Provider>;
}

// The dialog is passed in: the public pages and the tests import this module, and they need neither it nor its stylesheet.
export function AppearanceEditor({ confirm }: { confirm: (message: string, confirmLabel: string) => Promise<boolean> }) {
  const { saved, loadError, update } = useContext(AppearanceContext);
  const [draft, setDraft] = useState<Appearance | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const settings = draft ?? saved?.settings ?? defaultAppearance;
  const valid = readable(settings);
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved?.settings);
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change(next: Appearance) { setDraft(next); setMessage(''); }
  async function save() {
    if (!saved) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const next = await hostApi.saveAppearance(settings, saved.version);
      update(next); setDraft(null); setConflict(false);
      setMessage(tr('Huisstijl opgeslagen. Nieuwe pagina’s gebruiken deze stijl.', 'Appearance saved. Newly opened pages use this style.', "Apariencia guardada. Las páginas que se abran usarán este estilo."));
    } catch (reason) {
      setError(errorMessage(reason));
      if (reason instanceof Error && 'status' in reason && reason.status === 409) setConflict(true);
    } finally { setBusy(false); }
  }
  async function reload() {
    if (dirty && !await confirm(tr('Niet-opgeslagen huisstijl weggooien en de nieuwste versie laden?', 'Discard unsaved appearance and load the latest version?', "¿Descartar la apariencia sin guardar y cargar la última versión?"),
      tr('Weggooien en laden', 'Discard and load', 'Descartar y cargar'))) return;
    setBusy(true); setError('');
    try { update(await hostApi.appearance()); setDraft(null); setConflict(false); setMessage(''); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  const fields: Array<[keyof Pick<Appearance, 'background' | 'surface' | 'text' | 'muted' | 'accent' | 'accentText' | 'border'>, string]> = [
    ['background', tr('Achtergrond', 'Background', "Fondo")], ['surface', tr('Panelen', 'Surfaces', "Superficies")], ['text', tr('Tekstkleur', 'Text', "Texto")],
    ['muted', tr('Secundaire tekst', 'Secondary text', "Texto secundario")], ['accent', tr('Accentkleur', 'Accent', "Color de acento")], ['accentText', tr('Tekst op accent', 'Text on accent', "Texto sobre el acento")],
    ['border', tr('Randen', 'Borders', "Bordes")],
  ];
  return <section className="panel mt-5" id="appearance">
    <details><summary>{tr('Huisstijl aanpassen', 'Customize appearance', "Personalizar apariencia")}</summary>
      <h2 className="mt-4">{tr('Jullie uitstraling, overal in de app', 'Your look, throughout the app', "Tu estilo en toda la aplicación")}</h2>
      <p className="muted mt-2">{tr('Alleen administrators kunnen de algemene stijl opslaan. Het voorbeeld is lokaal; bezoekers zien niets totdat je opslaat. Spelthema’s en hoog contrast behouden hun eigen accenten.',
        'Only administrators can save the global style. The preview is local; visitors see no changes until you save. Game themes and high contrast keep their own accents.', "Solo los administradores pueden guardar el estilo global. La vista previa es local; los visitantes no ven cambios hasta que guardes. Los temas de juego y el alto contraste mantienen sus propios acentos.")}</p>
      {!saved && <p role="status">{tr('Huisstijl nog niet geladen. Gebruik Vernieuwen om opnieuw te proberen.', 'Appearance is not loaded yet. Use Refresh to retry.', "La apariencia aún no se ha cargado. Usa Actualizar para reintentarlo.")}{loadError && ` ${tr('Reden: ', 'Reason: ', 'Motivo: ')}${loadError}`}</p>}
      <fieldset disabled={busy || !saved} className="appearance-form">
        <legend>{tr('Instellingen', 'Settings', "Configuración")}</legend>
        <label>{tr('Start met een stijl', 'Start with a preset', "Empezar con un ajuste predefinido")}<select value="" onChange={event => {
          if (event.target.value === 'paper') change({ ...defaultAppearance });
          if (event.target.value === 'night') change({ ...defaultAppearance, background: '#242424', surface: '#292929', text: '#f7f4ef',
            muted: '#b0b0b0', accent: '#fd8ea1', accentText: '#1a1a1a', border: '#5f5f5f' });
          if (event.target.value === 'mono') change({ ...defaultAppearance, accent: '#242424', radius: 2 });
        }}><option value="">{tr('Kies een basis', 'Choose a starting point', "Elige un punto de partida")}</option><option value="paper">{tr('Feest (huisstijl)', 'Feest (house style)', "Fiesta (estilo de la casa)")}</option><option value="night">{tr('Avond', 'Night', "Noche")}</option><option value="mono">{tr('Zwart op wit', 'Black on white', "Negro sobre blanco")}</option></select></label>
        <div className="editor-grid">{fields.map(([field, label]) => <label key={field}>{label}<input type="color" value={settings[field]} onChange={event => change({ ...settings, [field]: event.target.value })} /></label>)}
          <label>{tr('Lettertype', 'Font', "Tipografía")}<select value={settings.font} onChange={event => change({ ...settings, font: event.target.value as Appearance['font'] })}><option value="sans">{tr('Huisstijl (Bricolage Grotesque)', 'House style (Bricolage Grotesque)', "Estilo de la casa (Bricolage Grotesque)")}</option><option value="serif">Georgia</option><option value="rounded">Trebuchet MS</option></select></label>
          <label>{tr('Afronding (px)', 'Corner radius (px)', "Radio de las esquinas (px)")}<input type="number" min={0} max={24} value={settings.radius} onChange={event => change({ ...settings, radius: Number(event.target.value) })} /></label>
          <label>{tr('Weergavedichtheid', 'Density', "Densidad")}<select value={settings.density} onChange={event => change({ ...settings, density: event.target.value as Appearance['density'] })}><option value="comfortable">{tr('Ruim', 'Comfortable', "Cómoda")}</option><option value="compact">{tr('Compact', 'Compact', "Compacta")}</option></select></label>
        </div>
      </fieldset>
      <div className="appearance-preview" style={appearanceStyle(settings)} aria-label={tr('Huisstijlvoorbeeld', 'Appearance preview', "Vista previa de apariencia")}>
        <p className="eyebrow">Roundmates</p><h3>{tr('Wie kent jullie het best?', 'Who knows you best?', "¿Quién te conoce mejor?")}</h3>
        <p className="muted">{tr('Zo zien tekst, panelen en knoppen eruit.', 'This is how text, panels and buttons look.', "Así se ven los textos, paneles y botones.")}</p>
        <div className="actions"><button type="button" className="button primary">{tr('Voorbeeldknop', 'Example button', "Botón de ejemplo")}</button><span className="button">{tr('Tweede keuze', 'Second choice', "Segunda opción")}</span></div>
      </div>
      {!valid && <p className="error" role="alert">{tr('Onvoldoende contrast. Tekst vereist 4,5:1; accent tegen de achtergrond 3:1.', 'Insufficient contrast. Text requires 4.5:1; accent against background 3:1.', "Contraste insuficiente. El texto requiere 4,5:1; el acento respecto al fondo, 3:1.")}</p>}
      {error && <p className="error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
      <div className="actions">
        <button type="button" className="button primary" disabled={busy || !saved || !valid || conflict || !dirty} onClick={() => void save()}>{tr('Huisstijl opslaan', 'Save appearance', "Guardar apariencia")}</button>
        <button type="button" className="button" disabled={busy || !saved} onClick={() => change({ ...defaultAppearance })}>{tr('Standaard herstellen', 'Restore defaults', "Restaurar valores predeterminados")}</button>
        <button type="button" className="button" disabled={busy} onClick={() => void reload()}>{tr('Huisstijl vernieuwen', 'Refresh appearance', "Actualizar apariencia")}</button>
      </div>
      <p className="muted mt-2">{tr('Geen vrije CSS, scripts of externe lettertypen: zo blijven login, leesbaarheid en privacy beschermd.', 'No arbitrary CSS, scripts or external fonts: sign-in, readability and privacy remain protected.', "Sin CSS arbitrario, scripts ni fuentes externas: se mantienen protegidos el inicio de sesión, la legibilidad y la privacidad.")}</p>
    </details>
  </section>;
}
