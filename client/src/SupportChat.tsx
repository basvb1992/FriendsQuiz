import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError, errorMessage, hostApi, type AdminHelp, type ChatMessage, type ChatRole, type ChatSummary, type ChatView, type SavedQuiz } from './api';
import { locale, tr } from './language';
import { MenuSheet } from './MenuSheet';
import { confirmDialog } from './confirm';
import './support-chat.css';

const MAX_TEXT = 1000;
const FIRST_POLL = 6000;
const LAST_POLL = 30000;
const SUMMARY_POLL = 30000;

const roleName = (role: ChatRole) => role === 'owner'
  ? tr('Quizmaster', 'Quizmaster', 'Anfitrión')
  : tr('Beheerder', 'Administrator', 'Administrador');
const roleWho = (role: ChatRole) => role === 'owner'
  ? tr('de quizmaster', 'the quizmaster', 'el anfitrión')
  : tr('een beheerder', 'an administrator', 'un administrador');

function stamp(iso: string) {
  const date = new Date(iso);
  return date.toLocaleString(locale, date.toDateString() === new Date().toDateString()
    ? { timeStyle: 'short' }
    : { dateStyle: 'short', timeStyle: 'short' });
}

function eventText(message: ChatMessage) {
  const who = roleWho(message.role);
  switch (message.kind) {
    case 'requested': return tr('Hulp gevraagd. Beheerders hebben toegang tot de quiz.',
      'Help requested. Administrators have access to the quiz.', 'Ayuda solicitada. Los administradores tienen acceso al concurso.');
    case 'stopped': return tr('Hulp gestopt. Beheerders hebben geen toegang meer tot de quiz en dit gesprek.',
      'Help stopped. Administrators no longer have access to the quiz or this conversation.',
      'Ayuda detenida. Los administradores ya no tienen acceso al concurso ni a esta conversación.');
    case 'resolved': return tr(`Opgelost gemarkeerd door ${who}.`, `Marked as resolved by ${who}.`, `Marcado como resuelto por ${who}.`);
    default: return tr(`Gesprek heropend door ${who}.`, `Conversation reopened by ${who}.`, `Conversación reabierta por ${who}.`);
  }
}

export type HelpChat = { summary?: ChatSummary; saved: (saved: SavedQuiz) => void; refresh: () => void | Promise<void> };

// The quizmaster's one-line summary per quiz; it only drives the unread dots in the library.
export function useHelpChats(enabled: boolean) {
  const [chats, setChats] = useState<Record<string, ChatSummary>>({});
  const refresh = useCallback(async () => {
    try {
      const list = await hostApi.chats();
      setChats(Object.fromEntries(list.map(item => [item.quizId.toLowerCase(), item])));
    } catch { /* The summaries are a hint; the library works without them. */ }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, SUMMARY_POLL);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);
  return { chats, refresh };
}

/**
 * One conversation: loaded when it opens and, while `keepPolling`, refreshed with a backing-off interval that only runs while the
 * page is visible. Messages are merged by id, so overlapping reads and the answers to our own posts never duplicate a line.
 */
