import { useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage, hostApi, type MiniGameDefinition } from './api';
import { locale, tr } from './language';
import { noticeSectionLabel, noticeTrailText } from './noticeText';
import { answerStyleOptions, revealStyleOptions } from './presentation';
import './sitecfg.css';
import { confirmDialog } from './confirm';

export type SiteValue = number | boolean | string | string[];
export type SiteFieldView = {
  key: string; section: string; kind: 'number' | 'switch' | 'choice' | 'flags'; value: SiteValue; default: SiteValue; overridden: boolean;
  min: number | null; max: number | null; options: string[] | null;
};
export type SiteSettingsView = { version: string; fields: SiteFieldView[] };
export type SiteAuditEntry = { occurredUtc: string; actor: string; kind: string; section: string; field: string; old: string; new: string };

type Draft = string | boolean | string[];
type Text = { label: string; hint?: string; unit?: string };

const t = (nl: string, en: string, es: string): string => tr(nl, en, es);
const carried = t('Alleen verlagen kan. Bestaande quizzen blijven geldig; de grens geldt voor nieuwe opslagen.',
  'It can only be lowered. Existing quizzes stay valid; the limit applies to new saves.',
  'Solo se puede bajar. Los concursos existentes siguen siendo válidos; el límite se aplica a los guardados nuevos.');
const perMinute = t('per minuut per IP-adres', 'per minute per IP address', 'por minuto y dirección IP');

const rateLabels: Record<string, string> = {
  join: t('Meedoen aan een kamer', 'Joining a room', 'Unirse a una sala'),
  create: t('Een kamer aanmaken', 'Creating a room', 'Crear una sala'),
  hostauth: t('Inloggen als quizmaster', 'Signing in as a quizmaster', 'Iniciar sesión como anfitrión'),
  hostredeem: t('Uitnodigingscode inwisselen', 'Redeeming an invitation code', 'Canjear un código de invitación'),
  hostmanage: t('Beheeracties van quizmasters en beheerder', 'Quizmaster and administrator actions', 'Acciones de anfitriones y administrador'),
  hostrequest: t('Toegang aanvragen', 'Requesting access', 'Solicitar acceso'),
  inviteemail: t('Uitnodigingsmails', 'Invitation emails', 'Correos de invitación'),
  feedback: t('Feedback van quizmasters', 'Quizmaster feedback', 'Opiniones de anfitriones'),
  assistant: t('Assistmate-berichten', 'Assistmate messages', 'Mensajes de Assistmate'),
  contact: t('Contactformulier', 'Contact form', 'Formulario de contacto'),
  screenpair: t('Een scherm koppelen', 'Pairing a screen', 'Emparejar una pantalla'),
  vote: t('Stemmen en antwoorden', 'Votes and answers', 'Votos y respuestas'),
  supportchat: t('Hulp-chat', 'Support chat', 'Chat de ayuda'),
  pilotfeedback: t('Feedback na de avond', 'Feedback after the evening', 'Opiniones tras la velada'),
  readiness: t('Gezondheidscontrole (/health/ready)', 'Health check (/health/ready)', 'Comprobación de estado (/health/ready)'),
};

