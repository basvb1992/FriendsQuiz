import { useState } from 'react';
import type { Control, Game, QuestionMode } from './api';
import { english, tr } from './language';
import './facilitation.css';

export function PlayerWarmup({ game, busy, onReady }: {
  game: Game; busy: boolean; onReady: (ready: boolean) => void;
}) {
  const [choice, setChoice] = useState('');
  const [open, setOpen] = useState(false);
  const ready = game.myPlayerId !== null && game.readyPlayers.includes(game.myPlayerId);
  return <section className="panel player-warmup" aria-labelledby="warmup-title">
    <p className="eyebrow">{tr('Even landen', 'Settle in')}</p>
    <h2 id="warmup-title">{tr('Proefrondje, zonder punten', 'A practice round, no points')}</h2>
    <p>{tr('Probeer een antwoordknop en geef aan wanneer je klaar zit. Dit is geen echte quizvraag.',
      'Try an answer button and let the host know when you are ready. This is not a real quiz question.')}</p>
    <button className="button" type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? tr('Proefrondje sluiten', 'Close practice round') : tr('Proefrondje proberen', 'Try practice round')}
    </button>
    {open && <div className="practice-board">
      <p id="practice-question"><strong>{tr('Welk dier zegt kwak?', 'Which animal says quack?')}</strong></p>
      <div className="practice-answers" role="group" aria-labelledby="practice-question">
        {[
          ['duck', tr('Eend', 'Duck')],
          ['cat', tr('Kat', 'Cat')],
          ['robot', tr('Robot', 'Robot')],
        ].map(([id, label]) => <button type="button" className="button" key={id}
          aria-pressed={choice === id} onClick={() => setChoice(id)}>{label}</button>)}
      </div>
      <p className="notice" role="status">{choice === 'duck'
        ? tr('Kwak! Goed gekozen. In het echte spel staat je eerste antwoord vast; hier mag je oefenen.',
          'Quack! Good choice. In the real game your first answer is final; here you can practise.')
        : choice ? tr('Een originele kwak. Probeer de eend eens; dit oefenantwoord telt niet mee.',
          'An unusual quack. Try the duck; this practice answer does not count.')
        : tr('Kies een antwoord. Je kunt dit proefrondje zo vaak proberen als je wilt.',
          'Choose an answer. You can try this practice round as often as you like.')}</p>
    </div>}
    <button type="button" className={`button ${ready ? '' : 'primary'}`} disabled={busy} aria-pressed={ready}
      onClick={() => onReady(!ready)}>{ready ? tr('Toch nog niet klaar', 'Not ready after all') : tr('Ik ben klaar', 'I’m ready')}</button>
    <p role="status">{ready ? tr('Je quizmaster ziet dat je klaar bent.', 'Your host can see that you are ready.')
      : tr('Klaar melden is optioneel. De quizmaster bepaalt wanneer de quiz begint.', 'Marking yourself ready is optional. The host decides when the quiz starts.')}</p>
  </section>;
}

const checklist = [
  ['network', 'Telefoons op het juiste netwerk; meedoen en terugkeren geprobeerd.', 'Phones on the right network; joining and returning tried.'],
  ['screen', 'Tv-tekst en QR-code vanaf de achterste stoel gecontroleerd.', 'TV text and QR code checked from the farthest seat.'],
  ['media', 'Audio en video zelf afgespeeld; volume en rechten gecontroleerd.', 'Audio and video played manually; volume and permissions checked.'],
  ['rules', 'Puntentelling, privacy en teams aan de groep uitgelegd.', 'Scoring, privacy and teams explained to the group.'],
  ['pace', 'Pauzes afgesproken; creatieve finale en beoordeling voorbereid.', 'Breaks agreed; creative finale and scoring prepared.'],
] as const;

function modeLabel(mode: QuestionMode) {
  switch (mode) {
    case 'trivia': return tr('Kennisvraag', 'Trivia');
    case 'ranking': return tr('Volgorde', 'Ranking');
    case 'open': return tr('Open antwoorden', 'Open answers');
    case 'minigame': return tr('Minigame', 'Mini-game');
    default: return tr('Groepskeuze', 'Group vote');
  }
}

