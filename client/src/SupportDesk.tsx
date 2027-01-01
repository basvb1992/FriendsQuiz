import { useEffect, useRef, useState } from 'react';
import { ApiError, errorMessage, hostApi, type AdminHelp, type MiniGameDefinition, type Quiz, type QuizRevision, type SavedQuiz,
  type SupportEvent, type SupportItem, type SupportQuiz, type SupportStatus } from './api';
import { applyRevision, fingerprint, type RevisionTarget } from './assistantRevision';
import { EmptyArt } from './BrandArt';
import type { BrandArtId } from './brandArt.generated';
import { questionsLabel, QuizEditor, roundsLabel } from './HostDashboard';
import { locale, tr } from './language';
import { ChatBadge, SupportChatPanel } from './SupportChat';
import { confirmDialog } from './confirm';

type Working = {
  owner: string; ownerName: string; id: string; version: string; status: SupportStatus; adminHelp: AdminHelp | null;
  quiz: Quiz; initial: Quiz; key: number; conflict: boolean;
};

// The quiz an administrator is helping with. It lives in the console, so the one assistant and the editor always see the same working copy.
export function useSupportSession() {
  const [session, setSession] = useState<Working | null>(null);
  const dirty = session !== null && session.quiz !== session.initial;

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return {
    session, dirty,
    // Fresh data from the server replaces everything, including the editor fields.
    begin: (opened: SupportQuiz) => setSession(current => ({
      owner: opened.owner, ownerName: opened.ownerName, id: opened.saved.id, version: opened.saved.version, status: opened.status,
      adminHelp: opened.saved.adminHelp ?? null, quiz: opened.saved.quiz, initial: opened.saved.quiz, key: (current?.key ?? 0) + 1, conflict: false,
    })),
    edit: (quiz: Quiz) => setSession(current => current ? { ...current, quiz } : current),
    // After a save the editor keeps its fields (and the place in the form); only the stored state moves along.
    saved: (stored: SavedQuiz) => setSession(current => current && current.id === stored.id
      ? { ...current, quiz: stored.quiz, initial: stored.quiz, version: stored.version, adminHelp: stored.adminHelp ?? null, conflict: false } : current),
    conflicted: () => setSession(current => current ? { ...current, conflict: true } : current),
    marked: (status: SupportStatus) => setSession(current => current ? { ...current, status } : current),
    end: () => setSession(null),
    baseOf: (id?: string) => session && session.id === id ? session.quiz : null,
    // The proposal only becomes unsaved changes in the working copy; saving stays the administrator's own step.
    apply: (revision: QuizRevision, target: RevisionTarget) => {
      if (!session || session.id !== target.id || fingerprint(session.quiz) !== target.fingerprint) return false;
      setSession({ ...session, quiz: applyRevision(session.quiz, revision), key: session.key + 1 });
      return true;
    },
    // Undo: only while the working copy still holds exactly the changes that were applied.
    restore: (target: RevisionTarget, expected: string, quiz: Quiz) => {
      if (!session || session.id !== target.id || fingerprint(session.quiz) !== expected) return false;
      setSession({ ...session, quiz, key: session.key + 1 });
      return true;
    },
  };
}

export type SupportSessionApi = ReturnType<typeof useSupportSession>;

type Filter = SupportStatus | 'all';
type Sort = 'waiting' | 'recent' | 'owner';

const stamp = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
const languageNames: Record<string, string> = { nl: 'Nederlands', en: 'English', es: 'Español' };
const statusLabels: Record<SupportStatus, string> = {
  open: tr('Te doen', 'To do', 'Pendiente'),
  done: tr('Klaar', 'Done', 'Hecho'),
};
const statusGlyphs: Record<SupportStatus, string> = { open: '…', done: '✓' };
const eventLabels: Record<SupportEvent['action'], string> = {
  opened: tr('Quiz geopend', 'Quiz opened', 'Concurso abierto'),
  saved: tr('Wijzigingen opgeslagen', 'Changes saved', 'Cambios guardados'),
  done: tr('Gemarkeerd als klaar', 'Marked as done', 'Marcado como hecho'),
  reopened: tr('Weer opengezet', 'Reopened', 'Reabierto'),
  granted: tr('Quizmaster deelt de quiz', 'Quizmaster shared the quiz', 'El anfitrión comparte el concurso'),
  revoked: tr('Quizmaster stopte het delen', 'Quizmaster stopped sharing', 'El anfitrión dejó de compartir'),
};
const viaLabels: Record<SupportEvent['via'], string> = {
  editor: tr('in de editor', 'in the editor', 'en el editor'),
  assistant: tr('via Assistmate', 'via Assistmate', 'con Assistmate'),
  owner: '',
};