const texts: Record<string, Text> = {
  maxOpenRequests: { label: t('Openstaande toegangsaanvragen (maximum)', 'Open access requests (maximum)', 'Solicitudes de acceso abiertas (máximo)'),
    hint: t('Boven dit aantal worden nieuwe aanvragen tijdelijk geweigerd.', 'Above this number new requests are refused for now.', 'Por encima de este número, las solicitudes nuevas se rechazan por ahora.') },
  accessPerIpHour: { label: t('Aanvragen per IP-adres', 'Requests per IP address', 'Solicitudes por dirección IP'), unit: t('per uur', 'per hour', 'por hora') },
  accessPerEmailDay: { label: t('Aanvragen per e-mailadres', 'Requests per email address', 'Solicitudes por correo electrónico'), unit: t('per dag', 'per day', 'por día') },
  accessResendsDay: { label: t('Herzendingen per e-mailadres', 'Resends per email address', 'Reenvíos por correo electrónico'), unit: t('per dag', 'per day', 'por día') },
  accessTokenAttemptsHour: { label: t('Pogingen met een link of code per IP-adres', 'Link or code attempts per IP address', 'Intentos con enlace o código por IP'), unit: t('per uur', 'per hour', 'por hora') },
  confirmationDays: { label: t('Geldigheid van de bevestigingslink', 'Confirmation link validity', 'Validez del enlace de confirmación'), unit: t('dagen', 'days', 'días') },
  setupDays: { label: t('Geldigheid van de wachtwoordlink', 'Password link validity', 'Validez del enlace de contraseña'), unit: t('dagen', 'days', 'días') },

  maxPlayers: { label: t('Spelers per kamer (maximum)', 'Players per room (maximum)', 'Participantes por sala (máximo)'),
    hint: t('Wie al meedoet, blijft meedoen.', 'Players who are already in stay in.', 'Quienes ya participan siguen dentro.') },
  retentionLiveDays: { label: t('Bewaartermijn van een kamer die niet is afgerond', 'Retention of a room that was not finished', 'Conservación de una sala sin terminar'), unit: t('dagen', 'days', 'días'),
    hint: t('Geldt vanaf de eerstvolgende activiteit in een kamer.', 'Applies from the next activity in a room.', 'Se aplica desde la próxima actividad en una sala.') },
  retentionFinishedDays: { label: t('Bewaartermijn van een afgeronde avond', 'Retention of a finished evening', 'Conservación de una velada terminada'), unit: t('dagen', 'days', 'días'),
    hint: t('Geldt vanaf de eerstvolgende wijziging in een kamer.', 'Applies from the next change in a room.', 'Se aplica desde el próximo cambio en una sala.') },
  scoreboardDefaultHours: { label: t('Standaardgeldigheid van een scorebordlink', 'Default validity of a scoreboard link', 'Validez predeterminada de un enlace de marcador'), unit: t('uur', 'hours', 'horas') },
  scoreboardMaxHours: { label: t('Maximale geldigheid van een scorebordlink', 'Maximum validity of a scoreboard link', 'Validez máxima de un enlace de marcador'), unit: t('uur', 'hours', 'horas') },
  quizMaxRounds: { label: t('Rondes per quiz (maximum)', 'Rounds per quiz (maximum)', 'Rondas por concurso (máximo)'), hint: carried },
  quizMaxQuestions: { label: t('Vragen per quiz (maximum)', 'Questions per quiz (maximum)', 'Preguntas por concurso (máximo)'), hint: carried },
  quizMaxTeams: { label: t('Teams per quiz (maximum)', 'Teams per quiz (maximum)', 'Equipos por concurso (máximo)'), hint: carried },
  quizMaxMemoryPhotos: { label: t('Herinneringsfoto’s per quiz (maximum)', 'Memory photos per quiz (maximum)', 'Fotos de recuerdos por concurso (máximo)'), hint: carried },
  miniGamesOff: { label: t('Minigames in de quizbouwer', 'Mini-games in the quiz builder', 'Minijuegos en el creador de concursos'),
    hint: t('Een uitgezette minigame kan niet meer worden toegevoegd. Bestaande quizzen blijven werken.', 'A switched-off mini-game can no longer be added. Existing quizzes keep working.',
      'Un minijuego desactivado ya no se puede añadir. Los concursos existentes siguen funcionando.') },
  answerStylesOff: { label: t('Antwoordweergaven', 'Answer displays', 'Presentaciones de respuestas'),
    hint: t('De eerste weergave blijft altijd aan. Een uitgezette weergave valt tijdens het spelen terug op de eerste.', 'The first display always stays on. A switched-off display falls back to the first while playing.',
      'La primera presentación siempre queda activada. Una desactivada vuelve a la primera al jugar.') },
  revealStylesOff: { label: t('Onthulanimaties', 'Reveal animations', 'Animaciones de revelación'),
    hint: t('De eerste animatie blijft altijd aan. Een uitgezette animatie valt tijdens het spelen terug op de eerste.', 'The first animation always stays on. A switched-off animation falls back to the first while playing.',
      'La primera animación siempre queda activada. Una desactivada vuelve a la primera al jugar.') },

  reactions: { label: t('Reacties (emoji) tijdens de avond', 'Reactions (emoji) during the evening', 'Reacciones (emoji) durante la velada') },
  cast: { label: t('Chromecast-knop', 'Chromecast button', 'Botón de Chromecast') },
  contactForm: { label: t('Contactformulier (adres achterlaten)', 'Contact form (leave an address)', 'Formulario de contacto (dejar un correo)') },
  pilotFeedback: { label: t('Feedback na de avond', 'Feedback after the evening', 'Opiniones tras la velada') },
  pauseRooms: { label: t('Nieuwe kamers pauzeren', 'Pause new rooms', 'Pausar las salas nuevas'),
    hint: t('Lopende avonden gaan gewoon door.', 'Running evenings carry on.', 'Las veladas en curso continúan.') },
  pauseJoining: { label: t('Meedoen pauzeren', 'Pause joining', 'Pausar la incorporación'),
    hint: t('Wie al meedoet, speelt gewoon door.', 'Players who are already in keep playing.', 'Quienes ya participan siguen jugando.') },
  pauseMiniGames: { label: t('Minigames pauzeren', 'Pause mini-games', 'Pausar los minijuegos'),
    hint: t('De quiz gaat verder zonder minigames.', 'The quiz carries on without mini-games.', 'El concurso sigue sin minijuegos.') },
  pauseContact: { label: t('Contactformulier pauzeren', 'Pause the contact form', 'Pausar el formulario de contacto') },

  assistantDailyRequests: { label: t('Berichten per account', 'Messages per account', 'Mensajes por cuenta'), unit: t('per dag', 'per day', 'por día') },
  assistantDailyTokens: { label: t('Tokens per account', 'Tokens per account', 'Tokens por cuenta'), unit: t('per dag', 'per day', 'por día') },
  assistantGlobalRequests: { label: t('Berichten voor alle accounts samen', 'Messages for all accounts together', 'Mensajes de todas las cuentas juntas'), unit: t('per dag', 'per day', 'por día') },
  assistantGlobalTokens: { label: t('Tokens voor alle accounts samen', 'Tokens for all accounts together', 'Tokens de todas las cuentas juntas'), unit: t('per dag', 'per day', 'por día') },
  assistantReasoning: { label: t('Denkniveau van Assistmate', 'Assistmate reasoning level', 'Nivel de razonamiento de Assistmate'),
    hint: t('Hoger geeft betere antwoorden, maar kost meer tokens en tijd.', 'Higher gives better answers but costs more tokens and time.', 'Un nivel más alto da mejores respuestas, pero cuesta más tokens y tiempo.') },

  chatMaxText: { label: t('Tekens per bericht in de hulp-chat', 'Characters per message in the support chat', 'Caracteres por mensaje en el chat de ayuda') },
  chatMaxMessages: { label: t('Berichten per hulp-chat (maximum)', 'Messages per support chat (maximum)', 'Mensajes por chat de ayuda (máximo)'), hint: carried },
  chatBurst: { label: t('Berichten kort achter elkaar (maximum)', 'Messages in quick succession (maximum)', 'Mensajes seguidos (máximo)') },
  mailHourly: { label: t('Bevestigingsmails per uur (contactformulier)', 'Confirmation emails per hour (contact form)', 'Correos de confirmación por hora (formulario de contacto)'), unit: t('per uur', 'per hour', 'por hora') },
};

