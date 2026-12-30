import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { MateSprite, playerFills } from './Mates';
import { ArtFrame, BrandImage, CutOut } from './BrandArt';
import { Wordmark } from './Mark';
import { tr } from './language';
import { PromoUtility } from './PromoUtility';
import { answerStyleOptions, revealStyleOptions } from './presentation';
import { JoinCodeForm, NewsForm, RequestForm } from './promoForms';
import { checklist, faqs, games, joinPath, limits, loginPath, occasions, questionTypes, scoring, steps, videos } from './promoContent';
import type { VideoId } from './promoContent';
import { useActionBarHidden, usePageHead } from './promoHooks';
import { JoinScreen, LoneFaceLoop, LobbyScreen, MiniGameArt, StageMock, VoteScreen } from './promoStage';
import './promotion.css';

const pageTitle = () => tr('Roundmates — Wie kent jullie écht? Quiz op tv en telefoon', 'Roundmates — How well do you really know each other? A TV and phone quiz', "Roundmates — ¿Cuánto os conocéis de verdad? Un concurso en la tele y el móvil");
const pageDescription = () => tr(
  'Een quiz over jullie eigen groep. Eén tv, ieders telefoon: geen app of account nodig. Quizmasters zijn handmatig goedgekeurd. 2 tot 50 spelers.',
  'A quiz about your own group. One TV, everyone’s phone: no app or account needed. Quizmasters are approved by hand. 2 to 50 players.', "Un concurso sobre vuestro grupo. Una tele y el móvil de cada persona: no hace falta app ni cuenta. Los anfitriones reciben aprobación manual. De 2 a 50 participantes.");

function VideoCard({ id, layout }: { id: VideoId; layout: 'phone' | 'wide' }) {
  const video = videos[id];
  const player = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const mp4 = `/promo/${id}.mp4`;

  function togglePlayback() {
    const element = player.current;
    if (!element) return;
    if (playing) {
      element.pause();
      return;
    }
    if (failed) element.load();
    setFailed(false);
    void element.play().catch(() => setFailed(true));
  }

  return (
    <article className={`promo-video promo-video-${layout}`}>
      <video ref={player} controls playsInline preload="none" poster={`/promo/${id}.jpg`} style={{ aspectRatio: video.ratio }} aria-label={video.label} aria-describedby={`demo-${id}-text`}
        onPlaying={() => { setPlaying(true); setFailed(false); }} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); setFailed(true); }}>
        <source src={mp4} type="video/mp4" />
        <source src={`/promo/${id}.webm`} type="video/webm" onError={() => setFailed(true)} />
      </video>
      <div className="promo-video-text">
        <h3>{video.title}</h3>
        <p id={`demo-${id}-text`}>{video.text}</p>
        <div className="promo-video-actions">
          <button type="button" className="promo-button promo-button-small" onClick={togglePlayback}>
            {playing ? tr('Pauzeer video', 'Pause video', "Pausar vídeo") : tr('Speel video af', 'Play video', "Reproducir vídeo")}
          </button>
          <a href={mp4} target="_blank" rel="noopener">{tr('Open MP4 apart', 'Open MP4 separately', "Abrir MP4 por separado")}</a>
        </div>
        {failed && <p role="alert">{tr('Afspelen op deze pagina is niet gelukt. Open de MP4 in een apart tabblad.', 'Playback on this page failed. Open the MP4 in a separate tab.', "No se ha podido reproducir el vídeo en esta página. Abre el MP4 en otra pestaña.")}</p>}
      </div>
    </article>
  );
}

function GuideShareButton({ anchor, label, message }: { anchor: string; label: string; message: string }) {
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);

  async function share() {
    setStatus('');
    setFailed(false);
    const url = new URL(`/#${anchor}`, location.origin).href;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Roundmates', text: message, url });
        setStatus(tr('De deelactie is afgerond.', 'Sharing is complete.', "Se ha completado la acción de compartir."));
      } else {
        await navigator.clipboard.writeText(url);
        setStatus(tr('Link gekopieerd. Plak hem in jullie groepschat.', 'Link copied. Paste it into your group chat.', "Enlace copiado. Pégalo en el chat del grupo."));
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setFailed(true);
      setStatus(tr('Delen is niet gelukt. Kopieer het adres uit je browser.', 'Sharing failed. Copy the address from your browser.', "No se ha podido compartir. Copia la dirección del navegador."));
    }
  }

  return <>
    <button type="button" className="promo-button promo-primary" onClick={() => void share()}>{label}</button>
    {status && <p className={failed ? 'promo-share-error' : 'promo-share-status'} role={failed ? 'alert' : 'status'}>{status}</p>}
  </>;
}

const tile = (fill: string) => ({ '--tile': fill }) as CSSProperties;

