import { tr } from './language';

export const joinPath = '/?join=1';
export const loginPath = '/?host=dashboard';

export const steps = [
  {
    title: tr('Tv aan', 'TV on'),
    text: tr('De quizmaster opent de tv-weergave op een groot scherm. Daar staat een QR-code met een kamercode, en wie al aan tafel zit.',
      'The quizmaster opens the TV view on a big screen. It shows a QR code with a room code, and who is already at the table.'),
    screen: 'lobby',
  },
  {
    title: tr('Scan de code', 'Scan the code'),
    text: tr('Iedereen scant de code of typt de kamercode, kiest een naam en een gezicht en schuift aan. Geen app, geen account.',
      'Everyone scans the code or types the room code, picks a name and a face and takes a seat. No app, no account.'),
    screen: 'join',
  },
  {
    title: tr('Kies', 'Choose'),
    text: tr('Een vraag gaat open. Iedereen kiest op de eigen telefoon, daarna verschijnt de uitslag op het grote scherm.',
      'A question opens. Everyone chooses on their own phone, then the result appears on the big screen.'),
    screen: 'vote',
  },
] as const;

export const videos = {
  'join-and-vote': {
    ratio: '390 / 844', label: tr('Demo: meedoen en stemmen', 'Demo: joining and voting'),
    title: tr('Meedoen en stemmen op je telefoon', 'Joining and voting on your phone'),
    text: tr('Je ziet: een deelnemer opent de kamerlink, kiest de naam Noor en een gezicht, schuift aan tafel en tikt een antwoord aan zodra de quizmaster de vraag opent. Per vraag telt één stem.',
      'You see: a player opens the room link, picks the name Noor and a face, takes a seat and taps an answer once the quizmaster opens the question. One vote counts per question.'),
  },
  minigames: {
    ratio: '390 / 844', label: tr('Demo: minigames', 'Demo: mini-games'),
    title: tr('Twee minigames tussen de vragen', 'Two mini-games between questions'),
    text: tr('Je ziet: Kleurkolder en Banaanreflex op de telefoon van één speler. Na de onthulling verschijnen de verdiende punten en de tussenstand. Het bord van de andere spelers blijft verborgen.',
      'You see: Color chaos and Banana reflex on one player’s phone. After the reveal the earned points and the standings appear. Other players’ boards stay hidden.'),
  },
  'reveal-and-recap': {
    ratio: '16 / 9', label: tr('Demo: onthulling en hoogtepunten', 'Demo: reveal and highlights'),
    title: tr('Het tv-scherm, van aan tafel tot hoogtepunten', 'The TV screen, from the table to the highlights'),
    text: tr('Je ziet: wie er aan tafel zit, een groepsvraag en een kennisvraag, de onthulde stemverdeling, de tussenstand, het podium en de hoogtepunten van de avond. Anonieme stemmen worden niet aan spelers gekoppeld.',
      'You see: who is at the table, a group question and a trivia question, the revealed vote split, the standings, the podium and the highlights of the night. Anonymous votes are not attributed to players.'),
  },
  'reveal-styles': {
    ratio: '16 / 9', label: tr('Demo: antwoordstijlen en onthullingen', 'Demo: answer styles and reveals'),
    title: tr('Vier stijlen, vier onthullingen', 'Four styles, four reveals'),
    text: tr('Je ziet: dezelfde vraag in Letters met drumroll, Zeepbellen met wedstrijd, Gezocht met omgedraaide kaarten en Arcade met fruitkast. Elke onthulling eindigt met dezelfde winnaar.',
      'You see: the same question in Letters with a drumroll, Bubbles with a race, Wanted with flipped cards and Arcade with a slot machine. Every reveal ends with the same winner.'),
  },
  editor: {
    ratio: '1440 / 900', label: tr('Demo: een quiz samenstellen', 'Demo: building a quiz'),
    title: tr('Een quiz samenstellen', 'Building a quiz'),
    text: tr('Je ziet: de quizeditor met een titel, de keuze voor antwoordweergave en onthulling met voorbeeld, een eerste vraag, een minigame uit de bibliotheek en het voorbeeld van de hele quiz.',
      'You see: the quiz editor with a title, the choice of answer display and reveal with a preview, a first question, a mini-game from the library and the preview of the whole quiz.'),
  },
  admin: {
    ratio: '1440 / 900', label: tr('Demo: beheerderspagina', 'Demo: administrator console'),
    title: tr('Quizmasters goedkeuren en de huisstijl instellen', 'Approving quizmasters and setting the look'),
    text: tr('Je ziet: het overzicht met alleen aantallen, twee aanvragen van fictieve quizmasters (één goedgekeurd, één afgewezen), de lijst met quizmasters en de huisstijl-instellingen met voorbeeld.',
      'You see: the overview with counts only, two requests from fictional quizmasters (one approved, one declined), the quizmaster list and the appearance settings with a preview.'),
  },
} as const;