function useThread(keepPolling: boolean, read: (after?: string) => Promise<ChatView>, gone?: (reason: unknown) => void) {
  const [view, setView] = useState<ChatView | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [problem, setProblem] = useState('');
  const known = useRef(new Map<string, ChatMessage>());
  const latest = useRef<string | undefined>(undefined);
  const nudge = useRef<() => void>(() => {});
  const loaded = useRef(false);
  const readRef = useRef(read);
  const goneRef = useRef(gone);
  useEffect(() => { readRef.current = read; goneRef.current = gone; });

  const apply = useCallback((next: ChatView) => {
    let fresh = false;
    for (const message of next.messages) if (!known.current.has(message.id)) { known.current.set(message.id, message); fresh = true; }
    if (fresh) {
      const all = [...known.current.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      latest.current = all[all.length - 1].at;
      setMessages(all);
    }
    loaded.current = true;
    setView(next);
    return fresh;
  }, []);

  const reset = useCallback(() => {
    known.current.clear();
    loaded.current = false;
    latest.current = undefined;
    setMessages([]);
    setView(null);
  }, []);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let timer = 0;
    let wait = FIRST_POLL;
    const run = async () => {
      if (running || stopped) return;
      window.clearTimeout(timer);
      if (document.hidden && loaded.current) { if (keepPolling) timer = window.setTimeout(run, wait); return; }
      running = true;
      let fresh = false;
      try {
        const next = await readRef.current(latest.current);
        if (stopped) return;
        fresh = apply(next);
        setProblem('');
      } catch (reason) {
        if (stopped) return;
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403 || reason.status === 404)) {
          goneRef.current?.(reason);
          return;
        }
        setProblem(errorMessage(reason));
      } finally { running = false; }
      if (!keepPolling) return;
      wait = fresh ? FIRST_POLL : Math.min(Math.round(wait * 1.5), LAST_POLL);
      timer = window.setTimeout(run, wait);
    };
    nudge.current = () => { wait = FIRST_POLL; void run(); };
    const visible = () => { if (!document.hidden && keepPolling) nudge.current(); };
    void run();
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [keepPolling, apply]);

  return { view, messages, problem, apply, reset, refresh: () => nudge.current() };
}

function ChatLog({ messages, label, empty }: { messages: ChatMessage[]; label: string; empty: string }) {
  const box = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  useEffect(() => {
    const element = box.current;
    if (element && stuck.current) element.scrollTop = element.scrollHeight;
  }, [messages]);
  return <div ref={box} className="chat-log" role="log" aria-label={label} tabIndex={0}
    onScroll={() => {
      const element = box.current;
      if (element) stuck.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
    }}>
    {messages.length === 0
      ? <p className="chat-empty">{empty}</p>
      : <ol>{messages.map(message => message.kind === 'message'
        ? <li key={message.id} className="chat-message" data-role={message.role} data-mine={message.mine || undefined}>
          <p className="chat-meta">
            <strong>{message.mine ? tr('Jij', 'You', 'Tú') : message.author || roleName(message.role)}</strong>
            {(message.mine || message.author) && <span className="chat-role">{roleName(message.role)}</span>}
            <time dateTime={message.at}>{stamp(message.at)}</time>
          </p>
          <p className="chat-text">{message.text}</p>
        </li>
        : <li key={message.id} className="chat-event">
          <span>{eventText(message)}</span> <time dateTime={message.at}>{stamp(message.at)}</time>
        </li>)}</ol>}
  </div>;
}

function ChatComposer({ label, button, busy, onSend }: {
  label: string; button: string; busy: boolean; onSend: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const field = useId();
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || text.trim().length === 0) return;
    if (await onSend(text)) setText('');
  };
  return <form className="chat-composer" onSubmit={submit}>
    <label htmlFor={field}>{label}</label>
    <textarea id={field} value={text} rows={3} maxLength={MAX_TEXT} aria-describedby={`${field}-count`}
      onChange={event => setText(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void submit(); }} />
    <div className="chat-composer-foot">
      <small className="chat-count" id={`${field}-count`}>{text.length}/{MAX_TEXT}</small>
      <button type="submit" className="button primary" disabled={busy || text.trim().length === 0}>{button}</button>
    </div>
  </form>;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const perform = async <T,>(work: () => Promise<T>, onError?: (reason: unknown) => boolean | void): Promise<T | undefined> => {
    setBusy(true);
    setError('');
    try { return await work(); }
    catch (reason) {
      if (onError?.(reason) !== true) setError(errorMessage(reason));
      return undefined;
    }
    finally { setBusy(false); }
  };
  return { busy, error, perform };
}

function Problem({ text }: { text: string }) {
  return <div role="alert" className="chat-problem">{text && <p className="error">{text}</p>}</div>;
}

