import type { QuestionMode, Theme } from './api';
import type { Language } from './language';

// The words inside the spreadsheet itself. They follow the language chosen for the file, not the language of the screen.
export type ColumnKey = 'round' | 'roundDescription' | 'multiplier' | 'question' | 'type' | 'correct' | 'seconds' | 'double' |
  'unanimity' | 'speed' | 'minigame' | 'difficulty' | 'mediaUrl' | 'mediaKind' | 'mediaDescription' | 'fragment';
export type SettingKey = 'title' | 'language' | 'theme' | 'anonymous' | 'hostVotes' | 'doubleFinale' | 'jokers' | 'teams';
export type MediaKind = 'image' | 'audio' | 'video' | 'youtube';
export type Difficulty = 'easy' | 'medium' | 'hard';

type FileText = {
  sheets: { readme: string; quiz: string; questions: string; example: string; lists: string };
  columns: Record<ColumnKey, string>;
  answer: (number: number) => string;
  modes: Record<QuestionMode, string>;
  yes: string; no: string;
  difficulties: Record<Difficulty, string>;
  mediaKinds: Record<MediaKind, string>;
  languages: Record<Language, string>;
  themes: Record<Theme, string>;
  settingsHeader: [string, string, string];
  settings: Record<SettingKey, [label: string, hint: string]>;
  listHeaders: { types: string; yesNo: string; minigames: string; difficulties: string; languages: string; themes: string };
  validation: { title: string; list: string; number: string };
  readme: { title: string; rows: [string, string][] };
  example: { rounds: [string, string, number][]; rows: ExampleRow[] };
};
export type ExampleRow = { round: 0 | 1; mode: QuestionMode; text: string; answers?: string[]; correct?: string; seconds?: number; double?: boolean; speed?: boolean };

export const fileLanguages: Language[] = ['nl', 'en', 'es'];

