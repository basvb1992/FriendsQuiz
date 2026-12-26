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

  const facts = [
    ['2–50', tr('deelnemers per kamer', 'players per room')],
    ['4', tr('vraagtypes', 'question types')],
    ['10', tr('minigames', 'mini-games')],
    ['6', tr('antwoordweergaven', 'answer displays')],
    ['7', tr('onthulanimaties', 'reveal animations')],
  ];
  const features = [
    ['01', tr('Vragen over jullie eigen groep', 'Questions about your own group'), tr('Bij een groepsvraag stemmen deelnemers op elkaar of op eigen antwoorden, bijvoorbeeld bij ‘Wie boekt als eerste een wereldreis?’. Daarnaast zijn er kennisvragen met één goed antwoord, open vragen en volgordevragen.',
      'In a group question players vote for each other or for custom answers, for example “Who would book a round-the-world trip first?”. There are also trivia questions with one correct answer, open questions and ranking questions.')],
    ['02', tr('Elke telefoon is een controller', 'Every phone is a controller'), tr('Deelnemers scannen een QR-code of typen de kamercode, kiezen een naam en avatar en stemmen in hun browser. Een profielfoto of selfie is optioneel. Er is geen app en geen account.',
      'Players scan a QR code or type the room code, pick a name and avatar and vote in their browser. A profile photo or selfie is optional. There is no app and no account.')],
    ['03', tr('Eén scherm voor de hele kamer', 'One screen for the whole room'), tr('De tv-weergave toont de stemverdeling, de tussenstand, het podium en de hoogtepunten van de avond. Hij wordt door de quizmaster gekoppeld. Zonder tv volgen deelnemers de uitslag op hun eigen telefoon.',
      'The TV view shows the vote split, the standings, the podium and the highlights of the night. The quizmaster pairs it. Without a TV, players follow the results on their own phone.')],
    ['04', tr('Terugkijken achteraf', 'Look back afterwards'), tr('De quizmaster ziet tijdens het spel eerdere uitslagen en later de spelgeschiedenis. Na afloop kunnen deelnemers alle onthulde antwoorden terugkijken. Anoniem stemmen blijft anoniem.',
      'The quizmaster sees earlier results during play and the session history later. Afterwards players can review every revealed answer. Anonymous voting stays anonymous.')],
  ];
  const steps = [
    [tr('Voorbereiden', 'Prepare'), tr('Een quizmaster maakt een quiz of past een sjabloon aan, met maximaal 12 rondes en 60 vragen. Optioneel: teams van 2 tot 6, jokers, foto’s en minigames. Daarna publiceren en een kamer openen.',
      'A quizmaster builds a quiz or edits a template, with up to 12 rounds and 60 questions. Optional: teams of 2 to 6, jokers, photos and mini-games. Then publish and open a room.'), login, tr('Naar de quizbibliotheek', 'Open the quiz library')],
    [tr('Aansluiten', 'Join'), tr('Deel deze pagina vooraf. Op de avond zelf toont de quizmaster een QR-code en een kamercode. Deelnemers kiezen een naam en wachten in de lobby.',
      'Share this page beforehand. On the night, the quizmaster shows a QR code and a room code. Players pick a name and wait in the lobby.'), join, tr('Ik heb al een kamercode', 'I already have a room code')],
    [tr('Spelen', 'Play'), tr('De quizmaster opent een vraag, sluit hem en onthult de uitslag. Iedereen stemt op de eigen telefoon. De quizmaster bepaalt wanneer het volgende onderdeel begint.',
      'The quizmaster opens a question, closes it and reveals the result. Everyone votes on their own phone. The quizmaster decides when the next part starts.'), '/?tv=check', tr('Test alvast het tv-scherm', 'Test the TV screen')],
  ];

  const videos = [
    { id: 'join-and-vote', group: 'phone', ratio: '390 / 844', label: tr('Demo: meedoen en stemmen', 'Demo: joining and voting'),
      title: tr('Meedoen en stemmen op je telefoon', 'Joining and voting on your phone'),
      text: tr('Je ziet: een deelnemer opent de kamerlink, kiest de naam Noor en een gezicht, schuift aan tafel en tikt een antwoord aan zodra de quizmaster de vraag opent. Per vraag telt één stem.',
        'You see: a player opens the room link, picks the name Noor and a face, takes a seat and taps an answer once the quizmaster opens the question. One vote counts per question.') },
    { id: 'minigames', group: 'phone', ratio: '390 / 844', label: tr('Demo: minigames', 'Demo: mini-games'),
      title: tr('Twee minigames tussen de vragen', 'Two mini-games between questions'),
      text: tr('Je ziet: Kleurkolder en Banaanreflex op de telefoon van één speler. Na de onthulling verschijnen de verdiende punten en de tussenstand. Het bord van de andere spelers blijft verborgen.',
        'You see: Color chaos and Banana reflex on one player’s phone. After the reveal the earned points and the standings appear. Other players’ boards stay hidden.') },
    { id: 'reveal-and-recap', group: 'screen', ratio: '16 / 9', label: tr('Demo: onthulling en hoogtepunten', 'Demo: reveal and highlights'),
      title: tr('Het tv-scherm, van aan tafel tot hoogtepunten', 'The TV screen, from the table to the highlights'),
      text: tr('Je ziet: wie er aan tafel zit, een groepsvraag en een kennisvraag, de onthulde stemverdeling, de tussenstand, het podium en de hoogtepunten van de avond. Anonieme stemmen worden niet aan spelers gekoppeld.',
        'You see: who is at the table, a group question and a trivia question, the revealed vote split, the standings, the podium and the highlights of the night. Anonymous votes are not attributed to players.') },
    { id: 'reveal-styles', group: 'screen', ratio: '16 / 9', label: tr('Demo: antwoordstijlen en onthullingen', 'Demo: answer styles and reveals'),
      title: tr('Vier stijlen, vier onthullingen', 'Four styles, four reveals'),
      text: tr('Je ziet: dezelfde vraag in Spelshow met drumroll, Zeepbellen met wedstrijd, Gezocht met omgedraaide kaarten en Arcade met fruitkast. Elke onthulling eindigt met dezelfde winnaar.',
        'You see: the same kind of question in Game show with a drumroll, Bubbles with a race, Wanted with flipped cards and Arcade with a slot machine. Every reveal ends with the same winner.') },
    { id: 'editor', group: 'screen', ratio: '1440 / 900', label: tr('Demo: een quiz samenstellen', 'Demo: building a quiz'),
      title: tr('Een quiz samenstellen', 'Building a quiz'),
      text: tr('Je ziet: de quizeditor met een titel, de keuze voor antwoordweergave en onthulling met voorbeeld, een eerste vraag, een minigame uit de bibliotheek en het voorbeeld van de hele quiz.',
        'You see: the quiz editor with a title, the choice of answer display and reveal with a preview, a first question, a mini-game from the library and the preview of the whole quiz.') },
    { id: 'admin', group: 'screen', ratio: '1440 / 900', label: tr('Demo: beheerderspagina', 'Demo: administrator console'),
      title: tr('Quizmasters goedkeuren en de huisstijl instellen', 'Approving quizmasters and setting the look'),
      text: tr('Je ziet: het overzicht met alleen aantallen, twee aanvragen van fictieve quizmasters (één goedgekeurd, één afgewezen), de lijst met quizmasters en de huisstijl-instellingen met voorbeeld.',
        'You see: the overview with counts only, two requests from fictional quizmasters (one approved, one declined), the quizmaster list and the appearance settings with a preview.') },
  ];

  const questions = [
    [tr('Groepsvraag', 'Group question'), tr('Wie boekt als eerste een wereldreis?', 'Who would book a round-the-world trip first?'), tr('Deelnemers kiezen een vriend of een eigen antwoord. De keuzes met de meeste stemmen scoren; bij een gelijke stand scoren alle gedeelde winnaars. Zonder stemmen is er geen winnaar. Optioneel: één bonuspunt als iedereen hetzelfde kiest.',
      'Players pick a friend or a custom answer. The options with the most votes score; with a tie all shared winners score. With no votes there is no winner. Optional: one bonus point when everyone picks the same.')],
    [tr('Kennisvraag', 'Trivia'), tr('Welke stad was ons eerste weekendje weg?', 'Which city was our first weekend away?'), tr('Het juiste antwoord staat vooraf vast. Alleen wie dat kiest scoort. Een optionele snelheidsbonus geeft één punt extra in de eerste helft van de tijd.',
      'The correct answer is fixed beforehand. Only players who pick it score. An optional speed bonus adds one point in the first half of the time.')],
    [tr('Open antwoorden', 'Open answers'), tr('Wat wordt ons volgende uitje?', 'Where should our next outing be?'), tr('Deelnemers sturen anoniem een idee in. De quizmaster keurt de inzendingen goed, daarna stemt iedereen op de keuzes.',
      'Players submit an idea anonymously. The quizmaster approves the entries, then everyone votes on the options.')],
    [tr('Volgordevraag', 'Ranking'), tr('Welke herinnering kwam het eerst?', 'Which memory came first?'), tr('Deelnemers zetten de antwoorden op volgorde. De hele volgorde moet kloppen om te scoren.',
      'Players put the answers in order. The whole order must be right to score.')],
  ];

  const games = [
    ['Banaanreflex', 'Banana reflex', 30, tr('Tik zodra de banaan verschijnt. Te vroeg tikken beëindigt je poging.', 'Tap when the banana appears. Tapping too early ends your attempt.')],
    ['Zeven seconden zen', 'Seven seconds of zen', 30, tr('Tel zeven seconden in je hoofd, zonder klok.', 'Count seven seconds in your head, without a clock.')],
    ['De gekke optocht', 'The silly parade', 60, tr('Onthoud zes voorwerpen en tik ze in dezelfde volgorde.', 'Remember six objects and tap them in the same order.')],
    ['Kleurkolder', 'Color chaos', 60, tr('Kies de kleur van de inkt, niet wat het woord zegt.', 'Choose the colour of the ink, not what the word says.')],
    ['De vreemde eend', 'The odd duck', 60, tr('Vind in acht vakjesvelden het voorwerp dat niet bij de rest hoort.', 'Find the odd one out in eight grids.')],
    ['Eend meppen', 'Duck-a-tap', 45, tr('Tik de eend, niet een leeg gat. Tien kansen.', 'Tap the duck, not an empty hole. Ten chances.')],
    ['Sokkenchaos', 'Lost socks', 90, tr('Vind zes paren met hoogstens 24 omdraaiingen.', 'Find six pairs in at most 24 flips.')],
    ['Verdwaalde feestganger', 'Lost party guest', 90, tr('Loop door het doolhof naar het feest.', 'Walk through the maze to the party.')],
    ['Kofferkomedie', 'Luggage shuffle', 60, tr('Zet acht koffers van licht naar zwaar.', 'Arrange eight suitcases from light to heavy.')],
    ['Broodje bizar', 'Absurd sandwich', 60, tr('Bouw het broodje in de volgorde van het rare recept.', 'Build the sandwich in the order of the strange recipe.')],
  ];
  const answerStyles = [tr('Klassiek', 'Classic'), tr('Spelshow', 'Game show'), tr('Zeepbellen', 'Bubbles'), tr('Gezocht', 'Wanted'), 'Arcade', tr('Verrassing', 'Surprise me')];
  const revealStyles = [tr('Balken', 'Bars'), 'Drumroll', tr('Wedstrijd', 'Race'), 'Podium', tr('Kaarten omdraaien', 'Card flip'), tr('Fruitkast', 'Slot machine'), tr('Verrassing', 'Surprise me')];

  const limits = [
    [tr('Chromecast is nog niet getest op een echt apparaat', 'Chromecast is not yet tested on a real device'), tr('De tv-weergave is een webpagina. Open hem in een tv-browser of spiegel het scherm van een laptop of telefoon. Een Chromecast-ontvanger is gebouwd, maar nog niet geregistreerd en alleen met een simulatie getest; AirPlay kan alleen via schermspiegeling.',
      'The TV view is a web page. Open it in a TV browser or mirror a laptop or phone screen. A Chromecast receiver is built but not yet registered and only tested with a simulation; AirPlay only works through screen mirroring.')],
    [tr('Niet offline', 'Not offline'), tr('Elke deelnemer heeft een internetverbinding nodig. Offline spelen wordt niet ondersteund.', 'Every player needs an internet connection. Offline play is not supported.')],
    [tr('Geen vertaalde quizinhoud', 'No translated quiz content'), tr('De interface is er in het Nederlands en Engels. Vragen en antwoorden worden niet vertaald; die schrijft de quizmaster in de taal van de groep.',
      'The interface comes in Dutch and English. Questions and answers are not translated; the quizmaster writes them in the group’s language.')],
    [tr('Quizmaster worden kost een stap', 'Hosting takes one more step'), tr('Je hebt een uitnodiging nodig, of een aanvraag die de beheerder goedkeurt. Er is geen open registratie en je krijgt geen e-mail over de beslissing.',
      'You need an invitation, or a request the administrator approves. There is no open sign-up and you do not get an email about the decision.')],
    [tr('Minigames zijn licht van aard', 'Mini-games are light-hearted'), tr('Ze draaien in de browser van de speler en zijn niet bestand tegen bewust vals spelen. Gebruik ze als bonus, niet als officiële wedstrijd.',
      'They run in the player’s browser and are not safe against deliberate cheating. Use them as a bonus, not as an official contest.')],
    [tr('Alleen getest met simulatie', 'Tested with simulation only'), tr('De app is doorlopen met geautomatiseerde tests en gesimuleerde deelnemers, niet op een echt evenement. Doe vooraf een proefronde met jullie eigen netwerk en apparaten.',
      'The app has been exercised with automated tests and simulated players, not at a real event. Run a rehearsal first with your own network and devices.')],
  ];

  const faqs = [
    [tr('Wat moet ik als deelnemer doen?', 'What do I do as a player?'), tr('Wacht op de QR-code of kamercode van de quizmaster. Open Meedoen, vul de code in en kies je naam. Wacht in de lobby tot de quizmaster begint. Stem voordat de timer afloopt; je eerste geaccepteerde stem telt. De quizmaster onthult de uitslag.',
      'Wait for the quizmaster’s QR or room code. Open Join, enter the code and choose your name. Wait in the lobby until the quizmaster starts. Vote before the timer ends; your first accepted vote counts. The quizmaster reveals the results.')],
    [tr('Moet ik een app downloaden of een account maken?', 'Do I need to download an app or create an account?'), tr('Nee. Deelnemers spelen in hun browser, zonder account of e-mailadres. Een stabiele internetverbinding is wel nodig. Toevoegen aan je beginscherm is optioneel; offline spelen wordt niet ondersteund.',
      'No. Players use their browser, without an account or email address. A stable internet connection is required. Adding it to your home screen is optional; offline play is not supported.')],
    [tr('Hoe kan ik zelf een quiz organiseren?', 'How can I host a quiz?'), tr('Er zijn twee wegen. Een beheerder kan je een uitnodigingscode geven: open Inloggen, kies Uitnodigingscode gebruiken en maak een wachtwoord. Of je vraagt toegang aan via Inloggen en Quizmaster worden, zolang aanvragen openstaan. De beheerder beslist en je krijgt geen e-mail; probeer later opnieuw in te loggen. Microsoft-aanmelding is alleen voor de ingestelde beheerder.',
      'There are two routes. An administrator can give you an invitation code: open Sign in, choose Redeem an invitation code and create a password. Or you request access through Sign in and Request access, while requests are open. The administrator decides and you get no email; try signing in again later. Microsoft sign-in is only for the configured administrator.')],
    [tr('Voor hoeveel mensen is het bedoeld?', 'How many people can play?'), tr('Een kamer ondersteunt 2 tot 50 deelnemers. Gebruik bij grotere groepen een betrouwbaar netwerk en test de apparatuur vooraf. Je kunt individueel spelen of twee tot zes teams instellen; iedereen antwoordt op de eigen telefoon.',
      'A room supports 2 to 50 players. For larger groups, use a reliable network and test your equipment beforehand. Play individually or configure two to six teams; everyone answers on their own phone.')],
    [tr('Hoe werken de punten en jokers?', 'How do points and jokers work?'), tr('De score hangt af van het vraagtype en de ingestelde regels. Een ronde kan de punten met 1 tot 5 vermenigvuldigen. Een joker verdubbelt wat je op die vraag verdient en is ook bij een fout antwoord verbruikt. Dubbele punten voor de finale worden niet bovenop dubbele punten van een vraag gestapeld. Zonder stemmen is er geen winnaar.',
      'Scoring depends on the question type and configured rules. A round can multiply points by 1 to 5. A joker doubles what you earn on that question and is consumed even with a wrong answer. Double finale points do not stack on top of a question’s double points. With no votes there is no winner.')],
    [tr('Is een tv verplicht?', 'Is a TV required?'), tr('Nee. Het helpt wel om de uitslag samen op een groot scherm te zien. Open de tv-weergave in een tv-browser, of spiegel een laptop naar de tv; Chromecast is gebouwd maar nog niet op een echt apparaat getest, en AirPlay werkt alleen via schermspiegeling. De quizmaster keurt de koppeling goed. Test het scherm en eventuele media vóór de avond.',
      'No. It does help to see the results together on a big screen. Open the TV view in a TV browser, or mirror a laptop to the TV; Chromecast is built but not yet tested on a real device, and AirPlay only works through screen mirroring. The quizmaster approves pairing. Test the screen and any media before your event.')],
    [tr('Wat zijn minigames en tellen ze mee?', 'What are mini-games and do they count?'), tr('Minigames zijn korte spelletjes op je eigen telefoon, bijvoorbeeld reflexen, geheugen of kleuren herkennen. De quizmaster kiest of en waar ze in de quiz staan. Je speelt elk spel één keer. De punten (0 tot 3 basispunten, keer de rondevermenigvuldiger) tellen mee voor de stand. Tot de onthulling zien tv en quizmaster alleen hoeveel spelers klaar zijn. Een spel duurt nooit langer dan vijf minuten.',
      'Mini-games are short games on your own phone, such as reflexes, memory or recognising colours. The quizmaster chooses whether and where they appear in the quiz. You play each game once. The points (0 to 3 base points, times the round multiplier) count towards the standings. Until the reveal, the TV and quizmaster only see how many players are done. A game never lasts longer than five minutes.')],
    [tr('Wat als ik mijn tab sluit of later aansluit?', 'What if I close my tab or join late?'), tr('Open dezelfde kamerlink in dezelfde browser om je deelname en score te herstellen. Wis je browsergegevens niet en wissel niet van browser of apparaat. Als een vraag al loopt, kun je vanaf de volgende vraag stemmen. Laat de quizmaster helpen als je niet kunt aansluiten.',
      'Reopen the same room link in the same browser to restore your player and score. Do not clear browser data or switch browsers or devices. If a question is already in progress, you can vote from the next question. Ask the quizmaster for help if you cannot join.')],
    [tr('Wie kan mijn naam, foto en antwoorden zien?', 'Who can see my name, photo and answers?'), tr('Mensen met toegang tot de kamer zien je naam, score en optionele profielfoto. Gebruik gerust een bijnaam. De quizmaster kiest of individuele stemmen na de onthulling zichtbaar zijn. In een anonieme quiz worden stemmen niet aan spelers gekoppeld in de recap. Deel geen persoonlijke of gevoelige informatie in open antwoorden.',
      'People with room access see your name, score and optional profile photo. A nickname is fine. The quizmaster chooses whether individual votes are visible after the reveal. In an anonymous quiz, the recap does not attribute votes to players. Do not share personal or sensitive information in open answers.')],
    [tr('Hoe lang blijven onze gegevens bewaard?', 'How long is our data kept?'), tr('De quizmaster kan de hele sessie met deelnemersgegevens verwijderen. Afgeronde sessies worden vanaf 90 dagen automatisch opgeruimd; onafgeronde sessies na zeven dagen zonder activiteit. Profielfoto’s horen alleen bij de sessie. Quizfoto’s blijven in de opgeslagen quiz totdat die wordt verwijderd; deel alleen foto’s waarvoor je toestemming hebt.',
      'The quizmaster can delete the entire session and participant data. Finished sessions are automatically cleaned up from 90 days; unfinished sessions after seven inactive days. Profile photos belong only to the session. Quiz photos remain in saved quizzes until deletion; share only photos you have permission to use.')],
    [tr('Kan ik eerdere antwoorden terugkijken?', 'Can I review earlier answers?'), tr('Tijdens het spel ziet de quizmaster Eerdere uitslagen voor al onthulde vragen.     Na afloop kunnen deelnemers Alle antwoorden terugkijken openen op hun telefoon; het tv-scherm toont het podium en de hoogtepunten. Niet-onthulde vragen blijven verborgen. Oudere sessies kunnen minder details bevatten; dat wordt duidelijk aangegeven.',
          'During play, the quizmaster sees Earlier results for revealed questions. After the game, players can open Review all answers on their phone; the TV shows the podium and the highlights. Unrevealed questions remain hidden. Older sessions may contain fewer details; the app says so explicitly.')],
    [tr('Kan ik de quiz in het Engels spelen?', 'Can I play the quiz in English?'), tr('De interface heeft een Nederlandse en een Engelse versie; wissel met de taalknop. Vragen en antwoorden worden niet vertaald: de quizmaster schrijft ze in de taal van de groep.',
      'The interface has a Dutch and an English version; switch with the language button. Questions and answers are not translated: the quizmaster writes them in the group’s language.')],
  ];

  return <div className="promo">
    <a className="promo-skip" href="#inhoud">{tr('Naar de inhoud', 'Skip to content')}</a>
    <header className="promo-header">
      <a className="promo-logo" href="/ontdek/" aria-label="Roundmates"><span aria-hidden="true">RM</span>ROUNDMATES</a>
      <nav aria-label={tr('Hoofdnavigatie', 'Main navigation')}>
        <a className="promo-nav-detail" href="#zo-werkt-het">{tr('Zo werkt het', 'How it works')}</a>
        <a className="promo-nav-detail" href="#demo">{tr('Demo’s', 'Demos')}</a>
        <a className="promo-nav-detail" href="#spelregels">{tr('Spelregels', 'Rules')}</a>
        <a className="promo-nav-detail" href="#grenzen">{tr('Goed om te weten', 'Good to know')}</a>
        <button type="button" className="promo-language" onClick={switchLanguage} aria-label={tr('Switch to English', 'Naar Nederlands')}>{english ? 'NL' : 'EN'}</button>
        <a className="promo-button promo-button-small" href={login}>{tr('Inloggen', 'Sign in')} <span aria-hidden="true">↗</span></a>
      </nav>
    </header>
    <main id="inhoud">
      <section className="promo-hero promo-wrap">
        <div className="promo-hero-copy">
          <p className="promo-kicker">{tr('Roundmates · quiz voor vriendengroepen', 'Roundmates · a quiz for groups of friends')}</p>
          <h1>{tr('Een quiz over jullie eigen groep,', 'A quiz about your own group,')} <em>{tr('op ieders telefoon.', 'on everyone’s phone.')}</em></h1>
          <p className="promo-lead">{tr('Een quizmaster stelt de vragen samen. Iedereen stemt in de browser van de eigen telefoon; de uitslag verschijnt op een gedeeld scherm. Je hebt 2 tot 50 deelnemers en één quizmaster nodig.',
            'A quizmaster puts the questions together. Everyone votes in the browser on their own phone; the results appear on a shared screen. You need 2 to 50 players and one quizmaster.')}</p>
          <div className="promo-actions">
            <a className="promo-button promo-primary" href={join}>{tr('Ik doe mee', 'Join a game')} <span aria-hidden="true">→</span></a>
            <a className="promo-button" href="#demo">{tr('Bekijk de demo’s', 'Watch the demos')}</a>
          </div>
          <p className="promo-small">{tr('Deelnemers installeren niets en hebben geen account nodig. Een internetverbinding is wel nodig.', 'Players install nothing and need no account. An internet connection is required.')}</p>
        </div>
        <div className="promo-showcase">
          <figure className="promo-product"><img src="/promo/quiz-night.png" alt={tr('Echte Roundmates-uitslag met fictieve deelnemers Sam, Noor en Alex', 'Real Roundmates results with fictional players Sam, Noor and Alex')} width={1280} height={900} fetchPriority="high" />
            <figcaption>{tr('Het uitslagscherm na een vraag, met fictieve deelnemers.', 'The results screen after a question, with fictional players.')}</figcaption></figure>
        </div>
      </section>
      <dl className="promo-facts" aria-label={tr('Roundmates in cijfers', 'Roundmates in numbers')}>{facts.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <section className="promo-section promo-wrap" aria-labelledby="waarom">
        <p className="promo-kicker">{tr('Wat het is', 'What it is')}</p>
        <h2 id="waarom">{tr('Een quizspel waar de groep zelf het onderwerp is.', 'A quiz game where the group is the subject.')}</h2>
        <div className="promo-feature-grid">{features.map(([number, title, text]) => <article className="promo-feature" key={number}>
          <span className="promo-number">{number}</span><h3>{title}</h3><p>{text}</p>
        </article>)}</div>
      </section>
      <section className="promo-how" id="zo-werkt-het" aria-labelledby="stappen">
        <div className="promo-wrap promo-section">
          <p className="promo-kicker">{tr('Een avond in drie stappen', 'One evening in three steps')}</p>
          <h2 id="stappen">{tr('Zo verloopt een quizavond.', 'How a quiz night runs.')}</h2>
          <ol className="promo-step-grid">{steps.map(([title, text, href, link], index) => <li key={href}><span>{index + 1}</span><h3>{title}</h3><p>{text}</p><a href={href}>{link} →</a></li>)}</ol>
          <aside className="promo-tip"><strong>{tr('Zelf organiseren?', 'Want to host?')}</strong><p>{tr('Quizmastertoegang krijg je met een uitnodiging of een aanvraag die de beheerder goedkeurt. Deelnemers hebben alleen een kamercode nodig.',
            'You get quizmaster access with an invitation or a request the administrator approves. Players only need a room code.')}</p></aside>
        </div>
      </section>
      <section className="promo-section promo-wrap" id="demo" aria-labelledby="demo-title">
        <p className="promo-kicker">{tr('Demo’s', 'Demos')}</p>
        <h2 id="demo-title">{tr('Zes opnames uit de werkende app.', 'Six recordings of the working app.')}</h2>
        <p className="promo-section-lead">{tr('Elke opname is gemaakt met een script dat de echte app bedient, met fictieve deelnemers. Niets is nagemaakt. De video’s duren minder dan een minuut, starten niet vanzelf en hebben geen geluid. Onder elke video staat beschreven wat je ziet.',
          'Every recording is made by a script that drives the real app, with fictional players. Nothing is mocked up. Each video is under a minute, does not start by itself and has no sound. Below each video is a description of what you see.')}</p>
        {(['phone', 'screen'] as const).map(group => <div key={group}>
          <h3 className="promo-group-title">{group === 'phone' ? tr('Op de telefoon van een deelnemer', 'On a player’s phone') : tr('Op het grote scherm en achter de schermen', 'On the big screen and behind the scenes')}</h3>
          <div className={`promo-video-grid promo-video-${group}`}>{videos.filter(video => video.group === group).map(video => <article className={`promo-video-card promo-video-${group}`} key={video.id}>
            <video controls playsInline preload="none" poster={`/promo/${video.id}.jpg`} style={{ aspectRatio: video.ratio }} aria-label={video.label} aria-describedby={`demo-${video.id}-text`}>
              <source src={`/promo/${video.id}.webm`} type="video/webm" /><a href={`/promo/${video.id}.webm`}>{tr('Download de video', 'Download the video')}</a>
            </video>
            <div><h3>{video.title}</h3><p id={`demo-${video.id}-text`}>{video.text}</p></div>
          </article>)}</div>
        </div>)}
      </section>
      <section className="promo-types" id="spelregels" aria-labelledby="types">
        <div className="promo-wrap promo-section"><p className="promo-kicker">{tr('Spelregels', 'Rules')}</p><h2 id="types">{tr('Vier vraagtypes en hoe ze scoren.', 'Four question types and how they score.')}</h2>
          <div className="promo-type-grid">{questions.map(([label, title, text]) => <article key={label}><span className="promo-pill">{label}</span><h3>{title}</h3><p>{text}</p></article>)}</div>
          <p className="promo-small">{tr('Een ronde kan de punten met 1 tot 5 vermenigvuldigen. Een joker verdubbelt de opbrengst van één vraag en is ook bij een fout antwoord verbruikt. Teams (2 tot 6) tellen de punten van hun leden op.',
            'A round can multiply points by 1 to 5. A joker doubles the earnings of one question and is consumed even when the answer is wrong. Teams (2 to 6) add up their members’ points.')}</p>
        </div>
      </section>
      <section className="promo-section promo-wrap" id="minigames" aria-labelledby="minigames-title">
        <p className="promo-kicker">{tr('Minigames', 'Mini-games')}</p>
        <h2 id="minigames-title">{tr('Tien minigames van 30 tot 90 seconden.', 'Ten mini-games of 30 to 90 seconds.')}</h2>
        <p className="promo-section-lead">{tr('De quizmaster kiest of en waar ze in de quiz komen. Elke speler speelt op de eigen telefoon, één keer per spel, met een harde grens van vijf minuten. Ze leveren 0 tot 3 basispunten op, net als een gewone vraag. Tot de onthulling zien tv en quizmaster alleen de instructie en hoeveel spelers klaar zijn.',
          'The quizmaster chooses whether and where they appear in the quiz. Each player plays on their own phone, once per game, with a hard limit of five minutes. They earn 0 to 3 base points, like a regular question. Until the reveal, the TV and quizmaster only see the instructions and how many players are done.')}</p>
        <ul className="promo-game-list">{games.map(([nl, en, seconds, text]) => <li key={nl}><strong>{english ? en : nl}</strong><span>{seconds} {tr('s', 'sec')}</span><p>{text}</p></li>)}</ul>
      </section>
      <section className="promo-types" id="stijlen" aria-labelledby="stijlen-title">
        <div className="promo-wrap promo-section"><p className="promo-kicker">{tr('Weergave', 'Presentation')}</p><h2 id="stijlen-title">{tr('Antwoordstijlen en onthulanimaties.', 'Answer styles and reveal animations.')}</h2>
          <p className="promo-section-lead">{tr('De stijl stel je in voor de hele quiz en kun je per vraag overschrijven. De editor toont een voorbeeld. Een onthulling duurt ongeveer drie seconden en kan worden overgeslagen met Animatie overslaan; bij de systeeminstelling voor minder beweging wordt hij overgeslagen. Volgordevragen en minigames gebruiken altijd de standaardweergave.',
            'You set the style for the whole quiz and can override it per question. The editor shows a preview. A reveal takes about three seconds and can be skipped with Skip animation; with the system setting for reduced motion it is skipped automatically. Ranking questions and mini-games always use the standard look.')}</p>
          <div className="promo-chip-groups">
            <div><h3>{tr('Antwoordweergave', 'Answer display')}</h3><ul className="promo-chips">{answerStyles.map(label => <li key={label}>{label}</li>)}</ul></div>
            <div><h3>{tr('Onthulanimatie', 'Reveal animation')}</h3><ul className="promo-chips">{revealStyles.map(label => <li key={label}>{label}</li>)}</ul></div>
          </div>
        </div>
      </section>
      <section className="promo-section promo-wrap" id="beheer" aria-labelledby="beheer-title">
        <p className="promo-kicker">{tr('Achter de schermen', 'Behind the scenes')}</p>
        <h2 id="beheer-title">{tr('Voor de quizmaster en de beheerder.', 'For the quizmaster and the administrator.')}</h2>
        <div className="promo-two-col">
          <article><h3>{tr('Quizmaster', 'Quizmaster')}</h3><ul>
            <li>{tr('Sjablonen en eigen quizzen met maximaal 12 rondes en 60 vragen.', 'Templates and your own quizzes with up to 12 rounds and 60 questions.')}</li>
            <li>{tr('Foto’s en andere media per vraag, teams, een joker per speler, anoniem stemmen en optioneel zelf meestemmen.', 'Photos and other media per question, teams, one joker per player, anonymous voting and optionally voting yourself.')}</li>
            <li>{tr('Eerdere uitslagen tijdens het spel en de spelgeschiedenis daarna.', 'Earlier results during play and the session history afterwards.')}</li>
            <li>{tr('Een quiz delen met een andere quizmaster om samen te bewerken.', 'Share a quiz with another quizmaster to edit together.')}</li>
          </ul></article>
          <article><h3>{tr('Beheerder', 'Administrator')}</h3><ul>
            <li>{tr('Aanvragen van nieuwe quizmasters goedkeuren of afwijzen, en bestaande quizmasters beheren.', 'Approve or decline requests from new quizmasters, and manage existing quizmasters.')}</li>
            <li>{tr('Een overzicht met alleen aantallen: geen quizinhoud en geen spelersnamen.', 'An overview with counts only: no quiz content and no player names.')}</li>
            <li>{tr('De huisstijl aanpassen: kleuren, lettertype, afronding en dichtheid, met voorbeeld en contrastcontrole.', 'Adjust the look: colours, font, corner radius and density, with a preview and contrast checks.')}</li>
          </ul></article>
        </div>
      </section>
      <section className="promo-types" id="grenzen" aria-labelledby="grenzen-title">
        <div className="promo-wrap promo-section"><p className="promo-kicker">{tr('Goed om te weten', 'Good to know')}</p><h2 id="grenzen-title">{tr('Wat Roundmates niet doet, en wat nog niet bewezen is.', 'What Roundmates does not do, and what is not proven yet.')}</h2>
          <ul className="promo-limits">{limits.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ul>
        </div>
      </section>
      <section className="promo-section promo-wrap promo-guide" id="deelnemers" aria-labelledby="guide-title">
        <div><p className="promo-kicker">{tr('Voor deelnemers', 'For players')}</p><h2 id="guide-title">{tr('Deelnemersgids.', 'Player guide.')}</h2>
          <p>{tr('Deel deze pagina vooraf in de groepschat, zodat iedereen weet wat er nodig is.', 'Share this page in the group chat beforehand so everyone knows what is needed.')}</p>
          <button type="button" className="promo-button promo-primary" onClick={() => void share()}>{tr('Deel de deelnemersgids', 'Share the player guide')} <span aria-hidden="true">↗</span></button>
          {shareStatus && <p className={shareError ? 'promo-share-error' : 'promo-share-status'} role={shareError ? 'alert' : 'status'}>{shareStatus}</p>}
          <div className="promo-checklist"><h3>{tr('Dit neem je mee', 'What to bring')}</h3><ul><li>{tr('Een opgeladen telefoon met een recente browser.', 'A charged phone with a recent browser.')}</li><li>{tr('Een stabiele wifi- of mobiele verbinding.', 'A stable Wi-Fi or mobile connection.')}</li><li>{tr('De QR of kamercode van jouw quizmaster.', 'The QR or room code from your quizmaster.')}</li><li>{tr('Een bijnaam. Een selfie mag, maar hoeft niet.', 'A nickname. A selfie is optional.')}</li></ul></div>
        </div>
        <div className="promo-faq">{faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      </section>
      <section className="promo-final">
        <div className="promo-wrap"><p className="promo-kicker">{tr('Volgende stap', 'Next step')}</p><h2>{tr('Meedoen of zelf organiseren.', 'Join, or host your own.')}</h2><div className="promo-actions"><a className="promo-button promo-primary" href={join}>{tr('Meedoen met een quiz', 'Join a quiz')} →</a><a className="promo-button" href={login}>{tr('Inloggen als quizmaster', 'Sign in as quizmaster')}</a></div><p className="promo-small">{tr('Quizmastertoegang op uitnodiging of na goedkeuring. Geen account nodig voor deelnemers.', 'Quizmaster access by invitation or after approval. No account needed for players.')}</p></div>
      </section>
    </main>
    <footer className="promo-footer promo-wrap"><a className="promo-logo" href="/">ROUNDMATES</a><p>{tr('Quizspel voor vriendengroepen. De demo’s bevatten fictieve deelnemers.', 'A quiz game for groups of friends. The demos use fictional players.')}</p><a href="#deelnemers">{tr('Uitleg & privacy', 'Guide & privacy')}</a><a href="/?host=admin&tab=quizmasters">{tr('Quizmaster uitnodigen', 'Invite a quizmaster')}</a><a href={`${login}&request=1`}>{tr('Quizmaster worden', 'Become a quizmaster')}</a><a href={join}>{tr('Meedoen', 'Join')} ↗</a></footer>
  </div>;
}