const confirmDiscard = () => confirmDialog(tr('Niet-opgeslagen wijzigingen weggooien?', 'Discard unsaved changes?', '¿Descartar los cambios sin guardar?'),
  tr('Weggooien', 'Discard', 'Descartar'));
// Longest waiting first, with unread messages and quizzes nobody has opened yet ahead of the rest.
const waited = (item: SupportItem) => Date.parse(item.sharedUtc ?? item.updatedUtc);
const sorters: Record<Sort, (a: SupportItem, b: SupportItem) => number> = {
  waiting: (a, b) => Number(b.chat?.unread === true) - Number(a.chat?.unread === true)
    || Number(a.openedUtc !== null) - Number(b.openedUtc !== null) || waited(a) - waited(b),
  recent: (a, b) => waited(b) - waited(a),
  owner: (a, b) => a.ownerName.localeCompare(b.ownerName, locale) || waited(a) - waited(b),
};

function Empty({ title, art, children }: { title: string; art?: BrandArtId; children?: string }) {
  const text = <><p><strong>{title}</strong></p>{children && <p className="muted">{children}</p>}</>;
  return art
    ? <div className="admin-empty empty-art-row"><EmptyArt id={art} /><div>{text}</div></div>
    : <div className="admin-empty">{text}</div>;
}

function StatusChip({ status }: { status: SupportStatus }) {
  return <span className="admin-badge" data-support={status}><span aria-hidden="true">{statusGlyphs[status]}</span>{statusLabels[status]}</span>;
}

function SupportCard({ item, busy, open, mark }: { item: SupportItem; busy: boolean; open: () => void; mark: (status: SupportStatus) => void }) {
  const ready = !item.draft || item.complete;
  const who = item.ownerName !== item.owner ? `${item.ownerName} (@${item.owner})` : item.ownerName;
  return <li className="admin-request support-card" data-status={item.status}>
    <div className="admin-request-head">
      <h3>{item.title}</h3>
      <span className="support-chips">
        <StatusChip status={item.status} />
        {item.openedUtc === null && <span className="admin-badge" data-support="new"><span aria-hidden="true">★</span>{tr('Nieuw', 'New', 'Nuevo')}</span>}
        <ChatBadge summary={item.chat} />
      </span>
    </div>
    <p className="muted">{who} · {languageNames[item.language] ?? item.language} · {roundsLabel(item.rounds)} · {questionsLabel(item.questions)}</p>
    <p><span className="admin-badge" data-support={ready ? 'ready' : 'todo'}><span aria-hidden="true">{ready ? '✓' : '!'}</span>{!item.draft
      ? tr('Gepubliceerd', 'Published', 'Publicado')
      : item.complete ? tr('Concept, klaar om te publiceren', 'Draft, ready to publish', 'Borrador, listo para publicar')
        : tr('Concept, nog niet af', 'Draft, not finished', 'Borrador, sin terminar')}</span></p>
    {item.note && <blockquote className="admin-message">
      <span className="support-note-label">{tr(`Opmerking van ${item.ownerName}`, `Note from ${item.ownerName}`, `Nota de ${item.ownerName}`)}</span>{item.note}
    </blockquote>}
    {item.chat?.snippet && <blockquote className="admin-message support-chat-last">
      <span className="support-note-label">{item.chat.lastRole === 'owner'
        ? tr(`Laatste bericht van ${item.chat.lastAuthor || item.ownerName}`, `Latest message from ${item.chat.lastAuthor || item.ownerName}`,
          `Último mensaje de ${item.chat.lastAuthor || item.ownerName}`)
        : tr(`Laatste antwoord${item.chat.lastAuthor ? ` van ${item.chat.lastAuthor}` : ' van een beheerder'}`,
          `Latest reply${item.chat.lastAuthor ? ` from ${item.chat.lastAuthor}` : ' from an administrator'}`,
          `Última respuesta${item.chat.lastAuthor ? ` de ${item.chat.lastAuthor}` : ' de un administrador'}`)}</span>{item.chat.snippet}
    </blockquote>}
    <dl className="support-facts">
      {item.sharedUtc && <div><dt>{tr('Gedeeld sinds', 'Shared since', 'Compartido desde')}</dt>
        <dd><time dateTime={item.sharedUtc}>{stamp(item.sharedUtc)}</time></dd></div>}
      <div><dt>{tr('Laatst geopend', 'Last opened', 'Abierto por última vez')}</dt>
        <dd>{item.openedUtc
          ? <><time dateTime={item.openedUtc}>{stamp(item.openedUtc)}</time> · {item.openedByMe ? tr('door jou', 'by you', 'por ti') : tr('door een andere beheerder', 'by another administrator', 'por otro administrador')}</>
          : tr('Nog niet geopend door een beheerder', 'Not opened by an administrator yet', 'Todavía no lo ha abierto ningún administrador')}</dd></div>
      <div><dt>{tr('Quiz laatst bijgewerkt', 'Quiz last updated', 'Concurso actualizado por última vez')}</dt>
        <dd><time dateTime={item.updatedUtc}>{stamp(item.updatedUtc)}</time></dd></div>
      {item.editedUtc && <div><dt>{tr('Laatst bewerkt door een beheerder', 'Last edited by an administrator', 'Editado por última vez por un administrador')}</dt>
        <dd><time dateTime={item.editedUtc}>{stamp(item.editedUtc)}</time></dd></div>}
    </dl>
    <div className="support-actions">
      <button type="button" className="button primary" disabled={busy} aria-label={`${tr('Quiz openen', 'Open quiz', 'Abrir concurso')}: ${item.title}`} onClick={open}>
        {tr('Quiz openen', 'Open quiz', 'Abrir concurso')}
      </button>
      <button type="button" className="button" disabled={busy} onClick={() => mark(item.status === 'done' ? 'open' : 'done')}
        aria-label={`${item.status === 'done' ? tr('Weer openzetten', 'Reopen', 'Reabrir') : tr('Markeer als klaar', 'Mark as done', 'Marcar como hecho')}: ${item.title}`}>
        {item.status === 'done' ? tr('Weer openzetten', 'Reopen', 'Reabrir') : tr('Markeer als klaar', 'Mark as done', 'Marcar como hecho')}
      </button>
    </div>
  </li>;
}

