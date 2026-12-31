import { useMemo, useState, useSyncExternalStore } from 'react';
import type { Control, Game, QuestionMode } from './api';
import { tr } from './language';
import { socialLevels, socialMoodName } from './socialMoods';
import './facilitation.css';

export function PlayerWarmup({ game, busy, onReady }: {
  game: Game; busy: boolean; onReady: (ready: boolean) => void;
}) {
  const [choice, setChoice] = useState('');
  const [open, setOpen] = useState(false);
  const ready = game.myPlayerId !== null && game.readyPlayers.includes(game.myPlayerId);
  return <><section className="panel player-warmup" aria-labelledby="warmup-title">
    <p className="eyebrow">{tr('Even landen', 'Settle in', "Ponte cómodo")}</p>
    <h2 id="warmup-title">{tr('Proefrondje, zonder punten', 'A practice round, no points', "Una ronda de práctica, sin puntos")}</h2>
    <p>{tr('Probeer een antwoordknop en geef aan wanneer je klaar zit. Dit is geen echte quizvraag.',
      'Try an answer button and let the host know when you are ready. This is not a real quiz question.', "Prueba un botón de respuesta y avisa al anfitrión cuando estés listo. No es una pregunta real del concurso.")}</p>
    <button className="button" type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? tr('Proefrondje sluiten', 'Close practice round', "Cerrar ronda de práctica") : tr('Proefrondje proberen', 'Try practice round', "Probar ronda de práctica")}
    </button>
    {open && <div className="practice-board">
      <p id="practice-question"><strong>{tr('Welk dier zegt kwak?', 'Which animal says quack?', "¿Qué animal dice cuac?")}</strong></p>
      <div className="practice-answers" role="group" aria-labelledby="practice-question">
        {[
          ['duck', tr('Eend', 'Duck', "Pato")],
          ['cat', tr('Kat', 'Cat', "Gato")],
          ['robot', tr('Robot', 'Robot', "Robot")],
        ].map(([id, label]) => <button type="button" className="button" key={id}
          aria-pressed={choice === id} onClick={() => setChoice(id)}>{label}</button>)}
      </div>
      <p className="notice" role="status">{choice === 'duck'
        ? tr('Kwak! Goed gekozen. In het echte spel staat je eerste antwoord vast; hier mag je oefenen.',
          'Quack! Good choice. In the real game your first answer is final; here you can practise.', "¡Cuac! Buena elección. En la partida real tu primera respuesta es definitiva; aquí puedes practicar.")
        : choice ? tr('Een originele kwak. Probeer de eend eens; dit oefenantwoord telt niet mee.',
          'An unusual quack. Try the duck; this practice answer does not count.', "Un cuac poco habitual. Prueba con el pato; esta respuesta de práctica no cuenta.")
        : tr('Kies een antwoord. Je kunt dit proefrondje zo vaak proberen als je wilt.',
          'Choose an answer. You can try this practice round as often as you like.', "Elige una respuesta. Puedes repetir esta ronda de práctica tantas veces como quieras.")}</p>
    </div>}
  </section>
  <div className="join-actions player-ready-bar">
    <button type="button" className={`button ${ready ? '' : 'primary'}`} disabled={busy} aria-pressed={ready}
      onClick={() => onReady(!ready)}>{ready ? tr('Toch nog niet klaar', 'Not ready after all', "Aún no estoy listo") : tr('Ik ben klaar', 'I’m ready', "Estoy listo")}</button>
    <p role="status">{ready ? tr('Je quizmaster ziet dat je klaar bent.', 'Your host can see that you are ready.', "El anfitrión puede ver que estás listo.")
      : tr('Tik op Ik ben klaar als je zit. De quizmaster bepaalt wanneer de quiz begint.', 'Tap I’m ready when you are seated. The host decides when the quiz starts.', "Pulsa Estoy listo cuando estés sentado. El anfitrión decide cuándo empieza el concurso.")}</p>
  </div></>;
}