const nl: FileText = {
  sheets: { readme: 'Lees mij', quiz: 'Quiz', questions: 'Vragen', example: 'Voorbeeld', lists: 'Lijsten' },
  columns: {
    round: 'Ronde', roundDescription: 'Omschrijving ronde', multiplier: 'Rondefactor (1-5)', question: 'Vraag', type: 'Type', correct: 'Juiste antwoord',
    seconds: 'Tijd (sec)', double: 'Dubbele punten', unanimity: 'Eenstemmigheidsbonus', speed: 'Snelheidsbonus', minigame: 'Minigame',
    difficulty: 'Moeilijkheid', mediaUrl: 'Media-link', mediaKind: 'Mediatype', mediaDescription: 'Media-omschrijving', fragment: 'Startpunt muziek (sec)',
  },
  answer: number => `Antwoord ${number}`,
  modes: { majority: 'Wie van jullie?', poll: 'Peiling', trivia: 'Kennisvraag', open: 'Open vraag', ranking: 'Volgorde', minigame: 'Minigame', herd: 'Zelfde antwoord' },
  yes: 'ja', no: 'nee',
  difficulties: { easy: 'Basis', medium: 'Standaard', hard: 'Uitdagend' },
  mediaKinds: { image: 'Afbeelding', audio: 'Audio', video: 'Video', youtube: 'YouTube' },
  languages: { nl: 'Nederlands', en: 'English', es: 'Español' },
  themes: { party: 'Feest', neon: 'Nacht', classic: 'Klassiek', contrast: 'Hoog contrast', lounge: 'Lounge' },
  settingsHeader: ['Instelling', 'Waarde', 'Uitleg'],
  settings: {
    title: ['Titel van de quiz', 'Maximaal 70 tekens.'],
    language: ['Taal van de quiz', 'De taal waarin je vragen zijn geschreven.'],
    theme: ['Thema', 'De sfeer van de schermen.'],
    anonymous: ['Anoniem stemmen', 'ja of nee. Bij ja ziet niemand wie waar op stemde.'],
    hostVotes: ['Quizmaster mag stemmen', 'ja of nee.'],
    doubleFinale: ['Dubbele punten voor de finale', 'ja of nee.'],
    jokers: ['Joker per speler', 'ja of nee. Eén joker per speler voor dubbele vraagpunten.'],
    teams: ['Teams', 'Laat leeg om individueel te spelen, of zet 2 tot 6 teamnamen achter elkaar, gescheiden door een komma.'],
  },
  listHeaders: { types: 'Type', yesNo: 'Ja/nee', minigames: 'Minigames', difficulties: 'Moeilijkheid', languages: 'Taal', themes: 'Thema' },
  validation: { title: 'Dat kan Roundmates niet lezen', list: 'Kies een waarde uit de lijst.', number: 'Vul een geheel getal in binnen de grenzen.' },
  readme: {
    title: 'Roundmates: quiz invullen in Excel',
    rows: [
      ['Zo werkt het', ''],
      ['1', 'Vul op het tabblad “Vragen” per rij één vraag in. Een nieuwe ronde begin je met een rondenaam in de kolom Ronde. Laat je die leeg, dan hoort de vraag bij de ronde erboven.'],
      ['2', 'Kies het type in de keuzelijst. Antwoorden zet je in de kolommen Antwoord 1, 2, 3 en verder. Bij een kennisvraag vul je ook het juiste antwoord in.'],
      ['3', 'Pas op het tabblad “Quiz” de titel, taal en instellingen aan.'],
      ['4', 'Sla het bestand op als .xlsx of CSV. Kies in Roundmates bij je quizzen “Quiz invullen in Excel of CSV” en upload het. Je ziet eerst wat er is gelezen. Daarna wordt het een concept dat je daarna nog kunt aanpassen.'],
      ['Vraagtypes', ''],
      ['Wie van jullie?', 'Spelers stemmen op elkaar. Geen antwoorden invullen.'],
      ['Peiling', '2 tot 12 eigen antwoorden. De meerderheid scoort.'],
      ['Kennisvraag', '2 tot 12 antwoorden en het juiste antwoord. Eventueel met snelheidsbonus.'],
      ['Open vraag', 'Spelers bedenken zelf antwoorden en stemmen daarop. Geen antwoorden invullen.'],
      ['Volgorde', '3 tot 6 antwoorden, in de goede volgorde. Roundmates husselt ze voor de spelers.'],
      ['Zelfde antwoord', 'Spelers typen zelf een antwoord. Wie hetzelfde antwoord heeft als de meeste anderen scoort. Geen antwoorden invullen.'],
      ['Minigame', 'Kies een minigame en een moeilijkheid. Vraagtekst is optioneel. Minimaal 15 seconden.'],
      ['Grenzen', ''],
      ['Aantallen', 'Maximaal 12 rondes en 60 vragen. Een vraag mag 160 tekens zijn, een antwoord 50. De tijd ligt tussen 5 en 180 seconden. Rondefactor is 1 tot 5.'],
      ['Media', 'Plak in Media-link een https-link naar een afbeelding, audiobestand, video of YouTube-video en omschrijf wat er te zien of te horen is. Muziek kan op een startpunt beginnen.'],
      ['Niet in dit bestand', 'Herinneringsfoto’s, wachtmuziek, bonusfinale en de instellingen voor het borrelspel stel je in de editor in.'],
      ['Hulp nodig?', 'Upload je bestand bij Assistmate met het paperclipje en vraag om feedback, of laat Assistmate je vragen nalopen nadat je het hebt geïmporteerd.'],
    ],
  },
  example: {
    rounds: [['Kennismaken', 'Een warming-up om de sfeer te zetten.', 1], ['Weten jullie het?', 'Nu gaat het om kennis.', 2]],
    rows: [
      { round: 0, mode: 'majority', text: 'Wie van jullie komt altijd te laat?', seconds: 20 },
      { round: 0, mode: 'poll', text: 'Wat is het lekkerste pizzabeleg?', answers: ['Pepperoni', 'Hawaii', 'Margherita', 'Quattro formaggi'] },
      { round: 0, mode: 'open', text: 'Wat is de gekste plek waar je ooit hebt geslapen?', seconds: 45 },
      { round: 1, mode: 'trivia', text: 'Wat is de hoofdstad van Australië?', answers: ['Sydney', 'Canberra', 'Melbourne', 'Perth'], correct: 'Canberra', speed: true },
      { round: 1, mode: 'ranking', text: 'Zet deze dieren van licht naar zwaar', answers: ['Muis', 'Kat', 'Hond', 'Paard'], seconds: 40 },
      { round: 1, mode: 'herd', text: 'Noem een kleur van de regenboog', double: true },
    ],
  },
};

