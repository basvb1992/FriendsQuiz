import { useId, useState, type ReactNode } from 'react';
import { errorMessage, type Game } from './api';
import { CastControl, useCastAvailability } from './cast/CastButton';
import { setupChecklist, useSetupChecklist } from './Facilitation';
import { tr } from './language';
import type { GuideStepId, TvChoice } from './startGuideState';

export type GuideContext = {
  game: Game;
  code: string;
  token: string;
  joinUrl: string;
  screenHref: string | null;
  busy: boolean;
  notice: ReactNode;
  onCreatePairing: () => Promise<void>;
};

const plural = (count: number, one: string, many: string) => count === 1 ? one : many;

export const stepLabel = (id: GuideStepId) => ({
  tv: tr('Scherm', 'Screen', 'Pantalla'),
  join: tr('Aanschuiven', 'Take a seat', 'A la mesa'),
  sound: tr('Geluid', 'Sound', 'Sonido'),
  teams: tr('Teams', 'Teams', 'Equipos'),
  rules: tr('Regels', 'Rules', 'Reglas'),
  ready: tr('Controle', 'Check', 'Revisión'),
})[id];

export const stepTitle = (id: GuideStepId) => ({
  tv: tr('Welk scherm gebruiken jullie?', 'Which screen are you using?', '¿Qué pantalla usará el grupo?'),
  join: tr('Laat iedereen aanschuiven', 'Let everyone pull up a chair', 'Que todos se sienten a la mesa'),
  sound: tr('Geluid en muziek', 'Sound and music', 'Sonido y música'),
  teams: tr('Teams verdelen', 'Split into teams', 'Repartir en equipos'),
  rules: tr('Leg de spelregels uit', 'Explain the rules', 'Explica las reglas'),
  ready: tr('Laatste controle', 'Final check', 'Revisión final'),
})[id];

const tvOptions = (): { id: TvChoice; title: string; text: string }[] => [
  { id: 'phones', title: tr('Alleen telefoons', 'Phones only', 'Solo móviles'),
    text: tr('Geen tv nodig. Iedereen speelt op de eigen telefoon.', 'No TV needed. Everyone plays on their own phone.', 'No hace falta tele. Cada uno juega con su móvil.') },
  { id: 'browser', title: tr('Adres in de tv-browser', 'Address in the TV browser', 'Dirección en el navegador de la tele'),
    text: tr('De tv heeft een browser. Typ het adres in en koppel.', 'The TV has a browser. Type the address and pair.', 'La tele tiene navegador. Escribe la dirección y vincúlala.') },
  { id: 'tab', title: tr('Chrome-tabblad casten', 'Cast a Chrome tab', 'Enviar una pestaña de Chrome'),
    text: tr('Werkt met elke Chromecast of tv met Google Cast.', 'Works with any Chromecast or TV with Google Cast.', 'Funciona con cualquier Chromecast o tele con Google Cast.') },
  { id: 'chromecast', title: tr('Chromecast-koppeling', 'Chromecast integration', 'Integración con Chromecast'),
    text: tr('Roundmates start zelf op de Chromecast. Chrome of Edge.', 'Roundmates starts on the Chromecast by itself. Chrome or Edge.', 'Roundmates se inicia solo en el Chromecast. Chrome o Edge.') },
];

export function screenSummary(tv: TvChoice | null) {
  switch (tv) {
    case 'phones': return tr('Alleen telefoons', 'Phones only', 'Solo móviles');
    case 'browser': return tr(`Tv-browser op ${location.host}/tv`, `TV browser at ${location.host}/tv`, `Navegador de la tele en ${location.host}/tv`);
    case 'tab': return tr('Gecast Chrome-tabblad', 'Cast Chrome tab', 'Pestaña de Chrome enviada');
    case 'chromecast': return tr('Chromecast-koppeling', 'Chromecast integration', 'Integración con Chromecast');
    default: return tr('Nog niet gekozen', 'Not chosen yet', 'Aún sin elegir');
  }
}

