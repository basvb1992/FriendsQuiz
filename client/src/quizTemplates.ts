import type { Quiz, QuizQuestion, QuizRound, Theme } from './api';

function question(text: string, mode: QuizQuestion['mode'], answers: string[] = [], seconds = 30): QuizQuestion {
  return { text, mode, answers, seconds, doublePoints: false, unanimityBonus: false, excludedNames: [] };
}

function trivia(text: string, answers: string[], correctAnswer: string): QuizQuestion {
  return { ...question(text, 'trivia', answers, 20), correctAnswer };
}

function round(name: string, description: string, ...questions: QuizQuestion[]): QuizRound {
  return { name, description, multiplier: 1, questions };
}

function quiz(title: string, theme: Theme, ...rounds: QuizRound[]): Quiz {
  return { title, theme, draft: true, anonymous: true, hostVotes: false, doubleFinale: false, rounds };
}

// Friend quizzes default to open voting; trivia stays anonymous.
function friendsQuiz(title: string, theme: Theme, ...rounds: QuizRound[]): Quiz {
  return { ...quiz(title, theme, ...rounds), anonymous: false };
}

export const quizTemplates = [
  {
    description: 'Borrelquiz voor volwassenen, ook alcoholvrij. Groepsstemmen, ervaringsvoorspellingen en dilemma’s; geen drinkstraffen.',
    descriptionEn: 'Social quiz for adults, also alcohol-free. Group votes, experience predictions and dilemmas; no drinking penalties.',
    create: (): Quiz => ({
      ...quiz('Borrelavond (18+)', 'lounge',
        round('Wie van jullie?', 'Kies wie erbij past. Houd het luchtig; niemand hoeft iets uit te leggen.',
          question('Wie zou van de woonkamer de beste mini-discotheek maken?', 'majority'),
          question('Wie verzint het meest overtuigende verhaal bij een vergeten verjaardag?', 'majority'),
          question('Wie zou de groep redden met een briljant plan B?', 'majority'),
          question('Wie regelt de lekkerste snacks voor een spontane avond?', 'majority')),
        round('Nog nooit?', 'Voorspel wat de meeste mensen zouden antwoorden. Dit is geen persoonlijke bekentenis.',
          question('Voorspel de groep: ik heb nog nooit naar iemand gezwaaid die een ander bedoelde.', 'poll', ['Wel eens', 'Nog nooit']),
          question('Voorspel de groep: ik heb nog nooit een bericht naar de verkeerde chat gestuurd.', 'poll', ['Wel eens', 'Nog nooit']),
          question('Voorspel de groep: ik heb nog nooit een lied vol overtuiging verkeerd meegezongen.', 'poll', ['Wel eens', 'Nog nooit']),
          question('Voorspel de groep: ik heb nog nooit iets gezocht dat ik al in mijn hand had.', 'poll', ['Wel eens', 'Nog nooit'])),
        round('Kies je kant', 'Voorspel de meerderheid. Sluit af met een verzonnen toast; proeven of drinken hoeft niet.',
          question('Wat kiest de groep: een jaar lang altijd karaoke of altijd een pubquiz?', 'poll', ['Altijd karaoke', 'Altijd pubquiz']),
          question('Wat kiest de groep: alleen nog onverwachte uitjes of alles perfect gepland?', 'poll', ['Onverwachte uitjes', 'Perfect gepland']),
          question('Wat kiest de groep: een eigen foodtruck of een eigen muziekpodium?', 'poll', ['Foodtruck', 'Muziekpodium']),
          question('Bedenk een toast op onze groep, zonder iemand voor schut te zetten.', 'open', [], 45))),
      socialMode: true,
      answerStyle: 'classic',
      revealStyle: 'flip',
    }),
  },
  {
    description: 'Stem op vrienden, voorspel de meerderheid en bedenk samen de grappigste antwoorden.',
    descriptionEn: 'Vote for friends, predict the majority and come up with funny answers together.',
    create: () => friendsQuiz('Vriendenavond', 'party',
      round('Wie van jullie?', 'Kies de speler die het beste bij de vraag past.',
        question('Wie zou van een gemiste trein alsnog een leuk avontuur maken?', 'majority'),
        question('Wie zou op een rommelmarkt met de beste vondst thuiskomen?', 'majority'),
        question('Wie zou het beste een geheime verrassingsavond organiseren?', 'majority')),
      round('Op één lijn?', 'Voorspel welke keuze de meeste stemmen krijgt.',
        question('Wat is de beste afsluiter van een vriendenweekend?', 'poll', ['Een uitgebreid ontbijt', 'Een laatste spelletje', 'Samen uitwaaien', 'Een groepsfoto']),
        question('Welk talent zou de groep het liefst in één dag leren?', 'poll', ['Dansen', 'Verse pasta maken', 'Gitaar spelen', 'Goocheltrucs doen']),
        question('Welke snack kiezen we voor een filmavond?', 'poll', ['Popcorn', 'Nacho’s', 'Chocolade', 'Chips'])),
      round('Verzin het maar', 'Stuur iets origineels in en stem daarna op je favoriet.',
        question('Hoe zou een spelshow over onze vriendengroep heten?', 'open', [], 45),
        question('Bedenk een nieuwe feestdag die deze groep elk jaar zou vieren.', 'open', [], 45),
        question('Welke zin zou op het officiële T-shirt van onze groep staan?', 'open', [], 45))),
  },
  {
    description: 'Van wereldsteden tot eten en aardrijkskunde. Inclusief een volgordefinale.',
    descriptionEn: 'World cities, food and geography, with an ordering round to finish.',
    create: () => quiz('Wereldreis', 'classic',
      round('Stedentrip', 'Herken de steden aan hun bouwwerken en ligging.',
        trivia('In welke stad staat de Sagrada Família?', ['Lissabon', 'Barcelona', 'Rome', 'Athene'], 'Barcelona'),
        trivia('Welke rivier stroomt door Boedapest?', ['Rijn', 'Donau', 'Seine', 'Elbe'], 'Donau'),
        trivia('Wat is de hoofdstad van Canada?', ['Toronto', 'Vancouver', 'Ottawa', 'Montréal'], 'Ottawa')),
      round('Aan tafel', 'Proef de wereld zonder je stoel te verlaten.',
        trivia('Welk ingrediënt geeft guacamole zijn basis?', ['Komkommer', 'Avocado', 'Spinazie', 'Courgette'], 'Avocado'),
        trivia('Wat is het hoofdingrediënt van klassieke hummus?', ['Rode linzen', 'Tuinbonen', 'Kikkererwten', 'Witte bonen'], 'Kikkererwten'),
        trivia('Uit welk land komt de soep tom yum?', ['Japan', 'Vietnam', 'India', 'Thailand'], 'Thailand')),
      round('Kaart op tafel', 'Sleep de antwoorden naar de juiste volgorde.',
        question('Zet deze steden van west naar oost.', 'ranking', ['Lissabon', 'Madrid', 'Rome', 'Athene'], 40),
        question('Zet deze steden van noord naar zuid.', 'ranking', ['Oslo', 'Kopenhagen', 'Berlijn', 'Wenen'], 40),
        question('Zet deze oceanen op oppervlakte, van groot naar klein.', 'ranking', ['Stille Oceaan', 'Atlantische Oceaan', 'Indische Oceaan', 'Noordelijke IJszee'], 40))),
  },
  {
    description: 'Kennisvragen over het witte doek, instrumenten en muziek, zonder audiofragmenten.',
    descriptionEn: 'Film and music trivia you can play without audio clips.',
    create: () => quiz('Muziek & film', 'neon',
      round('Op het witte doek', 'Een ronde over film en filmtechniek.',
        trivia('Welke haaiensoort speelt de hoofdrol in Jaws?', ['Hamerhaai', 'Witte haai', 'Walvishaai', 'Verpleegsterhaai'], 'Witte haai'),
        trivia('Hoe heet de techniek waarbij je beweegbare figuren beeld voor beeld fotografeert?', ['Stop-motion', 'Slow motion', 'Time-lapse', 'Live action'], 'Stop-motion'),
        trivia('Welk land organiseert het filmfestival van Cannes?', ['Italië', 'Spanje', 'Frankrijk', 'Zwitserland'], 'Frankrijk')),
      round('Hoor je het al?', 'Kennisvragen over instrumenten en muziek.',
        trivia('Hoeveel snaren heeft een standaardviool?', ['Drie', 'Vier', 'Vijf', 'Zes'], 'Vier'),
        trivia('Welk instrument hoort bij de houtblazers?', ['Trompet', 'Trombone', 'Klarinet', 'Tuba'], 'Klarinet'),
        trivia('Wie componeerde De vier jaargetijden?', ['Bach', 'Mozart', 'Vivaldi', 'Beethoven'], 'Vivaldi')),
      round('De aftiteling', 'Zet releases en instrumenten in volgorde.',
        question('Zet deze films op jaar van eerste release, van oud naar nieuw.', 'ranking', ['Jaws', 'Jurassic Park', 'Finding Nemo', 'Inside Out'], 40),
        question('Zet deze strijkinstrumenten van hoogste naar laagste register.', 'ranking', ['Viool', 'Altviool', 'Cello', 'Contrabas'], 40),
        question('Welke filmsoort kiest de meerderheid voor de volgende filmavond?', 'poll', ['Komedie', 'Mysterie', 'Animatie', 'Sciencefiction']))),
  },
  {
    description: 'Een winterquiz met feesttradities, kalenderkennis en een luchtige afsluiter.',
    descriptionEn: 'A winter quiz with holiday traditions, calendar trivia and a lighthearted finish.',
    create: () => quiz('Feestdagen', 'party',
      round('Wintertradities', 'Ken je deze feestelijke gewoontes?',
        trivia('Met welk land wordt de traditie van twaalf druiven eten om middernacht vooral geassocieerd?', ['Spanje', 'Noorwegen', 'Griekenland', 'Ierland'], 'Spanje'),
        trivia('Hoeveel kaarsen staan er traditioneel op een adventskrans?', ['Twee', 'Drie', 'Vier', 'Vijf'], 'Vier'),
        trivia('Hoe heet oudejaarsavond in Schotland?', ['Hogmanay', 'Samhain', 'Burns Night', 'Beltane'], 'Hogmanay')),
      round('Tegen de klok', 'Vragen over datums, tijd en de jaarwisseling.',
        trivia('Hoeveel minuten zitten er in het laatste uur van het jaar?', ['30', '45', '60', '90'], '60'),
        trivia('Welke datum heeft februari extra in een schrikkeljaar?', ['28 februari', '29 februari', '30 februari', '1 maart'], '29 februari'),
        question('Zet deze dagen op volgorde, van vroeg naar laat binnen één kalenderjaar.', 'ranking', ['Nieuwjaarsdag', 'Koningsdag', 'Eerste kerstdag', 'Oudejaarsavond'], 40)),
      round('Op naar volgend jaar', 'Eindig met een voorspelling en een creatieve inzending.',
        question('Wat past volgens de meeste spelers bij een perfecte winteravond?', 'poll', ['Bordspel', 'Film', 'Winterwandeling', 'Samen koken']),
        question('Wie zou het meest originele goede voornemen bedenken?', 'majority'),
        question('Bedenk een toast op het nieuwe jaar in één korte zin.', 'open', [], 45))),
  },
];
