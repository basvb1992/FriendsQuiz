import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Mate, MateSprite, playerFills } from './Mates';
import { Wordmark } from './Mark';
import { english, switchLanguage, tr } from './language';
import { answerStyleOptions, revealStyleOptions } from './presentation';
import { JoinCodeForm, RequestForm } from './promoForms';
import { checklist, faqs, games, joinPath, limits, loginPath, occasions, questionTypes, scoring, steps, videos } from './promoContent';
import type { VideoId } from './promoContent';
import { JoinScreen, LoneFaceLoop, LobbyScreen, MiniGameArt, StageMock, VoteScreen } from './promoStage';
import './promotion.css';

const pageTitle = () => tr('Roundmates — Wie kent jullie écht? Quiz op tv en telefoon', 'Roundmates — How well do you really know each other? A TV and phone quiz');
const pageDescription = () => tr(
  'Een quiz over jullie eigen groep. Eén tv, ieders telefoon: geen app, geen account voor spelers. Quizmasters zijn handmatig goedgekeurd. 2 tot 50 spelers.',
  'A quiz about your own group. One TV, everyone’s phone: no app and no account for players. Quizmasters are approved by hand. 2 to 50 players.');

/** The static title and description belong to /ontdek/; the home route renders this page too, so set them here as well. */
function usePageHead() {
  useEffect(() => {
    const previousTitle = document.title;
    const description = document.querySelector('meta[name="description"]');
    const previousDescription = description?.getAttribute('content') ?? null;
    document.title = pageTitle();
    description?.setAttribute('content', pageDescription());
    return () => {
      document.title = previousTitle;
      if (previousDescription !== null) description?.setAttribute('content', previousDescription);
    };
  }, []);
}

/** Hides the mobile action bar while the page already shows its own call to action. */
function useActionBarHidden() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const targets = ['hero-acties', 'organiseer'].map(id => document.getElementById(id)).filter((element): element is HTMLElement => element !== null);
    if (!targets.length || typeof IntersectionObserver === 'undefined') { setHidden(false); return undefined; }
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
      }
      setHidden(visible.size > 0);
    });
    targets.forEach(target => observer.observe(target));
    return () => observer.disconnect();
  }, []);
  return hidden;
}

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
            {playing ? tr('Pauzeer video', 'Pause video') : tr('Speel video af', 'Play video')}
          </button>
          <a href={mp4} target="_blank" rel="noopener">{tr('Open MP4 apart', 'Open MP4 separately')}</a>
        </div>
        {failed && <p role="alert">{tr('Afspelen op deze pagina is niet gelukt. Open de MP4 in een apart tabblad.', 'Playback on this page failed. Open the MP4 in a separate tab.')}</p>}
      </div>
    </article>
  );
}

const tile = (fill: string) => ({ '--tile': fill }) as CSSProperties;