export function TvStep({ context, tv, onChoose }: {
  context: GuideContext; tv: TvChoice | null; onChoose: (choice: TvChoice) => void;
}) {
  const id = useId();
  return <>
    <p>{tr('Eén tv, ieders telefoon. Kies hoe de tv meedoet.', 'One TV, everyone’s phone. Choose how the TV joins in.', 'Una tele, el móvil de cada uno. Elige cómo se suma la tele.')}</p>
    <fieldset className="guide-choices">
      <legend className="sr-only">{tr('Hoe doet de tv mee?', 'How does the TV join in?', '¿Cómo se suma la tele?')}</legend>
      {tvOptions().map(option => <label key={option.id} className="guide-choice">
        <input type="radio" name={`${id}-tv`} value={option.id} checked={tv === option.id}
          aria-labelledby={`${id}-${option.id}-title`} aria-describedby={`${id}-${option.id}-text`}
          onChange={() => onChoose(option.id)} />
        <span id={`${id}-${option.id}-title`} className="guide-choice-title">{option.title}</span>
        <span id={`${id}-${option.id}-text`} className="guide-choice-text">{option.text}</span>
      </label>)}
    </fieldset>
    {tv === 'phones' && <PhonesPanel />}
    {tv === 'browser' && <BrowserPanel context={context} />}
    {tv === 'tab' && <TabPanel context={context} />}
    {tv === 'chromecast' && <ChromecastPanel context={context} onChoose={onChoose} />}
  </>;
}

function PhonesPanel() {
  return <div className="guide-panel">
    <p>{tr('Dat werkt prima. Iedereen speelt op de eigen telefoon.', 'That works well. Everyone plays on their own phone.', 'Funciona muy bien. Cada uno juega con su móvil.')}</p>
    <p className="muted">{tr('Toch nog een tv erbij? Kies hierboven een andere optie.', 'Want a TV after all? Pick another option above.', '¿Quieres añadir una tele? Elige otra opción arriba.')}</p>
  </div>;
}

function BrowserPanel({ context }: { context: GuideContext }) {
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState('');
  const create = async () => {
    setCreating(true);
    setFailure('');
    try {
      await context.onCreatePairing();
    } catch (reason) {
      setFailure(errorMessage(reason));
    } finally {
      setCreating(false);
    }
  };
  return <div className="guide-panel">
    <p>{tr('Typ dit adres in de browser van de tv:', 'Type this address into the TV’s browser:', 'Escribe esta dirección en el navegador de la tele:')}</p>
    <p className="guide-code" translate="no">{location.host}/tv</p>
    <ol className="guide-steps">
      <li>{tr('Vul op de tv de kamercode in: ', 'On the TV, enter the room code: ', 'En la tele, introduce el código de la sala: ')}<strong translate="no">{context.code}</strong>
        {tr('. Kies daarna “Toon koppel-QR”.', '. Then choose “Show pairing QR”.', '. Luego elige «Mostrar QR de vinculación».')}</li>
      <li>{tr('Scan de QR-code met het toestel waarmee je de quiz bedient en keur de koppeling goed.',
        'Scan the QR code with the device you run the quiz from and approve the pairing.',
        'Escanea el código QR con el dispositivo desde el que diriges el concurso y aprueba la vinculación.')}</li>
      <li>
        <p>{tr('Geen camera, of bedien je de quiz vanaf een laptop? Maak een eenmalige tv-code en typ die op de tv onder “Handmatig koppelen met tv-code”.',
          'No camera, or running the quiz from a laptop? Create a one-time TV code and type it on the TV under “Pair manually with a TV code”.',
          '¿Sin cámara, o diriges el concurso desde un portátil? Crea un código de TV de un solo uso y escríbelo en la tele, en «Vincular manualmente con un código de TV».')}</p>
        <button type="button" className="button mt-2" disabled={creating || context.busy} onClick={() => void create()}>
          {tr('Maak een eenmalige tv-code', 'Create a one-time TV code', 'Crear un código de TV de un solo uso')}</button>
      </li>
    </ol>
    {context.notice}
    {failure && <p className="error" role="alert">{failure}</p>}
    <p className="muted">{tr('Twijfel je over deze tv? Test hem eerst op ', 'Not sure about this TV? Test it first at ', '¿Dudas con esta tele? Pruébala antes en ')}
      <code translate="no">{location.host}/?tv=check</code>.</p>
  </div>;
}

