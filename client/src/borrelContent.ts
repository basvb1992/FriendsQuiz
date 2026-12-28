import type { SocialLevel } from './api';
import { tr } from './language';
import { loginPath } from './promoPaths';
import { socialLevels, socialMoodName } from './socialMoods';
import { socialTemplateCount, socialTemplatesPerMood } from './templateCounts';

export const regularPagePath = '/ontdek/';
export const socialPagePath = '/borrel/';
export const socialTemplatesPath = `${loginPath}&topic=social`;

export type Ritual = { id: string; level: SocialLevel; text: string };

/** Copies of the social rituals in server/Facilitation.cs. tests/borrel-page.spec.ts keeps the two in step. */
export const rituals: readonly Ritual[] = [
  { id: 'social-toast', level: 1, text: tr(
    'Toastmaster: verzin samen een toast van zeven woorden op jullie avond. Zeg hem hardop; een glas is niet nodig.',
    'Toastmaster: invent a seven-word toast to your night. Say it together; no glass needed.',
    'Maestros del brindis: inventad un brindis de siete palabras por esta noche. Decidlo juntos; no hace falta una copa.') },
  { id: 'social-never', level: 1, text: tr(
    'Nog nooit: bedenk een onschuldige reiservaring en voorspel of de meeste mensen die ooit hebben meegemaakt. Niemand hoeft iets over zichzelf te vertellen.',
    'Never yet: invent a harmless travel experience and predict whether most people have tried it. Nobody has to share a personal story.',
    'Nunca jamás: inventad una experiencia de viaje inofensiva y predecid si la mayoría la ha vivido. Nadie tiene que contar una historia personal.') },
  { id: 'social-dilemma', level: 1, text: tr(
    'Dilemmaduo: altijd een eigen opkomstnummer, of altijd een applaus bij binnenkomst? Bespreek waarom; geen goede of foute keuze.',
    'Dilemma duo: always have an entrance song, or always get applause when you arrive? Discuss why; neither choice is wrong.',
    'Dúo de dilemas: ¿tener siempre una canción de entrada o recibir siempre aplausos al llegar? Hablad de por qué; ninguna respuesta es incorrecta.') },
  { id: 'social-rule', level: 1, text: tr(
    'Tafelregel: verzin een grappige begroeting voor de volgende pauze. Wie liever gewoon hallo zegt, doet ook mee. Geen straffen.',
    'Table rule: invent a funny greeting for the next break. A regular hello counts too. No penalties.',
    'Regla de la mesa: inventad un saludo divertido para la próxima pausa. Un saludo normal también vale. Sin castigos.') },
  { id: 'social-pitch', level: 1, text: tr(
    'Caféfantasie: bedenk in tweetallen een naam en slogan voor een café op de maan. Deel een verzonnen verhaal, geen persoonlijke geheimen.',
    'Café fantasy: in pairs, invent a name and slogan for a café on the moon. Share a fictional story, not personal secrets.',
    'Café de fantasía: por parejas, inventad un nombre y un eslogan para un café en la Luna. Compartid una historia ficticia, no secretos personales.') },
  { id: 'social-cheers', level: 1, text: tr(
    'Samen proosten: noem iets kleins dat vandaag goed ging, of verzin iets. Zeg samen proost. Met elk drankje of zonder; drinken is geen opdracht.',
    'Cheers together: name one small thing that went well today, or invent one. Say cheers together. Any drink or none; drinking is not a task.',
    'Brindis en grupo: mencionad algo pequeño que haya salido bien hoy, o inventadlo. Decid «salud» juntos. Con cualquier bebida o sin ella; beber no es una tarea.') },
  { id: 'social-water', level: 1, text: tr(
    'Waterronde: kies iets fris of een glas water en proost op iets kleins dat goed ging. Liever niets drinken? Een duim omhoog telt ook. Geen opdracht.',
    'Water round: pick a soft drink or a glass of water and toast something small that went well. Prefer no drink? A thumbs-up counts too. Not a task.',
    'Ronda de agua: elegid un refresco o un vaso de agua y brindad por algo pequeño que haya salido bien. ¿Prefieres no beber? Un pulgar hacia arriba también vale. No es una tarea.') },
  { id: 'social-ride', level: 1, text: tr(
    'Veilig thuis: spreek samen af hoe iedereen straks veilig thuiskomt: lopend, per fiets, met het ov, een taxi of een nuchtere chauffeur. Niemand rijdt na alcohol.',
    'Home safe: agree together how everyone gets home safely later: on foot, by bike, public transport, a taxi or a sober driver. Nobody drives after alcohol.',
    'A casa seguros: acordad cómo vuelve cada persona a casa de forma segura: a pie, en bici, en transporte público, en taxi o con un conductor que no haya bebido. Nadie conduce después de beber alcohol.') },
  { id: 'social-compliment', level: 2, text: tr(
    'Complimentenronde: geef iemand aan tafel een licht, oprecht compliment over iets van vanavond. Liever niemand uitlichten? Applaus voor de hele groep werkt ook.',
    'Compliment round: give someone at the table a light, sincere compliment about something from tonight. Rather not single anyone out? Applause for the whole group works too.',
    'Ronda de cumplidos: dedica a alguien de la mesa un cumplido ligero y sincero sobre algo de esta noche. ¿Prefieres no señalar a nadie? Un aplauso para todo el grupo también vale.') },
  { id: 'social-twotruths', level: 2, text: tr(
    'Twee waarheden en een leugen: verzin drie uitspraken over een bedacht personage, zoals een scheepskapitein of een kok. De groep raadt welke niet klopt. Niets over jezelf.',
    'Two truths and a lie: invent three statements about a made-up character, such as a ship captain or a chef. The group guesses which one is false. Nothing about yourself.',
    'Dos verdades y una mentira: inventad tres frases sobre un personaje ficticio, como una capitana de barco o un cocinero. El grupo adivina cuál es falsa. Nada sobre vosotros mismos.') },
  { id: 'social-ban', level: 2, text: tr(
    'Verboden woord: kies samen een alledaags woord dat vanavond verboden is. Als het valt, zegt de groep vrolijk ‘oeps’. Geen drankje en geen straf.',
    'Banned word: pick an everyday word together that is off-limits tonight. If it slips out, the group cheerfully says ‘oops’. No drink and no penalty.',
    'Palabra prohibida: elegid juntos una palabra cotidiana que esta noche queda prohibida. Si se escapa, el grupo dice alegremente «¡ups!». Sin bebida y sin castigo.') },
  { id: 'social-hottake', level: 3, text: tr(
    'Gewaagde mening: deel een onschuldige, impopulaire mening over eten, films of vakanties. De groep antwoordt met een duim omhoog of omlaag. Passen mag altijd.',
    'Hot take: share a harmless, unpopular opinion about food, films or holidays. The group answers with a thumbs-up or thumbs-down. Passing is always fine.',
    'Opinión polémica: comparte una opinión inofensiva e impopular sobre comida, películas o vacaciones. El grupo responde con el pulgar hacia arriba o hacia abajo. Siempre se puede pasar.') },
  { id: 'social-redflag', level: 3, text: tr(
    'Rode en groene vlaggen: bedenk samen grappige rode en groene vlaggen voor de perfecte feestgast, zoals ‘neemt zijn eigen speaker mee’. Over gedrag in het algemeen, niet over mensen hier.',
    'Red and green flags: invent funny red and green flags for the perfect party guest, such as ‘brings their own speaker’. About behaviour in general, not about people here.',
    'Banderas rojas y verdes: inventad banderas rojas y verdes divertidas para el invitado de fiesta perfecto, como «trae su propio altavoz». Sobre comportamientos en general, no sobre las personas presentes.') },
  { id: 'social-review', level: 3, text: tr(
    'Restaurantcriticus: geef deze avond in één zin een recensie, alsof je een culinair criticus bent. Over de avond, niet over mensen. Passen mag.',
    'Restaurant critic: review tonight in one sentence, as if you were a food critic. About the evening, not about people. Passing is fine.',
    'Crítico gastronómico: haced una reseña de esta noche en una sola frase, como si fuerais críticos gastronómicos. Sobre la velada, no sobre las personas. Se puede pasar.') },
];