const en: FileText = {
  sheets: { readme: 'Read me', quiz: 'Quiz', questions: 'Questions', example: 'Example', lists: 'Lists' },
  columns: {
    round: 'Round', roundDescription: 'Round description', multiplier: 'Round multiplier (1-5)', question: 'Question', type: 'Type', correct: 'Correct answer',
    seconds: 'Time (sec)', double: 'Double points', unanimity: 'Unanimity bonus', speed: 'Speed bonus', minigame: 'Mini-game',
    difficulty: 'Difficulty', mediaUrl: 'Media link', mediaKind: 'Media type', mediaDescription: 'Media description', fragment: 'Music start (sec)',
  },
  answer: number => `Answer ${number}`,
  modes: { majority: 'Who among you?', poll: 'Poll', trivia: 'Trivia', open: 'Open question', ranking: 'Ranking', minigame: 'Mini-game', herd: 'Same answer' },
  yes: 'yes', no: 'no',
  difficulties: { easy: 'Easy', medium: 'Standard', hard: 'Challenging' },
  mediaKinds: { image: 'Image', audio: 'Audio', video: 'Video', youtube: 'YouTube' },
  languages: { nl: 'Nederlands', en: 'English', es: 'Español' },
  themes: { party: 'Party', neon: 'Night', classic: 'Classic', contrast: 'High contrast', lounge: 'Lounge' },
  settingsHeader: ['Setting', 'Value', 'Notes'],
  settings: {
    title: ['Quiz title', 'At most 70 characters.'],
    language: ['Quiz language', 'The language your questions are written in.'],
    theme: ['Theme', 'The look and feel of the screens.'],
    anonymous: ['Anonymous voting', 'yes or no. With yes, nobody sees who voted for what.'],
    hostVotes: ['Quizmaster may vote', 'yes or no.'],
    doubleFinale: ['Double points for the finale', 'yes or no.'],
    jokers: ['Joker per player', 'yes or no. One joker per player for double question points.'],
    teams: ['Teams', 'Leave empty to play individually, or list 2 to 6 team names separated by commas.'],
  },
  listHeaders: { types: 'Type', yesNo: 'Yes/no', minigames: 'Mini-games', difficulties: 'Difficulty', languages: 'Language', themes: 'Theme' },
  validation: { title: 'Roundmates cannot read that', list: 'Choose a value from the list.', number: 'Enter a whole number within the limits.' },
  readme: {
    title: 'Roundmates: fill in a quiz in Excel',
    rows: [
      ['How it works', ''],
      ['1', 'On the “Questions” sheet, fill in one question per row. Start a new round by typing a round name in the Round column. Leave it empty and the question stays in the round above.'],
      ['2', 'Pick the type from the drop-down list. Put answers in the columns Answer 1, 2, 3 and on. For a trivia question, also fill in the correct answer.'],
      ['3', 'On the “Quiz” sheet, adjust the title, language and settings.'],
      ['4', 'Save the file as .xlsx or CSV. In Roundmates, open “Fill in a quiz in Excel or CSV” above your quizzes and upload it. You see what was read first. Then it becomes a draft that you can still adjust.'],
      ['Question types', ''],
      ['Who among you?', 'Players vote for each other. Do not fill in answers.'],
      ['Poll', '2 to 12 custom answers. The majority scores.'],
      ['Trivia', '2 to 12 answers and the correct one. Optionally with a speed bonus.'],
      ['Open question', 'Players come up with answers themselves and vote on them. Do not fill in answers.'],
      ['Ranking', '3 to 6 answers, in the right order. Roundmates shuffles them for the players.'],
      ['Same answer', 'Players type an answer. Whoever matches most other players scores. Do not fill in answers.'],
      ['Mini-game', 'Pick a mini-game and a difficulty. The question text is optional. At least 15 seconds.'],
      ['Limits', ''],
      ['Numbers', 'At most 12 rounds and 60 questions. A question may be 160 characters, an answer 50. Time is 5 to 180 seconds. The round multiplier is 1 to 5.'],
      ['Media', 'In Media link, paste an https link to an image, audio file, video or YouTube video, and describe what it shows or plays. Music can start at a given point.'],
      ['Not in this file', 'Memory photos, lobby music, the bonus finale and the social-game settings are set in the editor.'],
      ['Need help?', 'Upload your file to Assistmate with the paperclip and ask for feedback, or let Assistmate review your questions after you imported it.'],
    ],
  },
  example: {
    rounds: [['Getting to know each other', 'A warm-up to set the mood.', 1], ['Do you know it?', 'Now it is about knowledge.', 2]],
    rows: [
      { round: 0, mode: 'majority', text: 'Who among you is always late?', seconds: 20 },
      { round: 0, mode: 'poll', text: 'What is the best pizza topping?', answers: ['Pepperoni', 'Hawaii', 'Margherita', 'Four cheese'] },
      { round: 0, mode: 'open', text: 'What is the strangest place you ever slept?', seconds: 45 },
      { round: 1, mode: 'trivia', text: 'What is the capital of Australia?', answers: ['Sydney', 'Canberra', 'Melbourne', 'Perth'], correct: 'Canberra', speed: true },
      { round: 1, mode: 'ranking', text: 'Put these animals in order from light to heavy', answers: ['Mouse', 'Cat', 'Dog', 'Horse'], seconds: 40 },
      { round: 1, mode: 'herd', text: 'Name a colour of the rainbow', double: true },
    ],
  },
};