function TabPanel({ context }: { context: GuideContext }) {
  return <div className="guide-panel">
    <p>{tr('Werkt met elke Chromecast of tv met Google Cast. Gebruik Chrome op een computer, op hetzelfde wifi als de tv.',
      'Works with any Chromecast or TV with Google Cast. Use Chrome on a computer, on the same Wi-Fi as the TV.',
      'Funciona con cualquier Chromecast o tele con Google Cast. Usa Chrome en un ordenador, con la misma wifi que la tele.')}</p>
    <ol className="guide-steps">
      <li>{context.screenHref
        ? <a className="button primary" href={context.screenHref} target="_blank" rel="noreferrer">{tr('Open het tv-tabblad', 'Open the TV tab', 'Abrir la pestaña de la tele')}</a>
        : <span className="muted">{tr('De tv-link ontbreekt op dit toestel. Kies de optie “Adres in de tv-browser”.',
          'The TV link is missing on this device. Choose the “Address in the TV browser” option.',
          'Falta el enlace de la tele en este dispositivo. Elige la opción «Dirección en el navegador de la tele».')}</span>}</li>
      <li>{tr('Open in dat tabblad (niet in dit tabblad) het Chrome-menu (⋮), kies “Casten, opslaan en delen” en dan “Casten”. Kies daarna je tv.',
        'In that tab (not this one), open the Chrome menu (⋮), choose “Cast, save and share”, then “Cast…”. Pick your TV.',
        'En esa pestaña (no en esta), abre el menú de Chrome (⋮), elige «Enviar, guardar y compartir» y luego «Enviar…». Elige tu tele.')}</li>
      <li>{tr('Druk in dat tabblad op F voor beeldvullend. Het geluid van dat tabblad speelt op de tv: zet het tv-volume op en laat het tabblad open staan.',
        'In that tab, press F to fill the screen. That tab’s sound plays on the TV: turn the TV volume up and keep the tab open.',
        'En esa pestaña, pulsa F para llenar la pantalla. El sonido de esa pestaña suena en la tele: sube el volumen de la tele y deja la pestaña abierta.')}</li>
    </ol>
  </div>;
}

function ChromecastPanel({ context, onChoose }: { context: GuideContext; onChoose: (choice: TvChoice) => void }) {
  const cast = useCastAvailability();
  if (cast.status === 'checking') {
    return <div className="guide-panel"><p className="muted">{tr('Even kijken of casten kan…', 'Checking whether casting is possible…', 'Comprobando si se puede enviar…')}</p></div>;
  }
  if (cast.status === 'available') {
    return <div className="guide-panel">
      <p>{tr('Roundmates koppelt direct met je Chromecast. Zet dit toestel op hetzelfde wifi als de tv.',
        'Roundmates connects straight to your Chromecast. Put this device on the same Wi-Fi as the TV.',
        'Roundmates se conecta directamente con tu Chromecast. Pon este dispositivo en la misma wifi que la tele.')}</p>
      <CastControl code={context.code} token={context.token} config={cast.config}
        label={tr('Verbind met Chromecast', 'Connect to Chromecast', 'Conectar con Chromecast')} />
      <p className="muted">{tr('Herlaad je deze pagina? Verbind dan opnieuw.', 'Reload this page? Then connect again.', '¿Recargas esta página? Entonces conéctate de nuevo.')}</p>
    </div>;
  }
  return <div className="guide-panel">
    <p>{cast.status === 'unsupported'
      ? tr('Rechtstreeks casten werkt niet in deze browser. Gebruik Chrome of Edge, of cast een Chrome-tabblad.',
        'Direct casting doesn’t work in this browser. Use Chrome or Edge, or cast a Chrome tab.',
        'El envío directo no funciona en este navegador. Usa Chrome o Edge, o envía una pestaña de Chrome.')
      : tr('Rechtstreeks casten staat op deze server nog niet aan. Cast in plaats daarvan een Chrome-tabblad.',
        'Direct casting isn’t switched on for this server yet. Cast a Chrome tab instead.',
        'El envío directo aún no está activado en este servidor. Envía una pestaña de Chrome.')}</p>
    <button type="button" className="button" onClick={() => onChoose('tab')}>{tr('Kies Chrome-tabblad casten', 'Choose Cast a Chrome tab', 'Elegir Enviar una pestaña de Chrome')}</button>
  </div>;
}