/** The server writes a ritual as "Title: description"; the page shows the two parts separately. */
export function ritualParts(text: string) {
  const split = text.indexOf(': ');
  if (split < 0) return { title: text, description: '' };
  return {
    title: text.slice(0, split),
    description: text.slice(split + 2).replace(/\p{L}/u, letter => letter.toUpperCase()),
  };
}

export const ritualsAt = (level: SocialLevel) => rituals.filter(ritual => ritual.level === level);
/** A mood offers its own rituals and those of the gentler moods. */
export const ritualCount = (level: SocialLevel) => rituals.filter(ritual => ritual.level <= level).length;
export const ritualText = (id: string) => rituals.find(ritual => ritual.id === id)?.text ?? '';
export const ritualTitle = (id: string) => ritualParts(ritualText(id)).title;

export function moodExample(level: SocialLevel) {
  if (level === 2) return tr('Wat kiest de groep: altijd te vroeg komen of altijd te laat?',
    'What would the group choose: always arriving too early or always too late?',
    '¿Qué elige el grupo: llegar siempre demasiado pronto o siempre demasiado tarde?');
  if (level === 3) return tr('Een eigen speaker meenemen naar elk feest: wat vindt de groep?',
    'Bringing your own speaker to every party: what does the group think?',
    'Llevar tu propio altavoz a todas las fiestas: ¿qué opina el grupo?');
  return tr('Wie kiest de beste achtergrondmuziek voor een ontspannen avond?',
    'Who chooses the best background music for a relaxing evening?',
    '¿Quién elige la mejor música de fondo para una noche relajada?');
}