export type VideoId = keyof typeof videos;

export const occasions = [
  {
    title: tr('Vriendenavond', 'Friends night'), mate: 'mate-01', fill: '#FF7A98',
    text: tr('Eén tv, één bank, ieders telefoon. Begin met het sjabloon Vriendenavond of schrijf zelf vragen als ‘Wie boekt als eerste een wereldreis?’.',
      'One TV, one couch, everyone’s phone. Start with the Friends night template or write your own questions like “Who would book a round-the-world trip first?”.'),
  },
  {
    title: tr('Verjaardag', 'Birthday'), mate: 'mate-11', fill: '#FFC94D',
    text: tr('Een quiz over de jarige: wie weet het meest, wie koos het gekste antwoord? Je schrijft de vragen zelf en kunt er foto’s bij zetten.',
      'A quiz about the birthday person: who knows the most, who picked the oddest answer? You write the questions yourself and can add photos.'),
  },
  {
    title: tr('Reünie', 'Reunion'), mate: 'mate-04', fill: '#8FC8FF',
    text: tr('Vragen over vroeger en nu, ook voor mensen die elkaar lang niet zagen. Wie is het meest veranderd, wie zat altijd vooraan?',
      'Questions about then and now, also for people who have not seen each other in a long time. Who changed the most, who always sat in front?'),
  },
  {
    title: tr('Oud en nieuw', 'New Year’s Eve'), mate: 'mate-12', fill: '#C4A9FF',
    text: tr('Blik terug op het jaar en laat iedereen anoniem een voorspelling insturen met een open vraag. Daarna stemt de groep welke het meest klinkt als jullie.',
      'Look back on the year and let everyone submit an anonymous prediction with an open question. Then the group votes on which one sounds most like you.'),
  },
] as const;

export const questionTypes = [
  {
    label: tr('Groepsvraag', 'Group question'), example: tr('Wie boekt als eerste een wereldreis?', 'Who would book a round-the-world trip first?'),
    text: tr('Iedereen kiest een vriend of een eigen antwoord. De keuzes met de meeste stemmen scoren.', 'Everyone picks a friend or a custom answer. The options with the most votes score.'),
  },
  {
    label: tr('Kennisvraag', 'Trivia'), example: tr('Welke stad was ons eerste weekendje weg?', 'Which city was our first weekend away?'),
    text: tr('Eén goed antwoord, vooraf vastgelegd. Alleen wie dat kiest scoort.', 'One correct answer, fixed beforehand. Only players who pick it score.'),
  },
  {
    label: tr('Open antwoorden', 'Open answers'), example: tr('Wat wordt ons volgende uitje?', 'Where should our next outing be?'),
    text: tr('Iedereen stuurt anoniem een idee in. De quizmaster keurt ze goed, daarna stemt de groep.', 'Everyone submits an idea anonymously. The quizmaster approves them, then the group votes.'),
  },
  {
    label: tr('Volgordevraag', 'Ranking'), example: tr('Welke herinnering kwam het eerst?', 'Which memory came first?'),
    text: tr('Zet de antwoorden op volgorde. De hele volgorde moet kloppen.', 'Put the answers in order. The whole order must be right.'),
  },
] as const;