export function JoinStep({ context, tv }: { context: GuideContext; tv: TvChoice | null }) {
  const { game, code, joinUrl } = context;
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const canShare = typeof navigator.share === 'function';
  const tvScreen = tv !== null && tv !== 'phones';

  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(joinUrl);
      setStatus({ ok: true, text: tr('Deelnemerslink gekopieerd.', 'Join link copied.', 'Enlace para unirse copiado.') });
    } catch {
      setStatus({ ok: false, text: tr('Kopiëren lukt hier niet. Laat iedereen de kamercode invullen.',
        'Copying doesn’t work here. Have everyone enter the room code instead.', 'Aquí no se puede copiar. Pide a todos que escriban el código de la sala.') });
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: 'Roundmates', text: tr('Doe mee met onze quiz!', 'Join our quiz!', '¡Únete a nuestro concurso!'), url: joinUrl });
      setStatus(null);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      await copy();
    }
  };

  return <>
    <p>{tvScreen
      ? tr('Iedereen scant de QR-code op de tv of in de lobby hieronder.', 'Everyone scans the QR code on the TV or in the lobby below.', 'Todos escanean el código QR de la tele o el de la sala, más abajo.')
      : tr('Iedereen scant de QR-code in de lobby hieronder.', 'Everyone scans the QR code in the lobby below.', 'Todos escanean el código QR de la sala, más abajo.')}
      {' '}{tr('Zonder camera? Ga naar ', 'No camera? Go to ', '¿Sin cámara? Entra en ')}<strong translate="no">{location.host}</strong>
      {tr(', kies Meedoen en vul de kamercode in.', ', choose Join and enter the room code.', ', pulsa Entrar e introduce el código de la sala.')}</p>
    <div className="guide-panel">
      <p>{tr('Kamercode', 'Room code', 'Código de sala')}</p>
      <p className="guide-code" translate="no">{code}</p>
      <div className="actions">
        <button type="button" className="button" onClick={() => void copy()}>{tr('Kopieer de deelnemerslink', 'Copy the join link', 'Copiar el enlace para unirse')}</button>
        {canShare && <button type="button" className="button" onClick={() => void share()}>{tr('Deel de deelnemerslink', 'Share the join link', 'Compartir el enlace para unirse')}</button>}
      </div>
      {status && <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>}
    </div>
    <p><strong>{tr('Nu aan tafel', 'At the table now', 'Ya en la mesa')}: {game.players.length}</strong>
      {game.players.length < 2 && <span className="muted"> · {tr('Starten kan zodra er minstens twee spelers zijn.', 'You can start once there are at least two players.', 'Puedes empezar cuando haya al menos dos participantes.')}</span>}</p>
    <p className="muted">{tr('Zit iedereen erbij? Blokkeer in het menu nieuwe deelnemers, dan sluipt er niemand meer binnen.',
      'Everyone in? Block new participants from the menu so nobody sneaks in.', '¿Ya están todos? Bloquea nuevos participantes desde el menú para que no se cuele nadie.')}</p>
    {game.hostVotes && !game.myPlayerId && <p className="muted">{tr('Speel je zelf mee? Geef onder in de lobby je naam op en schuif ook aan.',
      'Playing along yourself? Enter your name at the bottom of the lobby and pull up a chair too.',
      '¿Juegas tú también? Escribe tu nombre al final de la sala y siéntate a la mesa.')}</p>}
  </>;
}