export const ritualGroupTitle = (level: SocialLevel) => {
  const mood = socialMoodName(level);
  const count = ritualsAt(level).length;
  return level === 1
    ? tr(`${mood}: ${count} rituelen`, `${mood}: ${count} rituals`, `${mood}: ${count} rituales`)
    : tr(`${mood}: ${count} rituelen erbij`, `${mood}: ${count} more rituals`, `${mood}: ${count} rituales más`);
};

export const moodCards = socialLevels.map(level => ({
  level,
  rituals: ritualCount(level),
  templates: socialTemplatesPerMood[level],
}));

export const pageTitle = () => tr(
  'Roundmates Borrelspel (18+) — Een quiz met tafelrituelen, met of zonder alcohol',
  'Roundmates Social edition (18+) — A quiz with table rituals, with or without alcohol',
  'Roundmates Edición social (18+) — Un concurso con rituales de mesa, con o sin alcohol');
export const pageDescription = () => tr(
  'De borrelquiz van Roundmates voor volwassenen (18+): groepsvragen en kleine tafelrituelen op tv en telefoon. Met of zonder alcohol, zonder drinkstraffen en zonder app of account voor spelers.',
  'The Roundmates social quiz for adults (18+): group questions and small table rituals on TV and phones. With or without alcohol, no drinking penalties and no app or account for players.',
  'El concurso social de Roundmates para adultos (18+): preguntas de grupo y pequeños rituales de mesa en la tele y el móvil. Con o sin alcohol, sin castigos de beber y sin app ni cuenta para los participantes.');