/**
 * The quizmaster's "Hulp vragen" button for one saved quiz and the dialog behind it: ask with a message, talk with the
 * administrators, mark it resolved, or stop their access with one button. The stored flag on the quiz is the only switch, so this
 * and the checkbox in the editor always agree.
 */
export function QuizHelp({ id, quizTitle, help, summary, onSaved, refresh, variant }: {
  id: string; quizTitle: string; help?: AdminHelp | null; summary?: ChatSummary; onSaved: (saved: SavedQuiz) => void;
  refresh: () => void | Promise<void>; variant: 'card' | 'editor';
}) {
  const [open, setOpen] = useState(false);
  const on = help?.enabled === true;
  const unread = summary?.unread === true;
  const close = () => { setOpen(false); void refresh(); };
  const title = tr('Hulp van beheerders', 'Help from administrators', 'Ayuda de los administradores');
  return <>
    <button type="button" className="button chat-trigger" data-variant={variant} aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      {on ? tr('Gesprek met beheerders', 'Chat with administrators', 'Chat con administradores')
        : tr('Hulp vragen', 'Ask for help', 'Pedir ayuda')}
      {unread && <><span className="chat-dot" aria-hidden="true" />
        <span className="sr-only">{tr('Nieuw bericht', 'New message', 'Mensaje nuevo')}</span></>}
    </button>
    <MenuSheet open={open} onClose={close} title={title}>
      <OwnerChat id={id} quizTitle={quizTitle} enabled={on} onSaved={onSaved} refresh={refresh} />
    </MenuSheet>
  </>;
}