export function SoundStep({ context, tv }: { context: GuideContext; tv: TvChoice | null }) {
  const { game } = context;
  const hasMedia = (game.hostOutline ?? []).some(question => question.mediaKind);
  const musicMode = game.lobbyMusic?.mode ?? 'default';
  const items: ReactNode[] = [];
  if (tv === 'browser' || tv === 'tab' || tv === 'chromecast') {
    items.push(tr('Zet het tv-volume zo hoog dat de achterste stoel alles verstaat.', 'Set the TV volume loud enough for the farthest seat.', 'Sube el volumen de la tele para que se oiga desde el asiento más alejado.'));
  }
  if (tv === 'browser' || tv === 'tab') {
    items.push(tr('Zet op het tv-scherm het geluid aan met de toets S of de knop in de hoek. Browsers starten geluid niet uit zichzelf.',
      'On the TV screen, turn the sound on with the S key or the button in the corner. Browsers don’t start sound on their own.',
      'En la pantalla de la tele, activa el sonido con la tecla S o el botón de la esquina. Los navegadores no inician el sonido solos.'));
  }
  if (tv === 'phones') {
    items.push(tr('Zonder tv speel je muziekfragmenten af op dit apparaat: kies bij een muziekvraag “Dit apparaat” en bereid het apparaat voor.',
      'Without a TV, music clips play on this device: at a music question, choose “This device” and prepare it.',
      'Sin tele, los fragmentos de música suenan en este dispositivo: en una pregunta de música, elige «Este dispositivo» y prepáralo.'));
  }
  if (hasMedia) {
    items.push(tr('In deze quiz zitten afbeeldingen, geluid of video. Probeer ze één keer zelf uit voordat de groep er is.',
      'This quiz has images, sound or video. Try them yourself once before the group arrives.',
      'Este concurso tiene imágenes, sonido o vídeo. Pruébalos tú una vez antes de que llegue el grupo.'));
  }
  if (musicMode === 'spotify') {
    items.push(tr('Bij Spotify start en regel je het geluid in Spotify zelf.', 'With Spotify you start and control the sound in Spotify itself.', 'Con Spotify, inicias y controlas el sonido en el propio Spotify.'));
  } else if (musicMode !== 'off') {
    items.push(tr('De wachtmuziek begint pas na één tik op de muziekspeler. Browsers starten geluid niet uit zichzelf.',
      'Lobby music starts only after one tap on the music player. Browsers don’t start sound on their own.',
      'La música de espera solo empieza tras un toque en el reproductor. Los navegadores no inician el sonido solos.'));
  }
  return <>
    <p>{tr('Test het geluid nu, niet midden in de quiz.', 'Test the sound now, not mid-quiz.', 'Prueba el sonido ahora, no en mitad del concurso.')}</p>
    <ul className="guide-list">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
  </>;
}

export function TeamsStep({ context }: { context: GuideContext }) {
  const { game } = context;
  const sizes = game.teams.map(team => ({ team, count: game.players.filter(player => player.team === team).length }));
  const counts = sizes.map(size => size.count);
  const uneven = counts.length > 1 && Math.max(...counts) - Math.min(...counts) >= 2;
  return <>
    <p>{tr('Spelers kiezen zelf hun team in de lobby.', 'Players pick their own team in the lobby.', 'Cada participante elige su equipo en la sala.')}</p>
    <ul className="guide-list">{sizes.map(size => <li key={size.team}><strong>{size.team}</strong>: {size.count}</li>)}</ul>
    {uneven && <p className="muted">{tr('De teams zijn ongelijk. Vraag iemand uit het grootste team om te wisselen.',
      'The teams are uneven. Ask someone from the biggest team to switch.', 'Los equipos están desiguales. Pide a alguien del equipo más grande que cambie.')}</p>}
  </>;
}