const es: FileText = {
  sheets: { readme: 'Léeme', quiz: 'Concurso', questions: 'Preguntas', example: 'Ejemplo', lists: 'Listas' },
  columns: {
    round: 'Ronda', roundDescription: 'Descripción de la ronda', multiplier: 'Multiplicador (1-5)', question: 'Pregunta', type: 'Tipo', correct: 'Respuesta correcta',
    seconds: 'Tiempo (s)', double: 'Puntos dobles', unanimity: 'Bonificación por unanimidad', speed: 'Bonificación por rapidez', minigame: 'Minijuego',
    difficulty: 'Dificultad', mediaUrl: 'Enlace multimedia', mediaKind: 'Tipo de contenido', mediaDescription: 'Descripción del contenido', fragment: 'Inicio de la música (s)',
  },
  answer: number => `Respuesta ${number}`,
  modes: { majority: '¿Quién de vosotros?', poll: 'Encuesta', trivia: 'Conocimientos', open: 'Pregunta abierta', ranking: 'Orden', minigame: 'Minijuego', herd: 'Misma respuesta' },
  yes: 'sí', no: 'no',
  difficulties: { easy: 'Fácil', medium: 'Estándar', hard: 'Difícil' },
  mediaKinds: { image: 'Imagen', audio: 'Audio', video: 'Vídeo', youtube: 'YouTube' },
  languages: { nl: 'Nederlands', en: 'English', es: 'Español' },
  themes: { party: 'Fiesta', neon: 'Noche', classic: 'Clásico', contrast: 'Alto contraste', lounge: 'Salón' },
  settingsHeader: ['Ajuste', 'Valor', 'Explicación'],
  settings: {
    title: ['Título del concurso', 'Como máximo 70 caracteres.'],
    language: ['Idioma del concurso', 'El idioma en el que están escritas las preguntas.'],
    theme: ['Estilo visual', 'El ambiente de las pantallas.'],
    anonymous: ['Votación anónima', 'sí o no. Con sí, nadie ve quién votó qué.'],
    hostVotes: ['El anfitrión puede votar', 'sí o no.'],
    doubleFinale: ['Puntos dobles en la final', 'sí o no.'],
    jokers: ['Comodín por participante', 'sí o no. Un comodín por participante para duplicar los puntos de una pregunta.'],
    teams: ['Equipos', 'Déjalo vacío para jugar de forma individual, o escribe de 2 a 6 nombres de equipo separados por comas.'],
  },
  listHeaders: { types: 'Tipo', yesNo: 'Sí/no', minigames: 'Minijuegos', difficulties: 'Dificultad', languages: 'Idioma', themes: 'Estilo' },
  validation: { title: 'Roundmates no puede leer eso', list: 'Elige un valor de la lista.', number: 'Escribe un número entero dentro de los límites.' },
  readme: {
    title: 'Roundmates: rellena un concurso en Excel',
    rows: [
      ['Cómo funciona', ''],
      ['1', 'En la hoja “Preguntas”, escribe una pregunta por fila. Empieza una ronda nueva con un nombre en la columna Ronda. Si la dejas vacía, la pregunta se queda en la ronda de arriba.'],
      ['2', 'Elige el tipo en la lista desplegable. Las respuestas van en las columnas Respuesta 1, 2, 3 y siguientes. En una pregunta de conocimientos, escribe también la respuesta correcta.'],
      ['3', 'En la hoja “Concurso”, ajusta el título, el idioma y las opciones.'],
      ['4', 'Guarda el archivo como .xlsx o CSV. En Roundmates, abre “Rellenar un concurso en Excel o CSV” sobre tus concursos y súbelo. Primero verás lo que se ha leído. Después pasa a ser un borrador que aún puedes ajustar.'],
      ['Tipos de pregunta', ''],
      ['¿Quién de vosotros?', 'Los participantes votan entre sí. No escribas respuestas.'],
      ['Encuesta', 'De 2 a 12 respuestas propias. Puntúa la mayoría.'],
      ['Conocimientos', 'De 2 a 12 respuestas y la correcta. Opcionalmente con bonificación por rapidez.'],
      ['Pregunta abierta', 'Los participantes inventan respuestas y votan. No escribas respuestas.'],
      ['Orden', 'De 3 a 6 respuestas, en el orden correcto. Roundmates las mezcla para los participantes.'],
      ['Misma respuesta', 'Los participantes escriben una respuesta. Puntúa quien coincide con más gente. No escribas respuestas.'],
      ['Minijuego', 'Elige un minijuego y una dificultad. El texto de la pregunta es opcional. Mínimo 15 segundos.'],
      ['Límites', ''],
      ['Cantidades', 'Como máximo 12 rondas y 60 preguntas. Una pregunta puede tener 160 caracteres y una respuesta 50. El tiempo va de 5 a 180 segundos. El multiplicador es de 1 a 5.'],
      ['Multimedia', 'En Enlace multimedia, pega un enlace https a una imagen, un audio, un vídeo o un vídeo de YouTube y describe lo que se ve o se oye. La música puede empezar en un punto concreto.'],
      ['No incluido', 'Las fotos de recuerdos, la música de espera, la final de bonificación y los ajustes del juego social se configuran en el editor.'],
      ['¿Necesitas ayuda?', 'Sube tu archivo a Assistmate con el clip y pide opinión, o deja que Assistmate revise tus preguntas después de importarlo.'],
    ],
  },
  example: {
    rounds: [['Para conocernos', 'Un calentamiento para crear ambiente.', 1], ['¿Lo sabéis?', 'Ahora toca saber.', 2]],
    rows: [
      { round: 0, mode: 'majority', text: '¿Quién de vosotros llega siempre tarde?', seconds: 20 },
      { round: 0, mode: 'poll', text: '¿Cuál es el mejor ingrediente para una pizza?', answers: ['Pepperoni', 'Hawaiana', 'Margarita', 'Cuatro quesos'] },
      { round: 0, mode: 'open', text: '¿Cuál es el sitio más raro donde has dormido?', seconds: 45 },
      { round: 1, mode: 'trivia', text: '¿Cuál es la capital de Australia?', answers: ['Sídney', 'Canberra', 'Melbourne', 'Perth'], correct: 'Canberra', speed: true },
      { round: 1, mode: 'ranking', text: 'Ordena estos animales de más ligero a más pesado', answers: ['Ratón', 'Gato', 'Perro', 'Caballo'], seconds: 40 },
      { round: 1, mode: 'herd', text: 'Di un color del arcoíris', double: true },
    ],
  },
};