function OwnerChat({ id, quizTitle, enabled, onSaved, refresh }: {
  id: string; quizTitle: string; enabled: boolean; onSaved: (saved: SavedQuiz) => void; refresh: () => void | Promise<void>;
}) {
  const [on, setOn] = useState(enabled);
  const [status, setStatus] = useState('');
  const read = useCallback((after?: string) => hostApi.chat(id, after), [id]);
  const thread = useThread(on, read);
  const { busy, error, perform } = useAction();
  const announce = useRef<HTMLDivElement>(null);
  const resolved = on && thread.view?.status === 'resolved';
  const hasHistory = thread.messages.length > 0;

  const say = (text: string) => { setStatus(text); announce.current?.focus(); };

  const send = async (text: string) => {
    if (on) {
      const next = await perform(() => hostApi.chatPost(id, text));
      if (!next) return false;
      thread.apply(next);
      void refresh();
      return true;
    }
    const result = await perform(() => hostApi.chatRequest(id, text));
    if (!result) return false;
    thread.apply(result.chat);
    setOn(true);
    onSaved(result.saved);
    void refresh();
    say(tr('Hulp gevraagd. Beheerders kunnen nu meekijken en reageren.', 'Help requested. Administrators can now look along and reply.',
      'Ayuda solicitada. Los administradores ya pueden mirar y responder.'));
    return true;
  };

  const stop = async () => {
    const saved = await perform(() => hostApi.setAdminHelp(id, false));
    if (!saved) return;
    setOn(false);
    onSaved(saved);
    void refresh();
    say(tr('Hulp gestopt. Beheerders hebben geen toegang meer tot deze quiz en dit gesprek.',
      'Help stopped. Administrators no longer have access to this quiz or this conversation.',
      'Ayuda detenida. Los administradores ya no tienen acceso a este concurso ni a esta conversación.'));
  };

  const setResolved = async (value: 'open' | 'resolved') => {
    const next = await perform(() => hostApi.chatStatus(id, value));
    if (next) { thread.apply(next); thread.refresh(); void refresh(); }
  };

  const clear = async () => {
    if (!await confirmDialog(tr('Dit gesprek definitief wissen?', 'Delete this conversation for good?', '¿Eliminar esta conversación definitivamente?'),
      tr('Gesprek wissen', 'Delete conversation', 'Eliminar conversación'))) return;
    const done = await perform(async () => { await hostApi.chatClear(id); return true; });
    if (!done) return;
    thread.reset();
    void refresh();
    say(tr('Gesprek gewist.', 'Conversation deleted.', 'Conversación eliminada.'));
  };

  return <div className="chat-owner">
    <p className="muted chat-quiz">{quizTitle}</p>
    {on
      ? <div className="chat-bar">
        <p>{tr('Beheerders kunnen dit gesprek lezen en de quiz bekijken en bewerken. Spelers, avonden en resultaten blijven privé.',
          'Administrators can read this conversation and view and edit the quiz. Players, evenings and results stay private.',
          'Los administradores pueden leer esta conversación y ver y editar el concurso. Participantes, sesiones y resultados siguen siendo privados.')}</p>
        <button type="button" className="button danger" disabled={busy} onClick={() => void stop()}>
          {tr('Hulp stoppen', 'Stop help', 'Detener ayuda')}</button>
      </div>
      : <p>{tr('Beschrijf waar je hulp bij wilt. Zodra je hulp vraagt, kunnen alle beheerders dit gesprek lezen en de quiz bekijken en bewerken. Andere quizmasters, spelers, avonden en resultaten blijven buiten beeld. Je kunt de hulp altijd weer stoppen.',
        'Describe what you need help with. As soon as you ask, all administrators can read this conversation and view and edit the quiz. Other quizmasters, players, evenings and results stay out of sight. You can stop the help at any time.',
        'Describe en qué necesitas ayuda. En cuanto la pidas, todos los administradores podrán leer esta conversación y ver y editar el concurso. Otros anfitriones, participantes, sesiones y resultados quedan fuera de vista. Puedes detener la ayuda en cualquier momento.')}</p>}
    <div ref={announce} role="status" tabIndex={-1} className="chat-status">{status && <p className="notice">{status}</p>}</div>
    {(on || hasHistory) && <ChatLog messages={thread.messages}
      label={tr('Gesprek met beheerders', 'Conversation with administrators', 'Conversación con los administradores')}
      empty={tr('Nog geen berichten. Beheerders reageren hier zodra ze je bericht zien.', 'No messages yet. Administrators reply here once they see your message.',
        'Todavía no hay mensajes. Los administradores responden aquí cuando vean tu mensaje.')} />}
    {resolved
      ? <div className="chat-resolved">
        <p className="notice">{tr('Dit gesprek is gemarkeerd als opgelost. Heropen het om verder te praten.',
          'This conversation is marked as resolved. Reopen it to keep talking.', 'Esta conversación está marcada como resuelta. Reábrela para seguir hablando.')}</p>
        <button type="button" className="button" disabled={busy} onClick={() => void setResolved('open')}>
          {tr('Heropenen', 'Reopen', 'Reabrir')}</button>
      </div>
      : <ChatComposer busy={busy}
        label={on ? tr('Je bericht aan de beheerders', 'Your message to the administrators', 'Tu mensaje para los administradores')
          : tr('Waar wil je hulp bij?', 'What do you need help with?', '¿Con qué necesitas ayuda?')}
        button={on ? tr('Verstuur', 'Send', 'Enviar')
          : hasHistory ? tr('Opnieuw hulp vragen', 'Ask for help again', 'Pedir ayuda de nuevo') : tr('Hulp vragen', 'Ask for help', 'Pedir ayuda')}
        onSend={send} />}
    <Problem text={error || thread.problem} />
    {on && hasHistory && !resolved && <button type="button" className="button chat-secondary" disabled={busy} onClick={() => void setResolved('resolved')}>
      {tr('Markeer als opgelost', 'Mark as resolved', 'Marcar como resuelto')}</button>}
    {!on && hasHistory && <button type="button" className="button danger chat-secondary" disabled={busy} onClick={() => void clear()}>
      {tr('Gesprek wissen', 'Delete conversation', 'Eliminar conversación')}</button>}
  </div>;
}

