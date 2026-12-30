import type { QuestionMode, Quiz, QuizQuestion, QuizRound, Theme } from './api';
import { tr, type Language } from './language';

// Evening-ready packs: a hand-written quiz per occasion with tags, sensitivity and pace. Every pack has its own NL, EN and ES
// copy (adapted per language, not translated line by line); the structure (round sizes, question types, answer counts) is shared
// and checked in tests/claims-sync.spec.ts. Duration and question count are derived from the quiz, never typed by hand.
export const packSensitivities = ['light', 'medium', 'spicy'] as const;
export const packPaces = ['relaxed', 'normal', 'fast'] as const;
export type PackSensitivity = typeof packSensitivities[number];
export type PackPace = typeof packPaces[number];
export const packTags = ['friends', 'party', 'laughs', 'birthday', 'weekend', 'travel', 'family', 'all-ages', 'trivia', 'new-year', 'reflection', 'quick', 'creative'] as const;
export type PackTag = typeof packTags[number];

export type EveningPack = {
  id: string;
  title: string;
  description: string;
  tags: PackTag[];
  sensitivity: PackSensitivity;
  pace: PackPace;
  minutes: number;
  questionCount: number;
  quizLanguage: Language;
  create: () => Quiz;
};

type Draft = { mode: QuestionMode; text: string; answers: string[]; correctAnswer?: string };
type DraftRound = [name: string, description: string, ...questions: Draft[]];
type Copy = { title: string; description: string; rounds: DraftRound[] };

const draft = (mode: QuestionMode, text: string, answers: string[] = [], correctAnswer?: string): Draft => ({ mode, text, answers, correctAnswer });
const maj = (text: string) => draft('majority', text);
const poll = (text: string, ...answers: string[]) => draft('poll', text, answers);
const herd = (text: string) => draft('herd', text);
const open = (text: string) => draft('open', text);
const rank = (text: string, ...answers: string[]) => draft('ranking', text, answers);
const trivia = (text: string, correctAnswer: string, ...answers: string[]) => draft('trivia', text, answers, correctAnswer);

const baseSeconds: Record<PackPace, number> = { relaxed: 40, normal: 30, fast: 20 };
function seconds(mode: QuestionMode, pace: PackPace) {
  const base = baseSeconds[pace];
  if (mode === 'open') return base + 15;
  if (mode === 'ranking') return base + 10;
  if (mode === 'trivia') return Math.max(15, base - 5);
  return base;
}

type PackDefinition = {
  id: string;
  theme: Theme;
  tags: PackTag[];
  sensitivity: PackSensitivity;
  pace: PackPace;
  copy: Record<Language, Copy>;
};

function buildQuiz(definition: PackDefinition, quizLanguage: Language): Quiz {
  const copy = definition.copy[quizLanguage];
  const rounds: QuizRound[] = copy.rounds.map(([name, description, ...questions]) => ({
    name, description, multiplier: 1,
    questions: questions.map((item): QuizQuestion => ({
      text: item.text, mode: item.mode, answers: item.answers, seconds: seconds(item.mode, definition.pace),
      doublePoints: false, unanimityBonus: false, excludedNames: [],
      ...(item.correctAnswer ? { correctAnswer: item.correctAnswer } : {}),
    })),
  }));
  return { title: copy.title, theme: definition.theme, language: quizLanguage, draft: true, anonymous: false, hostVotes: false, doubleFinale: false, rounds };
}

// About 15 seconds of reveal and talking per question on top of the answer time, rounded to five minutes.
export function estimateMinutes(quiz: Quiz) {
  const total = quiz.rounds.flatMap(round => round.questions).reduce((sum, item) => sum + item.seconds + 15, 0);
  return Math.max(5, Math.round(total / 60 / 5) * 5);
}