export const setupChecklist = [
  ['network', 'Telefoons op het juiste netwerk; meedoen en terugkeren geprobeerd.', 'Phones on the right network; joining and returning tried.', 'Teléfonos en la red correcta; entrada y reconexión probadas.'],
  ['screen', 'Tv-tekst en QR-code vanaf de achterste stoel gecontroleerd.', 'TV text and QR code checked from the farthest seat.', 'Texto de TV y código QR comprobados desde el asiento más alejado.'],
  ['media', 'Audio en video zelf afgespeeld; volume en rechten gecontroleerd.', 'Audio and video played manually; volume and permissions checked.', 'Audio y vídeo reproducidos; volumen y permisos comprobados.'],
  ['rules', 'Puntentelling, privacy en teams aan de groep uitgelegd.', 'Scoring, privacy and teams explained to the group.', 'Puntuación, privacidad y equipos explicados al grupo.'],
  ['pace', 'Pauzes afgesproken; creatieve finale en beoordeling voorbereid.', 'Breaks agreed; creative finale and scoring prepared.', 'Pausas acordadas; final creativa y valoración preparadas.'],
] as const;

const checklistKey = (code: string) => `roundmates:checklist:${code}`;
const checklistListeners = new Set<() => void>();
const readChecklist = (code: string) => { try { return sessionStorage.getItem(checklistKey(code)) ?? ''; } catch { return ''; } };

// The host's own checklist for this room, kept in this tab. Backstage and the start-up guide share it, so a tick in one shows in the other.
export function useSetupChecklist(code: string) {
  const stored = useSyncExternalStore(
    notify => { checklistListeners.add(notify); return () => { checklistListeners.delete(notify); }; },
    () => readChecklist(code));
  const checked = useMemo(() => new Set(stored.split(',').filter(Boolean)), [stored]);
  const toggle = (id: string, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(id); else next.delete(id);
    try { sessionStorage.setItem(checklistKey(code), [...next].join(',')); } catch { /* private mode: the tick just won't persist */ }
    checklistListeners.forEach(listener => listener());
  };
  return { checked, toggle };
}

function modeLabel(mode: QuestionMode) {
  switch (mode) {
    case 'trivia': return tr('Kennisvraag', 'Trivia', "Conocimientos");
    case 'ranking': return tr('Volgorde', 'Ranking', "Ordenación");
    case 'open': return tr('Open antwoorden', 'Open answers', "Respuestas abiertas");
    case 'herd': return tr('Zelfde antwoord', 'Same answer', "Misma respuesta");
    case 'minigame': return tr('Minigame', 'Mini-game', "Minijuego");
    default: return tr('Groepskeuze', 'Group vote', "Votación del grupo");
  }
}