export function HostBackstage({ game }: { game: Game }) {
  const key = `roundmates:checklist:${game.code}`;
  const [checked, setChecked] = useState(() => new Set((sessionStorage.getItem(key) ?? '').split(',')));
  const outline = game.hostOutline ?? [];
  const seconds = outline.reduce((sum, question) => sum + question.seconds * (question.mode === 'open' ? 2 : 1), 0);
  const ready = game.readyPlayers.length;
  return <details className="host-backstage">
    <summary>{tr('Backstage: checklist en draaiboek', 'Backstage: checklist and run sheet')}</summary>
    <div className="backstage-content">
      <h2>{tr('Voor de eerste vraag', 'Before the first question')}</h2>
      <p>{tr('Je eigen checklist, geen automatische apparaattest. Op dit tabblad bewaard voor deze kamer.',
        'Your own checklist, not an automatic device test. Saved in this tab for this room.')}</p>
      <div className="setup-checklist">{checklist.map(([id, nl, en]) => <label key={id}>
        <input type="checkbox" checked={checked.has(id)} onChange={event => {
          const next = new Set(checked);
          if (event.target.checked) next.add(id); else next.delete(id);
          sessionStorage.setItem(key, [...next].filter(Boolean).join(','));
          setChecked(next);
        }} />{tr(nl, en)}
      </label>)}</div>
      {game.phase === 'Lobby' && <p className="notice" role="status">{tr(`${ready} van ${game.players.length} spelers klaar gemeld. Dit is niet hetzelfde als online zijn.`,
        `${ready} of ${game.players.length} players marked ready. This is different from being online.`)}</p>}
      {game.teams.length > 0 && <p>{tr('Teamverdeling', 'Team sizes')}: {game.teams.map(team =>
        `${team}: ${game.players.filter(player => player.team === team).length}`).join(' · ')}</p>}
      {outline.length > 0 && <>
        <h2>{tr('Jouw draaiboek', 'Your run sheet')}</h2>
        <p>{tr(`${outline.length} vragen en spellen · ${Math.ceil(seconds / 60)} minuten ingestelde antwoordtijd.`,
          `${outline.length} questions and games · ${Math.ceil(seconds / 60)} minutes of configured answer time.`)}</p>
        <p className="muted">{tr('Geen totale tijdschatting: introducties, onthullingen, gesprekken, pauzes en bonusfinale komen erbij. Open antwoorden hebben twee tijdvensters. Alleen jij ziet komende vragen.',
          'Not a total time estimate: introductions, reveals, conversations, breaks and the bonus finale add time. Open answers have two time windows. Only you see upcoming questions.')}</p>
        <ol className="run-sheet">{outline.map(question => <li key={question.number} data-current={question.number === game.questionNumber}>
          <span className="run-number">{question.number}</span>
          <div><strong>{question.text}</strong><p className="muted">
            {tr('Ronde', 'Round')} {question.roundNumber}: {question.round} · {modeLabel(question.mode)} · {question.seconds}s
            {question.mediaKind && ` · ${tr('Media', 'Media')}: ${question.mediaKind}`}
          </p></div>
          {question.number === game.questionNumber && <span>{tr('Nu', 'Now')}</span>}
        </li>)}</ol>
      </>}
    </div>
  </details>;
}

export function ConversationControls({ game, busy, onControl }: {
  game: Game; busy: boolean; onControl: (action: Control, name?: string) => void;
}) {
  if (!['Lobby', 'RoundIntroduction', 'QuestionReady', 'Leaderboard'].includes(game.phase)) return null;
  return <>
  <details className="conversation-controls">
    <summary>{tr('Gespreksstarter aan tafel', 'A table conversation starter')}</summary>
    <p>{tr('Een kort gesprek zonder punten, verplichte antwoorden of extra timer. De vraag verschijnt op telefoons en tv; openen van de quizvraag sluit hem.',
      'A short conversation with no points, required answers or extra timer. The prompt appears on phones and TV; opening the quiz question clears it.')}</p>
    <label>{tr('Kies een gespreksstarter', 'Choose a conversation starter')}
      <select value={game.conversation?.kind !== 'social' ? game.conversation?.id ?? '' : ''} disabled={busy}
        onChange={event => onControl(event.target.value ? 'conversation' : 'clearConversation', event.target.value || undefined)}>
        <option value="">{tr('Geen gespreksstarter', 'No conversation starter')}</option>
        {game.conversationPrompts?.filter(prompt => prompt.kind !== 'social').map(prompt => <option key={prompt.id} value={prompt.id}>{english ? prompt.english : prompt.dutch}</option>)}
      </select>
    </label>
    {game.conversation && game.conversation.kind !== 'social' && <button className="button" type="button" disabled={busy}
      onClick={() => onControl('clearConversation')}>{tr('Gesprek sluiten', 'Close conversation')}</button>}
  </details>
  {game.socialMode && <details className="conversation-controls social-activities">
    <summary>{tr('Borrelrituelen (18+)', 'Social rituals (18+)')}</summary>
    <p>{tr('Optionele tafelspelletjes zonder punten of drinkopdrachten. Alcoholvrij of zonder drankje werkt net zo goed. Iedereen mag passen; er wordt niets over deelname of drankgebruik opgeslagen.',
      'Optional table games with no points or drinking tasks. Alcohol-free or no drink works equally well. Anyone may pass; participation and drinking are not recorded.')}</p>
    <label>{tr('Kies een borrelritueel', 'Choose a social ritual')}
      <select value={game.conversation?.kind === 'social' ? game.conversation.id : ''} disabled={busy}
        onChange={event => onControl(event.target.value ? 'conversation' : 'clearConversation', event.target.value || undefined)}>
        <option value="">{tr('Geen borrelritueel', 'No social ritual')}</option>
        {game.conversationPrompts?.filter(prompt => prompt.kind === 'social').map(prompt =>
          <option key={prompt.id} value={prompt.id}>{english ? prompt.english : prompt.dutch}</option>)}
      </select>
    </label>
    {game.conversation?.kind === 'social' && <>
      <p className="notice" role="status">{english ? game.conversation.english : game.conversation.dutch}</p>
      <button className="button" type="button" disabled={busy} onClick={() => onControl('clearConversation')}>
        {tr('Ritueel sluiten', 'Close ritual')}</button>
    </>}
  </details>}
  </>;
}

export function ConversationStage({ game }: { game: Game }) {
  if (!game.conversation) return null;
  return <section className="panel stage conversation-stage">
    <p className="eyebrow">{game.conversation.kind === 'social' ? tr('Borrelritueel (18+)', 'Social ritual (18+)') : tr('Even aan tafel', 'A moment at the table')} · {tr('Geen punten', 'No points')}</p>
    <h1>{english ? game.conversation.english : game.conversation.dutch}</h1>
    <p>{tr('Praat met elkaar, niet met je telefoon. Meedoen hoeft niet. De quizmaster opent straks de volgende vraag.',
      'Talk to each other, not to your phone. Joining in is optional. The host will open the next question.')}</p>
    {game.conversation.kind === 'social' && <p className="muted">{tr('Met elk drankje of zonder. Geen drinkstraffen, geen consumptie bijhouden.',
      'Any drink or none. No drinking penalties, no consumption tracking.')}</p>}
  </section>;
}