// Who opened, saved or finished what, so the quizmaster's consent never turns into silent access.
function SupportLog() {
  const [events, setEvents] = useState<SupportEvent[] | null>(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try { setEvents(await hostApi.supportAudit()); }
    catch (reason) { setError(errorMessage(reason)); }
  }

  return <details className="support-log" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>{tr('Logboek', 'Activity log', 'Registro')}</summary>
    <p className="muted">{tr('De laatste 50 keer dat een quiz werd geopend, opgeslagen of afgerond, en wanneer een quizmaster het delen aan- of uitzette.',
      'The last 50 times a quiz was opened, saved or finished, and when a quizmaster switched sharing on or off.',
      'Las últimas 50 veces que se abrió, guardó o terminó un concurso, y cuando un anfitrión activó o desactivó el uso compartido.')}</p>
    {error && <p className="error" role="alert">{error}</p>}
    {!error && events === null && <p className="muted" role="status">{tr('Logboek laden…', 'Loading the log…', 'Cargando el registro…')}</p>}
    {events?.length === 0 && <Empty title={tr('Nog niets gelogd.', 'Nothing logged yet.', 'Todavía no hay nada registrado.')} />}
    {events && events.length > 0 && <ul className="admin-list admin-log">{events.map((event, index) => <li key={index} className="admin-row">
      <strong className="admin-who">{event.title}</strong>
      <span className="muted">@{event.account}</span>
      <span>{eventLabels[event.action]} · {event.via === 'owner'
        ? tr('door de quizmaster', 'by the quizmaster', 'por el anfitrión')
        : <>{event.byMe ? tr('door jou', 'by you', 'por ti') : tr('door een andere beheerder', 'by another administrator', 'por otro administrador')} {viaLabels[event.via]}</>}</span>
      <time dateTime={event.occurredUtc}>{stamp(event.occurredUtc)}</time>
    </li>)}</ul>}
  </details>;
}

