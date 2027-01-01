import { useEffect, useState } from 'react';
import { ApiError, errorMessage, hostApi } from './api';
import { locale, tr } from './language';
import { audienceLabels, severityLabels, statusLabels } from './noticeText';
import { maintenanceText } from './maintenanceText';
import { NoticeStrip } from './SiteNotice';
import './noticeadm.css';

export type NoticeAnnouncementView = {
  text: Record<string, string>; severity: 'info' | 'warning'; audience: 'quizmasters' | 'players' | 'everyone';
  startsUtc: string | null; endsUtc: string | null; revision: string; status: 'scheduled' | 'live' | 'ended';
};
export type NoticeView = {
  version: string; maxText: number; announcement: NoticeAnnouncementView | null;
  maintenance: { sinceUtc: string; untilUtc: string | null; active: boolean } | null;
};
export type NoticeDraft = { text: Record<string, string>; severity: string; audience: string; startsUtc: string | null; endsUtc: string | null };

const languages = ['nl', 'en', 'es'] as const;
const languageNames: Record<string, string> = { nl: 'Nederlands', en: 'English', es: 'Español' };
const pad = (value: number) => String(value).padStart(2, '0');
const toInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const fromInput = (value: string) => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null;
const moment = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

type Form = { nl: string; en: string; es: string; severity: string; audience: string; starts: string; ends: string };
const blank: Form = { nl: '', en: '', es: '', severity: 'info', audience: 'everyone', starts: '', ends: '' };
const formOf = (announcement: NoticeAnnouncementView | null): Form => announcement ? {
  nl: announcement.text.nl ?? '', en: announcement.text.en ?? '', es: announcement.text.es ?? '', severity: announcement.severity,
  audience: announcement.audience, starts: toInput(announcement.startsUtc), ends: toInput(announcement.endsUtc),
} : blank;
const draftOf = (form: Form): NoticeDraft => ({
  text: { nl: form.nl.trim(), en: form.en.trim(), es: form.es.trim() }, severity: form.severity, audience: form.audience,
  startsUtc: fromInput(form.starts), endsUtc: fromInput(form.ends),
});

function period(announcement: { startsUtc: string | null; endsUtc: string | null }) {
  const { startsUtc, endsUtc } = announcement;
  if (!startsUtc && !endsUtc) return tr('zonder einddatum', 'no end date', 'sin fecha de fin');
  if (startsUtc && endsUtc) return `${moment(startsUtc)} – ${moment(endsUtc)}`;
  return startsUtc ? tr(`vanaf ${moment(startsUtc)}`, `from ${moment(startsUtc)}`, `desde ${moment(startsUtc)}`)
    : tr(`tot ${moment(endsUtc!)}`, `until ${moment(endsUtc!)}`, `hasta ${moment(endsUtc!)}`);
}