export function HostBackstage({ game }: { game: Game }) {
  const { checked, toggle } = useSetupChecklist(game.code);
  const outline = game.hostOutline ?? [];
  const seconds = outline.reduce((sum, question) => sum + question.seconds * (question.mode === 'open' ? 2 : 1), 0);
  const ready = game.readyPlayers.length;
  return <details className="host-backstage">
    <summary>{tr('Backstage: checklist en draaiboek', 'Backstage: checklist and run sheet', "Entre bastidores: lista de control y guion")}</summary>
    <div className="backstage-content">
      <h2>{tr('Voor de eerste vraag', 'Before the first question', "Antes de la primera pregunta")}</h2>
      <p>{tr('Je eigen checklist, geen automatische apparaattest. Op dit tabblad bewaard voor deze kamer.',
        'Your own checklist, not an automatic device test. Saved in this tab for this room.', "Tu lista de control, no una prueba automática de dispositivos. Se guarda en esta pestaña para esta sala.")}</p>
      <div className="setup-checklist">{setupChecklist.map(([id, nl, en, es]) => <label key={id}>
        <input type="checkbox" checked={checked.has(id)} onChange={event => toggle(id, event.target.checked)} />{tr(nl, en, es)}
      </label>)}</div>
      {game.phase === 'Lobby' && <p className="notice" role="status">{tr(`${ready} van ${game.players.length} spelers klaar gemeld. Dit is niet hetzelfde als online zijn.`,
        `${ready} of ${game.players.length} players marked ready. This is different from being online.`, `${ready} de ${game.players.length} participantes han indicado que están listos. No es lo mismo que estar conectado.`)}</p>}
      {game.teams.length > 0 && <p>{tr('Teamverdeling', 'Team sizes', "Tamaño de los equipos")}: {game.teams.map(team =>
        `${team}: ${game.players.filter(player => player.team === team).length}`).join(' · ')}</p>}
      {outline.length > 0 && <>
        <h2>{tr('Jouw draaiboek', 'Your run sheet', "Tu guion")}</h2>
        <p>{tr(`${outline.length} vragen en spellen · ${Math.ceil(seconds / 60)} minuten ingestelde antwoordtijd.`,
          `${outline.length} questions and games · ${Math.ceil(seconds / 60)} minutes of configured answer time.`, `${outline.length} preguntas y juegos · ${Math.ceil(seconds / 60)} minutos de tiempo de respuesta configurado.`)}</p>
        <p className="muted">{tr('Geen totale tijdschatting: introducties, onthullingen, gesprekken, pauzes en bonusfinale komen erbij. Open antwoorden hebben twee tijdvensters. Alleen jij ziet komende vragen.',
          'Not a total time estimate: introductions, reveals, conversations, breaks and the bonus finale add time. Open answers have two time windows. Only you see upcoming questions.', "No es una estimación de la duración total: las introducciones, los resultados, las conversaciones, las pausas y la final de bonificación añaden tiempo. Las preguntas abiertas tienen dos fases cronometradas. Solo tú ves las próximas preguntas.")}</p>
        <ol className="run-sheet">{outline.map(question => <li key={question.number} data-current={question.number === game.questionNumber}>
          <span className="run-number">{question.number}</span>
          <div><strong>{question.text}</strong><p className="muted">
            {tr('Ronde', 'Round', "Ronda")} {question.roundNumber}: {question.round} · {modeLabel(question.mode)} · {question.seconds}s
            {question.mediaKind && ` · ${tr('Media', 'Media', "Multimedia")}: ${question.mediaKind}`}
          </p></div>
          {question.number === game.questionNumber && <span>{tr('Nu', 'Now', "Ahora")}</span>}
        </li>)}</ol>
      </>}
    </div>
  </details>;
}