export const fileText: Record<Language, FileText> = { nl, en, es };

export const columnOrder: ColumnKey[] = ['round', 'roundDescription', 'multiplier', 'question', 'type'];
export const trailingColumns: ColumnKey[] = ['correct', 'seconds', 'double', 'unanimity', 'speed', 'minigame', 'difficulty', 'mediaUrl', 'mediaKind', 'mediaDescription', 'fragment'];
export const settingOrder: SettingKey[] = ['title', 'language', 'theme', 'anonymous', 'hostVotes', 'doubleFinale', 'jokers', 'teams'];

// Lower case, without accents, brackets or punctuation, so “Juiste antwoord”, “juiste  antwoord” and “JUISTE ANTWOORD (1-5)” read alike.
export const normalize = (value: string) => value.replace(/\([^)]*\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '');

const aliases: Record<ColumnKey, string[]> = {
  round: ['rondenaam', 'roundname', 'nombredelaronda'],
  roundDescription: ['rondeomschrijving', 'omschrijvingvanderonde', 'roundsummary', 'descripcionronda'],
  multiplier: ['factor', 'vermenigvuldiger', 'multiplier', 'rondemultiplier', 'multiplicadordelaronda'],
  question: ['vragen', 'vraagtekst', 'questiontext', 'preguntas'],
  type: ['vraagtype', 'questiontype', 'tipodepregunta'],
  correct: ['goedantwoord', 'juist', 'correct', 'antwoordjuist', 'correctanswer'],
  seconds: ['seconden', 'seconds', 'segundos', 'tijdinseconden', 'timeinseconds'],
  double: ['dubbel', 'double', 'dubbelepuntenvraag'],
  unanimity: ['eenstemmigheid', 'unanimity', 'unanimidad'],
  speed: ['snelheid', 'speed', 'rapidez'],
  minigame: ['minigames', 'minijuegos', 'minigame'],
  difficulty: ['niveau', 'level', 'nivel'],
  mediaUrl: ['link', 'url', 'media', 'enlace', 'medialink'],
  mediaKind: ['tipomedia', 'mediakind', 'soortmedia'],
  mediaDescription: ['omschrijvingmedia', 'mediaomschrijving', 'descripcionmedia'],
  fragment: ['startpunt', 'fragmentstart', 'muziekstart', 'musicstart', 'iniciodelamusica'],
};
const settingAliases: Record<SettingKey, string[]> = {
  title: ['titel', 'title', 'titulo', 'quiztitel', 'quiztitle', 'naamquiz', 'quizname'],
  language: ['taal', 'language', 'idioma', 'quiztaal'],
  theme: ['thema', 'theme', 'tema', 'estilo', 'estilovisual'],
  anonymous: ['anoniem', 'anonymous', 'anonimo'],
  hostVotes: ['quizmastermagstemmen', 'quizmastermayvote', 'elanfitrionpuedevotar', 'hostvotes'],
  doubleFinale: ['dubbelefinale', 'doublefinale', 'finaledouble'],
  jokers: ['joker', 'jokerperspeler', 'jokerperplayer', 'comodin', 'comodines', 'comodinporparticipante'],
  teams: ['team', 'teamnamen', 'equipos', 'equipo'],
};