const definitions: PackDefinition[] = [
  {
    id: 'friends-quiz', theme: 'party', tags: ['friends', 'party', 'laughs'], sensitivity: 'light', pace: 'normal',
    copy: {
      nl: {
        title: 'Wie kent jullie écht?',
        description: 'De vriendenquiz voor een gewone avond: stem op elkaar, voorspel de groep en verzin de beste antwoorden.',
        rounds: [
          ['Wie van jullie?', 'Kies de speler die het best bij de vraag past. Gekozen worden is een compliment.',
            maj('Wie komt vaak te laat, maar heeft altijd het beste verhaal?'),
            maj('Wie houdt het langst vol in een stiltewedstrijd?'),
            maj('Wie proeft na één hap welke kruiden erin zitten?'),
            maj('Wie zou na een jaar op een onbewoond eiland het gezelligst zijn gebleven?')],
          ['Voorspel de groep', 'Raad wat de meesten kiezen. Er zijn geen foute antwoorden.',
            poll('Een vrije zaterdag: wat doet de groep het eerst?', 'Uitslapen', 'Eropuit', 'Iets lekkers koken', 'Niks plannen'),
            poll('Welke vakantie kiest de meerderheid?', 'Strand', 'Stedentrip', 'Berghut', 'Lekker thuis blijven'),
            poll('Appen of bellen: wat kiest de groep?', 'Appen', 'Bellen'),
            herd('Noem een liedje waar iedereen aan tafel de tekst van kent.')],
          ['Echt iets voor ons', 'Een ranglijst en twee vragen om samen te lachen.',
            rank('Zet op volgorde van snelst naar langzaamst klaar.', 'Een kopje thee zetten', 'Een pizza bakken', 'Een tent opzetten', 'Een boek uitlezen'),
            open('Welke liefdevolle bijnaam zou je aan iemand uit deze groep geven?'),
            open('Beschrijf onze vriendengroep als filmtitel.')],
        ],
      },
      en: {
        title: 'Who really knows you?',
        description: 'The classic friends quiz for an easy night in: vote for each other, predict the room and come up with the best answers.',
        rounds: [
          ['Most likely to…', 'Pick the player who fits best. Being picked is a compliment.',
            maj('Who is always running late but arrives with the best story?'),
            maj('Who would win a staring contest against a cat?'),
            maj('Who can taste one bite and name every spice in it?'),
            maj('Who would still be good company after a year on a desert island?')],
          ['Read the room', 'Guess what most people pick. There are no wrong answers.',
            poll('A Saturday with nothing planned: what does the group do first?', 'Sleep in', 'Head out', 'Cook something nice', 'Plan nothing'),
            poll('Which holiday would most of you book?', 'Beach', 'City break', 'Mountain cabin', 'A cosy staycation'),
            poll('Text or call: what does the group go for?', 'Text', 'Call'),
            herd('Name a song everyone around the table knows the words to.')],
          ['So us', 'One ranking and two questions to laugh over together.',
            rank('Put these in order from quickest to slowest to finish.', 'Making a cup of tea', 'Baking a pizza', 'Pitching a tent', 'Finishing a novel'),
            open('What affectionate nickname would you give someone in this group?'),
            open('Describe our friend group as a film title.')],
        ],
      },
      es: {
        title: '¿Quién os conoce de verdad?',
        description: 'El concurso de amigos para una noche tranquila: votad unos por otros, adivinad qué piensa el grupo e inventad las mejores respuestas.',
        rounds: [
          ['¿Quién de vosotros?', 'Elige a quien mejor encaje. Que te elijan es un halago.',
            maj('¿Quién llega siempre tarde pero con la mejor historia?'),
            maj('¿Quién aguantaría más en un concurso de no reírse?'),
            maj('¿Quién prueba un bocado y adivina todas las especias?'),
            maj('¿Quién seguiría siendo buena compañía tras un año en una isla desierta?')],
          ['Adivina al grupo', 'Acierta qué elige la mayoría. No hay respuestas malas.',
            poll('Un sábado libre: ¿qué hace primero el grupo?', 'Dormir hasta tarde', 'Salir', 'Cocinar algo rico', 'No planear nada'),
            poll('¿Qué vacaciones elegiría la mayoría?', 'Playa', 'Escapada a una ciudad', 'Cabaña de montaña', 'Quedarse en casa a gusto'),
            poll('¿Mensaje o llamada? ¿Qué prefiere el grupo?', 'Mensaje', 'Llamada'),
            herd('Di una canción cuya letra se sepa toda la mesa.')],
          ['Muy nuestro', 'Una clasificación y dos preguntas para reír juntos.',
            rank('Ordena de lo más rápido a lo más lento de terminar.', 'Preparar un té', 'Hornear una pizza', 'Montar una tienda', 'Acabar una novela'),
            open('¿Qué apodo cariñoso le pondrías a alguien de este grupo?'),
            open('Describe a nuestro grupo de amigos como el título de una película.')],
        ],
      },
    },
  },
  {
    id: 'birthday', theme: 'party', tags: ['birthday', 'party', 'family', 'laughs'], sensitivity: 'light', pace: 'relaxed',
    copy: {
      nl: {
        title: 'Verjaardagsquiz',
        description: 'Voor de jarige en alle gasten: lieve stemmen, een paar feestvragen en een felicitatie van de hele tafel.',
        rounds: [
          ['Voor de jarige', 'Kies wie het best past. Alles blijft lief en luchtig.',
            maj('Wie verzint het origineelste cadeau, ook zonder budget?'),
            maj('Wie maakt van elke verjaardag een feest, ook als het regent?'),
            poll('Wat is de mooiste verjaardagstraditie?', 'Taart met kaarsjes', 'Ontbijt op bed', 'Slingers ophangen', 'Een verrassingsbezoek'),
            herd('Noem iets wat je op elke verjaardag verwacht te zien.')],
          ['Feestkennis', 'Wie weet er wat van verjaardagen?',
            trivia('Welk land staat bekend om piñata’s op verjaardagsfeestjes?', 'Mexico', 'Mexico', 'Zweden', 'Japan', 'Noorwegen'),
            trivia('Wie op 29 februari jarig is, viert dat maar eens in de vier jaar. Hoeveel dagen heeft een schrikkeljaar?', '366', '365', '366', '367', '364'),
            rank('Zet de voorbereidingen op volgorde, van eerst naar laatst.', 'Uitnodigingen sturen', 'Slingers ophangen', 'Taart aansnijden', 'Opruimen')],
          ['De felicitaties', 'Nu mag de jarige even helemaal genieten.',
            poll('Wat wil de jarige vanavond het liefst?', 'Een toost', 'Een liedje', 'Een groepsfoto', 'Een dansje'),
            open('Schrijf in één zin een felicitatie voor de jarige.'),
            open('Wat is jouw mooiste herinnering aan een verjaardag?'),
            maj('Wie appt over tien jaar nog altijd als eerste om te feliciteren?')],
        ],
      },
      en: {
        title: 'Birthday quiz',
        description: 'For the birthday star and every guest: kind votes, a few party questions and a toast from the whole table.',
        rounds: [
          ['For the birthday star', 'Pick whoever fits best. Everything stays warm and light.',
            maj('Who would come up with the most original gift on any budget?'),
            maj('Who turns every birthday into a party, rain or shine?'),
            poll('Which birthday tradition is the best?', 'Cake with candles', 'Breakfast in bed', 'Hanging up bunting', 'A surprise visit'),
            herd('Name something you expect to see at every birthday.')],
          ['Party know-how', 'Who knows their birthday facts?',
            trivia('Which country is famous for piñatas at birthday parties?', 'Mexico', 'Mexico', 'Sweden', 'Japan', 'Norway'),
            trivia('Anyone born on 29 February celebrates the real date once every four years. How many days are in a leap year?', '366', '365', '366', '367', '364'),
            rank('Put the party prep in order, first to last.', 'Send the invitations', 'Hang the bunting', 'Cut the cake', 'Clear up')],
          ['The good wishes', 'Now it is the birthday star’s moment.',
            poll('What would the birthday star love most tonight?', 'A toast', 'A song', 'A group photo', 'A little dance'),
            open('Write a birthday wish in one sentence.'),
            open('What is your favourite birthday memory?'),
            maj('Who will still be first to text a happy birthday in ten years?')],
        ],
      },
      es: {
        title: 'Concurso de cumpleaños',
        description: 'Para el homenajeado y todos los invitados: votos cariñosos, preguntas de fiesta y unas felicitaciones de toda la mesa.',
        rounds: [
          ['Para el cumpleañero', 'Elige a quien mejor encaje. Todo con cariño y buen humor.',
            maj('¿Quién se inventaría el regalo más original con cualquier presupuesto?'),
            maj('¿Quién convierte cada cumpleaños en una fiesta, llueva o truene?'),
            poll('¿Cuál es la mejor tradición de cumpleaños?', 'Tarta con velas', 'Desayuno en la cama', 'Colgar guirnaldas', 'Una visita sorpresa'),
            herd('Di algo que esperas ver en todos los cumpleaños.')],
          ['Saber de fiestas', '¿Quién sabe de cumpleaños?',
            trivia('¿En qué país es muy típica la piñata en las fiestas de cumpleaños?', 'México', 'México', 'Suecia', 'Japón', 'Noruega'),
            trivia('Quien nace un 29 de febrero celebra su día exacto cada cuatro años. ¿Cuántos días tiene un año bisiesto?', '366', '365', '366', '367', '364'),
            rank('Ordena los preparativos, del primero al último.', 'Enviar las invitaciones', 'Colgar las guirnaldas', 'Cortar la tarta', 'Recoger')],
          ['Los buenos deseos', 'Ahora es el momento del cumpleañero.',
            poll('¿Qué le gustaría más al cumpleañero esta noche?', 'Un brindis', 'Una canción', 'Una foto de grupo', 'Un baile'),
            open('Escribe una felicitación de cumpleaños en una sola frase.'),
            open('¿Cuál es tu mejor recuerdo de un cumpleaños?'),
            maj('¿Quién seguirá siendo el primero en felicitar por mensaje dentro de diez años?')],
        ],
      },
    },
  },
  {
    id: 'friends-weekend', theme: 'neon', tags: ['weekend', 'travel', 'friends', 'laughs'], sensitivity: 'medium', pace: 'normal',
    copy: {
      nl: {
        title: 'Vriendenweekend',
        description: 'Een quiz voor onderweg, bij de huisjes of aan het kampvuur: plannen, pakken, spelen en terugblikken. Met lichte plaagvragen.',
        rounds: [
          ['Inpakken en plannen', 'Kies de speler die erbij past. Plagen mag, kwetsen niet.',
            maj('Wie neemt een koffer mee met alles behalve wat nodig is?'),
            maj('Wie is de beste routeplanner, ook zonder bereik?'),
            maj('Wie is zaterdag gegarandeerd als eerste wakker?'),
            poll('Wat mag niet ontbreken in het weekend?', 'Goede snacks', 'Een gezamenlijke speellijst', 'Een kaartspel', 'Wandelschoenen')],
          ['Onderweg', 'Een beetje kennis, een ranglijst en iets om over te twisten.',
            trivia('Welke rivier stroomt door Parijs?', 'De Seine', 'De Seine', 'De Rijn', 'De Donau', 'De Maas'),
            rank('Zet op volgorde van langzaam naar snel.', 'Te voet', 'Fiets', 'Trein', 'Vliegtuig'),
            poll('Wie krijgt welke kamer? De groep kiest:', 'Loten', 'Eerst komt, eerst kiest', 'Samen overleggen', 'De grootste kamer voor wie het meest betaalt'),
            herd('Noem één spel dat altijd mee moet in de tas.')],
          ['Zondag, bijna thuis', 'Blik terug op het weekend.',
            open('Verzin een naam voor ons weekend.'),
            open('Wat was het beste moment, in één zin?'),
            maj('Wie maakt de hele groep wakker met pannenkoeken?'),
            poll('Wat doen we volgend jaar?', 'Dezelfde plek', 'Ergens nieuws', 'Dichter bij huis', 'Verder weg')],
        ],
      },
      en: {
        title: 'Friends weekend away',
        description: 'A quiz for the road, the cabin or the campfire: plan, pack, play and look back. With gentle teasing questions.',
        rounds: [
          ['Packing and planning', 'Pick the player who fits best. Teasing is fine, hurting is not.',
            maj('Who brings a suitcase full of everything except what they need?'),
            maj('Who is the best navigator, even with no signal?'),
            maj('Who is guaranteed to be up first on Saturday?'),
            poll('What must not be missing from the weekend?', 'Good snacks', 'A shared playlist', 'A deck of cards', 'Walking boots')],
          ['On the road', 'A little trivia, a ranking and something to argue about.',
            trivia('Which river runs through Paris?', 'The Seine', 'The Seine', 'The Rhine', 'The Danube', 'The Thames'),
            rank('Put these in order from slowest to fastest.', 'On foot', 'Bicycle', 'Train', 'Plane'),
            poll('Who gets which room? The group picks:', 'Draw lots', 'First come, first served', 'Talk it through', 'Biggest room for the biggest snorer'),
            herd('Name one game that always goes in the bag.')],
          ['Sunday, nearly home', 'Look back at the weekend.',
            open('Come up with a name for our weekend.'),
            open('What was the best moment, in one sentence?'),
            maj('Who wakes the whole house with pancakes?'),
            poll('What do we do next year?', 'Same place', 'Somewhere new', 'Closer to home', 'Further away')],
        ],
      },
      es: {
        title: 'Fin de semana con amigos',
        description: 'Un concurso para el camino, la casa rural o la hoguera: planear, hacer la maleta, jugar y recordar. Con bromas suaves.',
        rounds: [
          ['Maletas y planes', 'Elige a quien encaje. Las bromas valen; herir, no.',
            maj('¿Quién lleva una maleta con de todo menos lo necesario?'),
            maj('¿Quién es el mejor copiloto, aunque no haya cobertura?'),
            maj('¿Quién es el primero en despertarse el sábado, seguro?'),
            poll('¿Qué no puede faltar el fin de semana?', 'Buenos aperitivos', 'Una lista de música compartida', 'Una baraja de cartas', 'Botas de senderismo')],
          ['En ruta', 'Un poco de cultura, una clasificación y algo para discutir.',
            trivia('¿Qué río atraviesa París?', 'El Sena', 'El Sena', 'El Rin', 'El Danubio', 'El Ebro'),
            rank('Ordena del más lento al más rápido.', 'A pie', 'Bicicleta', 'Tren', 'Avión'),
            poll('¿Quién se queda con qué habitación? Decide el grupo:', 'A suertes', 'El primero que llega elige', 'Lo hablamos', 'La más grande para quien más ronca'),
            herd('Di un juego que siempre va en la mochila.')],
          ['Domingo, casi en casa', 'Mirad atrás con cariño.',
            open('Inventa un nombre para nuestro fin de semana.'),
            open('¿Cuál fue el mejor momento? Cuéntalo en una frase.'),
            maj('¿Quién despierta a toda la casa con tortitas?'),
            poll('¿Qué hacemos el año que viene?', 'El mismo sitio', 'Un sitio nuevo', 'Más cerca de casa', 'Más lejos')],
        ],
      },
    },
  },
  {
    id: 'family', theme: 'classic', tags: ['family', 'all-ages', 'trivia'], sensitivity: 'light', pace: 'relaxed',
    copy: {
      nl: {
        title: 'Familiequiz',
        description: 'Voor jong en oud aan één tafel: eenvoudige kennisvragen, lieve stemmen en verhalen die iedereen mag vertellen.',
        rounds: [
          ['Wie in de familie?', 'Kies iemand aan tafel. Het is altijd een compliment.',
            maj('Wie vertelt altijd dezelfde mooie verhalen?'),
            maj('Wie kookt het lekkerst voor iedereen?'),
            maj('Wie weet altijd waar alles ligt?')],
          ['Weet je het?', 'Vragen waar jong en oud het antwoord op kunnen weten.',
            trivia('Hoeveel poten heeft een spin?', '8', '6', '8', '10', '12'),
            trivia('Welke planeet staat bekend om zijn ringen?', 'Saturnus', 'Mars', 'Saturnus', 'Venus', 'Mercurius'),
            trivia('Welk dier is het grootste landdier ter wereld?', 'Olifant', 'Giraffe', 'Nijlpaard', 'Olifant', 'Neushoorn'),
            rank('Zet de planeten op volgorde van dichtbij naar ver van de zon.', 'Mercurius', 'Aarde', 'Mars', 'Jupiter')],
          ['Familiegevoel', 'Delen wat jullie samen bijzonder maakt.',
            poll('Wat is het gezelligste familiemoment?', 'Samen eten', 'Een spelletjesavond', 'Een wandeling', 'Een film kijken'),
            herd('Noem een gerecht dat bij opa en oma hoort.'),
            open('Welke familietraditie moeten we nooit laten verdwijnen?'),
            open('Bedenk een compliment voor iemand aan tafel.')],
        ],
      },
      en: {
        title: 'Family quiz',
        description: 'For young and old around one table: easy trivia, kind votes and stories everyone can tell.',
        rounds: [
          ['Who in the family?', 'Pick someone at the table. It is always a compliment.',
            maj('Who always tells the same wonderful stories?'),
            maj('Who cooks the best meals for everyone?'),
            maj('Who always knows where everything is?')],
          ['Do you know it?', 'Questions both the young and the young at heart can answer.',
            trivia('How many legs does a spider have?', '8', '6', '8', '10', '12'),
            trivia('Which planet is famous for its rings?', 'Saturn', 'Mars', 'Saturn', 'Venus', 'Mercury'),
            trivia('Which is the largest land animal in the world?', 'Elephant', 'Giraffe', 'Hippo', 'Elephant', 'Rhino'),
            rank('Put the planets in order, nearest to furthest from the sun.', 'Mercury', 'Earth', 'Mars', 'Jupiter')],
          ['Family spirit', 'Share what makes your family special.',
            poll('What is the cosiest family moment?', 'Eating together', 'Game night', 'A walk', 'A movie'),
            herd('Name a dish that belongs to grandma and grandpa’s kitchen.'),
            open('Which family tradition should we never let go of?'),
            open('Think of a compliment for someone at the table.')],
        ],
      },
      es: {
        title: 'Concurso en familia',
        description: 'Para pequeños y mayores en la misma mesa: preguntas sencillas, votos cariñosos e historias que todos pueden contar.',
        rounds: [
          ['¿Quién de la familia?', 'Elige a alguien de la mesa. Siempre es un halago.',
            maj('¿Quién cuenta siempre las mismas historias tan bonitas?'),
            maj('¿Quién cocina mejor para todos?'),
            maj('¿Quién sabe siempre dónde está todo?')],
          ['¿Lo sabes?', 'Preguntas que pueden responder pequeños y mayores.',
            trivia('¿Cuántas patas tiene una araña?', '8', '6', '8', '10', '12'),
            trivia('¿Qué planeta es famoso por sus anillos?', 'Saturno', 'Marte', 'Saturno', 'Venus', 'Mercurio'),
            trivia('¿Cuál es el animal terrestre más grande del mundo?', 'Elefante', 'Jirafa', 'Hipopótamo', 'Elefante', 'Rinoceronte'),
            rank('Ordena los planetas, del más cercano al más lejano del sol.', 'Mercurio', 'Tierra', 'Marte', 'Júpiter')],
          ['Ambiente familiar', 'Compartid lo que hace especial a vuestra familia.',
            poll('¿Cuál es el momento familiar más agradable?', 'Comer juntos', 'Una tarde de juegos', 'Un paseo', 'Una película'),
            herd('Di un plato que huele a casa de los abuelos.'),
            open('¿Qué tradición familiar no deberíamos perder nunca?'),
            open('Piensa en un cumplido para alguien de la mesa.')],
        ],
      },
    },
  },
  {
    id: 'new-year', theme: 'neon', tags: ['new-year', 'party', 'reflection', 'quick'], sensitivity: 'light', pace: 'fast',
    copy: {
      nl: {
        title: 'Oud & nieuw',
        description: 'Een vlotte quiz voor de laatste avond van het jaar: terugblikken, aftellen en samen goede voornemens verzinnen.',
        rounds: [
          ['Terugblik', 'Snel en luchtig: hoe was het jaar?',
            poll('Hoe was het afgelopen jaar voor de groep?', 'Razendsnel', 'Gezellig', 'Pittig', 'Rustig'),
            herd('Noem iets wat bij oud en nieuw hoort.'),
            maj('Wie heeft dit jaar de meeste mensen aan het lachen gemaakt?'),
            maj('Wie zou je als eerste bellen voor een goed idee?')],
          ['Aftellen', 'Een paar vragen terwijl de klok loopt.',
            trivia('Wat eet je in Nederland traditioneel rond de jaarwisseling?', 'Oliebollen', 'Stroopwafels', 'Oliebollen', 'Poffertjes', 'Speculaas'),
            trivia('Welk lied wordt om middernacht in veel landen gezongen?', 'Auld Lang Syne', 'Jingle Bells', 'Auld Lang Syne', 'Waltzing Matilda', 'Greensleeves'),
            rank('Zet de avond op volgorde, van eerst naar laatst.', 'Samen eten', 'Het aftellen', 'Vuurwerk kijken', 'Nieuwjaarswensen')],
          ['Vooruitblik', 'Het nieuwe jaar mag komen.',
            poll('Welk voornemen kiest de groep?', 'Meer bewegen', 'Vaker afspreken', 'Een nieuwe hobby', 'Minder schermtijd'),
            herd('Noem een voornemen dat bijna iedereen maakt.'),
            open('Verzin een goed voornemen voor ons als groep.'),
            maj('Wie houdt zijn voornemen het langst vol?')],
        ],
      },
      en: {
        title: 'New Year’s Eve',
        description: 'A snappy quiz for the last night of the year: look back, count down and invent resolutions together.',
        rounds: [
          ['Looking back', 'Quick and light: how was the year?',
            poll('How was the past year for the group?', 'Whirlwind', 'Cosy', 'Tough', 'Calm'),
            herd('Name something that goes with New Year’s Eve.'),
            maj('Who made the most people laugh this year?'),
            maj('Who would you call first for a good idea?')],
          ['Countdown', 'A few questions while the clock ticks.',
            trivia('In which city does the famous New Year’s Eve ball drop?', 'New York', 'Chicago', 'New York', 'London', 'Sydney'),
            trivia('Which song is sung at midnight in many countries?', 'Auld Lang Syne', 'Jingle Bells', 'Auld Lang Syne', 'Waltzing Matilda', 'Greensleeves'),
            rank('Put the evening in order, first to last.', 'Eating together', 'The countdown', 'Watching fireworks', 'New Year’s wishes')],
          ['Looking ahead', 'Bring on the new year.',
            poll('Which resolution does the group pick?', 'Move more', 'Meet up more often', 'A new hobby', 'Less screen time'),
            herd('Name a resolution almost everyone makes.'),
            open('Come up with a good resolution for us as a group.'),
            maj('Who will keep their resolution the longest?')],
        ],
      },
      es: {
        title: 'Nochevieja',
        description: 'Un concurso ágil para la última noche del año: mirar atrás, hacer la cuenta atrás e inventar propósitos juntos.',
        rounds: [
          ['Mirando atrás', 'Rápido y ligero: ¿cómo ha ido el año?',
            poll('¿Cómo ha sido el año para el grupo?', 'Un torbellino', 'Muy acogedor', 'Duro', 'Tranquilo'),
            herd('Di algo típico de Nochevieja.'),
            maj('¿Quién ha hecho reír a más gente este año?'),
            maj('¿A quién llamarías primero para pedir una buena idea?')],
          ['Cuenta atrás', 'Unas preguntas mientras corre el reloj.',
            trivia('¿Qué se toma en España con las campanadas?', 'Doce uvas', 'Doce uvas', 'Doce nueces', 'Doce galletas', 'Doce aceitunas'),
            trivia('¿En qué plaza de Madrid se siguen las campanadas por televisión?', 'Puerta del Sol', 'Plaza Mayor', 'Puerta del Sol', 'Plaza de Cibeles', 'Plaza de España'),
            rank('Ordena la noche, de lo primero a lo último.', 'Cenar juntos', 'La cuenta atrás', 'Ver los fuegos artificiales', 'Los buenos deseos')],
          ['Mirando adelante', 'Que llegue el año nuevo.',
            poll('¿Qué propósito elige el grupo?', 'Moverse más', 'Quedar más a menudo', 'Una afición nueva', 'Menos pantallas'),
            herd('Di un propósito que casi todo el mundo hace.'),
            open('Inventa un buen propósito para nosotros como grupo.'),
            maj('¿Quién mantendrá su propósito más tiempo?')],
        ],
      },
    },
  },
];