export function AdminNotice() {
  const [view, setView] = useState<NoticeView | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [until, setUntil] = useState('');
  const [previewed, setPreviewed] = useState<{ key: string; shown: NoticeAnnouncementView } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);

  async function load(fill: boolean) {
    const next = await hostApi.notice();
    setView(next);
    setConflict(false);
    if (fill) {
      // The first load must not wipe text typed while it was still on its way.
      setForm(old => old === blank ? formOf(next.announcement) : old);
      setUntil(old => old || toInput(next.maintenance?.active ? next.maintenance.untilUtc : null));
    }
  }
  useEffect(() => { void load(true).catch(reason => setError(errorMessage(reason))); }, []);

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      setMessage(done);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        setConflict(true);
        setError(tr('De aankondiging is intussen gewijzigd. Laad de nieuwste versie en probeer het daarna opnieuw; je tekst blijft in het formulier staan.',
          'The announcement was changed in the meantime. Load the latest version and try again; your text stays in the form.',
          'El anuncio se ha cambiado entretanto. Carga la última versión e inténtalo de nuevo; tu texto se queda en el formulario.'));
      } else setError(errorMessage(reason));
    } finally { setBusy(false); }
  }

  const max = view?.maxText ?? 280;
  const draft = draftOf(form);
  const key = JSON.stringify(draft);
  const problems: string[] = [];
  if (!form.nl.trim()) problems.push(tr('Vul de Nederlandse tekst in.', 'Fill in the Dutch text.', 'Escribe el texto en neerlandés.'));
  for (const code of languages) if (form[code].trim().length > max)
    problems.push(tr(`De ${languageNames[code]}-tekst is te lang (maximaal ${max} tekens).`, `The ${languageNames[code]} text is too long (at most ${max} characters).`,
      `El texto en ${languageNames[code]} es demasiado largo (máximo ${max} caracteres).`));
  if (draft.startsUtc && draft.endsUtc && draft.endsUtc <= draft.startsUtc)
    problems.push(tr('De einddatum moet na de begindatum liggen.', 'The end must be after the start.', 'El fin debe ser posterior al inicio.'));
  if (draft.endsUtc && Date.parse(draft.endsUtc) <= Date.now())
    problems.push(tr('De einddatum ligt in het verleden.', 'The end date is in the past.', 'La fecha de fin ya ha pasado.'));
  const change = (patch: Partial<Form>) => setForm(old => ({ ...old, ...patch }));
  const canPublish = view !== null && previewed?.key === key && problems.length === 0 && !conflict;
  const announcement = view?.announcement ?? null;
  const maintenance = view?.maintenance ?? null;
  const anything = announcement !== null || maintenance !== null;

  return <div className="noticeadm-stack">
    <section className="panel noticeadm-section" aria-labelledby="noticeadm-status-title">
      <h2 id="noticeadm-status-title">{tr('Aankondiging en onderhoud', 'Announcement and maintenance', 'Anuncio y mantenimiento')}</h2>
      <p className="muted">{tr('Toon een korte mededeling bovenaan de pagina\'s of zet Roundmates in onderhoud. Tijdens onderhoud kunnen er geen nieuwe kamers en aanvragen starten; lopende avonden en jouw eigen aanmelding blijven gewoon werken.',
        'Show a short notice at the top of the pages, or put Roundmates in maintenance. During maintenance no new rooms or requests can start; running evenings and your own sign-in keep working.',
        'Muestra un aviso breve en la parte superior de las páginas o pon Roundmates en mantenimiento. Durante el mantenimiento no pueden empezar salas ni solicitudes nuevas; las veladas en curso y tu propio inicio de sesión siguen funcionando.')}</p>
      {!view && !error && <p role="status" className="muted">{tr('Laden…', 'Loading…', 'Cargando…')}</p>}
      {view && <dl className="noticeadm-state">
        <div data-part="announcement">
          <dt>{tr('Aankondiging', 'Announcement', 'Anuncio')}</dt>
          <dd data-status={announcement?.status ?? 'off'}>
            <strong>{statusLabels[announcement?.status ?? 'off']}</strong>
            {announcement && <span className="muted"> · {audienceLabels[announcement.audience]} · {severityLabels[announcement.severity]} · {period(announcement)}</span>}
          </dd>
        </div>
        <div data-part="maintenance">
          <dt>{tr('Onderhoudsmodus', 'Maintenance mode', 'Modo de mantenimiento')}</dt>
          <dd data-status={maintenance?.active ? 'live' : maintenance ? 'ended' : 'off'}>
            <strong>{maintenance?.active ? tr('Aan', 'On', 'Activado') : maintenance ? statusLabels.ended : statusLabels.off}</strong>
            {maintenance?.active && <span className="muted"> · {maintenance.untilUtc ? tr(`tot ${moment(maintenance.untilUtc)}`, `until ${moment(maintenance.untilUtc)}`, `hasta ${moment(maintenance.untilUtc)}`)
              : tr('zonder einddatum', 'no end time', 'sin hora de fin')}</span>}
          </dd>
        </div>
      </dl>}
      <div className="noticeadm-actions">
        <button type="button" className="button primary" data-testid="noticeadm-stop" disabled={busy || !anything}
          onClick={() => void run(async () => setView(await hostApi.stopNotice()), tr('Alles is gestopt: geen aankondiging en geen onderhoud.', 'Everything is stopped: no announcement and no maintenance.', 'Todo está detenido: sin anuncio y sin mantenimiento.'))}>
          {tr('Alles stoppen', 'Stop everything', 'Detener todo')}
        </button>
        <button type="button" className="button" disabled={busy} onClick={() => void run(() => load(false), tr('Bijgewerkt.', 'Refreshed.', 'Actualizado.'))}>
          {tr('Status vernieuwen', 'Refresh status', 'Actualizar estado')}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {conflict && <p><button type="button" className="button primary" disabled={busy} onClick={() => void run(() => load(false),
        tr('De nieuwste versie is geladen.', 'The latest version is loaded.', 'Se ha cargado la última versión.'))}>
        {tr('Nieuwste versie laden', 'Load the latest version', 'Cargar la última versión')}</button></p>}
    </section>

    <section className="panel noticeadm-section" aria-labelledby="noticeadm-form-title" data-section="announcement">
      <h3 id="noticeadm-form-title">{tr('Aankondiging', 'Announcement', 'Anuncio')}</h3>
      <p className="muted">{tr(`Alleen tekst: geen opmaak, geen links. Maximaal ${max} tekens per taal. Een taal zonder eigen tekst toont de Nederlandse tekst.`,
        `Plain text only: no formatting, no links. At most ${max} characters per language. A language without its own text shows the Dutch text.`,
        `Solo texto: sin formato ni enlaces. Máximo ${max} caracteres por idioma. Un idioma sin texto propio muestra el texto en neerlandés.`)}</p>
      <div className="noticeadm-form">
        {languages.map(code => <label key={code} className="noticeadm-field">
          <span>{languageNames[code]}{code === 'nl' ? ` (${tr('verplicht', 'required', 'obligatorio')})` : ` (${tr('optioneel', 'optional', 'opcional')})`}</span>
          <textarea name={`text-${code}`} rows={3} value={form[code]} onChange={event => change({ [code]: event.target.value })} aria-describedby={`noticeadm-count-${code}`} />
          <small className="muted" id={`noticeadm-count-${code}`} data-over={form[code].trim().length > max || undefined}>{form[code].trim().length} / {max}</small>
        </label>)}
        <label className="noticeadm-field">
          <span>{tr('Ernst', 'Severity', 'Gravedad')}</span>
          <select name="severity" value={form.severity} onChange={event => change({ severity: event.target.value })}>
            {Object.entries(severityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="noticeadm-field">
          <span>{tr('Voor wie', 'Audience', 'Audiencia')}</span>
          <select name="audience" value={form.audience} onChange={event => change({ audience: event.target.value })}>
            {Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="noticeadm-field">
          <span>{tr('Zichtbaar vanaf (optioneel)', 'Visible from (optional)', 'Visible desde (opcional)')}</span>
          <input name="starts" type="datetime-local" value={form.starts} onChange={event => change({ starts: event.target.value })} />
        </label>
        <label className="noticeadm-field">
          <span>{tr('Zichtbaar tot (optioneel)', 'Visible until (optional)', 'Visible hasta (opcional)')}</span>
          <input name="ends" type="datetime-local" value={form.ends} onChange={event => change({ ends: event.target.value })} />
        </label>
      </div>
      {problems.length > 0 && <ul className="error noticeadm-problems" role="alert">{problems.map(problem => <li key={problem}>{problem}</li>)}</ul>}
      <div className="noticeadm-actions">
        <button type="button" className="button" data-testid="noticeadm-preview" disabled={busy || problems.length > 0}
          onClick={() => void run(async () => {
            const shown = await hostApi.previewNotice(draft);
            setPreviewed({ key, shown });
          }, tr('Zo ziet het eruit. Controleer het en publiceer daarna.', 'This is how it will look. Check it, then publish.', 'Así se verá. Compruébalo y publícalo.'))}>
          {tr('Voorbeeld tonen', 'Show preview', 'Ver vista previa')}
        </button>
        <button type="button" className="button primary" data-testid="noticeadm-publish" disabled={busy || !canPublish}
          onClick={() => void run(async () => {
            if (!view) return;
            setView(await hostApi.publishNotice(draft, view.version));
            setPreviewed(null);
          }, tr('De aankondiging is gepubliceerd.', 'The announcement is published.', 'El anuncio está publicado.'))}>
          {tr('Publiceren', 'Publish', 'Publicar')}
        </button>
        {!canPublish && problems.length === 0 && view && <span className="muted">{tr('Toon eerst het voorbeeld.', 'Show the preview first.', 'Primero muestra la vista previa.')}</span>}
      </div>
      {previewed && previewed.key === key && <div className="noticeadm-preview" data-testid="noticeadm-previewed" aria-label={tr('Voorbeeld', 'Preview', 'Vista previa')} role="group">
        <p className="muted">{tr('Voorbeeld', 'Preview', 'Vista previa')}: {audienceLabels[previewed.shown.audience]} · {severityLabels[previewed.shown.severity]} · {period(previewed.shown)}</p>
        {languages.map(code => <div key={code} data-preview-language={code}>
          <small className="muted">{languageNames[code]}{previewed.shown.text[code] ? '' : ` — ${tr('toont de Nederlandse tekst', 'shows the Dutch text', 'muestra el texto en neerlandés')}`}</small>
          <NoticeStrip kind="announcement" severity={previewed.shown.severity}>{previewed.shown.text[code] || previewed.shown.text.nl}</NoticeStrip>
        </div>)}
      </div>}
    </section>

    <section className="panel noticeadm-section" aria-labelledby="noticeadm-maintenance-title" data-section="maintenance">
      <h3 id="noticeadm-maintenance-title">{tr('Onderhoudsmodus', 'Maintenance mode', 'Modo de mantenimiento')}</h3>
      <p className="muted">{tr('Nieuwe kamers en nieuwe aanvragen worden geweigerd met een vriendelijke melding. Wie al speelt, speelt gewoon door. Zonder eindtijd blijft onderhoud aan tot je het stopt; met eindtijd stopt het vanzelf (maximaal 14 dagen vooruit).',
        'New rooms and new requests are refused with a friendly message. Anyone already playing carries on. Without an end time maintenance stays on until you stop it; with one it ends by itself (up to 14 days ahead).',
        'Las salas y solicitudes nuevas se rechazan con un mensaje amable. Quien ya está jugando sigue. Sin hora de fin el mantenimiento continúa hasta que lo detengas; con hora de fin termina solo (hasta 14 días).')}</p>
      <label className="noticeadm-field">
        <span>{tr('Verwachte eindtijd (optioneel)', 'Expected end time (optional)', 'Hora de fin prevista (opcional)')}</span>
        <input name="until" type="datetime-local" value={until} onChange={event => setUntil(event.target.value)} />
      </label>
      <div className="noticeadm-preview" data-testid="noticeadm-maintenance-preview">
        <p className="muted">{tr('Zo ziet het eruit', 'This is how it looks', 'Así se verá')}</p>
        <NoticeStrip kind="maintenance" severity="warning">{maintenanceText(fromInput(until))}</NoticeStrip>
      </div>
      <div className="noticeadm-actions">
        <button type="button" className="button primary" data-testid="noticeadm-maintenance-start" disabled={busy || !view || conflict}
          onClick={() => void run(async () => { if (view) setView(await hostApi.startMaintenance(fromInput(until), view.version)); },
            tr('Onderhoud staat aan.', 'Maintenance is on.', 'El mantenimiento está activado.'))}>
          {maintenance?.active ? tr('Eindtijd bijwerken', 'Update end time', 'Actualizar hora de fin') : tr('Onderhoud aanzetten', 'Start maintenance', 'Activar mantenimiento')}
        </button>
      </div>
    </section>
  </div>;
}