export const steps = [
  {
    screen: 'lobby',
    title: tr('Kies de sfeer en zet de tv aan', 'Pick the mood and switch on the TV', 'Elige el ambiente y enciende la tele'),
    text: tr('De quizmaster kiest een borrelsjabloon en een sfeer: Gezellig, Speels of Gewaagd. Op de tv staan een QR-code en de kamercode.',
      'The quizmaster picks a social template and a mood: Cosy, Playful or Bold. The TV shows a QR code and the room code.',
      'El anfitrión elige una plantilla social y un ambiente: Acogedor, Juguetón o Atrevido. La tele muestra un código QR y el código de sala.'),
  },
  {
    screen: 'join',
    title: tr('Iedereen schuift aan op de eigen telefoon', 'Everyone joins on their own phone', 'Cada persona se une desde su móvil'),
    text: tr('Scan de code, kies een naam en een gezicht. Geen app of account nodig. 18+ is een afspraak binnen de groep: Roundmates controleert geen leeftijd.',
      'Scan the code, pick a name and a face. No app or account needed. 18+ is an agreement within the group: Roundmates does not check age.',
      'Escanea el código, elige un nombre y un avatar. No hace falta app ni cuenta. El 18+ es un acuerdo dentro del grupo: Roundmates no comprueba la edad.'),
  },
  {
    screen: 'ritual',
    title: tr('Vragen en rituelen wisselen af', 'Questions and rituals take turns', 'Preguntas y rituales se alternan'),
    text: tr('Tussen twee vragen kan de quizmaster een ritueel tonen, zoals een toast of een dilemma. Het levert geen punten op en passen mag altijd.',
      'Between two questions the quizmaster can show a ritual, such as a toast or a dilemma. It earns no points and passing is always fine.',
      'Entre dos preguntas, el anfitrión puede mostrar un ritual, como un brindis o un dilema. No da puntos y siempre se puede pasar.'),
  },
] as const;

export const rules = [
  [tr('Met of zonder alcohol', 'With or without alcohol', 'Con o sin alcohol'),
    tr('Alleen antwoorden leveren punten op. Geen drinkstraffen, geen drinkopdrachten, geen punten voor drinken. Een glas water of een fris doet precies hetzelfde mee.',
      'Only answers earn points. No drinking penalties, no drinking tasks, no points for drinking. A glass of water or a soft drink takes part just the same.',
      'Solo las respuestas dan puntos. Sin castigos de beber, sin retos de beber, sin puntos por beber. Un vaso de agua o un refresco participa exactamente igual.')],
  [tr('Niemand hoeft iets te delen', 'Nobody has to share anything', 'Nadie tiene que compartir nada'),
    tr('Bij ervaringsvragen voorspel je wat de groep zou antwoorden; over jezelf hoef je niets te vertellen. Je mag een vraag laten verlopen, pauzeren of stoppen. Dat kost geen punten die je al had.',
      'For experience questions you predict what the group would answer; you need not tell anything about yourself. You may let a question expire, pause or stop. That never costs points you already had.',
      'En las preguntas sobre experiencias predices lo que respondería el grupo; no tienes que contar nada sobre ti. Puedes dejar pasar una pregunta, pausar o parar. Eso nunca resta puntos que ya tenías.')],
  [tr('Grenzen en veilig thuis', 'Boundaries and getting home safely', 'Límites y volver a casa seguros'),
    tr('Spreek grenzen af en zet niemand onder druk. Alcoholvrij is een volwaardige keuze. Rijd nooit na alcoholgebruik; het ritueel Veilig thuis helpt jullie samen af te spreken hoe iedereen thuiskomt.',
      'Agree on boundaries and never pressure anyone. Alcohol-free is an equal choice. Never drive after drinking alcohol; the Home safe ritual helps you agree together on how everyone gets home.',
      'Acordad los límites y no presionéis a nadie. Elegir una bebida sin alcohol es igual de válido. No conduzcas nunca después de beber alcohol; el ritual A casa seguros os ayuda a acordar cómo vuelve cada persona a casa.')],
  [tr('Rituelen zijn optioneel', 'Rituals are optional', 'Los rituales son opcionales'),
    tr('Een ritueel levert geen punten op en niemand hoeft mee te doen. Roundmates houdt niet bij wie meedoet of wat iemand drinkt.',
      'A ritual earns no points and nobody has to take part. Roundmates does not record who joins in or what anyone drinks.',
      'Un ritual no da puntos y nadie tiene que participar. Roundmates no registra quién participa ni qué bebe cada persona.')],
  [tr('18+ is een afspraak', '18+ is an agreement', 'El 18+ es un acuerdo'),
    tr('De borrelquiz is bedoeld voor volwassenen. Roundmates controleert geen leeftijd of identiteit; jullie spreken het onderling af. Alles blijft mild: niets expliciets.',
      'The social quiz is meant for adults. Roundmates checks neither age nor identity; you agree on it within the group. Everything stays mild: nothing explicit.',
      'El concurso social está pensado para adultos. Roundmates no comprueba la edad ni la identidad; lo acordáis dentro del grupo. Todo se mantiene suave: nada explícito.')],
] as const;