function aliasMap<Key extends string>(source: (language: Language) => Record<Key, string>, extra: Record<Key, string[]>) {
  const map = new Map<string, Key>();
  for (const key of Object.keys(extra) as Key[]) {
    for (const language of fileLanguages) map.set(normalize(source(language)[key]), key);
    for (const alias of extra[key]) map.set(alias, key);
  }
  return map;
}
export const columnAliases = aliasMap(language => fileText[language].columns, aliases);
export const settingAliasMap = aliasMap(language => Object.fromEntries(settingOrder.map(key => [key, fileText[language].settings[key][0]])) as Record<SettingKey, string>, settingAliases);

export function answerColumnNumber(header: string) {
  const match = /^(?:antwoord|answer|respuesta|a)(\d{1,2})$/.exec(normalize(header));
  return match ? Number(match[1]) : 0;
}

// Words people use for the same thing, in all three languages, matched on the text they typed.
const modeWords: [QuestionMode, RegExp][] = [
  ['minigame', /mini/], ['herd', /zelfde|same|misma|herd/], ['ranking', /volgorde|rank|orden|order/],
  ['trivia', /kennis|trivia|conocim|knowledge|meerkeuze|multiplechoice|multiple/], ['poll', /peiling|poll|encuesta|stem/],
  ['open', /open|abiert/], ['majority', /wie|who|quien|namen|names|spelers|players/],
];
export function modeFromLabel(label: string): QuestionMode | undefined {
  const text = normalize(label);
  return text ? modeWords.find(([, pattern]) => pattern.test(text))?.[0] : undefined;
}