export function ConversationControls({ game, busy, onControl }: {
  game: Game; busy: boolean; onControl: (action: Control, name?: string) => void;
}) {
  if (!['Lobby', 'RoundIntroduction', 'QuestionReady', 'Leaderboard'].includes(game.phase)) return null;
  const socialPrompts = game.conversationPrompts?.filter(prompt => prompt.kind === 'social') ?? [];
  const ritualOption = (prompt: (typeof socialPrompts)[number]) =>
    <option key={prompt.id} value={prompt.id}>{tr(prompt.dutch, prompt.english, prompt.spanish ?? prompt.english)}</option>;
  const ritualMoods = socialLevels.filter(level => socialPrompts.some(prompt => (prompt.level ?? 1) === level));
  return <>
  <details className="conversation-controls">
    <summary>{tr('Gespreksstarter aan tafel', 'A table conversation starter', "Una propuesta de conversación para la mesa")}</summary>
    <p>{tr('Een kort gesprek zonder punten, verplichte antwoorden of extra timer. De vraag verschijnt op telefoons en tv; openen van de quizvraag sluit hem.',
      'A short conversation with no points, required answers or extra timer. The prompt appears on phones and TV; opening the quiz question clears it.', "Una conversación breve sin puntos, respuestas obligatorias ni temporizador extra. La propuesta aparece en los teléfonos y en la TV; al abrir una pregunta se cierra.")}</p>
    <label>{tr('Kies een gespreksstarter', 'Choose a conversation starter', "Elige una propuesta de conversación")}
      <select value={game.conversation?.kind !== 'social' ? game.conversation?.id ?? '' : ''} disabled={busy}
        onChange={event => onControl(event.target.value ? 'conversation' : 'clearConversation', event.target.value || undefined)}>
        <option value="">{tr('Geen gespreksstarter', 'No conversation starter', "Sin propuesta de conversación")}</option>
        {game.conversationPrompts?.filter(prompt => prompt.kind !== 'social').map(prompt => <option key={prompt.id} value={prompt.id}>{tr(prompt.dutch, prompt.english, prompt.spanish ?? prompt.english)}</option>)}
      </select>
    </label>
    {game.conversation && game.conversation.kind !== 'social' && <button className="button" type="button" disabled={busy}
      onClick={() => onControl('clearConversation')}>{tr('Gesprek sluiten', 'Close conversation', "Cerrar conversación")}</button>}
  </details>
  {game.socialMode && <details className="conversation-controls social-activities">
    <summary>{tr('Borrelrituelen (18+)', 'Social rituals (18+)', "Rituales sociales (18+)")}</summary>
    <p>{tr('Optionele tafelspelletjes zonder punten of drinkopdrachten. Alcoholvrij of zonder drankje werkt net zo goed. Iedereen mag passen; er wordt niets over deelname of drankgebruik opgeslagen.',
      'Optional table games with no points or drinking tasks. Alcohol-free or no drink works equally well. Anyone may pass; participation and drinking are not recorded.', "Juegos de mesa opcionales sin puntos ni tareas de beber. Se puede participar con una bebida sin alcohol o sin bebida. Cualquiera puede pasar; no se registra la participación ni lo que se bebe.")}</p>
    <p className="muted">{tr(`Sfeer van deze avond: ${socialMoodName(game.socialLevel)}. Je kiest de sfeer in de editor, voordat de quiz start.`,
      `Mood for tonight: ${socialMoodName(game.socialLevel)}. You choose the mood in the editor, before the quiz starts.`,
      `Ambiente de esta noche: ${socialMoodName(game.socialLevel)}. Eliges el ambiente en el editor, antes de empezar el concurso.`)}</p>
    <label>{tr('Kies een borrelritueel', 'Choose a social ritual', "Elige un ritual social")}
      <select value={game.conversation?.kind === 'social' ? game.conversation.id : ''} disabled={busy}
        onChange={event => onControl(event.target.value ? 'conversation' : 'clearConversation', event.target.value || undefined)}>
        <option value="">{tr('Geen borrelritueel', 'No social ritual', "Sin ritual social")}</option>
        {ritualMoods.length > 1
          ? ritualMoods.map(level => <optgroup key={level} label={socialMoodName(level)}>
            {socialPrompts.filter(prompt => (prompt.level ?? 1) === level).map(ritualOption)}
          </optgroup>)
          : socialPrompts.map(ritualOption)}
      </select>
    </label>
    {game.conversation?.kind === 'social' && <>
      <p className="notice" role="status">{tr(game.conversation.dutch, game.conversation.english, game.conversation.spanish ?? game.conversation.english)}</p>
      <button className="button" type="button" disabled={busy} onClick={() => onControl('clearConversation')}>
        {tr('Ritueel sluiten', 'Close ritual', "Cerrar ritual")}</button>
    </>}
  </details>}
  </>;
}

export function ConversationStage({ game }: { game: Game }) {
  if (!game.conversation) return null;
  return <section className="panel stage conversation-stage">
    <p className="eyebrow">{game.conversation.kind === 'social' ? tr('Borrelritueel (18+)', 'Social ritual (18+)', "Ritual social (18+)") : tr('Even aan tafel', 'A moment at the table', "Un momento en la mesa")} · {tr('Geen punten', 'No points', "Sin puntos")}</p>
    <h1>{tr(game.conversation.dutch, game.conversation.english, game.conversation.spanish ?? game.conversation.english)}</h1>
    <p>{tr('Praat met elkaar, niet met je telefoon. Meedoen hoeft niet. De quizmaster opent straks de volgende vraag.',
      'Talk to each other, not to your phone. Joining in is optional. The host will open the next question.', "Hablad entre vosotros, no con el teléfono. Participar es opcional. El anfitrión abrirá la siguiente pregunta.")}</p>
    {game.conversation.kind === 'social' && <p className="muted">{tr('Met elk drankje of zonder. Geen drinkstraffen, geen consumptie bijhouden.',
      'Any drink or none. No drinking penalties, no consumption tracking.', "Con cualquier bebida o sin ella. Sin castigos por beber ni registro del consumo.")}</p>}
  </section>;
}