export const scoring = [
  [tr('Groepsvraag', 'Group question'), tr('De keuzes met de meeste stemmen scoren; bij een gelijke stand scoren alle gedeelde winnaars. Zonder stemmen is er geen winnaar. Optioneel: één bonuspunt als iedereen hetzelfde kiest.',
    'The options with the most votes score; with a tie all shared winners score. With no votes there is no winner. Optional: one bonus point when everyone picks the same.')],
  [tr('Kennisvraag', 'Trivia'), tr('Het juiste antwoord staat vooraf vast. Alleen wie dat kiest scoort. Een optionele snelheidsbonus geeft één punt extra in de eerste helft van de tijd.',
    'The correct answer is fixed beforehand. Only players who pick it score. An optional speed bonus adds one point in the first half of the time.')],
  [tr('Open antwoorden', 'Open answers'), tr('Deelnemers sturen anoniem een idee in. De quizmaster keurt de inzendingen goed, daarna stemt iedereen op de keuzes.',
    'Players submit an idea anonymously. The quizmaster approves the entries, then everyone votes on the options.')],
  [tr('Volgordevraag', 'Ranking'), tr('Deelnemers zetten de antwoorden op volgorde. De hele volgorde moet kloppen om te scoren.',
    'Players put the answers in order. The whole order must be right to score.')],
] as const;

export const games = [
  ['banana', 'Banaanreflex', 'Banana reflex', 30, tr('Tik zodra de banaan verschijnt. Te vroeg tikken beëindigt je poging.', 'Tap when the banana appears. Tapping too early ends your attempt.')],
  ['zen', 'Zeven seconden zen', 'Seven seconds of zen', 30, tr('Tel zeven seconden in je hoofd, zonder klok.', 'Count seven seconds in your head, without a clock.')],
  ['parade', 'De gekke optocht', 'The silly parade', 60, tr('Onthoud zes voorwerpen en tik ze in dezelfde volgorde.', 'Remember six objects and tap them in the same order.')],
  ['colour', 'Kleurkolder', 'Color chaos', 60, tr('Kies de kleur van de inkt, niet wat het woord zegt.', 'Choose the colour of the ink, not what the word says.')],
  ['duck', 'De vreemde eend', 'The odd duck', 60, tr('Vind in acht vakjesvelden het voorwerp dat niet bij de rest hoort.', 'Find the odd one out in eight grids.')],
  ['whack', 'Eend meppen', 'Duck-a-tap', 45, tr('Tik de eend, niet een leeg gat. Tien kansen.', 'Tap the duck, not an empty hole. Ten chances.')],
  ['socks', 'Sokkenchaos', 'Lost socks', 90, tr('Vind zes paren met hoogstens 24 omdraaiingen.', 'Find six pairs in at most 24 flips.')],
  ['maze', 'Verdwaalde feestganger', 'Lost party guest', 90, tr('Loop door het doolhof naar het feest.', 'Walk through the maze to the party.')],
  ['suitcases', 'Kofferkomedie', 'Luggage shuffle', 60, tr('Zet acht koffers van licht naar zwaar.', 'Arrange eight suitcases from light to heavy.')],
  ['sandwich', 'Broodje bizar', 'Absurd sandwich', 60, tr('Bouw het broodje in de volgorde van het rare recept.', 'Build the sandwich in the order of the strange recipe.')],
  ['price', 'Prijsgevoel', 'Price sense', 45, tr('Schat een fictieve prijs met drie prijsaanwijzingen. Geen echte winkel of aankoop.', 'Estimate a fictional price using three price clues. No real shop or purchase.')],
  ['blitz', 'Bliksemrangschikking', 'Lightning timeline', 60, tr('Zet drie gebeurtenissen van vroeger naar later met pijlen, niet door slepen.', 'Order three events from earliest to latest using arrow buttons, not dragging.')],
] as const;