export function difficultyFromLabel(label: string): Difficulty | undefined {
  const text = normalize(label);
  if (/^(basis|easy|facil|makkelijk|eenvoudig)$/.test(text)) return 'easy';
  if (/^(standaard|standard|estandar|medium|gemiddeld|normaal|normal)$/.test(text)) return 'medium';
  if (/^(uitdagend|challenging|dificil|hard|moeilijk|difficult)$/.test(text)) return 'hard';
}

export function mediaKindFromLabel(label: string): MediaKind | undefined {
  const text = normalize(label);
  if (/youtube/.test(text)) return 'youtube';
  if (/afbeelding|image|imagen|foto|plaatje|picture/.test(text)) return 'image';
  if (/audio|muziek|music|musica|geluid|sound/.test(text)) return 'audio';
  if (/video/.test(text)) return 'video';
}

export function themeFromLabel(label: string): Theme | undefined {
  const text = normalize(label);
  if (/^(feest|party|fiesta)$/.test(text)) return 'party';
  if (/^(nacht|night|noche|neon)$/.test(text)) return 'neon';
  if (/^(klassiek|classic|clasico)$/.test(text)) return 'classic';
  if (/^(hoogcontrast|highcontrast|altocontraste|contrast)$/.test(text)) return 'contrast';
  if (/^(lounge|salon)$/.test(text)) return 'lounge';
}

export function languageFromLabel(label: string): Language | undefined {
  const text = normalize(label);
  if (/^(nl|nederlands|dutch|neerlandes|holandes)$/.test(text)) return 'nl';
  if (/^(en|english|engels|ingles)$/.test(text)) return 'en';
  if (/^(es|espanol|spanish|spaans|castellano)$/.test(text)) return 'es';
}

export function truthy(value: string): boolean | undefined {
  const text = normalize(value);
  if (/^(ja|j|yes|y|si|x|1|true|waar|verdadero|wahr|aan|on)$/.test(text)) return true;
  if (/^(nee|n|no|0|false|onwaar|falso|uit|off)?$/.test(text)) return false;
}