export function Promotion() {
  usePageHead();
  const barHidden = useActionBarHidden();
  const [shareStatus, setShareStatus] = useState('');
  const [shareError, setShareError] = useState(false);

  async function share() {
    setShareStatus('');
    setShareError(false);
    const url = new URL('/', location.origin).href;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Roundmates', text: tr('Zo werkt de quiz waar we mee gaan spelen, en wat je nodig hebt.', 'How the quiz we are going to play works, and what you need.'), url });
        setShareStatus(tr('De deelactie is afgerond.', 'Sharing is complete.'));
      } else {
        await navigator.clipboard.writeText(url);
        setShareStatus(tr('Link gekopieerd. Plak hem in jullie groepschat.', 'Link copied. Paste it into your group chat.'));
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setShareError(true);
      setShareStatus(tr('Delen is niet gelukt. Kopieer het adres uit je browser.', 'Sharing failed. Copy the address from your browser.'));
    }
  }

  return <div className="promo">
    <MateSprite />
    <a className="promo-skip" href="#inhoud">{tr('Naar de inhoud', 'Skip to content')}</a>
    <header className="promo-header">
      <div className="promo-wrap promo-header-inner">
        <a className="promo-logo" href="/ontdek/" aria-label="Roundmates"><Wordmark /></a>
        <nav aria-label={tr('Hoofdnavigatie', 'Main navigation')}>
          <a className="promo-nav-detail" href="#zo-werkt-het">{tr('Zo werkt het', 'How it works')}</a>
          <a className="promo-nav-detail" href="#wat-zit-erin">{tr('Wat zit erin', 'What’s inside')}</a>
          <a className="promo-nav-detail" href="#spelregels">{tr('Spelregels', 'Rules')}</a>
          <a className="promo-nav-detail" href="#vragen">{tr('Vragen', 'Questions')}</a>
          <button type="button" className="promo-language" onClick={switchLanguage} aria-label={tr('Switch to English', 'Naar Nederlands')}>{english ? 'NL' : 'EN'}</button>
          <a className="promo-login" href={loginPath}>{tr('Inloggen', 'Sign in')}</a>
          <a className="promo-button promo-primary promo-button-small promo-nav-cta" href="#organiseer">{tr('Organiseer een avond', 'Host a night')}</a>
        </nav>
      </div>
    </header>

    <main id="inhoud">
      <section className="promo-hero" id="hero" aria-labelledby="hero-title">
        <div className="promo-wrap promo-hero-grid">
          <div className="promo-hero-copy">
            <h1 id="hero-title">{tr('Wie kent jullie écht?', 'How well do you really know each other?')}</h1>
            <p className="promo-lead">{tr('De quiz op tv en telefoon waarin de groep beslist.', 'The TV and phone quiz where the group decides.')}</p>
            <p className="promo-sub">{tr('Vragen over jullie eigen groep. Iedereen kiest op de eigen telefoon, de uitslag verschijnt op het grote scherm.',
              'Questions about your own group. Everyone chooses on their own phone, the result appears on the big screen.')}</p>
            <div className="promo-actions" id="hero-acties">
              <a className="promo-button promo-primary promo-button-large" href="#organiseer">{tr('Organiseer een avond', 'Host a night')}</a>
              <JoinCodeForm id="code-hero" label={tr('Heb je al een kamercode?', 'Already have a room code?')} />
            </div>
            <ul className="promo-trust">
              <li>{tr('Elke quizmaster is handmatig goedgekeurd', 'Every quizmaster is approved by hand')}</li>
              <li>{tr('Geen app, geen account voor spelers', 'No app, no account for players')}</li>
              <li>{tr('2–50 spelers', '2–50 players')}</li>
            </ul>
          </div>
          <StageMock />
        </div>
      </section>

      <section className="promo-section" id="zo-werkt-het" aria-labelledby="stappen">
        <div className="promo-wrap">
          <h2 id="stappen">{tr('Zo ziet jullie avond eruit.', 'This is what your night looks like.')}</h2>
          <p className="promo-section-lead">{tr('Drie handelingen en iedereen zit. Alle schermen hieronder zijn voorbeelden met fictieve spelers.',
            'Three moves and everyone is seated. All screens below are examples with fictional players.')}</p>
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

      <section className="promo-section promo-band" id="jij-tegen-de-groep" aria-labelledby="groep-title">
        <div className="promo-wrap">
          <div className="promo-band-grid">
            <div className="promo-band-copy">
              <p className="promo-badge">{tr('Na de uitslag', 'After the reveal')}</p>
              <h2 id="groep-title">{tr('Jij tegen de groep.', 'You against the group.')}</h2>
              <p className="promo-lead">{tr('Wie koos als enige iets anders?', 'Who was the only one to choose differently?')}</p>
              <p>{tr('Bij open stemmen zie je na de uitslag wie welk antwoord koos. Koos iemand als enige een antwoord, dan kan die speler als buitenbeentje worden uitgelicht.',
                'With open voting, you can see who chose each answer after the reveal. Someone who chose an answer alone may be highlighted as the lone pick.')}</p>
              <p>{tr('Dit gebeurt maximaal twee keer per speler per avond en niet bij anoniem stemmen. De animatie hiernaast is een illustratie, geen opname van de app.',
                'This happens at most twice per player per evening and never with anonymous voting. The animation alongside is an illustration, not a recording of the app.')}</p>
            </div>
            <LoneFaceLoop />
          </div>
          <VideoCard id="reveal-and-recap" layout="wide" />
        </div>
      </section>

      <section className="promo-section" id="gelegenheden" aria-labelledby="gelegenheden-title">
        <div className="promo-wrap">
          <h2 id="gelegenheden-title">{tr('Voor elke reden om samen te komen.', 'For every reason to get together.')}</h2>
          <p className="promo-section-lead">{tr('Jullie schrijven de vragen zelf, dus de avond is altijd over jullie. Een paar ideeën om mee te beginnen:',
            'You write the questions yourselves, so the night is always about you. A few ideas to start with:')}</p>
          <ul className="promo-occasions">
            {occasions.map(item => <li key={item.title} style={tile(item.fill)}>
              <span className="promo-occasion-face"><Mate id={item.mate} fill={item.fill} size="100%" /></span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>)}
          </ul>
        </div>
      </section>

      <section className="promo-section promo-tint" id="wat-zit-erin" aria-labelledby="erin-title">
        <div className="promo-wrap">
          <h2 id="erin-title">{tr('Wat zit erin?', 'What’s inside?')}</h2>
          <p className="promo-section-lead">{tr('Vier soorten vragen, tien minigames en een eigen uiterlijk per quiz.', 'Four kinds of questions, ten mini-games and a look of their own for each quiz.')}</p>

          <h3 className="promo-group-title">{tr('Vier soorten vragen', 'Four kinds of questions')}</h3>
          <ul className="promo-question-types">
            {questionTypes.map(type => <li key={type.label}>
              <span className="promo-pill">{type.label}</span>
              <p className="promo-example">{type.example}</p>
              <p>{type.text}</p>
            </li>)}
          </ul>

          <h3 className="promo-group-title" id="minigames">{tr('Tien minigames tussen de vragen', 'Ten mini-games between questions')}</h3>
          <p className="promo-section-lead">{tr('De quizmaster kiest of en waar ze in de quiz komen. Elke speler speelt op de eigen telefoon, één keer per spel, met een harde grens van vijf minuten. Tot de onthulling zien tv en quizmaster alleen hoeveel spelers klaar zijn.',
            'The quizmaster chooses whether and where they appear in the quiz. Each player plays on their own phone, once per game, with a hard limit of five minutes. Until the reveal, the TV and quizmaster only see how many players are done.')}</p>
          <ul className="promo-game-list">
            {games.map(([id, nl, en, seconds, text], index) => <li key={id} style={tile(playerFills[index % playerFills.length])}>
              <div className="promo-game-art"><MiniGameArt id={id} /></div>
              <div className="promo-game-text">
                <strong>{english ? en : nl}</strong>
                <span>{seconds} {tr('seconden', 'seconds')}</span>
                <p>{text}</p>
              </div>
            </li>)}
          </ul>
          <VideoCard id="minigames" layout="phone" />

          <h3 className="promo-group-title">{tr('Hoe antwoorden en uitslag eruitzien', 'How answers and results look')}</h3>
          <p className="promo-section-lead">{tr('De stijl stel je in voor de hele quiz en kun je per vraag overschrijven. De editor toont een voorbeeld. Een onthulling duurt ongeveer drie seconden en kan worden overgeslagen; bij de systeeminstelling voor minder beweging wordt hij overgeslagen. Volgordevragen en minigames gebruiken altijd de standaardweergave.',
            'You set the style for the whole quiz and can override it per question. The editor shows a preview. A reveal takes about three seconds and can be skipped; with the system setting for reduced motion it is skipped automatically. Ranking questions and mini-games always use the standard look.')}</p>
          <div className="promo-style-groups">
            <div>
              <h4>{tr('Antwoordweergave', 'Answer display')}</h4>
              <ul className="promo-style-list">{answerStyleOptions.map(option => <li key={option.id}><strong>{option.label}</strong><span>{option.hint}</span></li>)}</ul>
            </div>
            <div>
              <h4>{tr('Onthulling', 'Reveal')}</h4>
              <ul className="promo-style-list">{revealStyleOptions.map(option => <li key={option.id}><strong>{option.label}</strong><span>{option.hint}</span></li>)}</ul>
            </div>
          </div>
          <p className="promo-note">{tr('Thema’s: Feest, Nacht en Klassiek. Casten naar de tv: in voorbereiding.', 'Themes: Party, Night and Classic. Casting to the TV: in preparation.')}</p>
          <VideoCard id="reveal-styles" layout="wide" />

          <h3 className="promo-group-title" id="quizmaster">{tr('Voor de quizmaster', 'For the quizmaster')}</h3>
          <div className="promo-two-col">
            <ul className="promo-list">
              <li>{tr('Sjablonen en eigen quizzen met maximaal 12 rondes en 60 vragen.', 'Templates and your own quizzes with up to 12 rounds and 60 questions.')}</li>
              <li>{tr('Foto’s en andere media per vraag, teams van 2 tot 6, een joker per speler, anoniem stemmen en optioneel zelf meestemmen.', 'Photos and other media per question, teams of 2 to 6, one joker per player, anonymous voting and optionally voting yourself.')}</li>
              <li>{tr('Eerdere uitslagen tijdens het spel en de spelgeschiedenis daarna.', 'Earlier results during play and the session history afterwards.')}</li>
              <li>{tr('Een quiz delen met een andere quizmaster om samen te bewerken.', 'Share a quiz with another quizmaster to edit together.')}</li>
              <li>{tr('Een eigen Backstage-checklist en draaiboek met komende vragen. Alleen de quizmaster ziet die vragen.', 'A private Backstage checklist and run sheet of upcoming questions. Only the quizmaster sees those questions.')}</li>
              <li>{tr('Nieuwe deelnemers tijdelijk blokkeren, zien wie zich klaar meldt en een gespreksstarter op telefoons en tv zetten. Zonder extra punten of timer.', 'Temporarily block new participants, see who marks themselves ready and put a conversation starter on phones and TV. No extra points or timer.')}</li>
            </ul>
            <ul className="promo-list">
              <li>{tr('Quizmasters zijn handmatig goedgekeurd door een beheerder, via een uitnodiging of een aanvraag.', 'Quizmasters are approved by hand by an administrator, through an invitation or a request.')}</li>
              <li>{tr('De beheerder ziet een overzicht met alleen aantallen: geen quizinhoud en geen spelersnamen.', 'The administrator sees an overview with counts only: no quiz content and no player names.')}</li>
              <li>{tr('De huisstijl aanpassen: kleuren, lettertype, afronding en dichtheid, met voorbeeld en contrastcontrole.', 'Adjust the look: colours, font, corner radius and density, with a preview and contrast checks.')}</li>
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
          <h2 id="regels-title">{tr('Spelregels.', 'Rules.')}</h2>
          <p className="promo-section-lead">{tr('Zo scoren de vier vraagtypes. Een ronde kan de punten met 1 tot 5 vermenigvuldigen. Een joker verdubbelt de opbrengst van één vraag en is ook bij een fout antwoord verbruikt. Teams (2 tot 6) tellen de punten van hun leden op.',
            'This is how the four question types score. A round can multiply points by 1 to 5. A joker doubles the earnings of one question and is consumed even when the answer is wrong. Teams (2 to 6) add up their members’ points.')}</p>
          <dl className="promo-rules">
            {scoring.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="promo-section promo-tint" id="vragen" aria-labelledby="vragen-title">
        <div className="promo-wrap promo-faq-grid">
          <div className="promo-faq-intro">
            <h2 id="vragen-title">{tr('Vragen die je nog hebt.', 'Questions you may still have.')}</h2>
            <p>{tr('Eerlijke antwoorden, ook over wat nog niet bewezen is.', 'Honest answers, also about what is not proven yet.')}</p>
          </div>
          <div className="promo-faq">
            {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </div>
      </section>

      <section className="promo-section" id="grenzen" aria-labelledby="grenzen-title">
        <div className="promo-wrap">
          <h2 id="grenzen-title">{tr('Goed om te weten.', 'Good to know.')}</h2>
          <p className="promo-section-lead">{tr('Wat Roundmates niet doet, en wat nog niet bewezen is.', 'What Roundmates does not do, and what is not proven yet.')}</p>
          <ul className="promo-limits">{limits.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ul>
        </div>
      </section>

      <section className="promo-section promo-tint" id="deelnemers" aria-labelledby="guide-title">
        <div className="promo-wrap promo-guide">
          <div>
            <h2 id="guide-title">{tr('Deelnemersgids.', 'Player guide.')}</h2>
            <p className="promo-section-lead">{tr('Deel deze pagina vooraf in de groepschat, zodat iedereen weet wat er nodig is.', 'Share this page in the group chat beforehand so everyone knows what is needed.')}</p>
            <p>{tr('In de lobby kun je eerst een proefrondje doen zonder punten. Meld je daarna gerust klaar; dat is optioneel en de quizmaster bepaalt wanneer de avond begint. Je klaar-melding is geen verbindingstest.',
              'In the lobby you can try a practice round with no points. Then mark yourself ready if you like; it is optional and the host decides when the night starts. Your ready signal is not a connection test.')}</p>
            <button type="button" className="promo-button promo-primary" onClick={() => void share()}>{tr('Deel de deelnemersgids', 'Share the player guide')}</button>
            {shareStatus && <p className={shareError ? 'promo-share-error' : 'promo-share-status'} role={shareError ? 'alert' : 'status'}>{shareStatus}</p>}
          </div>
          <div className="promo-checklist">
            <h3>{tr('Dit neem je mee', 'What to bring')}</h3>
            <ul>{checklist.map(item => <li key={item}>{item}</li>)}</ul>
          </div>
        </div>
      </section>

      <section className="promo-section promo-final" id="organiseer" aria-labelledby="organiseer-title">
        <div className="promo-wrap promo-final-grid">
          <div className="promo-final-copy">
            <h2 id="organiseer-title">{tr('Schuif aan.', 'Take a seat.')}</h2>
            <p className="promo-lead">{tr('Vraag een avond aan, of vul de kamercode in als jullie al spelen.', 'Request a night, or enter the room code if your game is already on.')}</p>
            <JoinCodeForm id="code-slot" label={tr('Heb je al een kamercode?', 'Already have a room code?')} />
            <ul className="promo-trust">
              <li>{tr('Elke quizmaster is handmatig goedgekeurd', 'Every quizmaster is approved by hand')}</li>
              <li>{tr('Geen app, geen account voor spelers', 'No app, no account for players')}</li>
              <li>{tr('2–50 spelers', '2–50 players')}</li>
            </ul>
          </div>
          <RequestForm />
        </div>
      </section>
    </main>

    <footer className="promo-footer">
      <div className="promo-wrap promo-footer-inner">
        <div className="promo-footer-brand">
          <Wordmark />
          <p>{tr('Een goede reden om weer af te spreken.', 'A good reason to get together again.')}</p>
          <p className="promo-small">{tr('De demo’s en schermen op deze pagina bevatten fictieve spelers.', 'The demos and screens on this page use fictional players.')}</p>
        </div>
        <nav aria-label={tr('Voettekst', 'Footer')}>
          <a href="#deelnemers">{tr('Uitleg & privacy', 'Guide & privacy')}</a>
          <a href="/?host=admin&tab=quizmasters">{tr('Quizmaster uitnodigen', 'Invite a quizmaster')}</a>
          <a href={`${loginPath}&request=1`}>{tr('Quizmaster worden', 'Become a quizmaster')}</a>
          <a href={joinPath}>{tr('Meedoen', 'Join')}</a>
        </nav>
      </div>
    </footer>

    <div className="promo-bar" data-hidden={barHidden}>
      <a className="promo-button" href={joinPath}>{tr('Ik doe mee', 'Join')}</a>
      <a className="promo-button promo-primary" href="#organiseer">{tr('Organiseer een avond', 'Host a night')}</a>
    </div>
  </div>;
}