export const eveningPackIds = definitions.map(definition => definition.id);

export function eveningPacksFor(quizLanguage: Language): EveningPack[] {
  return definitions.map(definition => {
    const quiz = buildQuiz(definition, quizLanguage);
    const { title, description } = definition.copy[quizLanguage];
    return {
      id: definition.id, title, description, tags: definition.tags, sensitivity: definition.sensitivity, pace: definition.pace,
      minutes: estimateMinutes(quiz), questionCount: quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0),
      quizLanguage, create: () => buildQuiz(definition, quizLanguage),
    };
  });
}

const tagLabels: Record<PackTag, [string, string, string]> = {
  friends: ['vrienden', 'friends', 'amigos'], party: ['feest', 'party', 'fiesta'], laughs: ['lachen', 'laughs', 'risas'],
  birthday: ['verjaardag', 'birthday', 'cumpleaños'], weekend: ['weekend', 'weekend', 'fin de semana'], travel: ['reizen', 'travel', 'viajes'],
  family: ['familie', 'family', 'familia'], 'all-ages': ['alle leeftijden', 'all ages', 'todas las edades'], trivia: ['kennis', 'trivia', 'cultura'],
  'new-year': ['oud & nieuw', 'new year', 'año nuevo'], reflection: ['terugblik', 'reflection', 'recuerdos'], quick: ['vlot', 'quick', 'ágil'],
  creative: ['creatief', 'creative', 'creativo'],
};
const sensitivityLabels: Record<PackSensitivity, [string, string, string]> = {
  light: ['Luchtig', 'Light', 'Ligero'], medium: ['Plaagvriendelijk', 'Playful teasing', 'Bromas suaves'], spicy: ['Pittig (nog steeds vriendelijk)', 'Spicy (still friendly)', 'Picante (siempre amable)'],
};
const paceLabels: Record<PackPace, [string, string, string]> = {
  relaxed: ['Rustig tempo', 'Relaxed pace', 'Ritmo tranquilo'], normal: ['Gemiddeld tempo', 'Normal pace', 'Ritmo normal'], fast: ['Vlot tempo', 'Fast pace', 'Ritmo ágil'],
};
export const packTagLabel = (tag: PackTag) => tr(...tagLabels[tag]);
export const packSensitivityLabel = (value: PackSensitivity) => tr(...sensitivityLabels[value]);
export const packPaceLabel = (value: PackPace) => tr(...paceLabels[value]);