export function RulesStep({ context }: { context: GuideContext }) {
  const { game } = context;
  const players = game.players.length;
  const ready = game.readyPlayers.length;
  const anonymous = game.anonymousResults ?? game.anonymous;
  return <>
    <p>{tr('Dertig seconden is genoeg. Zeg dit hardop:', 'Thirty seconds is enough. Say this out loud:', 'Con treinta segundos basta. Dilo en voz alta:')}</p>
    <ul className="guide-list">
      <li>{tr('Iedereen speelt op de eigen telefoon.', 'Everyone plays on their own phone.', 'Cada uno juega con su móvil.')}</li>
      <li>{tr('Je kunt wijzigen tot het stemmen sluit. Geen antwoord, geen punten.', 'You can change it until voting closes. No answer, no points.', 'Puedes cambiarlo hasta que termine la votación. Sin respuesta, no hay puntos.')}</li>
      <li>{tr('Bij een gelijke stand scoren alle bovenste antwoorden.', 'With a tie, every top answer scores.', 'Si hay empate, puntúan todas las respuestas empatadas en primer lugar.')}</li>
      <li>{anonymous
        ? tr('Stemmen en antwoorden blijven anoniem.', 'Votes and answers stay anonymous.', 'Los votos y las respuestas son anónimos.')
        : tr('Na elke uitslag zie je wie wat koos.', 'After every result you can see who picked what.', 'Después de cada resultado se ve quién eligió qué.')}</li>
      {game.socialMode && <li>{tr('Dit is een 18+-spel. Alcoholvrij telt net zo goed, niemand hoeft te drinken en wie rijdt, drinkt niet.',
        'This is an 18+ game. Alcohol-free counts just as much, nobody has to drink, and whoever drives doesn’t drink.',
        'Este es un juego para mayores de 18. Sin alcohol vale igual, nadie tiene que beber y quien conduce no bebe.')}</li>}
    </ul>
    <p className="muted">{tr('Tip: laat iedereen eerst even oefenen op de eigen telefoon. Dat kan zonder punten.',
      'Tip: let everyone warm up on their own phone first. It scores no points.', 'Consejo: deja que todos practiquen primero en su móvil. No cuenta para los puntos.')}</p>
    <p>{tr(`Nu hebben ${ready} van ${players} ${plural(players, 'speler', 'spelers')} aangegeven dat ze klaar zitten.`,
      `${ready} of ${players} ${plural(players, 'player has', 'players have')} said they’re ready.`,
      `${ready} de ${players} ${plural(players, 'participante ha dicho que está listo', 'participantes han dicho que están listos')}.`)}</p>
  </>;
}

export function ReadyStep({ context, tv }: { context: GuideContext; tv: TvChoice | null }) {
  const { game, code } = context;
  const { checked, toggle } = useSetupChecklist(code);
  const questions = game.hostOutline?.length ?? 0;
  return <>
    <p>{tr('Loop dit rustig na. Vink af wat klaar is; het blijft in dit tabblad bewaard.',
      'Run through this calmly. Tick what’s done; it’s kept in this tab.', 'Repásalo con calma. Marca lo que esté listo; se guarda en esta pestaña.')}</p>
    <div className="guide-checklist">{setupChecklist.map(([id, nl, en, es]) => <label key={id}>
      <input type="checkbox" checked={checked.has(id)} onChange={event => toggle(id, event.target.checked)} />{tr(nl, en, es)}
    </label>)}</div>
    <ul className="guide-list">
      <li>{tr('Scherm', 'Screen', 'Pantalla')}: {screenSummary(tv)}</li>
      <li>{tr('Spelers aan tafel', 'Players at the table', 'Participantes en la mesa')}: {game.players.length}</li>
      {questions > 0 && <li>{tr('Vragen en spellen', 'Questions and games', 'Preguntas y juegos')}: {questions}</li>}
    </ul>
    <p>{tr('Alles klaar? Druk op de startknop onderaan zodra iedereen er is.', 'All set? Press the start button at the bottom once everyone is here.', '¿Todo listo? Pulsa el botón de inicio de abajo cuando estén todos.')}</p>
  </>;
}