const reasoningLabels: Record<string, string> = {
  minimal: t('minimaal', 'minimal', 'mínimo'), low: t('laag', 'low', 'bajo'), medium: t('gemiddeld', 'medium', 'medio'), high: t('hoog', 'high', 'alto'),
};

const sections: { id: string; title: string; intro: string }[] = [
  { id: 'access', title: t('Toegang', 'Access', 'Acceso'),
    intro: t('Hoeveel aanvragen er tegelijk open mogen staan, hoe vaak het formulier gebruikt mag worden en hoe lang links geldig blijven.',
      'How many requests may be open at once, how often the form may be used and how long links stay valid.', 'Cuántas solicitudes pueden estar abiertas a la vez, cuántas veces se puede usar el formulario y cuánto duran los enlaces.') },
  { id: 'game', title: t('Spel', 'Game', 'Juego'),
    intro: t('Spelers, bewaartermijnen, scorebordlinks, de grenzen van een quiz en welke weergaven en minigames beschikbaar zijn.',
      'Players, retention, scoreboard links, the limits of a quiz and which displays and mini-games are available.', 'Participantes, plazos de conservación, enlaces de marcador, los límites de un concurso y qué presentaciones y minijuegos están disponibles.') },
  { id: 'features', title: t('Functies en noodknoppen', 'Features and kill switches', 'Funciones y paradas de emergencia'),
    intro: t('Zet functies aan of uit. Een noodknop pauzeert alleen iets nieuws: lopende avonden gaan door en bezoekers zien een vriendelijk bericht.',
      'Switch features on or off. A kill switch only pauses something new: running evenings carry on and visitors see a friendly message.',
      'Activa o desactiva funciones. Una parada de emergencia solo pausa algo nuevo: las veladas en curso continúan y los visitantes ven un mensaje amable.') },
  { id: 'assistant', title: 'Assistmate',
    intro: t('Dagelijkse limieten per account en voor iedereen samen, en het denkniveau. Het maandbudget staat in het tabblad Assistmate.',
      'Daily limits per account and for everyone together, and the reasoning level. The monthly budget is in the Assistmate tab.',
      'Límites diarios por cuenta y para todos juntos, y el nivel de razonamiento. El presupuesto mensual está en la pestaña Assistmate.') },
  { id: 'chat', title: t('Hulp-chat en e-mail', 'Support chat and email', 'Chat de ayuda y correo'),
    intro: t('De grenzen van de hulp-chat en het aantal bevestigingsmails per uur.', 'The limits of the support chat and the number of confirmation emails per hour.',
      'Los límites del chat de ayuda y el número de correos de confirmación por hora.') },
  { id: 'limits', title: t('Limieten', 'Limits', 'Límites'),
    intro: t('Het aantal verzoeken per minuut per IP-adres, per onderdeel van de app. Te laag zetten kan gewone bezoekers blokkeren; beheeracties hebben een ondergrens.',
      'The number of requests per minute per IP address, per part of the app. Setting it too low can block ordinary visitors; admin actions have a floor.',
      'El número de solicitudes por minuto y dirección IP, por cada parte de la app. Un valor demasiado bajo puede bloquear a visitantes normales; las acciones de administración tienen un mínimo.') },
];

