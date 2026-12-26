import { useState } from 'react';
import { english, switchLanguage, tr } from './language';
import './promotion.css';

const join = '/?join=1';
const login = '/?host=dashboard';

export function Promotion() {
  const [shareStatus, setShareStatus] = useState('');
  const [shareError, setShareError] = useState(false);

  async function share() {
    setShareStatus('');
    setShareError(false);
    const url = new URL('/', location.origin).href;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Roundmates', text: tr('Dit wordt onze volgende quizavond!', 'Our next quiz night starts here!'), url });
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

  const features = [
    ['01', tr('Jullie verhalen centraal', 'Your stories, centre stage'), tr('Wie raakt altijd zijn sleutels kwijt? Wie kent alle songteksten? Maak jullie vrienden de antwoorden, of kies kennis-, open en volgordevragen.',
      'Who always loses their keys? Who knows every lyric? Make your friends the answers, or choose trivia, open and ranking questions.')],
    ['02', tr('Iedere telefoon speelt mee', 'Every phone joins in'), tr('Scan de QR of gebruik de kamercode. Kies een bijnaam en avatar, of voeg optioneel een selfie toe. Deelnemers hebben geen account nodig.',
      'Scan the QR or use the room code. Choose a nickname and avatar, or optionally add a selfie. Players do not need an account.')],
    ['03', tr('De onthulling is het moment', 'The reveal is the moment'), tr('Stem, wacht op de onthulling en zie wie scoort. Met teams, jokers en bonusrondes geef je de avond je eigen draai.',
      'Vote, wait for the reveal and see who scores. Add your own twist with teams, jokers and bonus rounds.')],
    ['04', tr('Een finale om te bewaren', 'A finale to remember'), tr('Vier het podium en kijk samen alle antwoorden terug. De quizmaster kan uitslagen en eindscores later in de spelgeschiedenis bekijken.',
      'Celebrate the podium and revisit every answer together. The quizmaster can review results and final scores later in session history.')],
  ];
  const questions = [
    [tr('De groep beslist', 'The group decides'), tr('Wie zou als eerste een wereldreis boeken?', 'Who would book a round-the-world trip first?'), tr('Kies een vriend of een eigen antwoord. De populairste keuze scoort; bij een gelijke stand scoren alle gedeelde winnaars.',
      'Pick a friend or a custom answer. The most popular choice scores; tied top answers all win.')],
    [tr('Kennisvragen', 'Trivia'), tr('Hoe goed ken je jullie favoriete muziek?', 'How well do you know your favourite music?'), tr('Het juiste antwoord staat vooraf vast. Alleen goed antwoorden levert punten op. Een optionele snelheidsbonus maakt het extra spannend.',
      'The correct answer is set in advance. Only a correct answer earns points. An optional speed bonus adds suspense.')],
    [tr('Open antwoorden', 'Open answers'), tr('Wat wordt ons volgende uitje?', 'Where should our next adventure take us?'), tr('Stuur een idee in. De quizmaster controleert de anonieme inzendingen voordat jullie stemmen op de keuzes.',
      'Submit an idea. The quizmaster reviews anonymous suggestions before everyone votes on the options.')],
    [tr('Zet op volgorde', 'Put it in order'), tr('Welke herinnering kwam het eerst?', 'Which memory happened first?'), tr('Schuif de antwoorden in de juiste volgorde. De hele volgorde moet kloppen om te scoren.',
      'Arrange the answers in the correct order. The entire order must be correct to score.')],
  ];
  const faqs = [
    [tr('Wat moet ik als deelnemer doen?', 'What do I do as a player?'), tr('Wacht op de QR-code of kamercode van de quizmaster. Open Meedoen, vul de code in en kies je naam. Wacht in de lobby tot de quizmaster begint. Stem voordat de timer afloopt; je eerste geaccepteerde stem telt. De quizmaster onthult de uitslag.',
      'Wait for the quizmaster’s QR or room code. Open Join, enter the code and choose your name. Wait in the lobby until the quizmaster starts. Vote before the timer ends; your first accepted vote counts. The quizmaster reveals the results.')],
    [tr('Moet ik een app downloaden of een account maken?', 'Do I need to download an app or create an account?'), tr('Nee. Deelnemers spelen in hun browser, zonder account of e-mailadres. Een stabiele internetverbinding is wel nodig. Toevoegen aan je beginscherm is optioneel; offline spelen wordt niet ondersteund.',
      'No. Players use their browser, without an account or email address. A stable internet connection is required. Adding it to your home screen is optional; offline play is not supported.')],
    [tr('Hoe kan ik zelf een quiz organiseren?', 'How can I host a quiz?'), tr('Je hebt een quizmasteruitnodiging van de beheerder nodig. Open Inloggen, kies Uitnodigingscode gebruiken en maak een wachtwoord. Daarna log je in met je quizmasternaam en wachtwoord. Microsoft-aanmelding is bedoeld voor de ingestelde beheerder; het is geen openbare registratie.',
      'You need a quizmaster invitation from the administrator. Open Sign in, choose Redeem an invitation code and create a password. Then sign in with your quizmaster name and password. Microsoft sign-in is for the configured administrator; it is not public registration.')],
    [tr('Voor hoeveel mensen is het bedoeld?', 'How many people can play?'), tr('Een kamer ondersteunt 2 tot 50 deelnemers. Gebruik bij grotere groepen een betrouwbaar netwerk en test de apparatuur vooraf. Je kunt individueel spelen of twee tot zes teams instellen; iedereen antwoordt op de eigen telefoon.',
      'A room supports 2 to 50 players. For larger groups, use a reliable network and test your equipment beforehand. Play individually or configure two to six teams; everyone answers on their own phone.')],
    [tr('Hoe werken de punten en jokers?', 'How do points and jokers work?'), tr('De score hangt af van het vraagtype en de ingestelde regels. Een goed of winnend antwoord verdient punten; rondemultipliers en bonussen kunnen dit verhogen. Een joker verdubbelt wat je op die vraag verdient en is ook bij een fout antwoord verbruikt. Zonder stemmen is er geen winnaar.',
      'Scoring depends on the question type and configured rules. A correct or winning answer earns points; round multipliers and bonuses can increase them. A joker doubles what you earn on that question and is consumed even with a wrong answer. No votes means no winner.')],
    [tr('Is een tv verplicht?', 'Is a TV required?'), tr('Nee, maar samen de uitslag op een groot scherm zien maakt het extra leuk. Gebruik een tv-browser of een computer met projector of tv. De quizmaster keurt de koppeling goed. Test het scherm en eventuele media vóór de avond.',
      'No, but seeing the reveal together on a large screen makes it more fun. Use a TV browser or a computer with a projector or TV. The quizmaster approves pairing. Test the screen and any media before your event.')],
    [tr('Wat als ik mijn tab sluit of later aansluit?', 'What if I close my tab or join late?'), tr('Open dezelfde kamerlink in dezelfde browser om je deelname en score te herstellen. Wis je browsergegevens niet en wissel niet van browser of apparaat. Als een vraag al loopt, kun je vanaf de volgende vraag stemmen. Laat de quizmaster helpen als je niet kunt aansluiten.',
      'Reopen the same room link in the same browser to restore your player and score. Do not clear browser data or switch browsers or devices. If a question is already in progress, you can vote from the next question. Ask the quizmaster for help if you cannot join.')],
    [tr('Wie kan mijn naam, foto en antwoorden zien?', 'Who can see my name, photo and answers?'), tr('Mensen met toegang tot de kamer zien je naam, score en optionele profielfoto. Gebruik gerust een bijnaam. De quizmaster kiest of individuele stemmen na de onthulling zichtbaar zijn. In een anonieme quiz worden stemmen niet aan spelers gekoppeld in de recap. Deel geen persoonlijke of gevoelige informatie in open antwoorden.',
      'People with room access see your name, score and optional profile photo. A nickname is fine. The quizmaster chooses whether individual votes are visible after the reveal. In an anonymous quiz, the recap does not attribute votes to players. Do not share personal or sensitive information in open answers.')],
    [tr('Hoe lang blijven onze gegevens bewaard?', 'How long is our data kept?'), tr('De quizmaster kan de hele sessie met deelnemersgegevens verwijderen. Afgeronde sessies worden vanaf 90 dagen automatisch opgeruimd; onafgeronde sessies na zeven dagen zonder activiteit. Profielfoto’s horen alleen bij de sessie. Quizfoto’s blijven in de opgeslagen quiz totdat die wordt verwijderd; deel alleen foto’s waarvoor je toestemming hebt.',
      'The quizmaster can delete the entire session and participant data. Finished sessions are automatically cleaned up from 90 days; unfinished sessions after seven inactive days. Profile photos belong only to the session. Quiz photos remain in saved quizzes until deletion; share only photos you have permission to use.')],
    [tr('Kan ik eerdere antwoorden terugkijken?', 'Can I review earlier answers?'), tr('Tijdens het spel ziet de quizmaster Eerdere uitslagen voor al onthulde vragen. Na afloop kunnen deelnemers en het tv-scherm Alle antwoorden terugkijken openen. Niet-onthulde vragen blijven verborgen. Oudere sessies kunnen minder details bevatten; dat wordt duidelijk aangegeven.',
      'During play, the quizmaster sees Earlier results for revealed questions. After the game, players and the TV can open Review all answers. Unrevealed questions remain hidden. Older sessions may contain fewer details; the app says so explicitly.')],
  ];

  return <div className="promo">
    <a className="promo-skip" href="#inhoud">{tr('Naar de inhoud', 'Skip to content')}</a>
    <header className="promo-header">
      <a className="promo-logo" href="/ontdek/" aria-label="Roundmates"><span aria-hidden="true">RM</span>ROUNDMATES</a>
      <nav aria-label={tr('Hoofdnavigatie', 'Main navigation')}>
        <a className="promo-nav-detail" href="#zo-werkt-het">{tr('Zo werkt het', 'How it works')}</a>
        <a className="promo-nav-detail" href="#demo">{tr('Bekijk de demo', 'Watch the demo')}</a>
        <button type="button" className="promo-language" onClick={switchLanguage} aria-label={tr('Switch to English', 'Naar Nederlands')}>{english ? 'NL' : 'EN'}</button>
        <a className="promo-button promo-button-small" href={login}>{tr('Inloggen', 'Sign in')} <span aria-hidden="true">↗</span></a>
      </nav>
    </header>
    <main id="inhoud">
      <section className="promo-hero promo-wrap">
        <div className="promo-hero-copy">
          <p className="promo-kicker">{tr('Roundmates. De partyquiz over jullie.', 'Roundmates. The party quiz about your people.')}</p>
          <h1>{tr('Wie kent jullie', 'Who knows you')} <em>{tr('écht?', 'best?')}</em></h1>
          <p className="promo-lead">{tr('Een quiz die niet alleen vraagt wat je weet, maar wie jullie zijn. Stem op je telefoon, lach om korte minigames en vier samen de finale.',
            'A quiz that asks not just what you know, but who you are together. Vote on your phone, laugh over quick mini-games and celebrate the finale.')}</p>
          <div className="promo-actions">
            <a className="promo-button promo-primary" href={join}>{tr('Ik doe mee', 'Join a game')} <span aria-hidden="true">→</span></a>
            <a className="promo-button" href="#demo">{tr('Eerst even kijken', 'See it in action')}</a>
          </div>
          <p className="promo-small">{tr('Geen app voor deelnemers. Geen deelnemersaccount. Wel een internetverbinding.', 'No app for players. No player account. Internet required.')}</p>
          <p className="promo-small">{tr('Voor 2 tot 50 deelnemers. Een quizmaster houdt de regie.', 'For 2 to 50 players. A quizmaster runs the show.')}</p>
        </div>
        <div className="promo-showcase">
          <figure className="promo-product"><img src="/promo/quiz-night.png" alt={tr('Echte Roundmates-uitslag met fictieve deelnemers Sam, Noor en Alex', 'Real Roundmates results with fictional players Sam, Noor and Alex')} width={1280} height={900} fetchPriority="high" />
            <figcaption>{tr('De onthulling: soms kent de hele groep het antwoord al.', 'The reveal: sometimes the whole group already knows.')}</figcaption></figure>
        </div>
      </section>
      <div className="promo-occasions"><p>{tr('Vriendenavond', 'Game night')} <span aria-hidden="true">·</span> {tr('Verjaardag', 'Birthday')} <span aria-hidden="true">·</span> {tr('Reünie', 'Reunion')} <span aria-hidden="true">·</span> {tr('Jaarwisseling', 'New Year’s Eve')}</p></div>
      <section className="promo-section promo-wrap" aria-labelledby="waarom">
        <p className="promo-kicker">{tr('Meer dan een rijtje vragen', 'More than a list of questions')}</p>
        <h2 id="waarom">{tr('Geen standaard pubquiz.', 'Not your usual pub quiz.')}</h2>
        <div className="promo-feature-grid">{features.map(([number, title, text]) => <article className="promo-feature" key={number}>
          <span className="promo-number">{number}</span><h3>{title}</h3><p>{text}</p>
        </article>)}</div>
      </section>
      <section className="promo-how" id="zo-werkt-het" aria-labelledby="stappen">
        <div className="promo-wrap promo-section">
          <p className="promo-kicker">{tr('Van groepschat naar quizavond', 'From group chat to quiz night')}</p>
          <h2 id="stappen">{tr('Zo organiseer je jullie quizavond.', 'How to host your quiz night.')}</h2>
          <ol className="promo-step-grid">
            <li><span>1</span><h3>{tr('De quizmaster bereidt voor', 'The quizmaster prepares')}</h3><p>{tr('Een uitgenodigde quizmaster maakt een quiz of past een sjabloon aan. Kies vragen, rondes en spelregels, publiceer en open de kamer.',
              'An invited quizmaster creates a quiz or edits a template. Choose questions, rounds and rules, publish and open the room.')}</p><a href={login}>{tr('Naar de quizbibliotheek', 'Open the quiz library')} →</a></li>
            <li><span>2</span><h3>{tr('De vrienden sluiten aan', 'Your friends join in')}</h3><p>{tr('Deel deze uitleg vooraf. Op de avond zelf deelt de quizmaster de kamer-QR of code. Deelnemers kiezen een naam en wachten in de lobby.',
              'Share this guide beforehand. On the night, the quizmaster shares the room QR or code. Players choose a name and wait in the lobby.')}</p><a href={join}>{tr('Ik heb al een kamercode', 'I already have a room code')} →</a></li>
            <li><span>3</span><h3>{tr('Samen naar de finale', 'Together to the finale')}</h3><p>{tr('De quizmaster start de vragen en onthult de uitslagen. Iedereen stemt op de eigen telefoon. Bekijk het scorebord op je telefoon of een gekoppelde tv.',
              'The quizmaster starts questions and reveals results. Everyone votes on their own phone. View the leaderboard on your phone or a paired TV.')}</p><a href="/?tv=check">{tr('Test alvast het tv-scherm', 'Test the TV screen')} →</a></li>
          </ol>
          <aside className="promo-tip"><strong>{tr('Goed om vooraf te weten', 'Good to know beforehand')}</strong><p>{tr('Zelf organiseren? Quizmastertoegang werkt op uitnodiging van de beheerder, niet via openbare registratie. Deelnemers kunnen meteen meedoen zodra ze een kamercode hebben.',
            'Want to host? Quizmaster access requires an administrator’s invitation, not public registration. Players can join as soon as they have a room code.')}</p></aside>
        </div>
      </section>
      <section className="promo-section promo-wrap" id="demo" aria-labelledby="demo-title">
        <p className="promo-kicker">{tr('Kijk mee', 'See for yourself')}</p>
        <h2 id="demo-title">{tr('Zo ziet een quizavond eruit.', 'This is what quiz night looks like.')}</h2>
        <p className="promo-section-lead">{tr('Korte, echte opnames van de app, met fictieve demo-deelnemers. Zet ze zelf aan: geen automatisch afspelende video of geluid.',
          'Short, real recordings of the app with fictional demo players. Press play yourself: no autoplay video or sound.')}</p>
        <div className="promo-video-grid">
          <article className="promo-video-card"><video controls playsInline preload="none" aria-label={tr('Demo: meedoen en stemmen', 'Demo: joining and voting')} aria-describedby="demo-join-text"><source src="/promo/join-and-vote.webm" type="video/webm" /><a href="/promo/join-and-vote.webm">{tr('Download de video', 'Download the video')}</a></video>
            <div><span className="promo-kicker">01 / {tr('De deelnemer', 'The player')}</span><h3>{tr('Van kamercode naar jouw stem.', 'From room code to your vote.')}</h3><p id="demo-join-text">{tr('Beelduitleg: een deelnemer voert de kamercode en een bijnaam in, kiest een avatar, gaat naar de lobby en stemt zodra de quizmaster de vraag opent.',
              'Visual description: a player enters the room code and a nickname, chooses an avatar, enters the lobby and votes once the quizmaster opens the question.')}</p></div>
          </article>
          <article className="promo-video-card"><video controls playsInline preload="none" aria-label={tr('Demo: onthulling en recap', 'Demo: reveal and recap')} aria-describedby="demo-recap-text"><source src="/promo/reveal-and-recap.webm" type="video/webm" /><a href="/promo/reveal-and-recap.webm">{tr('Download de video', 'Download the video')}</a></video>
            <div><span className="promo-kicker">02 / {tr('Het grote moment', 'The big moment')}</span><h3>{tr('De uitslag. Het podium. De verhalen.', 'The reveal. The podium. The stories.')}</h3><p id="demo-recap-text">{tr('Beelduitleg: de tv-weergave toont de onthulde stemmen, daarna het eindpodium en de uitgeklapte recap met de antwoorden. Anonieme stemmen worden niet aan deelnemers gekoppeld.',
              'Visual description: the TV view shows the revealed vote counts, then the final podium and an expanded answer recap. Anonymous votes are not attributed to players.')}</p></div>
          </article>
        </div>
      </section>
      <section className="promo-types" aria-labelledby="types">
        <div className="promo-wrap promo-section"><p className="promo-kicker">{tr('Geen avond is hetzelfde', 'No two nights are the same')}</p><h2 id="types">{tr('Vier manieren om elkaar te verrassen.', 'Four ways to surprise each other.')}</h2>
          <div className="promo-type-grid">{questions.map(([label, title, text]) => <article key={label}><span className="promo-pill">{label}</span><h3>{title}</h3><p>{text}</p></article>)}</div>
          <p className="promo-small">{tr('Maak het persoonlijk met herinneringsfoto’s, eigen media, teams, een joker of een bonusronde. Wissel vragen af met tien minigames: van banaanreflex tot sokkenchaos en een feestdoolhof. De quizmaster kiest waar ze komen; de punten tellen mee. Spellen duren standaard 30 tot 90 seconden, nooit langer dan vijf minuten inclusief pauzes.',
            'Make it personal with memory photos, your own media, teams, a joker or a bonus round. Mix questions with ten mini-games: from banana reflex to lost socks and a party maze. The quizmaster chooses their placement; points count toward the quiz. Games default to 30–90 seconds, never more than five minutes including pauses.')}</p>
        </div>
      </section>
      <section className="promo-section promo-wrap promo-guide" id="deelnemers" aria-labelledby="guide-title">
        <div><p className="promo-kicker">{tr('Deel dit met je vrienden', 'Share this with your friends')}</p><h2 id="guide-title">{tr('Jouw deelnemersgids. Alles op één plek.', 'Your player guide. Everything in one place.')}</h2>
          <p>{tr('Geen lange instructies in de groepschat. Deel deze pagina en iedereen weet wat er nodig is.', 'No long instructions in the group chat. Share this page so everyone knows what to expect.')}</p>
          <button type="button" className="promo-button promo-primary" onClick={() => void share()}>{tr('Deel de deelnemersgids', 'Share the player guide')} <span aria-hidden="true">↗</span></button>
          {shareStatus && <p className={shareError ? 'promo-share-error' : 'promo-share-status'} role={shareError ? 'alert' : 'status'}>{shareStatus}</p>}
          <div className="promo-checklist"><h3>{tr('Dit neem je mee', 'What to bring')}</h3><ul><li>{tr('Een opgeladen telefoon met een recente browser.', 'A charged phone with a recent browser.')}</li><li>{tr('Een stabiele wifi- of mobiele verbinding.', 'A stable Wi-Fi or mobile connection.')}</li><li>{tr('De QR of kamercode van jouw quizmaster.', 'The QR or room code from your quizmaster.')}</li><li>{tr('Een bijnaam. Een selfie mag, maar hoeft niet.', 'A nickname. A selfie is optional.')}</li></ul></div>
        </div>
        <div className="promo-faq">{faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      </section>
      <section className="promo-final">
        <div className="promo-wrap"><p className="promo-kicker">{tr('Al een code gekregen?', 'Already have a code?')}</p><h2>{tr('Schuif aan.', 'Pull up a chair.')}</h2><div className="promo-actions"><a className="promo-button promo-primary" href={join}>{tr('Meedoen met een quiz', 'Join a quiz')} →</a><a className="promo-button" href={login}>{tr('Inloggen als quizmaster', 'Sign in as quizmaster')}</a></div><p className="promo-small">{tr('Quizmastertoegang op uitnodiging of na goedkeuring. Geen account nodig voor deelnemers.', 'Quizmaster access by invitation or after approval. No account needed for players.')}</p></div>
      </section>
    </main>
    <footer className="promo-footer promo-wrap"><a className="promo-logo" href="/">ROUNDMATES</a><p>{tr('Een goede reden om weer af te spreken.', 'A good reason to get together again.')}</p><a href="#deelnemers">{tr('Uitleg & privacy', 'Guide & privacy')}</a><a href="/?host=admin&tab=quizmasters">{tr('Quizmaster uitnodigen', 'Invite a quizmaster')}</a><a href={`${login}&request=1`}>{tr('Quizmaster worden', 'Become a quizmaster')}</a><a href={join}>{tr('Meedoen', 'Join')} ↗</a></footer>
  </div>;
}