export function SupportDesk({ items, desk, busy, act, notify, refresh }: {
  items: SupportItem[] | null; desk: SupportSessionApi; busy: boolean;
  act: (action: () => Promise<void>, done?: string) => Promise<void>;
  notify: (text: string) => void; refresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<Filter>('open');
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('all');
  const [sort, setSort] = useState<Sort>('waiting');
  const [miniGames, setMiniGames] = useState<MiniGameDefinition[] | null>(null);
  const bannerHeading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const wasEditing = useRef(false);
  const { session } = desk;
  const editing = session !== null;

  // The list may have changed since the console loaded: a quizmaster can stop sharing at any moment.
  useEffect(() => { void act(refresh); }, []);

  // The first refresh that no longer lists the quiz being edited means its quizmaster stopped sharing it (or removed it).
  useEffect(() => {
    if (!session || items === null || items.some(item => item.owner === session.owner && item.id === session.id)) return;
    desk.end();
    notify(tr('De quizmaster deelt deze quiz niet meer met beheerders.', 'The quizmaster no longer shares this quiz with administrators.',
      'El anfitrión ya no comparte este concurso con los administradores.'));
  }, [items]);

  useEffect(() => {
    if (editing) {
      document.getElementById('support-banner')?.scrollIntoView({ block: 'start' });
      bannerHeading.current?.focus({ preventScroll: true });
    } else if (wasEditing.current) listHeading.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  // A 404 means the quizmaster stopped sharing (or removed the quiz): leave the editor and show what is still shared.
  async function gone(reason: unknown) {
    if (!(reason instanceof ApiError) || reason.status !== 404) return;
    desk.end();
    await refresh().catch(() => undefined);
  }

  async function chatGone(reason: unknown) {
    if (!(reason instanceof ApiError) || reason.status !== 404 || !desk.session) return;
    await gone(reason);
    notify(tr('De quizmaster deelt deze quiz niet meer met beheerders.', 'The quizmaster no longer shares this quiz with administrators.',
      'El anfitrión ya no comparte este concurso con los administradores.'));
  }

  // New help requests and replies should show up without pressing Refresh.
  useEffect(() => {
    if (editing) return;
    const timer = window.setInterval(() => { if (!document.hidden) void refresh().catch(() => undefined); }, 30000);
    return () => window.clearInterval(timer);
  }, [editing]);

  function open(item: SupportItem) {
    void act(async () => {
      try {
        const [opened, games] = await Promise.all([hostApi.openSupport(item.owner, item.id), miniGames ?? hostApi.miniGames()]);
        setMiniGames(games);
        desk.begin(opened);
      } catch (reason) {
        await gone(reason);
        throw reason;
      }
      await refresh();
    });
  }

  function mark(owner: string, id: string, status: SupportStatus) {
    void act(async () => {
      try { await hostApi.setSupportStatus(owner, id, status); }
      catch (reason) {
        await gone(reason);
        throw reason;
      }
      if (desk.session?.id === id) desk.marked(status);
      await refresh();
      notify(status === 'done' ? tr('Gemarkeerd als klaar.', 'Marked as done.', 'Marcado como hecho.') : tr('Weer opengezet.', 'Reopened.', 'Reabierto.'));
    });
  }

  function store() {
    const current = desk.session;
    if (!current || current.conflict) return;
    void act(async () => {
      let stored: SavedQuiz;
      try { stored = await hostApi.saveSupport(current.owner, current.id, current.quiz, current.version); }
      catch (reason) {
        if (reason instanceof ApiError && reason.status === 409) {
          desk.conflicted();
          return;
        }
        await gone(reason);
        throw reason;
      }
      desk.saved(stored);
      await refresh();
      notify(tr(`Wijzigingen opgeslagen in de quiz van ${current.ownerName}.`, `Changes saved to ${current.ownerName}'s quiz.`,
        `Cambios guardados en el concurso de ${current.ownerName}.`));
    });
  }

  async function reload() {
    const current = desk.session;
    if (!current || (desk.dirty && !await confirmDiscard())) return;
    void act(async () => {
      try { desk.begin(await hostApi.openSupport(current.owner, current.id)); }
      catch (reason) {
        await gone(reason);
        throw reason;
      }
      notify(tr('Nieuwste versie geladen.', 'Latest version loaded.', 'Se ha cargado la última versión.'));
    });
  }

  async function close() {
    if (desk.dirty && !await confirmDiscard()) return;
    desk.end();
    void act(refresh);
  }

  if (session) return <div className="support-workspace">
    <div className="support-main">
      <section className="panel support-banner" id="support-banner" aria-labelledby="support-banner-title">
        <div>
          <h2 id="support-banner-title" tabIndex={-1} ref={bannerHeading}>
            {tr(`Je helpt ${session.ownerName}`, `You are helping ${session.ownerName}`, `Estás ayudando a ${session.ownerName}`)}
          </h2>
          <p className="muted">{tr('Je ziet alleen de opzet van deze quiz: rondes, vragen en regels. Spelers, antwoorden en uitslagen blijven buiten beeld. Opslaan kan zolang de quizmaster de quiz deelt.',
            'You only see the setup of this quiz: rounds, questions and rules. Players, answers and results stay out of view. You can save for as long as the quizmaster keeps sharing the quiz.',
            'Solo ves la estructura de este concurso: rondas, preguntas y reglas. Los participantes, las respuestas y los resultados quedan fuera de la vista. Puedes guardar mientras el anfitrión siga compartiendo el concurso.')}</p>
        </div>
        <div className="support-actions">
          <StatusChip status={session.status} />
          <button type="button" className="button" disabled={busy} onClick={() => mark(session.owner, session.id, session.status === 'done' ? 'open' : 'done')}>
            {session.status === 'done' ? tr('Weer openzetten', 'Reopen', 'Reabrir') : tr('Markeer als klaar', 'Mark as done', 'Marcar como hecho')}
          </button>
        </div>
      </section>
      <QuizEditor key={session.key} editing={{ id: session.id, version: session.version, sharedWithMe: false, adminHelp: session.adminHelp, quiz: session.quiz }}
        miniGames={miniGames ?? []} dirty={desk.dirty} busy={busy} setQuiz={desk.edit} save={() => store()} close={close}
        conflict={session.conflict ? { reload } : undefined} support={{ ownerName: session.ownerName }} />
    </div>
    <div className="chat-aside">
      <SupportChatPanel key={`${session.owner}/${session.id}`} owner={session.owner} ownerName={session.ownerName} id={session.id} gone={chatGone} />
    </div>
  </div>;

  const all = items ?? [];
  const needle = query.trim().toLocaleLowerCase(locale);
  const counts: Record<Filter, number> = { open: all.filter(item => item.status === 'open').length, done: all.filter(item => item.status === 'done').length, all: all.length };
  const visible = all.filter(item => (filter === 'all' || item.status === filter) && (language === 'all' || item.language === language)
    && (!needle || [item.title, item.ownerName, item.owner, item.note ?? '', item.chat?.snippet ?? ''].some(text => text.toLocaleLowerCase(locale).includes(needle))))
    .sort(sorters[sort]);
  const filtered = needle !== '' || language !== 'all';
  const filters: [Filter, string][] = [['open', statusLabels.open], ['done', statusLabels.done], ['all', tr('Alles', 'All', 'Todo')]];

  return <section className="panel support-desk" id="support" aria-labelledby="support-title">
    <div className="admin-panel-head">
      <h2 id="support-title" tabIndex={-1} ref={listHeading}>{tr('Quizhulp', 'Quiz support', 'Ayuda con concursos')}</h2>
      <button type="button" className="button" disabled={busy} onClick={() => void act(refresh)}>{tr('Vernieuwen', 'Refresh', 'Actualizar')}</button>
    </div>
    <p className="muted mt-2">{tr('Quizmasters kiezen zelf welke quiz ze met beheerders delen, met het vinkje “Beheerders mogen meehelpen” in de editor. Je ziet hier alleen de opzet van die quizzen: rondes, vragen en regels. Spelers, antwoorden en uitslagen blijven buiten beeld. Elke keer dat je een quiz opent of opslaat, komt dat in het logboek. Een quizmaster kan ook hulp vragen met een bericht; zulke gesprekken lees en beantwoord je hier, naast de quiz.',
          'Quizmasters choose which quizzes they share with administrators, using the “Administrators may help” checkbox in the editor. Here you only see the setup of those quizzes: rounds, questions and rules. Players, answers and results stay out of view. Every time you open or save a quiz, it goes into the activity log. A quizmaster can also ask for help with a message; you read and answer those conversations here, next to the quiz.',
          'Los anfitriones eligen qué concursos comparten con los administradores, con la casilla «Los administradores pueden ayudar» del editor. Aquí solo ves la estructura de esos concursos: rondas, preguntas y reglas. Los participantes, las respuestas y los resultados quedan fuera de la vista. Cada vez que abres o guardas un concurso, queda en el registro de actividad. Un anfitrión también puede pedir ayuda con un mensaje; esas conversaciones las lees y respondes aquí, junto al concurso.')}</p>
    {items === null && <p role="status" className="muted mt-3">{tr('Quizhulp laden…', 'Loading quiz support…', 'Cargando la ayuda con concursos…')}</p>}
    {items !== null && items.length === 0 && <Empty art="empty-support" title={tr('Er zijn nog geen gedeelde quizzen.', 'No quizzes are shared yet.', 'Todavía no hay concursos compartidos.')}>
      {tr('Zodra een quizmaster “Beheerders mogen meehelpen” aanzet in de editor, verschijnt de quiz hier.',
        'As soon as a quizmaster switches on “Administrators may help” in the editor, the quiz shows up here.',
        'En cuanto un anfitrión active «Los administradores pueden ayudar» en el editor, el concurso aparecerá aquí.')}
    </Empty>}
    {items !== null && items.length > 0 && <>
      <div className="support-filters">
        <div className="support-segments" role="group" aria-label={tr('Status', 'Status', 'Estado')}>
          {filters.map(([value, label]) => <button key={value} type="button" className="support-segment" aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}<span className="support-segment-count">{counts[value]}</span>
          </button>)}
        </div>
        <label>{tr('Zoeken', 'Search', 'Buscar')}
          <input type="search" value={query} maxLength={80} autoComplete="off" placeholder={tr('Titel, quizmaster of opmerking', 'Title, quizmaster or note', 'Título, anfitrión o nota')}
            onChange={event => setQuery(event.target.value)} />
        </label>
        <label>{tr('Taal', 'Language', 'Idioma')}
          <select value={language} onChange={event => setLanguage(event.target.value)}>
            <option value="all">{tr('Alle talen', 'All languages', 'Todos los idiomas')}</option>
            <option value="nl">Nederlands</option><option value="en">English</option><option value="es">Español</option>
          </select>
        </label>
        <label>{tr('Sorteren', 'Sort', 'Ordenar')}
          <select value={sort} onChange={event => setSort(event.target.value as Sort)}>
            <option value="waiting">{tr('Wachtrij (nieuw en oudste eerst)', 'Queue (new and oldest first)', 'Cola (nuevos y más antiguos primero)')}</option>
            <option value="recent">{tr('Recent gedeeld', 'Recently shared', 'Compartidos recientemente')}</option>
            <option value="owner">{tr('Quizmaster (A–Z)', 'Quizmaster (A–Z)', 'Anfitrión (A–Z)')}</option>
          </select>
        </label>
      </div>
      <p className="muted support-count" role="status">{tr(`${visible.length} van ${all.length} quizzen`, `${visible.length} of ${all.length} quizzes`, `${visible.length} de ${all.length} concursos`)}</p>
      {visible.length === 0 && (filter === 'open' && !filtered && counts.done > 0
        ? <Empty art="empty-admin" title={tr('Alles is afgehandeld.', 'Everything is taken care of.', 'Todo está resuelto.')}>
          {tr('Er staan geen quizzen meer open. Bekijk de afgeronde quizzen met het filter Klaar.', 'No quizzes are open any more. See the finished ones with the Done filter.', 'Ya no quedan concursos pendientes. Consulta los terminados con el filtro Hecho.')}
        </Empty>
        : <Empty title={tr('Geen quizzen gevonden.', 'No quizzes found.', 'No se ha encontrado ningún concurso.')}>
          {tr('Pas de zoekopdracht of de filters aan.', 'Change the search or the filters.', 'Cambia la búsqueda o los filtros.')}
        </Empty>)}
      <ul className="admin-queue support-list">{visible.map(item => <SupportCard key={`${item.owner}/${item.id}`} item={item} busy={busy}
        open={() => open(item)} mark={status => mark(item.owner, item.id, status)} />)}</ul>
    </>}
    <SupportLog />
  </section>;
}