const emergencyKeys = ['pauseRooms', 'pauseJoining', 'pauseMiniGames', 'pauseContact'];

export function fieldText(key: string): Text {
  if (key.startsWith('rate.')) return { label: rateLabels[key.slice(5)] ?? key.slice(5), unit: perMinute };
  return texts[key] ?? { label: key };
}

const format = (value: number) => value.toLocaleString(locale);
const onOff = (on: boolean) => on ? t('aan', 'on', 'activado') : t('uit', 'off', 'desactivado');
const when = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

const toDraft = (value: SiteValue): Draft => typeof value === 'number' ? String(value) : value;
const sameDraft = (a: Draft, b: Draft) => Array.isArray(a) && Array.isArray(b)
  ? a.length === b.length && a.every(item => b.includes(item)) : a === b;

function problemOf(field: SiteFieldView, draft: Draft) {
  if (field.kind !== 'number') return '';
  const text = String(draft).trim();
  return /^\d{1,12}$/.test(text) && Number(text) >= (field.min ?? 0) && Number(text) <= (field.max ?? 0) ? ''
    : tr(`Kies een geheel getal van ${format(field.min ?? 0)} tot ${format(field.max ?? 0)}.`, `Choose a whole number from ${format(field.min ?? 0)} to ${format(field.max ?? 0)}.`,
      `Elige un número entero de ${format(field.min ?? 0)} a ${format(field.max ?? 0)}.`);
}

function payload(field: SiteFieldView, draft: Draft): unknown {
  if (sameDraft(draft, toDraft(field.default))) return null;
  return field.kind === 'number' ? Number(String(draft).trim()) : draft;
}

function optionLabel(key: string, option: string, games: MiniGameDefinition[]) {
  if (key === 'miniGamesOff') {
    const game = games.find(candidate => candidate.id === option);
    return game ? tr(game.name, game.englishName, game.spanishName ?? game.englishName) : option;
  }
  const options = key === 'answerStylesOff' ? answerStyleOptions : revealStyleOptions;
  return options.find(candidate => candidate.id === option)?.label ?? option;
}