export function Promotion() {
  usePageHead(pageTitle(), pageDescription());
  const barHidden = useActionBarHidden();

  return <div className="promo">
    <MateSprite />
    <a className="promo-skip" href="#inhoud">{tr('Naar de inhoud', 'Skip to content', "Saltar al contenido")}</a>
    <header className="promo-header">
      <div className="promo-wrap promo-header-inner">
        <a className="promo-logo" href="/" aria-label="Roundmates"><Wordmark /></a>
        <nav aria-label={tr('Hoofdnavigatie', 'Main navigation', "Navegación principal")}>
          <a className="promo-nav-detail" href="#zo-werkt-het">{tr('Zo werkt het', 'How it works', "Cómo funciona")}</a>
          <a className="promo-nav-detail" href="#wat-zit-erin">{tr('Wat zit erin', 'What’s inside', "Qué incluye")}</a>
          <a className="promo-nav-detail" href="#spelregels">{tr('Spelregels', 'Rules', "Reglas")}</a>
          <a className="promo-nav-detail" href="#vragen">{tr('Vragen', 'Questions', "Preguntas")}</a>
          <a className="promo-switch" href="/borrel/">{tr('Borrelspel (18+)', 'Social edition (18+)', "Edición social (18+)")}</a>
          <a className="promo-login" href={loginPath}>{tr('Inloggen', 'Sign in', "Iniciar sesión")}</a>
          <a className="promo-button promo-primary promo-button-small promo-nav-cta" href="#organiseer">{tr('Organiseer een avond', 'Host a night', "Organiza una velada")}</a>
        </nav>
      </div>
    </header>
    <PromoUtility />

    <main id="inhoud">
      <section className="promo-hero promo-hero-peek" id="hero" aria-labelledby="hero-title">
        <div className="promo-wrap promo-hero-grid">
          <div className="promo-hero-copy">
            <h1 id="hero-title">{tr('Wie kent jullie écht?', 'How well do you really know each other?', "¿Cuánto os conocéis de verdad?")}</h1>
            <p className="promo-lead">{tr('De quiz op tv en telefoon waarin de groep beslist.', 'The TV and phone quiz where the group decides.', "El concurso en la tele y el móvil en el que el grupo decide.")}</p>
            <p className="promo-sub" id="meerderheidsregel">{tr('Vragen over jullie eigen groep. Iedereen kiest op de eigen telefoon; de keuze met de meeste stemmen scoort.',
              'Questions about your own group. Everyone chooses on their own phone; the choice with the most votes scores.', "Preguntas sobre vuestro grupo. Cada persona elige en su móvil; puntúa la opción con más votos.")}</p>
            <p className="promo-example-question">
              <strong>{tr('Voorbeeld:', 'Example:', "Ejemplo:")}</strong>{' '}
              {tr('“Wie zou altijd te laat komen voor het etentje?”', '“Who would always be late for dinner?”', "«¿Quién llegaría siempre tarde a la cena?»")}
            </p>
            <div className="promo-actions" id="hero-acties">
              <a className="promo-button promo-primary promo-button-large" href="#organiseer">{tr('Organiseer een avond', 'Host a night', "Organiza una velada")}</a>
              <a className="promo-button promo-button-large" href="/?demo=1">{tr('Probeer een ronde', 'Try a round', "Prueba una ronda")}</a>
            </div>
            <p className="promo-beta-note" id="beta-status">{tr('Bèta: aanvragen worden handmatig beoordeeld.', 'Beta: requests are reviewed by hand.', "Beta: las solicitudes se revisan manualmente.")}{' '}
              <a href="#beta">{tr('Wat werkt nu?', 'What works today?', "¿Qué funciona hoy?")}</a></p>
            <JoinCodeForm id="code-hero" label={tr('Heb je al een kamercode?', 'Already have a room code?', "¿Ya tienes un código de sala?")} />
            <ul className="promo-trust">
              <li>{tr('Geen app of account nodig om mee te spelen', 'No app or account needed to play', "No hace falta app ni cuenta para jugar")}</li>
              <li>{tr('2–50 spelers', '2–50 players', "2–50 participantes")}</li>
              <li>{tr('Demo met fictieve spelers', 'Demo with fictional players', "Demo con participantes ficticios")}</li>
            </ul>
          </div>
          <StageMock />
        </div>
        <div className="promo-peek">
          <div className="promo-wrap">
            <CutOut id="cast-peek" priority decorative className="art-edge" sizes="(min-width: 40rem) 38rem, calc(100vw - 2.5rem)" />
          </div>
        </div>
      </section>

      <section className="promo-section" id="zo-werkt-het" aria-labelledby="stappen">
        <div className="promo-wrap">
          <h2 id="stappen">{tr('Zo ziet jullie avond eruit.', 'This is what your night looks like.', "Así será vuestra velada.")}</h2>
          <p className="promo-section-lead">{tr('Drie handelingen en iedereen zit. Alle schermen hieronder zijn voorbeelden met fictieve spelers.',
            'Three moves and everyone is seated. All screens below are examples with fictional players.', "Tres pasos y todo el mundo está listo. Todas las pantallas de abajo son ejemplos con participantes ficticios.")}</p>
          <ol className="promo-steps">
            {steps.map((step, index) => <li key={step.screen}>
              <div className="promo-step-art">{step.screen === 'lobby' ? <LobbyScreen /> : step.screen === 'join' ? <JoinScreen /> : <VoteScreen />}</div>
              <span className="promo-step-number" aria-hidden="true">{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>)}
          </ol>
          <VideoCard id="join-and-vote" layout="phone" />
        </div>
      </section>

      <section className="promo-section" id="gelegenheden" aria-labelledby="gelegenheden-title">
        <div className="promo-wrap">
          <h2 id="gelegenheden-title">{tr('Voor elke reden om samen te komen.', 'For every reason to get together.', "Para cualquier motivo de reunión.")}</h2>
          <p className="promo-section-lead">{tr('Jullie schrijven de vragen zelf, dus de avond is altijd over jullie. Een paar ideeën om mee te beginnen:',
            'You write the questions yourselves, so the night is always about you. A few ideas to start with:', "Vosotros escribís las preguntas, así que la velada siempre trata sobre vuestro grupo. Algunas ideas para empezar:")}</p>
          <ul className="promo-occasions promo-scenes">
            {occasions.map(item => <li key={item.title}>
              <BrandImage id={item.scene} decorative sizes="(min-width: 64rem) 17rem, (min-width: 40rem) 45vw, calc(100vw - 2.5rem)" />
              <div className="promo-scene-body">
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            </li>)}
          </ul>
        </div>
      </section>

      <section className="promo-section promo-tint" id="beta" aria-labelledby="beta-title">
        <div className="promo-wrap promo-beta">
          <h2 id="beta-title">{tr('Bèta: wat werkt nu en hoe vraag je toegang?', 'Beta: what works today and how to request access?', "Beta: qué funciona hoy y cómo pedir acceso")}</h2>
          <p className="promo-section-lead">{tr('Meespelen kan zonder account. Een avond organiseren kan alleen met een quizmasteraccount, en aanvragen worden handmatig beoordeeld.',
            'Playing needs no account. Hosting a night needs a quizmaster account, and requests are reviewed by hand.', "Jugar no requiere cuenta. Organizar una velada requiere una cuenta de anfitrión, y las solicitudes se revisan manualmente.")}</p>
          <div className="promo-two-col">
            <div>
              <h3>{tr('Wat werkt nu', 'What works today', "Qué funciona hoy")}</h3>
              <ul className="promo-list">
                <li>{tr('Quizzen op tv en telefoon voor 2 tot 50 spelers, met eigen of voorbeeldvragen.', 'Quizzes on TV and phones for 2 to 50 players, with your own or example questions.', "Concursos en la tele y el móvil para 2 a 50 participantes, con preguntas propias o de ejemplo.")}</li>
                <li>{tr('Tot nu toe getest met geautomatiseerde tests en gesimuleerde spelers, nog niet op een echt evenement: doe vooraf een proefronde.', 'So far tested with automated tests and simulated players, not yet at a real event: run a rehearsal first.', "Hasta ahora se ha probado con tests automatizados y participantes simulados, aún no en un evento real: haced antes una prueba.")}</li>
                <li>{tr('Casten naar de tv is in voorbereiding; een tv-browser of schermspiegeling werkt wel.', 'Casting to the TV is in preparation; a TV browser or screen mirroring does work.', "La transmisión a la tele está en preparación; funciona con el navegador de la tele o duplicando la pantalla.")}</li>
              </ul>
            </div>
            <div>
              <h3>{tr('Zo vraag je toegang aan', 'How to request access', "Cómo pedir acceso")}</h3>
              <ol className="promo-list">
                <li>{tr('Vul het aanvraagformulier hieronder in.', 'Fill in the request form below.', "Rellena el formulario de solicitud de abajo.")}</li>
                <li>{tr('Bevestig je e-mailadres via de mail die je ontvangt.', 'Confirm your email address using the email you receive.', "Confirma tu correo con el mensaje que recibirás.")}</li>
                <li>{tr('Een beheerder beoordeelt je aanvraag handmatig; daarna kun je inloggen.', 'An administrator reviews your request by hand; after that you can sign in.', "Un administrador revisa tu solicitud manualmente; después podrás iniciar sesión.")}</li>
              </ol>
              <p className="promo-small" id="contact">{tr('Contact: vragen of een uitnodigingscode? Zet je vraag in het bericht van het aanvraagformulier, of log in als je al toegang hebt.',
                'Contact: questions or an invitation code? Put your question in the message field of the request form, or sign in if you already have access.', "Contacto: ¿tienes preguntas o un código de invitación? Escribe tu pregunta en el mensaje del formulario de solicitud o inicia sesión si ya tienes acceso.")}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="promo-section promo-final" id="organiseer" aria-labelledby="organiseer-title">
        <div className="promo-wrap promo-final-grid">
          <div className="promo-final-copy">
            <h2 id="organiseer-title">{tr('Schuif aan.', 'Take a seat.', "Únete.")}</h2>
            <p className="promo-lead">{tr('Vraag een avond aan, of vul de kamercode in als jullie al spelen.', 'Request a night, or enter the room code if your game is already on.', "Solicita organizar una velada o introduce el código de sala si ya estáis jugando.")}</p>
            <JoinCodeForm id="code-slot" label={tr('Heb je al een kamercode?', 'Already have a room code?', "¿Ya tienes un código de sala?")} />
            <ul className="promo-trust">
              <li>{tr('Elke quizmaster is handmatig goedgekeurd', 'Every quizmaster is approved by hand', "Cada anfitrión recibe aprobación manual")}</li>
              <li>{tr('Geen app of account nodig', 'No app or account needed', "No hace falta app ni cuenta")}</li>
              <li>{tr('2–50 spelers', '2–50 players', "2–50 participantes")}</li>
            </ul>
            <ArtFrame id="scene-empty-chair" decorative sizes="(min-width: 64rem) 30rem, calc(100vw - 2.5rem)" className="promo-final-art" />
          </div>
          <RequestForm />
        </div>
      </section>

      <section className="promo-section promo-more" id="meer" aria-labelledby="meer-title">
        <div className="promo-wrap">
          <h2 id="meer-title">{tr('Meer over Roundmates', 'More about Roundmates', "Más sobre Roundmates")}</h2>
          <p className="promo-section-lead">{tr('Details, spelregels, vragen en gidsen.', 'Details, rules, questions and guides.', "Detalles, reglas, preguntas y guías.")}</p>
        </div>
      </section>

      <section className="promo-section promo-band" id="jij-tegen-de-groep" aria-labelledby="groep-title">
        <div className="promo-wrap">
          <div className="promo-band-grid">
            <div className="promo-band-copy">
              <p className="promo-badge">{tr('Na de uitslag', 'After the reveal', "Después de revelar el resultado")}</p>
              <h2 id="groep-title">{tr('Jij tegen de groep.', 'You against the group.', "Tú frente al grupo.")}</h2>
              <p className="promo-lead">{tr('Wie koos als enige iets anders?', 'Who was the only one to choose differently?', "¿Quién fue la única persona que eligió algo diferente?")}</p>
              <p>{tr('Bij open stemmen zie je na de uitslag wie welk antwoord koos. Koos iemand als enige een antwoord, dan kan die speler als buitenbeentje worden uitgelicht.',
                'With open voting, you can see who chose each answer after the reveal. Someone who chose an answer alone may be highlighted as the lone pick.', "Con la votación pública, después de revelar el resultado podéis ver quién eligió cada respuesta. Si alguien fue la única persona que eligió una respuesta, puede destacarse su elección.")}</p>
              <p>{tr('Dit gebeurt maximaal twee keer per speler per avond en niet bij anoniem stemmen. De animatie hiernaast is een illustratie, geen opname van de app.',
                'This happens at most twice per player per evening and never with anonymous voting. The animation alongside is an illustration, not a recording of the app.', "Esto ocurre como máximo dos veces por participante y velada, y nunca con la votación anónima. La animación de al lado es una ilustración, no una grabación de la app.")}</p>
              <ArtFrame id="scene-lone-pick" decorative sizes="(min-width: 64rem) 28rem, calc(100vw - 2.5rem)" className="promo-band-art"
                caption={tr('Eén speler kiest anders. Na de uitslag zie je wie.', 'One player picks differently. After the reveal you see who.', 'Una persona elige distinto. Tras el resultado, ves quién.')} />
            </div>
            <LoneFaceLoop />
          </div>
          <VideoCard id="reveal-and-recap" layout="wide" />
        </div>
      </section>

      <section className="promo-section promo-tint" id="wat-zit-erin" aria-labelledby="erin-title">
        <div className="promo-wrap">
          <h2 id="erin-title">{tr('Wat zit erin?', 'What’s inside?', "¿Qué incluye?")}</h2>
          <p className="promo-section-lead">{tr('Vijf soorten vragen, twaalf minigames en een eigen uiterlijk per quiz.', 'Five kinds of questions, twelve mini-games and a look of their own for each quiz.', "Cinco tipos de preguntas, doce minijuegos y un aspecto propio para cada concurso.")}</p>

          <h3 className="promo-group-title">{tr('Vijf soorten vragen', 'Five kinds of questions', "Cinco tipos de preguntas")}</h3>
          <ul className="promo-question-types">
            {questionTypes.map(type => <li key={type.label}>
              <span className="promo-pill">{type.label}</span>
              <p className="promo-example">{type.example}</p>
              <p>{type.text}</p>
            </li>)}
          </ul>

          <h3 className="promo-group-title" id="minigames">{tr('Twaalf minigames tussen de vragen', 'Twelve mini-games between questions', "Doce minijuegos entre preguntas")}</h3>
          <p className="promo-section-lead">{tr('De quizmaster kiest of en waar ze in de quiz komen. Elke speler speelt op de eigen telefoon, één keer per spel, met een harde grens van vijf minuten. Tot de onthulling zien tv en quizmaster alleen hoeveel spelers klaar zijn.',
            'The quizmaster chooses whether and where they appear in the quiz. Each player plays on their own phone, once per game, with a hard limit of five minutes. Until the reveal, the TV and quizmaster only see how many players are done.', "El anfitrión elige si se incluyen y en qué momento. Cada participante juega en su móvil, una vez por juego, con un límite máximo de cinco minutos. Hasta que se revele el resultado, la tele y el anfitrión solo ven cuántos participantes han terminado.")}</p>
          <ul className="promo-game-list">
            {games.map(([id, label, seconds, text], index) => <li key={id} style={tile(playerFills[index % playerFills.length])}>
              <div className="promo-game-art"><MiniGameArt id={id} /></div>
              <div className="promo-game-text">
                <strong>{label}</strong>
                <span>{seconds} {tr('seconden', 'seconds', "segundos")}</span>
                <p>{text}</p>
              </div>
            </li>)}
          </ul>
          <VideoCard id="minigames" layout="phone" />

          <h3 className="promo-group-title">{tr('Hoe antwoorden en uitslag eruitzien', 'How answers and results look', "Cómo se muestran las respuestas y los resultados")}</h3>
          <p className="promo-section-lead">{tr('De stijl stel je in voor de hele quiz en kun je per vraag overschrijven. De editor toont een voorbeeld. Een onthulling duurt ongeveer drie seconden en kan worden overgeslagen; bij de systeeminstelling voor minder beweging wordt hij overgeslagen. Volgordevragen en minigames gebruiken altijd de standaardweergave.',
            'You set the style for the whole quiz and can override it per question. The editor shows a preview. A reveal takes about three seconds and can be skipped; with the system setting for reduced motion it is skipped automatically. Ranking questions and mini-games always use the standard look.', "El estilo se configura para todo el concurso y puede cambiarse para cada pregunta. El editor muestra una vista previa. La animación del resultado dura unos tres segundos y puede omitirse; se omite automáticamente si el sistema está configurado para reducir el movimiento. Las preguntas de ordenar y los minijuegos siempre usan la vista estándar.")}</p>
          <div className="promo-style-groups">
            <div>
              <h4>{tr('Antwoordweergave', 'Answer display', "Vista de respuestas")}</h4>
              <ul className="promo-style-list">{answerStyleOptions.map(option => <li key={option.id}><strong>{option.label}</strong><span>{option.hint}</span></li>)}</ul>
            </div>
            <div>
              <h4>{tr('Onthulling', 'Reveal', "Revelación del resultado")}</h4>
              <ul className="promo-style-list">{revealStyleOptions.map(option => <li key={option.id}><strong>{option.label}</strong><span>{option.hint}</span></li>)}</ul>
            </div>
          </div>
          <p className="promo-note">{tr('Thema’s: Feest, Nacht en Klassiek. Casten naar de tv: in voorbereiding.', 'Themes: Party, Night and Classic. Casting to the TV: in preparation.', "Temas: Fiesta, Noche y Clásico. La transmisión a la tele está en preparación.")}</p>
          <VideoCard id="reveal-styles" layout="wide" />

          <h3 className="promo-group-title" id="quizmaster">{tr('Voor de quizmaster', 'For the quizmaster', "Para el anfitrión")}</h3>
          <div className="promo-two-col">
            <ul className="promo-list">
              <li>{tr('Sjablonen en eigen quizzen met maximaal 12 rondes en 60 vragen.', 'Templates and your own quizzes with up to 12 rounds and 60 questions.', "Plantillas y concursos propios con hasta 12 rondas y 60 preguntas.")}</li>
              <li>{tr('Foto’s en andere media per vraag, teams van 2 tot 6, een joker per speler, anoniem stemmen en optioneel zelf meestemmen.', 'Photos and other media per question, teams of 2 to 6, one joker per player, anonymous voting and optionally voting yourself.', "Fotos y otros medios por pregunta, de 2 a 6 equipos, un comodín por participante, votación anónima y la opción de que el anfitrión también vote.")}</li>
              <li>{tr('Eerdere uitslagen tijdens het spel en de spelgeschiedenis daarna.', 'Earlier results during play and the session history afterwards.', "Resultados anteriores durante la partida e historial de sesiones después.")}</li>
              <li>{tr('Een quiz delen met een andere quizmaster om samen te bewerken.', 'Share a quiz with another quizmaster to edit together.', "Comparte un concurso con otro anfitrión para editarlo juntos.")}</li>
              <li>{tr('Een eigen Backstage-checklist en draaiboek met komende vragen. Alleen de quizmaster ziet die vragen.', 'A private Backstage checklist and run sheet of upcoming questions. Only the quizmaster sees those questions.', "Una lista de comprobación privada de Backstage y un guion con las próximas preguntas. Solo el anfitrión puede ver esas preguntas.")}</li>
              <li>{tr('Nieuwe deelnemers tijdelijk blokkeren, zien wie zich klaar meldt en een gespreksstarter op telefoons en tv zetten. Zonder extra punten of timer.', 'Temporarily block new participants, see who marks themselves ready and put a conversation starter on phones and TV. No extra points or timer.', "Bloquea temporalmente la entrada de nuevos participantes, comprueba quién se ha marcado como listo y muestra un tema de conversación en los móviles y la tele. Sin puntos adicionales ni temporizador.")}</li>
            </ul>
            <ul className="promo-list">
              <li>{tr('Quizmasters zijn handmatig goedgekeurd door een beheerder, via een uitnodiging of een aanvraag.', 'Quizmasters are approved by hand by an administrator, through an invitation or a request.', "Un administrador aprueba manualmente a los anfitriones, mediante una invitación o una solicitud.")}</li>
              <li>{tr('De beheerder ziet een overzicht met alleen aantallen: geen quizinhoud en geen spelersnamen.', 'The administrator sees an overview with counts only: no quiz content and no player names.', "El administrador ve un resumen con cantidades únicamente: ni el contenido de los concursos ni los nombres de los participantes.")}</li>
              <li>{tr('De huisstijl aanpassen: kleuren, lettertype, afronding en dichtheid, met voorbeeld en contrastcontrole.', 'Adjust the look: colours, font, corner radius and density, with a preview and contrast checks.', "Personaliza el aspecto: colores, tipografía, redondeo de esquinas y densidad, con vista previa y comprobación de contraste.")}</li>
            </ul>
          </div>
          <div className="promo-video-pair">
            <VideoCard id="editor" layout="wide" />
            <VideoCard id="admin" layout="wide" />
          </div>
        </div>
      </section>

      <section className="promo-section" id="spelregels" aria-labelledby="regels-title">
        <div className="promo-wrap">
          <h2 id="regels-title">{tr('Spelregels.', 'Rules.', "Reglas.")}</h2>
          <p className="promo-section-lead">{tr('Zo scoren de vijf vraagtypes. Een ronde kan de punten met 1 tot 5 vermenigvuldigen. Een joker verdubbelt de opbrengst van één vraag en is ook bij een fout antwoord verbruikt. Teams (2 tot 6) tellen de punten van hun leden op.',
            'This is how the five question types score. A round can multiply points by 1 to 5. A joker doubles the earnings of one question and is consumed even when the answer is wrong. Teams (2 to 6) add up their members’ points.', "Así puntúan los cinco tipos de preguntas. Una ronda puede multiplicar los puntos por un factor de 1 a 5. Un comodín duplica los puntos de una pregunta y se consume aunque la respuesta sea incorrecta. Los equipos, de 2 a 6, suman los puntos de sus miembros.")}</p>
          <dl className="promo-rules">
            {scoring.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="promo-section promo-tint" id="vragen" aria-labelledby="vragen-title">
        <div className="promo-wrap promo-faq-grid">
          <div className="promo-faq-intro">
            <h2 id="vragen-title">{tr('Vragen die je nog hebt.', 'Questions you may still have.', "Preguntas que quizá te hagas.")}</h2>
            <p>{tr('Eerlijke antwoorden, ook over wat nog niet bewezen is.', 'Honest answers, also about what is not proven yet.', "Respuestas claras, también sobre lo que aún no se ha comprobado.")}</p>
          </div>
          <div className="promo-faq">
            {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </div>
      </section>

      <section className="promo-section" id="grenzen" aria-labelledby="grenzen-title">
        <div className="promo-wrap">
          <h2 id="grenzen-title">{tr('Goed om te weten.', 'Good to know.', "Conviene saberlo.")}</h2>
          <p className="promo-section-lead">{tr('Wat Roundmates niet doet, en wat nog niet bewezen is.', 'What Roundmates does not do, and what is not proven yet.', "Lo que Roundmates no hace y lo que aún no se ha comprobado.")}</p>
          <ul className="promo-limits">{limits.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ul>
        </div>
      </section>

      <section className="promo-section promo-tint" id="deelnemers" aria-labelledby="guide-title">
        <div className="promo-wrap promo-guide">
          <div>
            <h2 id="guide-title">{tr('Deelnemersgids.', 'Player guide.', "Guía para participantes.")}</h2>
            <p className="promo-section-lead">{tr('Deel deze pagina vooraf in de groepschat, zodat iedereen weet wat er nodig is.', 'Share this page in the group chat beforehand so everyone knows what is needed.', "Comparte esta página en el chat del grupo antes de jugar para que todo el mundo sepa qué necesita.")}</p>
            <p>{tr('In de lobby kun je eerst een proefrondje doen zonder punten. Meld je daarna gerust klaar; dat is optioneel en de quizmaster bepaalt wanneer de avond begint. Je klaar-melding is geen verbindingstest.',
              'In the lobby you can try a practice round with no points. Then mark yourself ready if you like; it is optional and the host decides when the night starts. Your ready signal is not a connection test.', "En la sala de espera puedes probar una ronda de práctica sin puntos. Después, puedes marcarte como listo si quieres; es opcional y el anfitrión decide cuándo empieza la velada. Marcarte como listo no comprueba tu conexión.")}</p>
            <ol className="promo-guide-steps">
              <li><strong>{tr('Aanschuiven', 'Take a seat', "Únete")}</strong><span>{tr('Scan de QR-code van de tv of open de link van de quizmaster. Zonder camera? Ga naar Meedoen en vul de kamercode in. Kies een bijnaam en gezicht; een account of app is niet nodig.', 'Scan the TV’s QR code or open the host’s link. No camera? Choose Join and enter the room code. Pick a nickname and avatar; no account or app is needed.', "Escanea el código QR de la tele o abre el enlace del anfitrión. ¿No tienes cámara? Pulsa Entrar e introduce el código de sala. Elige un apodo y un avatar; no necesitas cuenta ni app.")}</span></li>
              <li><strong>{tr('Klaar voor de start', 'Before the start', "Antes de empezar")}</strong><span>{tr('Probeer desgewenst het lokale proefrondje. Je mag je klaar melden, maar dat is optioneel. Houd de quiz open; je eerste geaccepteerde stem per vraag telt.', 'Try the local practice round if you like. You can mark yourself ready, but it is optional. Keep the quiz open; your first accepted vote per question counts.', "Prueba la ronda de práctica local si quieres. Puedes marcarte como listo, pero es opcional. Mantén el concurso abierto; cuenta tu primer voto aceptado en cada pregunta.")}</span></li>
              <li><strong>{tr('Stem en kijk mee', 'Vote and follow along', "Vota y sigue la partida")}</strong><span>{tr('Kies op je eigen telefoon voordat de tijd om is. Bij open antwoorden stuurt iedereen eerst een idee in; de quizmaster beoordeelt die voordat de groep stemt. Stemmen zijn na de uitslag zichtbaar of anoniem, afhankelijk van de quiz.', 'Choose on your own phone before time runs out. With open answers, everyone submits an idea first; the host reviews them before the group votes. Votes are shown after the reveal or kept anonymous, depending on the quiz.', "Elige en tu móvil antes de que se acabe el tiempo. En las preguntas de respuesta abierta, cada persona envía primero una idea; el anfitrión las revisa antes de la votación. Los votos se muestran después del resultado o permanecen anónimos, según el concurso.")}</span></li>
              <li><strong>{tr('Even geen verbinding?', 'Lost connection?', "¿Has perdido la conexión?")}</strong><span>{tr('Open dezelfde kamer opnieuw in dezelfde browser. Je naam en plek keren terug. Een ander toestel of privévenster heeft je spelerstoegang niet; vraag de quizmaster om hulp.', 'Reopen the same room in the same browser. Your name and seat return. Another device or private window does not have your player access; ask the host for help.', "Vuelve a abrir la misma sala en el mismo navegador. Recuperarás tu nombre y tu sitio. Otro dispositivo o una ventana privada no tienen tu acceso de participante; pide ayuda al anfitrión.")}</span></li>
            </ol>
            <GuideShareButton anchor="deelnemers" label={tr('Deel de deelnemersgids', 'Share the player guide', "Comparte la guía para participantes")}
              message={tr('Zo schuif je aan bij Roundmates en zo werkt stemmen.', 'How to join Roundmates and how voting works.', "Cómo entrar en Roundmates y cómo funciona la votación.")} />
          </div>
          <div className="promo-checklist">
            <h3>{tr('Dit neem je mee', 'What to bring', "Qué necesitas")}</h3>
            <ul>{checklist.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
        </div>
      </section>

      <section className="promo-section promo-section-cast" id="quizmastergids" aria-labelledby="host-guide-title">
        <div className="promo-wrap promo-guide">
          <div>
            <h2 id="host-guide-title">{tr('Quizmastergids.', 'Host guide.', "Guía para anfitriones.")}</h2>
            <p className="promo-section-lead">{tr('Een korte voorbereiding en een rustig plan voor als er iets misgaat.', 'A short setup and a calm plan for when something goes wrong.', "Una breve preparación y un plan tranquilo por si algo sale mal.")}</p>
            <ol className="promo-guide-steps">
              <li><strong>{tr('Maak een speelklare quiz', 'Prepare the quiz', "Prepara el concurso")}</strong><span>{tr('Meld je aan, kies een voorbeeld of maak een kopie, controleer antwoorden en puntentelling en publiceer. Start een oefensessie met een quizkopie als je alles zelf wilt doorlopen.', 'Sign in, choose an example or make a copy, check answers and scoring, then publish. Start a practice session from a copy if you want to rehearse the whole flow.', "Inicia sesión, elige un ejemplo o haz una copia, comprueba las respuestas y la puntuación, y publica. Inicia una sesión de práctica con una copia si quieres ensayar todo el recorrido.")}</span></li>
              <li><strong>{tr('Test de plek en schermen', 'Check the room and screens', "Comprueba el lugar y las pantallas")}</strong><span>{tr('Controleer wifi, QR-code vanaf de achterste stoel en media op het apparaat dat ze afspeelt. Open het tv-scherm apart en houd de privé-tv-link voor het vertrouwde scherm; deel met spelers alleen de QR-code of kamercode. Chromecast is nog niet op echte hardware getest.', 'Check Wi-Fi, the QR code from the back of the room, and media on the device that will play it. Open the TV view separately and keep its private link on the trusted screen; share only the player QR or room code. Chromecast has not been tested on physical hardware.', "Comprueba la wifi, la lectura del código QR desde el fondo y los medios en el dispositivo que los reproducirá. Abre la vista de televisión por separado y mantén su enlace privado en la pantalla de confianza; comparte con los participantes solo el QR o el código de sala. Chromecast aún no se ha probado en dispositivos reales.")}</span></li>
              <li><strong>{tr('Verzamel en begeleid', 'Gather and guide', "Reúne al grupo y guía la partida")}</strong><span>{tr('Wacht op minstens twee spelers. Klaar-meldingen zijn vrijwillig en geen bewijs van verbinding. Leg uit of stemmen na de uitslag zichtbaar zijn. Pauzeer voor overleg; gebruik desgewenst een gespreksstarter. De checklist en komende-vragenlijst staan in Meer opties.', 'Wait for at least two players. Ready signals are optional and do not prove connectivity. Explain whether votes are visible after the reveal. Pause for a discussion; add a conversation starter if you like. The checklist and question run sheet are under More options.', "Espera a que haya al menos dos participantes. Marcarse como listo es opcional y no demuestra que haya conexión. Explica si los votos serán visibles después del resultado. Haz una pausa para hablar y añade un tema de conversación si quieres. La lista de comprobación y el guion de preguntas están en Más opciones.")}</span></li>
              <li><strong>{tr('Herstel of rond af', 'Recover or wrap up', "Recupera la sesión o termina")}</strong><span>{tr('Na een host-verbinding weggevallen: open dezelfde sessie opnieuw in dezelfde browser. Wissel je van apparaat, open de sessie vanuit je quizgeschiedenis; host- en tv-toegang moeten opnieuw worden gekoppeld. Rond af met het podium. Download eventueel templates of exporteer scores die je wilt bewaren; sessies worden automatisch opgeruimd volgens het bewaarbeleid.', 'If the host disconnects, reopen the same session in the same browser. On another device, reopen it from quiz history; host and TV access need pairing again. Finish with the podium. Download templates or export scores you need to keep; sessions are automatically cleaned up under the retention policy.', "Si el anfitrión pierde la conexión, vuelve a abrir la misma sesión en el mismo navegador. En otro dispositivo, ábrela desde el historial de concursos; tendrás que volver a vincular los accesos del anfitrión y de la tele. Termina con el podio. Descarga plantillas o exporta las puntuaciones que quieras conservar; las sesiones se eliminan automáticamente según la política de conservación.")}</span></li>
            </ol>
            <a className="promo-button promo-primary" href={`${loginPath}&request=1`}>{tr('Naar de quizmasteraanmelding', 'Go to host sign-in', "Ir al inicio de sesión del anfitrión")}</a>
            <GuideShareButton anchor="quizmastergids" label={tr('Deel de quizmastergids', 'Share the host guide', "Comparte la guía para anfitriones")}
              message={tr('Voorbereiden en een Roundmates-quizavond begeleiden.', 'How to prepare and host a Roundmates quiz night.', "Cómo preparar y organizar una velada de concursos con Roundmates.")} />
          </div>
          <div className="promo-guide-side">
            <ArtFrame id="scene-host-night" decorative sizes="(min-width: 48rem) 28rem, calc(100vw - 2.5rem)" />
            <aside className="promo-checklist">
              <h3>{tr('De laatste controle', 'Final checks', "Últimas comprobaciones")}</h3>
              <ul>
                <li>{tr('Twee telefoons doen mee en keren terug in dezelfde browser.', 'Two phones can join and return in the same browser.', "Dos móviles pueden unirse y volver a entrar en el mismo navegador.")}</li>
                <li>{tr('Tv-tekst en QR-code zijn vanaf de verste plek leesbaar.', 'TV text and QR code are readable from the farthest seat.', "El texto de la tele y el código QR se leen desde el asiento más alejado.")}</li>
                <li>{tr('Video en audio starten op het juiste apparaat.', 'Video and audio start on the intended device.', "El vídeo y el audio se reproducen en el dispositivo correcto.")}</li>
                <li>{tr('Stemprivacy, jokers, teams en eventuele extra’s zijn uitgelegd.', 'Vote privacy, jokers, teams and optional extras are explained.', "Se han explicado la privacidad de los votos, los comodines, los equipos y las opciones adicionales.")}</li>
                <li>{tr('Een oefensessie is apart van de echte quiz.', 'The practice session is separate from the real quiz.', "La sesión de práctica está separada del concurso real.")}</li>
              </ul>
              <p className="promo-small">{tr('Alleen met echte telefoons, het eigen netwerk en de eigen tv kun je de locatie volledig testen.', 'Only real phones, the actual network and the actual TV can fully test the venue.', "Solo puedes comprobar por completo el lugar con móviles reales, vuestra red y vuestra tele.")}</p>
            </aside>
          </div>
        </div>
        <div className="promo-wrap promo-cast">
          <CutOut id="cast-lineup" decorative className="art-edge"           sizes="(min-width: 46.5rem) 44rem, calc(100vw - 2.5rem)" />
        </div>
      </section>
    </main>

    <footer className="promo-footer">
      <section className="promo-wrap promo-news" id="nieuws" aria-labelledby="news-title">
        <div className="promo-news-copy">
          <ArtFrame id="scene-newsletter" decorative sizes="6.5rem" className="promo-news-art" />
          <h2 id="news-title">{tr('Blijf op de hoogte', 'Stay in the loop', "Mantente al día")}</h2>
          <p className="promo-sub">{tr('Af en toe nieuws, tips en nieuwe spellen van Roundmates, rechtstreeks in je mailbox.',
            'Occasional news, tips and new games from Roundmates, straight to your inbox.', "De vez en cuando, novedades, consejos y juegos nuevos de Roundmates, directamente en tu correo.")}</p>
        </div>
        <NewsForm />
      </section>
      <div className="promo-wrap promo-footer-inner">
        <div className="promo-footer-brand">
          <CutOut id="emblem-ring" decorative sizes="4.5rem" className="promo-emblem" />
          <Wordmark />
          <p>{tr('Een goede reden om weer af te spreken.', 'A good reason to get together again.', "Un buen motivo para volver a reuniros.")}</p>
          <p className="promo-small">{tr('De demo’s en schermen op deze pagina bevatten fictieve spelers.', 'The demos and screens on this page use fictional players.', "Las demos y las pantallas de esta página usan participantes ficticios.")}</p>
        </div>
        <nav aria-label={tr('Voettekst', 'Footer', "Pie de página")}>
          <a href="/#deelnemers">{tr('Deelnemersgids', 'Player guide', "Guía para participantes")}</a>
          <a href="/#quizmastergids">{tr('Quizmastergids', 'Host guide', "Guía para anfitriones")}</a>
          <a href="/#vragen">{tr('Vragen & privacy', 'FAQ & privacy', "Preguntas frecuentes y privacidad")}</a>
          <a href="/#nieuws">{tr('Nieuws ontvangen', 'Get news', "Recibir novedades")}</a>
          <a href="/#contact">{tr('Contact', 'Contact', "Contacto")}</a>
          <a href="/borrel/">{tr('Borrelspel (18+)', 'Social edition (18+)', "Edición social (18+)")}</a>
          <a href={`${loginPath}&request=1`}>{tr('Quizmaster worden', 'Become a quizmaster', "Ser anfitrión")}</a>
          <a href={joinPath}>{tr('Meedoen', 'Join', "Entrar")}</a>
          <a href="/privacy/">{tr('Privacyverklaring', 'Privacy statement', 'Declaración de privacidad')}</a>
          <a href="/voorwaarden/">{tr('Spelregels en voorwaarden', 'House rules and terms', 'Normas y condiciones')}</a>
          <a href="/contact/">{tr('Contact en verzoeken', 'Contact and requests', 'Contacto y solicitudes')}</a>
        </nav>
      </div>
    </footer>

    <div className="promo-bar" data-hidden={barHidden}>
      <a className="promo-button" href={joinPath}>{tr('Ik doe mee', 'Join', "Entrar")}</a>
      <a className="promo-button promo-primary" href="#organiseer">{tr('Organiseer een avond', 'Host a night', "Organiza una velada")}</a>
    </div>
  </div>;
}