/** The administrators' side of the conversation, shown next to the quiz they are helping with. */
export function SupportChatPanel({ owner, ownerName, id, gone }: {
  owner: string; ownerName: string; id: string; gone: (reason: unknown) => void;
}) {
  const read = useCallback((after?: string) => hostApi.supportChat(owner, id, after), [owner, id]);
  const thread = useThread(true, read, gone);
  const { busy, error, perform } = useAction();
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 80rem)').matches;
  const [open, setOpen] = useState(wide);
  const [seen, setSeen] = useState('');
  const last = thread.messages[thread.messages.length - 1]?.id ?? '';
  useEffect(() => { if (open && last) setSeen(last); }, [open, last]);
  const unseen = open ? 0 : thread.messages.filter(message => message.kind === 'message' && !message.mine && message.id > seen).length;
  const resolved = thread.view?.status === 'resolved';
  const lost = (reason: unknown) => {
    if (reason instanceof ApiError && reason.status === 404) { gone(reason); return true; }
    return false;
  };

  const send = async (text: string) => {
    const next = await perform(() => hostApi.supportChatPost(owner, id, text), lost);
    if (!next) return false;
    thread.apply(next);
    return true;
  };
  const setResolved = async (value: 'open' | 'resolved') => {
    const next = await perform(() => hostApi.supportChatStatus(owner, id, value), lost);
    if (next) { thread.apply(next); thread.refresh(); }
  };

  return <details className="chat-panel" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>
      <span>{tr(`Gesprek met ${ownerName}`, `Conversation with ${ownerName}`, `Conversación con ${ownerName}`)}</span>
      {unseen > 0 && <span className="chat-badge">{tr(`${unseen} nieuw`, `${unseen} new`, `${unseen} nuevo${unseen === 1 ? '' : 's'}`)}</span>}
    </summary>
    <div className="chat-panel-body">
      <ChatLog messages={thread.messages}
        label={tr(`Gesprek met ${ownerName}`, `Conversation with ${ownerName}`, `Conversación con ${ownerName}`)}
        empty={tr('Nog geen berichten. Stel jezelf voor en vraag waar de quizmaster hulp bij wil.',
          'No messages yet. Introduce yourself and ask what the quizmaster needs help with.',
          'Todavía no hay mensajes. Preséntate y pregunta en qué necesita ayuda el anfitrión.')} />
      {resolved
        ? <div className="chat-resolved">
          <p className="notice">{tr('Opgelost gemarkeerd. Heropen het gesprek om te antwoorden.', 'Marked as resolved. Reopen the conversation to reply.',
            'Marcado como resuelto. Reabre la conversación para responder.')}</p>
          <button type="button" className="button" disabled={busy} onClick={() => void setResolved('open')}>{tr('Heropenen', 'Reopen', 'Reabrir')}</button>
        </div>
        : <ChatComposer busy={busy} label={tr('Je antwoord aan de quizmaster', 'Your reply to the quizmaster', 'Tu respuesta al anfitrión')}
          button={tr('Verstuur', 'Send', 'Enviar')} onSend={send} />}
      <Problem text={error || thread.problem} />
      {thread.view?.exists && !resolved && <button type="button" className="button chat-secondary" disabled={busy}
        onClick={() => void setResolved('resolved')}>{tr('Markeer als opgelost', 'Mark as resolved', 'Marcar como resuelto')}</button>}
    </div>
  </details>;
}

export function ChatBadge({ summary }: { summary?: { unread: boolean; resolved: boolean } | null }): ReactNode {
  if (!summary) return null;
  return <>
    {summary.unread && <span className="chat-badge" data-new="true">{tr('Nieuw bericht', 'New message', 'Mensaje nuevo')}</span>}
    {summary.resolved && <span className="chat-badge" data-resolved="true">{tr('Opgelost', 'Resolved', 'Resuelto')}</span>}
  </>;
}