export const limits = [
  [tr('Casten naar de tv: in voorbereiding', 'Casting to the TV: in preparation'), tr('De tv-weergave is een webpagina. Open hem in een tv-browser of spiegel het scherm van een laptop of telefoon. Een Chromecast-ontvanger is gebouwd, maar nog niet geregistreerd en alleen met een simulatie getest; AirPlay kan alleen via schermspiegeling.',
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
] as const;

export const faqs = [
  [tr('Zijn er voorbeeldquizzen beschikbaar?', 'Are example quizzes available?'), tr('Ja. In de quizbibliotheek staan 25 aanpasbare voorbeelden: vijf per onderwerp Vriendenavond, Wereldreis, Muziek & film, Feestdagen en Borrelavond (18+). Kies een onderwerp onder Kies een quizsjabloon. Elk voorbeeld bevat drie rondes met negen vragen, of twaalf bij de borrelquizzen. Je opent een eigen bewerkbare kopie; die wordt pas bewaard als je opslaat of publiceert. De vragen zijn Nederlandstalig en het visuele thema kun je zelf aanpassen.',
    'Yes. The quiz library has 25 customizable examples: five each for Friends night, World travel, Music & film, Holidays and Social evening (18+). Select a topic under Choose a quiz template. Each example has three rounds with nine questions, or twelve for social quizzes. You open your own editable copy, saved only when you save or publish it. Questions are in Dutch and you can change the visual theme yourself.')],
  [tr('Is er ook een borrelquiz?', 'Is there a social quiz edition?'), tr('Ja: kies het sjabloon Borrelavond (18+) of zet Borrelspel (18+) aan in de quizeditor. Het sjabloon bevat groepsvragen, ervaringsvoorspellingen, dilemma’s en een verzonnen toast. De optie herschrijft je eigen vragen niet. Alcoholvrij werkt precies hetzelfde. Er zijn geen drinkstraffen, hoeveelheden of punten voor drinken. Het Lounge-thema is ook los te gebruiken. Spreek grenzen af en laat een vraag gerust verlopen.',
    'Yes: choose the Borrelavond (18+) template or enable Social edition (18+) in the quiz editor. The template includes group questions, experience predictions, dilemmas and an invented toast. The option does not rewrite your own questions. Alcohol-free works exactly the same. There are no drinking penalties, quantities or points for drinking. The Lounge theme can also be used independently. Agree on boundaries and feel free to let a question expire.')],
  [tr('Wat doen we tussen de borrelvragen?', 'What can we do between social questions?'), tr('De quizmaster kan onder Meer opties zes borrelrituelen tonen: een korte toast, een ervaringsvoorspelling, een dilemma, een grappige begroeting, een caféfantasie of samen proosten. Ze verschijnen op telefoons en tv en stoppen bij de volgende quizvraag. Geen punten, drinkopdrachten of verplichte deelname; alcoholvrij of zonder drankje werkt ook.',
    'Under More options the host can show six social rituals: a short toast, an experience prediction, a dilemma, a funny greeting, a café fantasy or saying cheers together. They appear on phones and TV and close at the next quiz question. No points, drinking tasks or required participation; alcohol-free or no drink works too.')],
  [tr('Moet iedereen iets installeren?', 'Does everyone have to install something?'), tr('Nee. Spelers openen de quiz in de browser van hun telefoon, zonder app, zonder account en zonder e-mailadres. Een stabiele internetverbinding is wel nodig. Toevoegen aan je beginscherm is optioneel; offline spelen wordt niet ondersteund.',
    'No. Players open the quiz in their phone’s browser, without an app, an account or an email address. A stable internet connection is required. Adding it to your home screen is optional; offline play is not supported.')],
  [tr('Is er wachtmuziek?', 'Is there lobby music?'), tr('Ja. De quizmaster kiest de eigen Roundmates-melodie, een directe openbare HTTPS-audiolink of stilte, in de editor of onder Meer opties in de lobby. Start bewust op de tv óf het apparaat van de quizmaster, niet op allebei. Telefoons van deelnemers spelen niets. Er zijn pauze- en volumeknoppen; muziek stopt bij de quizstart. Gebruik muziek die je mag afspelen, geen Spotify- of YouTube-pagina.',
    'Yes. The host chooses the original Roundmates tune, a direct public HTTPS audio link or silence, in the editor or under More options in the lobby. Explicitly start on the TV or the host device, not both. Players’ phones stay silent. Pause and volume controls are available; music stops at quiz start. Use music you have permission to play, not a Spotify or YouTube page.')],
  [tr('Wie ziet mijn stem?', 'Who sees my vote?'), tr('Dat kiest de quizmaster per quiz. Standaard stem je open: na de uitslag zien jullie wie wat koos. Bij anoniem stemmen blijven stemmen anoniem, ook in de terugblik. De quizmaster kan daarnaast per vraag stemnamen, stemavatars en persoonlijke uitlichting uitzetten. Je naam, score en optionele foto zien mensen in de kamer altijd; gebruik gerust een bijnaam. Deel geen persoonlijke of gevoelige informatie in open antwoorden.',
    'The quizmaster chooses this per quiz. By default voting is open: after the result you can see who picked what. With anonymous voting, votes stay anonymous, also in the review. The host can additionally hide voter names, voter avatars and personal callouts per question. People in the room always see your name, score and optional photo; a nickname is fine. Do not share personal or sensitive information in open answers.')],
  [tr('Kan ik de uitslag delen?', 'Can I share the result?'), tr('Na de finale kun je bewust een anonieme avondkaart kopiëren. Die bevat alleen het aantal spelers, gespeelde vragen en spellen, gezamenlijke punten en de openbare Roundmates-link. Geen namen, antwoorden, individuele scores of kamerlinks. Bij een geblokkeerd klembord kun je de tekst zelf selecteren.',
    'After the finale you can explicitly copy an anonymous evening card. It contains only the player count, played questions and games, combined points and the public Roundmates link. No names, answers, individual scores or room links. If clipboard access is blocked, select the text manually.')],
  [tr('Hoe word ik quizmaster?', 'How do I become a quizmaster?'), tr('Er zijn twee wegen. Een beheerder kan je een uitnodigingscode geven: open Inloggen, kies Uitnodigingscode gebruiken en maak een wachtwoord. Of je vraagt hieronder een avond aan, zolang aanvragen openstaan. De beheerder beslist en je krijgt geen e-mail; probeer later opnieuw in te loggen. Elke quizmaster is handmatig goedgekeurd.',
    'There are two routes. An administrator can give you an invitation code: open Sign in, choose Redeem an invitation code and create a password. Or you request a night below, while requests are open. The administrator decides and you get no email; try signing in again later. Every quizmaster is approved by hand.')],
  [tr('Werkt het met 20 mensen?', 'Does it work with 20 people?'), tr('Ja. Een kamer ondersteunt 2 tot 50 spelers en iedereen antwoordt op de eigen telefoon. Je kunt individueel spelen of 2 tot 6 teams instellen. Het is nog niet op een echt evenement getest, alleen met gesimuleerde spelers: doe vooraf een proefronde met jullie eigen wifi en tv.',
    'Yes. A room supports 2 to 50 players and everyone answers on their own phone. You can play individually or set up 2 to 6 teams. It has not been tested at a real event yet, only with simulated players: run a rehearsal first with your own Wi-Fi and TV.')],
  [tr('Wat moet ik als deelnemer doen?', 'What do I do as a player?'), tr('Wacht op de QR-code of kamercode van de quizmaster. Open Meedoen, vul de code in en kies je naam. Wacht in de lobby tot de quizmaster begint. Stem voordat de timer afloopt; je eerste geaccepteerde stem telt. De quizmaster onthult de uitslag.',
    'Wait for the quizmaster’s QR or room code. Open Join, enter the code and choose your name. Wait in the lobby until the quizmaster starts. Vote before the timer ends; your first accepted vote counts. The quizmaster reveals the results.')],
  [tr('Hoe werken de punten en jokers?', 'How do points and jokers work?'), tr('De score hangt af van het vraagtype en de ingestelde regels. Een ronde kan de punten met 1 tot 5 vermenigvuldigen. Een joker verdubbelt wat je op die vraag verdient en is ook bij een fout antwoord verbruikt. Dubbele punten voor de finale worden niet bovenop dubbele punten van een vraag gestapeld. Zonder stemmen is er geen winnaar.',
    'Scoring depends on the question type and configured rules. A round can multiply points by 1 to 5. A joker doubles what you earn on that question and is consumed even with a wrong answer. Double finale points do not stack on top of a question’s double points. With no votes there is no winner.')],
  [tr('Is een tv verplicht?', 'Is a TV required?'), tr('Nee. Het helpt wel om de uitslag samen op een groot scherm te zien. Open de tv-weergave in een tv-browser, of spiegel een laptop naar de tv. Casten met Chromecast is in voorbereiding; AirPlay werkt alleen via schermspiegeling. De quizmaster keurt de koppeling goed. Test het scherm en eventuele media vóór de avond.',
    'No. It does help to see the results together on a big screen. Open the TV view in a TV browser, or mirror a laptop to the TV. Casting with Chromecast is in preparation; AirPlay only works through screen mirroring. The quizmaster approves pairing. Test the screen and any media before your event.')],
  [tr('Wat zijn minigames en tellen ze mee?', 'What are mini-games and do they count?'), tr('Minigames zijn korte spelletjes op je eigen telefoon, bijvoorbeeld reflexen, geheugen of kleuren herkennen. De quizmaster kiest of en waar ze in de quiz staan. Je speelt elk spel één keer. De punten (0 tot 3 basispunten, keer de rondevermenigvuldiger) tellen mee voor de stand. Tot de onthulling zien tv en quizmaster alleen hoeveel spelers klaar zijn. Een spel duurt nooit langer dan vijf minuten.',
    'Mini-games are short games on your own phone, such as reflexes, memory or recognising colours. The quizmaster chooses whether and where they appear in the quiz. You play each game once. The points (0 to 3 base points, times the round multiplier) count towards the standings. Until the reveal, the TV and quizmaster only see how many players are done. A game never lasts longer than five minutes.')],
  [tr('Wat als ik mijn tab sluit of later aansluit?', 'What if I close my tab or join late?'), tr('Open dezelfde kamerlink in dezelfde browser om je deelname en score te herstellen. Wis je browsergegevens niet en wissel niet van browser of apparaat. Als een vraag al loopt, kun je vanaf de volgende vraag stemmen. Laat de quizmaster helpen als je niet kunt aansluiten.',
    'Reopen the same room link in the same browser to restore your player and score. Do not clear browser data or switch browsers or devices. If a question is already in progress, you can vote from the next question. Ask the quizmaster for help if you cannot join.')],
  [tr('Hoe lang blijven onze gegevens bewaard?', 'How long is our data kept?'), tr('De quizmaster kan de hele sessie met deelnemersgegevens verwijderen. Afgeronde sessies worden vanaf 90 dagen automatisch opgeruimd; onafgeronde sessies na zeven dagen zonder activiteit. Profielfoto’s horen alleen bij de sessie. Quizfoto’s blijven in de opgeslagen quiz totdat die wordt verwijderd; deel alleen foto’s waarvoor je toestemming hebt.',
    'The quizmaster can delete the entire session and participant data. Finished sessions are automatically cleaned up from 90 days; unfinished sessions after seven inactive days. Profile photos belong only to the session. Quiz photos remain in saved quizzes until deletion; share only photos you have permission to use.')],
  [tr('Kan ik eerdere antwoorden terugkijken?', 'Can I review earlier answers?'), tr('Tijdens het spel ziet de quizmaster Eerdere uitslagen voor al onthulde vragen. Na afloop kunnen deelnemers Alle antwoorden terugkijken openen op hun telefoon; het tv-scherm toont het podium en de hoogtepunten. Niet-onthulde vragen blijven verborgen. Oudere sessies kunnen minder details bevatten; dat wordt duidelijk aangegeven.',
    'During play, the quizmaster sees Earlier results for revealed questions. After the game, players can open Review all answers on their phone; the TV shows the podium and the highlights. Unrevealed questions remain hidden. Older sessions may contain fewer details; the app says so explicitly.')],
  [tr('Kan ik de quiz in het Engels spelen?', 'Can I play the quiz in English?'), tr('De interface heeft een Nederlandse en een Engelse versie; wissel met de taalknop. Vragen en antwoorden worden niet vertaald: de quizmaster schrijft ze in de taal van de groep.',
    'The interface has a Dutch and an English version; switch with the language button. Questions and answers are not translated: the quizmaster writes them in the group’s language.')],
] as const;

export const checklist = [
  tr('Een opgeladen telefoon met een recente browser.', 'A charged phone with a recent browser.'),
  tr('Een stabiele wifi- of mobiele verbinding.', 'A stable Wi-Fi or mobile connection.'),
  tr('De QR of kamercode van jouw quizmaster.', 'The QR or room code from your quizmaster.'),
  tr('Een bijnaam. Een selfie mag, maar hoeft niet.', 'A nickname. A selfie is optional.'),
];