function describe(field: SiteFieldView, value: SiteValue, games: MiniGameDefinition[]) {
  if (typeof value === 'boolean') return onOff(value);
  if (Array.isArray(value)) return value.length === 0 ? t('alles aan', 'all on', 'todo activado')
    : `${t('uit', 'off', 'desactivado')}: ${value.map(option => optionLabel(field.key, option, games)).join(', ')}`;
  if (typeof value === 'number') return format(value);
  return field.key === 'assistantReasoning' ? reasoningLabels[value] ?? value : value;
}

function Control({ field, draft, change, games, invalid }: {
  field: SiteFieldView; draft: Draft; change: (value: Draft) => void; games: MiniGameDefinition[]; invalid: boolean;
}) {
  const id = `sitecfg-${field.key}`;
  if (field.kind === 'number') return <input id={id} type="text" inputMode="numeric" autoComplete="off" value={String(draft)}
    aria-invalid={invalid || undefined} aria-describedby={`${id}-meta`} onChange={event => change(event.target.value)} />;
  if (field.kind === 'switch') return <label className="sitecfg-toggle"><input id={id} type="checkbox" checked={draft === true} aria-describedby={`${id}-meta`}
    onChange={event => change(event.target.checked)} /><span>{draft === true ? t('Aan', 'On', 'Activado') : t('Uit', 'Off', 'Desactivado')}</span></label>;
  if (field.kind === 'choice') return <select id={id} value={String(draft)} aria-describedby={`${id}-meta`} onChange={event => change(event.target.value)}>
    {(field.options ?? []).map(option => <option key={option} value={option}>{reasoningLabels[option] ?? option}</option>)}
  </select>;
  const off = Array.isArray(draft) ? draft : [];
  return <ul className="sitecfg-flags" id={id} aria-describedby={`${id}-meta`}>{(field.options ?? []).map(option => <li key={option}>
    <label className="sitecfg-toggle"><input type="checkbox" data-option={option} checked={!off.includes(option)}
      onChange={event => change(event.target.checked ? off.filter(item => item !== option) : [...off, option])} />
    <span>{optionLabel(field.key, option, games)}</span></label></li>)}</ul>;
}

function FieldRow({ field, draft, change, games }: { field: SiteFieldView; draft: Draft; change: (value: Draft) => void; games: MiniGameDefinition[] }) {
  const text = fieldText(field.key);
  const id = `sitecfg-${field.key}`;
  const problem = problemOf(field, draft);
  const changed = !sameDraft(draft, toDraft(field.value));
  const atDefault = sameDraft(draft, toDraft(field.default));
  const bounds = field.kind === 'number' ? ` · ${t('Toegestaan', 'Allowed', 'Permitido')}: ${format(field.min ?? 0)}–${format(field.max ?? 0)}` : '';
  return <li className="sitecfg-field" data-field={field.key} data-changed={changed || undefined} data-overridden={field.overridden || undefined}>
    <div className="sitecfg-name">
      {field.kind === 'flags' ? <span className="sitecfg-label">{text.label}</span> : <label className="sitecfg-label" htmlFor={id}>{text.label}</label>}
      {text.hint && <small className="muted">{text.hint}</small>}
    </div>
    <div className="sitecfg-control">
      <Control field={field} draft={draft} change={change} games={games} invalid={Boolean(problem)} />
      {text.unit && <small className="muted">{text.unit}</small>}
    </div>
    <div className="sitecfg-side">
      <button type="button" className="button" disabled={atDefault} onClick={() => change(toDraft(field.default))}
        aria-label={`${t('Standaardwaarde terugzetten', 'Reset to default', 'Restablecer el valor por defecto')}: ${text.label}`}>
        {t('Standaard', 'Default', 'Por defecto')}
      </button>
    </div>
    <p className="sitecfg-meta muted" id={`${id}-meta`}>
      <span data-part="current">{t('Nu', 'Now', 'Ahora')}: {describe(field, field.value, games)}</span>
      {' · '}<span data-part="default">{t('Standaard', 'Default', 'Por defecto')}: {describe(field, field.default, games)}</span>{bounds}
      {changed && <> · <strong>{t('Niet opgeslagen', 'Not saved', 'Sin guardar')}</strong></>}
    </p>
    {problem && <p className="error sitecfg-problem" role="alert">{problem}</p>}
  </li>;
}