export const faqs = [
  [tr('Is alcohol nodig?', 'Is alcohol needed?', '¿Hace falta alcohol?'),
    tr('Nee. De borrelquiz werkt met of zonder alcohol. Er zijn geen drinkstraffen, geen drinkopdrachten en geen punten voor drinken, en Roundmates houdt niet bij wie wat drinkt. Alcoholvrij werkt precies hetzelfde.',
      'No. The social quiz works with or without alcohol. There are no drinking penalties, no drinking tasks and no points for drinking, and Roundmates does not record who drinks what. Alcohol-free works exactly the same.',
      'No. El concurso social funciona con alcohol o sin él. No hay castigos de beber, ni retos de beber, ni puntos por beber, y Roundmates no registra quién bebe qué. Sin alcohol funciona exactamente igual.')],
  [tr('Wat is het verschil met de gewone quiz?', 'How is it different from the regular quiz?', '¿En qué se diferencia del concurso normal?'),
    tr('De avond verloopt hetzelfde: één tv, ieders telefoon, dezelfde vraagsoorten, minigames en puntentelling. De borrelversie voegt een sfeer, rituelen tussen de vragen, voorbeeldquizzen en huisregels toe. Je maakt en beheert alles in dezelfde editor en hetzelfde dashboard als de gewone quiz.',
      'The night works the same way: one TV, everyone’s phone, the same question types, mini-games and scoring. The social edition adds a mood, rituals between the questions, example quizzes and house rules. You build and manage everything in the same editor and dashboard as the regular quiz.',
      'La velada funciona igual: una tele, el móvil de cada persona, los mismos tipos de preguntas, minijuegos y puntuación. La edición social añade un ambiente, rituales entre preguntas, concursos de ejemplo y normas del juego. Lo creas y gestionas todo en el mismo editor y panel que el concurso normal.')],
  [tr('Welke sferen zijn er?', 'Which moods are there?', '¿Qué ambientes hay?'),
    tr(`Gezellig (${ritualCount(1)} rituelen), Speels (${ritualCount(2)}) en Gewaagd (${ritualCount(3)}). Elke sfeer neemt de rituelen van de vorige mee en voegt er een paar toe. De quizmaster kiest de sfeer in de editor, onder Spelregels bij Sfeer van de avond. Eenmaal gestart ligt de sfeer vast. Alles blijft mild: niets expliciets en passen mag altijd.`,
      `Cosy (${ritualCount(1)} rituals), Playful (${ritualCount(2)}) and Bold (${ritualCount(3)}). Each mood keeps the rituals of the gentler one and adds a few. The quizmaster picks the mood in the editor, under House rules at Mood of the evening. Once the game has started, the mood is fixed. Everything stays mild: nothing explicit and passing is always fine.`,
      `Acogedor (${ritualCount(1)} rituales), Juguetón (${ritualCount(2)}) y Atrevido (${ritualCount(3)}). Cada ambiente conserva los rituales del anterior y añade algunos más. El anfitrión elige el ambiente en el editor, en Reglas del juego, en Ambiente de la noche. Una vez empezada la partida, el ambiente queda fijado. Todo se mantiene suave: nada explícito y siempre se puede pasar.`)],
  [tr('Wat doen we tussen de borrelvragen?', 'What do we do between the questions?', '¿Qué hacemos entre preguntas?'),
    tr(`De quizmaster toont via Meer opties, onder Borrelrituelen (18+), een ritueel: een toast, een dilemma of een verzonnen tafelverhaal. Het staat op de tv en de telefoons en verdwijnt zodra de volgende quizvraag opent. Je hebt ${ritualCount(1)}, ${ritualCount(2)} of ${ritualCount(3)} rituelen, afhankelijk van de sfeer. Er zijn geen punten en geen drinkopdrachten, en niemand hoeft mee te doen. De gewone gespreksstarters blijven daarnaast beschikbaar.`,
      `Through More options, under Social rituals (18+), the quizmaster shows a ritual: a toast, a dilemma or a made-up table story. It appears on the TV and the phones and disappears as soon as the next quiz question opens. You get ${ritualCount(1)}, ${ritualCount(2)} or ${ritualCount(3)} rituals, depending on the mood. There are no points and no drinking tasks, and nobody has to take part. The regular conversation starters remain available as well.`,
      `El anfitrión muestra un ritual desde Más opciones, en Rituales sociales (18+): un brindis, un dilema o una historia de mesa inventada. Aparece en la tele y en los móviles y desaparece en cuanto se abre la siguiente pregunta. Hay ${ritualCount(1)}, ${ritualCount(2)} o ${ritualCount(3)} rituales, según el ambiente. No hay puntos ni retos de beber, y nadie tiene que participar. Los temas de conversación habituales siguen disponibles.`)],
  [tr('Waar maak ik een borrelquiz, en in welke talen?', 'Where do I create a social quiz, and in which languages?', '¿Dónde creo un concurso social y en qué idiomas?'),
    tr(`In hetzelfde quizmasterdashboard en dezelfde editor als elke andere quiz: kies Kies een quizsjabloon en dan Borrelavond (18+), of zet Borrelspel (18+) aan onder Spelregels. Er zijn ${socialTemplateCount} voorbeeldquizzen in het Nederlands, Engels en Spaans. Deze pagina, de rituelen en de voorbeelden volgen de taal van het scherm. Eigen vragen worden niet vertaald of herschreven.`,
      `In the same quizmaster dashboard and editor as every other quiz: choose Choose a quiz template and then Social evening (18+), or switch on Social edition (18+) under House rules. There are ${socialTemplateCount} example quizzes in Dutch, English and Spanish. This page, the rituals and the examples follow the language of the screen. Your own questions are not translated or rewritten.`,
      `En el mismo panel de anfitrión y el mismo editor que cualquier otro concurso: elige Elegir una plantilla de concurso y después Noche de reunión (18+), o activa Edición social (18+) en Reglas del juego. Hay ${socialTemplateCount} concursos de ejemplo en neerlandés, inglés y español. Esta página, los rituales y los ejemplos siguen el idioma de la pantalla. Tus propias preguntas no se traducen ni se reescriben.`)],
  [tr('Wat als er iemand onder de 18 aanschuift?', 'What if someone under 18 joins?', '¿Y si se une alguien menor de 18 años?'),
    tr('Roundmates controleert geen leeftijd. De borrelquiz is bedoeld voor volwassenen en de quizmaster spreekt dat met de groep af. Alcohol is nooit nodig en alles blijft mild, maar organiseer de avond alleen met mensen voor wie hij geschikt is.',
      'Roundmates does not check age. The social quiz is meant for adults and the quizmaster agrees that with the group. Alcohol is never needed and everything stays mild, but only host the night with people it suits.',
      'Roundmates no comprueba la edad. El concurso social está pensado para adultos y el anfitrión lo acuerda con el grupo. Nunca hace falta alcohol y todo se mantiene suave, pero organiza la velada solo con personas para quienes sea adecuada.')],
] as const;
