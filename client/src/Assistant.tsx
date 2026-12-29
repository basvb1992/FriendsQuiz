import { type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type AdminProposal, ApiError, assistantStorageKey, type AssistantQuota, errorMessage, hostApi, type MiniGameDefinition, type Quiz, type QuizRevision } from './api';
import { fingerprint, forAssistant, isRevision, isTarget, type RevisionTarget, summarize } from './assistantRevision';
import { language, tr } from './language';
import { CutOut } from './BrandArt';
import './assistant.css';

// `local` turns are written by the app (a checked spreadsheet), not by the model; they are never sent to the assistant.
type Turn = { role: 'user' | 'assistant'; content: string; draft?: Quiz; opened?: boolean; local?: boolean; ask?: string;
  revision?: QuizRevision; target?: RevisionTarget; applied?: boolean; proposal?: AdminProposal; resolved?: 'done' | 'dismissed' };

// A saved draft can come with a first question for the assistant; it is sent once that draft is open in the editor.
export type AssistantRequest = { id: number; text: string; contextId: string };
export type DraftOptions = { ask?: string; file?: boolean };

const maxLength = 2000;
const listedFileIssues = 4;

const isProposal = (value: unknown): value is AdminProposal => value !== null && typeof value === 'object' &&
  'action' in value && (value.action === 'approve' || value.action === 'decline') &&
  'name' in value && typeof value.name === 'string' && /^[a-z0-9_-]{3,32}$/.test(value.name) &&
  'displayName' in value && typeof value.displayName === 'string' && value.displayName.length <= 80;

function restore(account: string): Turn[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(assistantStorageKey) ?? '[]');
    if (!stored || typeof stored !== 'object' || !('account' in stored) || stored.account !== account ||
        !('turns' in stored) || !Array.isArray(stored.turns)) {
      sessionStorage.removeItem(assistantStorageKey);
      return [];
    }
    return stored.turns.filter((turn): turn is Turn => turn !== null && typeof turn === 'object' &&
      (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string').slice(-40)
      .map(({ revision, target, proposal, resolved, ...turn }) => ({
        ...turn,
        ...(isRevision(revision) && isTarget(target) ? { revision, target } : {}),
        ...(isProposal(proposal) ? { proposal, ...(resolved === 'done' || resolved === 'dismissed' ? { resolved } : {}) } : {}),
      }));
  } catch { return []; }
}

function failure(error: unknown, supporting = false) {
  const status = error instanceof ApiError ? error.status : 0;
  const code = error instanceof ApiError ? error.code : undefined;
  if (status === 404 && supporting) return tr('De quizmaster deelt deze quiz niet meer met beheerders. Ga terug naar de lijst.',
    'The quizmaster no longer shares this quiz with administrators. Go back to the list.', 'El anfitrión ya no comparte este concurso con los administradores. Vuelve a la lista.');
  if (code === 'busy') return tr('Assistmate is nog bezig met je vorige vraag. Wacht even en probeer het opnieuw.',
    'Assistmate is still answering your previous question. Wait a moment and try again.', 'Assistmate sigue respondiendo a tu pregunta anterior. Espera un momento y vuelve a intentarlo.');
  if (code === 'tokens') return tr('Je tekstbudget voor de assistent is voor vandaag op. Morgen kun je weer vragen stellen.',
    'Your assistant text budget for today is used up. You can ask again tomorrow.', 'Tu presupuesto de texto del asistente para hoy se ha agotado. Mañana podrás volver a preguntar.');
  if (code === 'global') return tr('De assistent is vandaag voor alle quizmasters op. Probeer het morgen opnieuw.',
    'The assistant has reached its limit for all quizmasters today. Try again tomorrow.', 'El asistente ha alcanzado hoy su límite para todos los quizmasters. Inténtalo mañana.');
  if (status === 429) return tr('Je hebt het limiet van de assistent voor vandaag bereikt. Morgen kun je weer vragen stellen.',
    'You have reached the assistant limit for today. You can ask again tomorrow.', 'Has alcanzado el límite del asistente para hoy. Mañana podrás volver a preguntar.');
  if (status === 400) return tr('De assistent kan dit niet beantwoorden. Formuleer je vraag anders.',
    'The assistant cannot answer this. Try rephrasing your question.', 'El asistente no puede responder a esto. Prueba a reformular la pregunta.');
  if (status === 401 || status === 403) return tr('Log opnieuw in om de assistent te gebruiken.',
    'Sign in again to use the assistant.', 'Vuelve a iniciar sesión para usar el asistente.');
  if (status === 409) return tr('Het account is veranderd. Vernieuw de pagina om verder te gaan.',
    'The account has changed. Refresh the page to continue.', 'La cuenta ha cambiado. Actualiza la página para continuar.');
  if (status === 504) return tr('De assistent deed er te lang over. Probeer een kortere vraag.',
    'The assistant took too long. Try a shorter question.', 'El asistente ha tardado demasiado. Prueba con una pregunta más corta.');
  return tr('De assistent is even niet beschikbaar. Probeer het zo opnieuw.',
    'The assistant is unavailable right now. Try again in a moment.', 'El asistente no está disponible ahora. Vuelve a intentarlo en un momento.');
}