export function AdminSettings() {
  const [view, setView] = useState<SiteSettingsView | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [games, setGames] = useState<MiniGameDefinition[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);
  const current = useRef<SiteSettingsView | null>(null);

  function adopt(next: SiteSettingsView, only?: string) {
    const previous = current.current;
    current.current = next;
    setView(next);
    setDrafts(old => {
      const fresh: Record<string, Draft> = {};
      for (const field of next.fields) {
        const keep = only !== undefined && field.section !== only && previous && old[field.key] !== undefined;
        fresh[field.key] = keep ? old[field.key] : toDraft(field.value);
      }
      return fresh;
    });
  }

  async function load() {
    adopt(await hostApi.siteSettings());
    setConflict(false);
  }

  useEffect(() => {
    void load().catch(reason => setError(errorMessage(reason)));
    void hostApi.miniGames().then(setGames).catch(() => undefined);
  }, []);

  const dirtyIn = (section: string) => view?.fields.filter(field => field.section === section && drafts[field.key] !== undefined &&
    !sameDraft(drafts[field.key], toDraft(field.value))) ?? [];
  const anyDirty = sections.some(section => dirtyIn(section.id).length > 0);

  async function save(section: string) {
    if (!view) return;
    const changed = dirtyIn(section);
    if (changed.some(field => problemOf(field, drafts[field.key]))) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const values = Object.fromEntries(changed.map(field => [field.key, payload(field, drafts[field.key])]));
      adopt(await hostApi.saveSiteSettings(section, values, view.version), section);
      setMessage(tr(`Opgeslagen: ${sections.find(item => item.id === section)?.title}.`, `Saved: ${sections.find(item => item.id === section)?.title}.`,
        `Guardado: ${sections.find(item => item.id === section)?.title}.`));
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        setConflict(true);
        setError(t('De instellingen zijn intussen gewijzigd. Laad de nieuwste versie voordat je opnieuw opslaat.',
          'The settings were changed in the meantime. Load the latest version before saving again.',
          'Los ajustes se han cambiado entretanto. Carga la última versión antes de volver a guardar.'));
      } else setError(errorMessage(reason));
    } finally { setBusy(false); }
  }

  async function reload() {
    if (anyDirty && !await confirmDialog(t('Niet-opgeslagen wijzigingen weggooien en de nieuwste versie laden?', 'Discard unsaved changes and load the latest version?',
      '¿Descartar los cambios sin guardar y cargar la última versión?'), t('Weggooien en laden', 'Discard and load', 'Descartar y cargar'))) return;
    setBusy(true);
    setError('');
    setMessage('');
    load().catch(reason => setError(errorMessage(reason))).finally(() => setBusy(false));
  }

  const paused = view?.fields.filter(field => emergencyKeys.includes(field.key) && field.value === true) ?? [];
  return <div className="sitecfg-stack">
    <section className="panel sitecfg-intro">
      <h2>{t('Instellingen', 'Settings', 'Ajustes')}</h2>
      <p className="muted mt-2">{t('Hier bepaal je de grenzen en schakelaars van Roundmates. Een wijziging werkt direct voor nieuwe handelingen; lopende avonden en bestaande quizzen blijven gewoon werken. Elke wijziging komt in het tabblad Activiteit.',
        'Set the limits and switches of Roundmates here. A change applies at once to anything new; running evenings and existing quizzes keep working. Every change shows up in the Activity tab.',
        'Aquí defines los límites e interruptores de Roundmates. Un cambio se aplica al instante a lo nuevo; las veladas en curso y los concursos existentes siguen funcionando. Cada cambio aparece en la pestaña Actividad.')}</p>
      <div className="sitecfg-actions">
        <button type="button" className="button" disabled={busy} onClick={reload}>{t('Nieuwste versie laden', 'Load latest version', 'Cargar la última versión')}</button>
      </div>
      {paused.length > 0 && <p className="sitecfg-alert" role="status" data-testid="sitecfg-paused">
        <strong>{t('Noodknop actief', 'Kill switch active', 'Parada de emergencia activa')}:</strong>{' '}{paused.map(field => fieldText(field.key).label).join(', ')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {conflict && <p><button type="button" className="button primary" disabled={busy} onClick={reload}>{t('Nieuwste instellingen laden', 'Load the latest settings', 'Cargar los ajustes más recientes')}</button></p>}
    </section>
    {!view && !error && <p role="status" className="muted">{t('Instellingen laden…', 'Loading settings…', 'Cargando ajustes…')}</p>}
    {view && sections.map(section => {
      const fields = view.fields.filter(field => field.section === section.id);
      const dirty = dirtyIn(section.id);
      const invalid = dirty.some(field => problemOf(field, drafts[field.key]));
      const rows = (list: SiteFieldView[]) => <ul className="sitecfg-fields">{list.map(field => <FieldRow key={field.key} field={field} games={games}
        draft={drafts[field.key] ?? toDraft(field.value)} change={value => setDrafts(old => ({ ...old, [field.key]: value }))} />)}</ul>;
      return <section key={section.id} className="panel sitecfg-section" id={`sitecfg-section-${section.id}`} aria-labelledby={`sitecfg-title-${section.id}`} data-section={section.id}>
        <div className="sitecfg-head">
          <h3 id={`sitecfg-title-${section.id}`}>{section.title}</h3>
        </div>
        <p className="muted">{section.intro}</p>
        {section.id === 'features'
          ? <>
            <h4 className="sitecfg-subtitle">{t('Functies', 'Features', 'Funciones')}</h4>
            {rows(fields.filter(field => !emergencyKeys.includes(field.key)))}
            <h4 className="sitecfg-subtitle">{t('Noodknoppen', 'Kill switches', 'Paradas de emergencia')}</h4>
            {rows(fields.filter(field => emergencyKeys.includes(field.key)))}
          </>
          : rows(fields)}
        <div className="sitecfg-actions">
          <button type="button" className="button primary" data-save={section.id} disabled={busy || dirty.length === 0 || invalid || conflict}
            onClick={() => void save(section.id)}>
            {tr(`${section.title} opslaan`, `Save ${section.title}`, `Guardar ${section.title}`)}
          </button>
          {dirty.length > 0 && <span className="muted" role="status">{tr(`${dirty.length} niet opgeslagen`, `${dirty.length} unsaved`, `${dirty.length} sin guardar`)}</span>}
        </div>
      </section>;
    })}
  </div>;
}

const auditValue = (value: string) => value === 'aan' ? t('aan', 'on', 'activado') : value === 'uit' ? t('uit', 'off', 'desactivado')
  : value === '-' ? t('geen', 'none', 'ninguno') : value;

/** The newest changes to the site settings, in the Activity tab next to the account trail. */
export function SiteAuditList() {
  const [entries, setEntries] = useState<SiteAuditEntry[] | null>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => { hostApi.siteAudit().then(setEntries).catch(reason => setFailed(errorMessage(reason))); }, []);
  return <section className="panel sitecfg-audit" aria-labelledby="sitecfg-audit-title">
    <h2 id="sitecfg-audit-title">{t('Wijzigingen in instellingen', 'Settings changes', 'Cambios en los ajustes')}</h2>
    <p className="muted mt-2">{t('Wie wat wijzigde, van welke waarde naar welke, nieuwste bovenaan.', 'Who changed what, from which value to which, newest first.',
      'Quién cambió qué, de qué valor a cuál, empezando por lo más reciente.')}</p>
    {failed && <p role="alert" className="error">{failed}</p>}
    {!entries && !failed && <p role="status" className="muted">{t('Laden…', 'Loading…', 'Cargando…')}</p>}
    {entries?.length === 0 && <p className="muted">{t('Nog geen wijzigingen.', 'No changes yet.', 'Todavía no hay cambios.')}</p>}
    {entries && entries.length > 0 && <ul className="admin-list sitecfg-log">{entries.map((entry, index) => <li key={index} className="sitecfg-log-row" data-kind={entry.kind}>
      <strong data-part="field">{entry.kind === 'notice' ? noticeSectionLabel(entry.section) : fieldText(entry.field).label}</strong>
      <span data-part="change">{entry.kind === 'notice' ? `${noticeTrailText(entry.old)} → ${noticeTrailText(entry.new)}` : `${auditValue(entry.old)} → ${auditValue(entry.new)}`}</span>
      <span className="muted" data-part="actor">{t('Beheerder', 'Administrator', 'Administrador')} {entry.actor}</span>
      <time dateTime={entry.occurredUtc}>{when(entry.occurredUtc)}</time>
    </li>)}</ul>}
  </section>;
}