const exhausted = (quota: AssistantQuota | null) => quota !== null && (quota.used >= quota.limit || quota.tokens >= quota.tokenLimit);

function Allowance({ quota }: { quota: AssistantQuota }) {
  const left = Math.max(0, quota.limit - quota.used);
  const reset = new Date(quota.resetsUtc).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' });
  if (exhausted(quota)) return <p className="assistant-quota" data-state="out" role="status">
    {quota.tokens >= quota.tokenLimit && quota.used < quota.limit
      ? tr(`Je tekstbudget voor vandaag is op. Vanaf ${reset} kun je weer vragen stellen.`,
        `Your text budget for today is used up. You can ask again from ${reset}.`, `Tu presupuesto de texto de hoy se ha agotado. Podrás preguntar de nuevo a partir de las ${reset}.`)
      : tr(`Je daglimiet is bereikt. Vanaf ${reset} kun je weer vragen stellen.`,
        `You reached your daily limit. You can ask again from ${reset}.`, `Has alcanzado tu límite diario. Podrás preguntar de nuevo a partir de las ${reset}.`)}
  </p>;
  return <p className="assistant-quota" data-state={left <= 5 || quota.tokens * 5 >= quota.tokenLimit * 4 ? 'low' : 'ok'}>
    {tr(`Nog ${left} van ${quota.limit} vragen vandaag`, `${left} of ${quota.limit} questions left today`,
      `Quedan ${left} de ${quota.limit} preguntas hoy`)}
  </p>;
}

// Replies are plain text with light Markdown (bold, bullet and numbered lists); render those without injecting HTML.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function Prose({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  let ordered = false;
  function flush() {
    if (!items.length) return;
    const entries = items.map((item, index) => <li key={index}>{inline(item)}</li>);
    blocks.push(ordered ? <ol key={blocks.length}>{entries}</ol> : <ul key={blocks.length}>{entries}</ul>);
    items = [];
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const number = /^\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || number) {
      if (items.length && ordered !== (number !== null)) flush();
      ordered = number !== null;
      items.push((bullet ?? number)![1]);
      continue;
    }
    flush();
    if (line) blocks.push(<p key={blocks.length}>{inline(line.replace(/^#+\s+/, ''))}</p>);
  }
  flush();
  return <>{blocks}</>;
}

const countQuestions = (quiz: Quiz) => quiz.rounds.reduce((total, round) => total + round.questions.length, 0);

function RevisionCard({ revision, target, applied, base, busy, apply, support = false }: {
  revision: QuizRevision; target: RevisionTarget; applied: boolean; base: Quiz | null; busy: boolean; apply: () => void; support?: boolean;
}) {
  // Judged against the quiz as it is now, so changes are never offered for a quiz that was edited after Assistmate saw it.
  const state = useMemo(() => {
    if (applied) return { kind: 'applied' } as const;
    if (!base) return { kind: 'closed' } as const;
    if (fingerprint(base) !== target.fingerprint) return { kind: 'stale' } as const;
    const summary = summarize(base, revision);
    return summary.lines.length ? { kind: 'ready', summary } as const : { kind: 'empty' } as const;
  }, [applied, base, revision, target]);
  const rounds = revision.quiz.rounds.length;
  const questions = countQuestions(revision.quiz);
  return <div className="assistant-revision" data-state={state.kind}>
    <strong>{revision.quiz.title}</strong>
    <span className="muted">{tr(`Voorgestelde wijzigingen · ${rounds} rondes · ${questions} vragen`, `Proposed changes · ${rounds} rounds · ${questions} questions`,
      `Cambios propuestos · ${rounds} rondas · ${questions} preguntas`)}</span>
    {state.kind === 'ready' ? <>
      <details open={state.summary.lines.length <= 5}>
        <summary>{tr('Wat verandert er?', 'What changes?', '¿Qué cambia?')} ({state.summary.lines.length + state.summary.hidden})</summary>
        <ul>{state.summary.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
        {state.summary.hidden > 0 && <p className="muted">{tr(`En nog ${state.summary.hidden} andere wijzigingen.`, `And ${state.summary.hidden} more changes.`,
          `Y ${state.summary.hidden} cambios más.`)}</p>}
        <p className="muted">{tr('Nummers verwijzen naar de quiz zoals die nu is.', 'Numbers refer to the quiz as it is now.',
          'Los números se refieren al concurso tal y como está ahora.')}</p>
      </details>
      <p className="muted">{support
        ? tr('Er wordt niets opgeslagen tot je de wijzigingen zelf opslaat.', 'Nothing is saved until you save the changes yourself.',
          'No se guarda nada hasta que guardes tú los cambios.')
        : tr('Er wordt niets opgeslagen tot jij de quiz zelf opslaat, als concept of met Publiceren.',
          'Nothing is saved until you save the quiz yourself, as a draft or with Publish.', 'No se guarda nada hasta que guardes tú el concurso, como borrador o con Publicar.')}</p>
      <button type="button" className="button primary" disabled={busy} onClick={apply}>
        {tr('Toepassen in de editor', 'Apply in the editor', 'Aplicar en el editor')}
      </button>
    </> : <p className="muted">{{
      applied: tr('Toegepast in de editor. Controleer de wijzigingen en sla de quiz op.', 'Applied in the editor. Check the changes and save the quiz.',
        'Aplicado en el editor. Revisa los cambios y guarda el concurso.'),
      closed: tr('Open de bijbehorende quiz in de editor om dit voorstel toe te passen.', 'Open the matching quiz in the editor to apply this proposal.',
        'Abre el concurso correspondiente en el editor para aplicar esta propuesta.'),
      stale: tr('De quiz is veranderd sinds dit voorstel. Vraag Assistmate het opnieuw.', 'The quiz has changed since this proposal. Ask Assistmate again.',
        'El concurso ha cambiado desde esta propuesta. Vuelve a pedírselo a Assistmate.'),
      empty: tr('Assistmate hoefde niets te wijzigen.', 'Assistmate had nothing to change.', 'Assistmate no tenía nada que cambiar.'),
    }[state.kind]}</p>}
  </div>;
}

// The assistant only proposes; nothing happens to an account until the administrator confirms here.
function ProposalCard({ proposal, resolved, act, resolve }: {
  proposal: AdminProposal; resolved?: 'done' | 'dismissed'; act?: (proposal: AdminProposal) => Promise<void>;
  resolve: (state: 'done' | 'dismissed') => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const approve = proposal.action === 'approve';
  const who = proposal.displayName && proposal.displayName !== proposal.name ? `${proposal.displayName} (@${proposal.name})` : `@${proposal.name}`;

  async function confirm() {
    if (!act) return;
    setBusy(true);
    setError('');
    try {
      await act(proposal);
      resolve('done');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  return <div className="assistant-proposal" data-state={resolved ?? 'ready'} data-action={proposal.action}>
    <strong>{approve ? tr('Quizmaster goedkeuren', 'Approve quizmaster', 'Aprobar anfitrión') : tr('Aanvraag afwijzen', 'Decline request', 'Rechazar solicitud')}</strong>
    <span>{who}</span>
    {resolved === 'done' ? <p className="muted" role="status">{approve ? tr('Goedgekeurd.', 'Approved.', 'Aprobado.') : tr('Afgewezen.', 'Declined.', 'Rechazado.')}</p>
      : resolved === 'dismissed' ? <p className="muted">{tr('Geannuleerd. Er is niets gewijzigd.', 'Cancelled. Nothing was changed.', 'Cancelado. No se ha cambiado nada.')}</p>
      : <>
        <p className="muted">{approve
          ? tr('Pas na jouw bevestiging kan deze quizmaster quizzen bouwen.', 'This quizmaster can only build quizzes after you confirm.', 'Este anfitrión solo podrá crear concursos después de que confirmes.')
          : tr('Pas na jouw bevestiging wordt de aanvraag afgewezen.', 'The request is only declined after you confirm.', 'La solicitud solo se rechaza después de que confirmes.')}</p>
        {act ? <div className="assistant-proposal-actions">
          <button type="button" className={approve ? 'button primary' : 'button'} disabled={busy} onClick={() => void confirm()}>
            {tr('Bevestigen', 'Confirm', 'Confirmar')}
          </button>
          <button type="button" className="button" disabled={busy} onClick={() => resolve('dismissed')}>{tr('Annuleren', 'Cancel', 'Cancelar')}</button>
        </div> : <a className="button primary" href="/?host=admin&tab=requests">{tr('Open de aanvragen', 'Open the requests', 'Abrir las solicitudes')}</a>}
        {error && <p className="error" role="alert">{error}</p>}
      </>}
  </div>;
}

function AssistmateMark() {
  return <svg className="assistmate-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <rect x="2" y="2" width="60" height="60" rx="22" fill="#FBF3E4" />
    <path d="M17 43v8l9-6" fill="#B11F4B" />
    <circle cx="24" cy="30" r="14" fill="#B11F4B" />
    <circle cx="39" cy="30" r="14" fill="#3036B5" />
    <path d="M31.5 18.18a14 14 0 0 1 0 23.64 14 14 0 0 1 0-23.64Z" fill="#FFC94D" />
    <path d="M51 9v8m-4-4h8" stroke="#2A1230" strokeWidth="2.5" strokeLinecap="round" />
  </svg>;
}

export function Assistant({ account, context = null, contextId, baseOf, onOpenDraft, onApplyRevision, administrator = false, support = null, onAdminAction, request = null, miniGames = [] }: {
  account: string; context?: Quiz | null; contextId?: string; baseOf?: (id?: string) => Quiz | null;
  onOpenDraft: (quiz: Quiz, options?: DraftOptions) => Promise<boolean>; onApplyRevision?: (revision: QuizRevision, target: RevisionTarget) => boolean;
  administrator?: boolean; support?: { owner: string; label: string } | null; onAdminAction?: (proposal: AdminProposal) => Promise<void>;
  request?: AssistantRequest | null; miniGames?: MiniGameDefinition[];
}) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>(() => restore(account));
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [share, setShare] = useState(true);
  const [quota, setQuota] = useState<AssistantQuota | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);
  const handled = useRef(0);

  useEffect(() => {
    try { sessionStorage.setItem(assistantStorageKey, JSON.stringify({ account, turns })); } catch { /* storage may be unavailable */ }
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [account, turns, pending]);

  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) launcher.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    hostApi.assistantUsage().then(value => { if (current) setQuota(value); }, () => { /* the allowance line is optional */ });
    return () => { current = false; };
  }, [open]);

  // Waits for the new draft to be the open quiz, so Assistmate reviews the quiz that was just made.
  useEffect(() => {
    if (!request || request.id === handled.current || pending || !context || contextId !== request.contextId) return;
    handled.current = request.id;
    setShare(true);
    setOpen(true);
    void send(request.text, true);
  }, [request, context, contextId, pending]);

  async function send(message: string, forceShare = false) {
    const content = message.trim();
    if (!content || pending || exhausted(quota)) return;
    const next: Turn[] = [...turns, { role: 'user', content }];
    setTurns(next);
    setText('');
    setError('');
    setPending(true);
    // The send button and a clicked suggestion are disabled or removed right away, which would drop the focus out of the panel.
    input.current?.focus();
    const shared = context && (share || forceShare) ? context : null;
    const target: RevisionTarget | null = shared ? { id: contextId, fingerprint: fingerprint(shared) } : null;
    try {
      const answer = await hostApi.assistant({
        messages: next.filter(turn => !turn.local).slice(-20).map(({ role, content: body }) => ({ role, content: body })),
        language,
        assistantSession: account,
        context: shared ? forAssistant(shared) : undefined,
        contextId: shared ? contextId : undefined,
        supportFor: shared && support ? support.owner : undefined,
      });
      setTurns(current => [...current, { role: 'assistant', content: answer.reply, draft: answer.draft ?? undefined,
        ...(target && answer.revision ? { revision: answer.revision, target } : {}),
        ...(answer.proposal ? { proposal: answer.proposal } : {}) }]);
      setQuota(answer.usage);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) setTurns([]);
      setError(failure(reason, shared !== null && support !== null));
      if (reason instanceof ApiError && reason.status === 429) hostApi.assistantUsage().then(setQuota, () => { /* keep the previous allowance */ });
    }
    finally { setPending(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(text);
  }

  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(text);
    }
  }

  async function openDraft(index: number, quiz: Quiz, options: DraftOptions = {}) {
    if (!await onOpenDraft(quiz, options)) return;
    setTurns(current => current.map((turn, position) => position === index ? { ...turn, opened: true } : turn));
    // A review request reopens the panel itself once the draft is in the editor.
    if (!options.ask) setOpen(false);
  }

  async function attach(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || reading) return;
    setError('');
    setReading(true);
    try {
      const sheets = await import('./quizSpreadsheet');
      const parsed = await sheets.readSpreadsheetFile(file, miniGames, language);
      const skipped = parsed.issues.filter(issue => issue.level === 'error').length;
      const listed = parsed.issues.slice(0, listedFileIssues).map(issue => `- ${sheets.describeIssue(issue)}`);
      const more = parsed.issues.length - listed.length;
      const content = [
        tr(`Ik heb ${file.name} ingelezen: ${parsed.rounds} rondes en ${parsed.questions} vragen${skipped ? `, ${skipped} rijen overgeslagen` : ''}.`,
          `I read ${file.name}: ${parsed.rounds} rounds and ${parsed.questions} questions${skipped ? `, ${skipped} rows skipped` : ''}.`,
          `He leído ${file.name}: ${parsed.rounds} rondas y ${parsed.questions} preguntas${skipped ? `, ${skipped} filas omitidas` : ''}.`),
        parsed.issues.length ? tr('Dit viel de controle op:', 'The check noticed this:', 'La comprobación detectó esto:') : tr('De controle vond geen problemen.', 'The check found no problems.', 'La comprobación no encontró problemas.'),
        ...listed,
        ...more > 0 ? [tr(`… en nog ${more} andere opmerkingen.`, `… and ${more} more notes.`, `… y ${more} notas más.`)] : [],
        tr('Wil je er een concept van maken? Ik kan hem daarna nalezen op fouten en onduidelijke vragen.',
          'Want to turn it into a draft? I can then review it for mistakes and unclear questions.',
          '¿Quieres convertirlo en un borrador? Después puedo revisarlo en busca de errores y preguntas poco claras.'),
      ].join('\n');
      setTurns(current => [...current, { role: 'assistant', local: true, content, draft: { ...parsed.quiz, draft: true }, ask: sheets.feedbackPrompt(parsed) }]);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setReading(false); }
  }

  function applyRevision(index: number, revision: QuizRevision, target: RevisionTarget) {
    if (!onApplyRevision || !onApplyRevision(revision, target)) return;
    setTurns(current => current.map((turn, position) => position === index ? { ...turn, applied: true } : turn));
    setOpen(false);
  }

  function reset() {
    setTurns([]);
    setError('');
    setText('');
    input.current?.focus();
  }

  const supporting = support !== null && context !== null && share;
  const suggestions = administrator ? [
    tr('Wie wacht er op goedkeuring?', 'Who is waiting for approval?', '¿Quién está esperando aprobación?'),
    tr('Hoe druk is het vandaag met de assistent?', 'How busy is the assistant today?', '¿Cuánto se está usando hoy el asistente?'),
    tr('Welke quizzen hebben hulp nodig?', 'Which quizzes need help?', '¿Qué concursos necesitan ayuda?'),
    ...(supporting ? [tr('Loop deze quiz na op fouten en onduidelijke vragen', 'Check this quiz for mistakes and unclear questions',
      'Revisa este concurso en busca de errores y preguntas poco claras')] : []),
  ] : [
    tr('Maak een quiz voor een verjaardagsfeestje', 'Create a quiz for a birthday party', 'Crea un concurso para una fiesta de cumpleaños'),
    tr('Bedenk 5 leuke vragen voor ons team uitje', 'Suggest 5 fun questions for our team outing', 'Propón 5 preguntas divertidas para nuestra salida de equipo'),
    tr('Hoe laat ik de deelnemers op teams spelen?', 'How do I let participants play in teams?', '¿Cómo hago que los participantes jueguen por equipos?'),
    tr('Welke minigames zijn er en welke is makkelijk?', 'Which mini-games exist and which is easy?', '¿Qué minijuegos hay y cuál es fácil?'),
    tr('Hoe vul ik een quiz in met Excel?', 'How do I fill in a quiz with Excel?', '¿Cómo relleno un concurso con Excel?'),
    ...(context && share ? [tr('Maak de vragen in mijn quiz wat moeilijker', 'Make the questions in my quiz a bit harder', 'Haz las preguntas de mi concurso un poco más difíciles')] : []),
  ];

  return <>
    <button type="button" className="assistant-launcher" ref={launcher} hidden={open} aria-expanded={open}
      aria-controls="assistant-panel" onClick={() => setOpen(true)}>
      <AssistmateMark /><span>Assistmate <span className="assistant-launcher-detail">· {tr('Quizhulp', 'Quiz helper', 'Ayuda para concursos')}</span></span>
    </button>
    {open && <section id="assistant-panel" className="assistant-panel" role="dialog" aria-modal="false" aria-labelledby="assistant-title"
      onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
      <header className="assistant-head">
        <AssistmateMark />
        <div className="assistant-identity">
          <h2 id="assistant-title">Assistmate</h2>
          <p>{tr('Jouw quizhulp', 'Your quiz helper', 'Tu ayuda para concursos')}</p>
        </div>
        <button type="button" className="button" onClick={reset} disabled={pending || turns.length === 0}>
          {tr('Nieuw gesprek', 'New chat', 'Nueva conversación')}
        </button>
        <button type="button" className="button assistant-close" onClick={() => setOpen(false)}
          aria-label={tr('Sluit Assistmate', 'Close Assistmate', 'Cerrar Assistmate')}>×</button>
      </header>
      <div className="assistant-log" ref={log} role="log" aria-live="polite" aria-relevant="additions" tabIndex={0}
        aria-label={tr('Gesprek met Assistmate', 'Conversation with Assistmate', 'Conversación con Assistmate')}>
        {turns.length === 0 && <div className="assistant-welcome">
          {administrator ? <>
            <p><strong>{tr('Hoi, ik ben Assistmate! Ik help je quizmasters en quizzen beheren.', 'Hi, I’m Assistmate! I help you manage quizmasters and quizzes.',
              '¡Hola, soy Assistmate! Te ayudo a gestionar anfitriones y concursos.')}</strong></p>
            <p className="muted">{tr('Vraag me wie er op goedkeuring wacht, hoe de assistent wordt gebruikt of welke quizzen hulp nodig hebben. Ik kijk alleen naar de opzet van quizzen die quizmasters bewust met beheerders delen, nooit naar spelers of resultaten. Ik keur zelf niets goed of af: ik maak een voorstel en jij bevestigt.',
              'Ask me who is waiting for approval, how the assistant is being used or which quizzes need help. I only look at the setup of quizzes that quizmasters deliberately share with administrators, never at players or results. I never approve or decline anything myself: I prepare it and you confirm.',
              'Pregúntame quién espera aprobación, cómo se usa el asistente o qué concursos necesitan ayuda. Solo miro la estructura de los concursos que los anfitriones comparten a propósito con los administradores, nunca a los jugadores ni los resultados. Yo no apruebo ni rechazo nada: preparo la propuesta y tú confirmas.')}</p>
          </> : <>
            <p><strong>{tr('Hoi, ik ben Assistmate! Ik help je een quiz bouwen.', 'Hi, I’m Assistmate! I can help you build a quiz.', '¡Hola, soy Assistmate! Te ayudo a crear un concurso.')}</strong></p>
            <p className="muted">{tr('Vraag me hoe Roundmates werkt, laat me vragen bedenken, een complete quiz als concept klaarzetten of een quiz aanpassen die je in de editor hebt geopend en nog niet hebt gespeeld.',
              'Ask how Roundmates works, let me come up with questions, prepare a complete quiz as a draft, or adjust a quiz you opened in the editor that has not been played yet.',
              'Pregúntame cómo funciona Roundmates, pídeme ideas de preguntas, que prepare un concurso completo como borrador o que ajuste un concurso abierto en el editor que aún no se haya jugado.')}</p>
          </>}
          <ul className="assistant-suggestions">{suggestions.map(suggestion => <li key={suggestion}>
            <button type="button" className="button" disabled={pending || exhausted(quota)} onClick={() => void send(suggestion)}>{suggestion}</button>
          </li>)}</ul>
        </div>}
        {turns.map((turn, index) => <div key={index} className="assistant-turn" data-role={turn.role} data-local={turn.local ? 'true' : undefined}>
          <span className="assistant-who">{turn.role === 'user' ? tr('Jij', 'You', 'Tú') : turn.local ? tr('Bestandscontrole', 'File check', 'Revisión del archivo') : 'Assistmate'}</span>
          <div className="assistant-text">{turn.role === 'user' ? <p>{turn.content}</p> : <Prose text={turn.content} />}</div>
          {turn.draft && <div className="assistant-draft">
            <strong>{turn.draft.title}</strong>
            <span className="muted">{tr(`${turn.draft.rounds.length} rondes · ${countQuestions(turn.draft)} vragen`,
              `${turn.draft.rounds.length} rounds · ${countQuestions(turn.draft)} questions`,
              `${turn.draft.rounds.length} rondas · ${countQuestions(turn.draft)} preguntas`)}</span>
            <div className="assistant-draft-actions">
              <button type="button" className="button primary" disabled={pending} onClick={() => void openDraft(index, turn.draft!, turn.local ? { file: true } : {})}>
                {turn.opened ? tr('Opnieuw openen als concept', 'Open again as draft', 'Abrir de nuevo como borrador')
                  : tr('Openen als concept', 'Open as draft', 'Abrir como borrador')}
              </button>
              {turn.local && turn.ask && <button type="button" className="button" disabled={pending || exhausted(quota)}
                onClick={() => void openDraft(index, turn.draft!, { file: true, ask: turn.ask })}>
                {tr('Openen en feedback vragen', 'Open and ask for feedback', 'Abrir y pedir comentarios')}
              </button>}
            </div>
          </div>}
          {turn.revision && turn.target && <RevisionCard revision={turn.revision} target={turn.target} applied={turn.applied === true} support={support !== null}
            base={onApplyRevision ? baseOf?.(turn.target.id) ?? null : null} busy={pending} apply={() => applyRevision(index, turn.revision!, turn.target!)} />}
          {turn.proposal && <ProposalCard proposal={turn.proposal} resolved={turn.resolved} act={onAdminAction}
            resolve={state => setTurns(current => current.map((entry, position) => position === index ? { ...entry, resolved: state } : entry))} />}
        </div>)}
        {pending && <p className="assistant-pending" role="status">
          <CutOut id="cast-thinking" decorative sizes="3rem" className="assistant-pending-art" />
          <span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span>
          {tr('Assistmate denkt na…', 'Assistmate is thinking…', 'Assistmate está pensando…')}
        </p>}
      </div>
      {error && <p className="error assistant-error" role="alert">{error}</p>}
      {!administrator && !support && <div className="assistant-attach">
        <input ref={fileInput} type="file" hidden accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => void attach(event)} />
        <button type="button" className="button" disabled={pending || reading} onClick={() => fileInput.current?.click()}>
          <span aria-hidden="true">📎</span> {reading ? tr('Bestand wordt gelezen…', 'Reading the file…', 'Leyendo el archivo…') : tr('Excel of CSV laten controleren', 'Have an Excel or CSV file checked', 'Revisar un archivo de Excel o CSV')}
        </button>
      </div>}
      <form className="assistant-form" onSubmit={submit}>
        {context && <label className="assistant-share"><input type="checkbox" checked={share} onChange={event => setShare(event.target.checked)} />
          <span>{support
            ? tr(`Laat Assistmate meekijken in “${context.title || 'zonder titel'}” van ${support.label}`,
              `Let Assistmate look at “${context.title || 'untitled'}” by ${support.label}`,
              `Dejar que Assistmate vea “${context.title || 'sin título'}” de ${support.label}`)
            : tr(`Deel de geopende quiz “${context.title || 'zonder titel'}” met Assistmate`,
              `Share the open quiz “${context.title || 'untitled'}” with Assistmate`,
              `Compartir el concurso abierto “${context.title || 'sin título'}” con Assistmate`)}</span></label>}
        <label className="assistant-field"><span className="sr-only">{tr('Je vraag', 'Your question', 'Tu pregunta')}</span>
          <textarea ref={input} value={text} rows={2} maxLength={maxLength} onChange={event => setText(event.target.value)} onKeyDown={keys}
            placeholder={tr('Typ je vraag…', 'Type your question…', 'Escribe tu pregunta…')} /></label>
        <button className="button primary" disabled={pending || !text.trim() || exhausted(quota)}>{tr('Versturen', 'Send', 'Enviar')}</button>
      </form>
      {quota && <Allowance quota={quota} />}
      <p className="assistant-note muted">{tr('Een AI kan fouten maken. Controleer feiten voordat je een quiz publiceert.',
        'AI can make mistakes. Check facts before you publish a quiz.', 'La IA puede cometer errores. Revisa los datos antes de publicar un concurso.')}</p>
    </section>}
  </>;
}
