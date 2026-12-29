import type { MiniGameDefinition, MiniGameDifficulty, QuestionMedia, QuestionMode, Quiz, QuizQuestion, QuizRound } from './api';
import { decodeCsv, readCsv, unprotect, writeCsv, type Delimiter } from './csvFile';
import { tr, type Language } from './language';
import { youtubeVideo } from './musicFragments';
import { editorMode } from './questionModes';
import {
  answerColumnNumber, columnAliases, columnOrder, difficultyFromLabel, fileLanguages, fileText, languageFromLabel, mediaKindFromLabel,
  modeFromLabel, normalize, settingAliasMap, settingOrder, themeFromLabel, trailingColumns, truthy,
  type ColumnKey, type Difficulty, type MediaKind, type SettingKey,
} from './spreadsheetText';
import { columnName, looksLikeXlsx, readXlsx, writeXlsx, type Cell, type SheetSpec, type SheetStyle, type Validation } from './xlsxFile';

export type Issue = { level: 'error' | 'warning'; row?: number; text: string };
export type ParsedQuiz = { quiz: Quiz; issues: Issue[]; rounds: number; questions: number; language: Language; format: 'xlsx' | 'csv' };
export class SpreadsheetError extends Error {}

export const maxFileBytes = 2_000_000;
const csvDelimiters: Record<Language, Delimiter> = { nl: ';', en: ',', es: ';' };
const modeOrder: QuestionMode[] = ['majority', 'poll', 'trivia', 'open', 'ranking', 'herd', 'minigame'];
const difficultyOrder: Difficulty[] = ['easy', 'medium', 'hard'];
const kindOrder: MediaKind[] = ['image', 'audio', 'video', 'youtube'];
const validationRows = 201;

const gameName = (game: MiniGameDefinition, language: Language) =>
  language === 'nl' ? game.name : language === 'es' ? game.spanishName ?? game.englishName : game.englishName;

// ---------- Writing ----------

const answerColumns = (quiz: Quiz) => Math.max(6, ...quiz.rounds.flatMap(round => round.questions.map(question => question.answers.length)));

function headerRow(language: Language, answerCount: number): string[] {
  const text = fileText[language];
  return [
    ...columnOrder.map(key => text.columns[key]),
    ...Array.from({ length: answerCount }, (_, index) => text.answer(index + 1)),
    ...trailingColumns.map(key => text.columns[key]),
  ];
}

function exampleQuiz(language: Language, games: MiniGameDefinition[]): Quiz {
  const { example } = fileText[language];
  const rounds: QuizRound[] = example.rounds.map(([name, description, multiplier]) => ({ name, description, multiplier, questions: [] }));
  for (const row of example.rows) {
    rounds[row.round].questions.push({
      text: row.text, seconds: row.seconds ?? 30, doublePoints: row.double ?? false, unanimityBonus: false, answers: row.answers ?? [],
      excludedNames: [], mode: row.mode, correctAnswer: row.correct ?? null, speedBonus: row.speed ?? false,
    });
  }
  const game = games[0];
  if (game) rounds[1].questions.push({
    text: gameName(game, language), seconds: game.seconds, doublePoints: false, unanimityBonus: false, answers: [], excludedNames: [],
    mode: 'minigame', miniGame: game.id, miniGameDifficulty: 'medium',
  });
  return { title: '', theme: 'party', draft: true, anonymous: false, hostVotes: false, doubleFinale: false, rounds };
}

function questionGrid(quiz: Quiz, language: Language, games: MiniGameDefinition[], answerCount: number): Cell[][] {
  const text = fileText[language];
  const rows: Cell[][] = [headerRow(language, answerCount)];
  let previous = '';
  quiz.rounds.forEach((round, roundIndex) => {
    let name = round.name.trim() || `${text.columns.round} ${roundIndex + 1}`;
    // Two neighbouring rounds with one name would read back as a single round.
    if (name.toUpperCase() === previous) name = `${name} (2)`;
    previous = name.toUpperCase();
    const questions = round.questions.length ? round.questions : [null];
    questions.forEach((question, questionIndex) => {
      const first = questionIndex === 0;
      const lead: Cell[] = [first ? name : null, first ? round.description || null : null, first ? round.multiplier : null];
      if (!question) { rows.push([...lead, ...Array(2 + answerCount + trailingColumns.length).fill(null)]); return; }
      const mode = editorMode(question);
      const game = question.miniGame ? games.find(candidate => candidate.id === question.miniGame) : undefined;
      const media = question.media && question.media.kind !== 'memory' ? question.media : null;
      rows.push([
        ...lead, question.text, text.modes[mode],
        ...Array.from({ length: answerCount }, (_, index) => question.answers[index] ?? null),
        question.correctAnswer ?? null, question.seconds,
        question.doublePoints ? text.yes : null, question.unanimityBonus ? text.yes : null, question.speedBonus ? text.yes : null,
        game ? gameName(game, language) : null,
        mode === 'minigame' ? text.difficulties[question.miniGameDifficulty ?? 'medium'] : null,
        media?.url ?? null, media ? text.mediaKinds[media.kind as MediaKind] : null, media?.description || null, media?.fragmentStartSeconds ?? null,
      ]);
    });
  });
  return rows;
}

function settingsGrid(quiz: Quiz | null, language: Language): Cell[][] {
  const text = fileText[language];
  const yesNo = (value?: boolean) => value ? text.yes : text.no;
  const values: Record<SettingKey, Cell> = {
    title: quiz?.title ?? '', language: text.languages[quiz?.language ?? language], theme: text.themes[quiz?.theme ?? 'party'],
    anonymous: yesNo(quiz?.anonymous), hostVotes: yesNo(quiz?.hostVotes), doubleFinale: yesNo(quiz?.doubleFinale), jokers: yesNo(quiz?.jokers),
    teams: quiz?.teams?.join(', ') ?? '',
  };
  return [text.settingsHeader, ...settingOrder.map(key => [text.settings[key][0], values[key], text.settings[key][1]])];
}

const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`;

function listsSheet(language: Language, games: MiniGameDefinition[]) {
  const text = fileText[language];
  const columns: { header: string; values: string[] }[] = [
    { header: text.listHeaders.types, values: modeOrder.map(mode => text.modes[mode]) },
    { header: text.listHeaders.yesNo, values: [text.yes, text.no] },
    { header: text.listHeaders.minigames, values: games.map(game => gameName(game, language)) },
    { header: text.listHeaders.difficulties, values: difficultyOrder.map(level => text.difficulties[level]) },
    { header: text.listHeaders.languages, values: fileLanguages.map(code => text.languages[code]) },
    { header: text.listHeaders.themes, values: (['party', 'neon', 'classic', 'contrast', 'lounge'] as const).map(theme => text.themes[theme]) },
    { header: text.columns.mediaKind, values: kindOrder.map(kind => text.mediaKinds[kind]) },
  ];
  const height = Math.max(...columns.map(column => column.values.length)) + 1;
  const rows: Cell[][] = Array.from({ length: height }, (_, row) => columns.map(column => row === 0 ? column.header : column.values[row - 1] ?? null));
  const range = (index: number) => `${quoteSheet(text.sheets.lists)}!$${columnName(index)}$2:$${columnName(index)}$${columns[index].values.length + 1}`;
  const spec: SheetSpec = { name: text.sheets.lists, rows, widths: columns.map(() => 22), hidden: true, style: row => row === 0 ? 'header' : undefined };
  return { spec, types: range(0), yesNo: range(1), minigames: games.length ? range(2) : null, difficulties: range(3), languages: range(4), themes: range(5), kinds: range(6) };
}

const questionWidths = (answerCount: number) =>
  [22, 30, 13, 48, 18, ...Array(answerCount).fill(18), 20, 10, 13, 15, 13, 20, 14, 38, 14, 32, 14];

function questionsSheet(rows: Cell[][], language: Language, answerCount: number, lists: ReturnType<typeof listsSheet> | null, name: string, example: boolean): SheetSpec {
  const text = fileText[language];
  const width = rows[0].length;
  const padded = [...rows];
  while (!example && padded.length < 26) padded.push(Array(width).fill(null));
  const columnOf = (key: ColumnKey) => columnName(columnOrder.includes(key) ? columnOrder.indexOf(key) : columnOrder.length + answerCount + trailingColumns.indexOf(key));
  const span = (key: ColumnKey) => `${columnOf(key)}2:${columnOf(key)}${validationRows}`;
  const message = { title: text.validation.title };
  const validations: Validation[] = [];
  if (lists && !example) {
    const list = (key: ColumnKey, formula: string | null) => { if (formula) validations.push({ sqref: span(key), type: 'list', formula, message: text.validation.list, ...message }); };
    list('type', lists.types); list('double', lists.yesNo); list('unanimity', lists.yesNo); list('speed', lists.yesNo);
    list('minigame', lists.minigames); list('difficulty', lists.difficulties); list('mediaKind', lists.kinds);
    const whole = (key: ColumnKey, min: number, max: number) => validations.push({ sqref: span(key), type: 'whole', min, max, message: text.validation.number, ...message });
    whole('multiplier', 1, 5); whole('seconds', 5, 180); whole('fragment', 0, 7200);
  }
  const style = (row: number, column: number): SheetStyle | undefined =>
    row === 0 ? 'header' : column < 3 && padded[row][column] !== null && padded[row][column] !== undefined ? 'heading' : example ? 'example' : 'text';
  return { name, rows: padded, widths: questionWidths(answerCount), style, freezeHeader: true, validations };
}

function readmeSheet(language: Language): SheetSpec {
  const text = fileText[language];
  const rows: Cell[][] = [[text.readme.title], [], ...text.readme.rows.map(([left, right]) => [left, right || null])];
  return {
    name: text.sheets.readme, rows, widths: [24, 110],
    style: (row, column) => row === 0 ? 'title' : row < 2 ? undefined : !rows[row][1] || column === 0 ? 'heading' : 'text',
  };
}

function quizSheet(quiz: Quiz | null, language: Language): SheetSpec {
  const text = fileText[language];
  const rows = settingsGrid(quiz, language);
  const options = listsSheet(language, []);
  const row = (key: SettingKey) => settingOrder.indexOf(key) + 2;
  const list = (key: SettingKey, formula: string): Validation =>
    ({ sqref: `B${row(key)}`, type: 'list', formula, title: text.validation.title, message: text.validation.list });
  return {
    name: text.sheets.quiz, rows, widths: [32, 34, 70], freezeHeader: true,
    style: (rowIndex, column) => rowIndex === 0 ? 'header' : column === 1 ? 'example' : 'text',
    validations: [
      list('language', options.languages), list('theme', options.themes),
      ...(['anonymous', 'hostVotes', 'doubleFinale', 'jokers'] as const).map(key => list(key, options.yesNo)),
    ],
  };
}

function buildWorkbook(language: Language, games: MiniGameDefinition[], quiz: Quiz | null): Uint8Array {
  const text = fileText[language];
  const lists = listsSheet(language, games);
  const answerCount = quiz ? answerColumns(quiz) : 6;
  const rows = quiz ? questionGrid(quiz, language, games, answerCount) : [headerRow(language, answerCount)];
  const sheets: SheetSpec[] = [
    readmeSheet(language),
    quizSheet(quiz, language),
    questionsSheet(rows, language, answerCount, lists, text.sheets.questions, false),
  ];
  if (!quiz) {
    const example = questionGrid(exampleQuiz(language, games), language, games, answerCount);
    sheets.push(questionsSheet(example, language, answerCount, null, text.sheets.example, true));
  }
  sheets.push(lists.spec);
  return writeXlsx(sheets, quiz ? 2 : 0);
}

export const buildTemplateXlsx = (language: Language, games: MiniGameDefinition[]) => buildWorkbook(language, games, null);
export const buildQuizXlsx = (quiz: Quiz, language: Language, games: MiniGameDefinition[]) => buildWorkbook(language, games, quiz);

export function buildTemplateCsv(language: Language, games: MiniGameDefinition[]) {
  const quiz = exampleQuiz(language, games);
  return writeCsv(questionGrid(quiz, language, games, 6), csvDelimiters[language]);
}
export const buildQuizCsv = (quiz: Quiz, language: Language, games: MiniGameDefinition[]) =>
  writeCsv(questionGrid(quiz, language, games, answerColumns(quiz)), csvDelimiters[language]);

export const countMemoryPhotos = (quiz: Quiz) => quiz.rounds.reduce((sum, round) => sum + round.questions.filter(question => question.media?.kind === 'memory').length, 0);

// ---------- Files ----------

export type SpreadsheetFormat = 'xlsx' | 'csv';
const templateNames: Record<Language, string> = { nl: 'roundmates-quizsjabloon', en: 'roundmates-quiz-template', es: 'roundmates-plantilla-concurso' };

export const templateFileName = (language: Language, format: SpreadsheetFormat) => `${templateNames[language]}.${format}`;

export function quizFileName(quiz: Quiz, format: SpreadsheetFormat) {
  const slug = quiz.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `roundmates-${slug || 'quiz'}.${format}`;
}

export function saveSpreadsheet(name: string, data: Uint8Array | string, format: SpreadsheetFormat) {
  const type = format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTemplate(format: SpreadsheetFormat, language: Language, games: MiniGameDefinition[]) {
  saveSpreadsheet(templateFileName(language, format), format === 'xlsx' ? buildTemplateXlsx(language, games) : buildTemplateCsv(language, games), format);
}

export function downloadQuiz(quiz: Quiz, format: SpreadsheetFormat, language: Language, games: MiniGameDefinition[]) {
  saveSpreadsheet(quizFileName(quiz, format), format === 'xlsx' ? buildQuizXlsx(quiz, language, games) : buildQuizCsv(quiz, language, games), format);
}

const tooLarge = () => new SpreadsheetError(tr('Dit bestand is groter dan 2 MB.', 'This file is larger than 2 MB.', 'Este archivo supera los 2 MB.'));

export async function readSpreadsheetFile(file: File, games: MiniGameDefinition[], uiLanguage: Language) {
  if (file.size > maxFileBytes) throw tooLarge();
  return parseQuizFile(file.name, new Uint8Array(await file.arrayBuffer()), games, uiLanguage);
}

export function describeIssue(issue: Issue) {
  return `${issue.row ? `${tr('Rij', 'Row', 'Fila')} ${issue.row}: ` : ''}${issue.text}`;
}

// The question Assistmate gets when the host asks for a review of a freshly imported file.
export function feedbackPrompt(parsed: ParsedQuiz) {
  const shown = parsed.issues.slice(0, 8);
  const rest = parsed.issues.length - shown.length;
  return cut([
    tr('Ik heb deze quiz zojuist uit een Excel- of CSV-bestand ingelezen. Loop hem na op fouten, onduidelijke of dubbelzinnige vragen en ontbrekende of onjuiste juiste antwoorden. Geef concrete verbeteringen en pas niets aan zolang ik daar niet om vraag.',
      'I just imported this quiz from an Excel or CSV file. Check it for mistakes, unclear or ambiguous questions and missing or wrong correct answers. Give concrete improvements and do not change anything unless I ask you to.',
      'Acabo de importar este concurso desde un archivo de Excel o CSV. Revísalo en busca de errores, preguntas poco claras o ambiguas y respuestas correctas ausentes o incorrectas. Da mejoras concretas y no cambies nada a menos que te lo pida.'),
    ...shown.length ? [tr('Dit viel de import al op:', 'The import already noticed this:', 'La importación ya detectó esto:'), ...shown.map(issue => `- ${describeIssue(issue)}`)] : [],
    ...rest > 0 ? [tr(`… en nog ${rest} andere opmerkingen.`, `… and ${rest} more notes.`, `… y ${rest} notas más.`)] : [],
  ].join('\n'), 1900);
}

// ---------- Reading ----------

const controls = /[\u0000-\u001f\u007f-\u009f]/g;
// Same cleaning as the server: NFKC, no control characters (a line break in a cell becomes a space) and trimmed.
const tidy = (value: string) => value.normalize('NFKC').replace(controls, ' ').replace(/\s+/g, ' ').trim();

function cut(value: string, limit: number) {
  if (value.length <= limit) return value;
  const sliced = value.slice(0, limit);
  return /[\ud800-\udbff]$/.test(sliced) ? sliced.slice(0, -1).trimEnd() : sliced.trimEnd();
}

const unique = <T>(values: T[], key: (value: T) => string) => {
  const seen = new Set<string>();
  return values.filter(value => { const id = key(value).toUpperCase(); if (seen.has(id)) return false; seen.add(id); return true; });
};

function parseNumber(value: string): number | undefined {
  const match = /^-?\d+(?:[.,]\d+)?/.exec(value.replace(/\s/g, ''));
  return match ? Number(match[0].replace(',', '.')) : undefined;
}

type Header = { index: number; columns: Map<ColumnKey, number>; answers: number[]; language: Language | null };

function mapHeader(cells: string[]): Omit<Header, 'index'> {
  const columns = new Map<ColumnKey, number>();
  const answers: [number, number][] = [];
  cells.forEach((cell, index) => {
    const text = normalize(cell ?? '');
    if (!text) return;
    const number = answerColumnNumber(cell);
    if (number) { answers.push([number, index]); return; }
    const key = columnAliases.get(text);
    if (key && !columns.has(key)) columns.set(key, index);
  });
  const scores = fileLanguages.map(language => ({
    language,
    score: cells.filter(cell => (Object.values(fileText[language].columns) as string[]).some(label => normalize(label) === normalize(cell ?? '') && normalize(cell ?? '') !== '')).length,
  })).sort((a, b) => b.score - a.score);
  return { columns, answers: answers.sort((a, b) => a[0] - b[0]).map(([, index]) => index), language: scores[0].score > 0 ? scores[0].language : null };
}

function findHeader(rows: string[][]): Header | null {
  for (let index = 0; index < Math.min(rows.length, 15); index++) {
    const header = mapHeader(rows[index] ?? []);
    if (header.columns.has('question') && header.columns.size + header.answers.length >= 2) return { index, ...header };
  }
  return null;
}

const sheetNames = (key: keyof typeof fileText.nl.sheets) => new Set(fileLanguages.map(language => normalize(fileText[language].sheets[key])));
const isOle = (bytes: Uint8Array) => bytes.length > 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

const warn = (row: number | undefined, text: string): Issue => ({ level: 'warning', row, text });
const fail = (row: number | undefined, text: string): Issue => ({ level: 'error', row, text });

function readSettings(rows: string[][]) {
  const settings: Partial<Record<SettingKey, string>> = {};
  for (const row of rows) {
    const key = settingAliasMap.get(normalize(row[0] ?? ''));
    if (key && !(key in settings)) settings[key] = row[1] ?? '';
  }
  return settings;
}

const isYouTubeHost = (host: string) => /(^|\.)youtube\.com$|^youtu\.be$|^www\.youtube-nocookie\.com$/.test(host);

function readMedia(url: string, kindLabel: string, description: string, fragmentCell: string, row: number, issues: Issue[]): QuestionMedia | null {
  if (!url && !kindLabel && !description && !fragmentCell) return null;
  if (!url) { issues.push(warn(row, tr('Media zonder link is overgeslagen.', 'Media without a link was skipped.', 'Se ha omitido el contenido multimedia sin enlace.'))); return null; }
  let link = url.replace(/\s/g, '');
  let upgraded = false;
  if (/^http:\/\//i.test(link)) { link = `https://${link.slice(7)}`; upgraded = true; }
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(link) && /^[^/?#.]+(\.[^/?#.]+)+/.test(link)) link = `https://${link}`;
  const invalid = () => { issues.push(warn(row, tr(`De media-link "${cut(url, 40)}" is geen geldige https-link en is overgeslagen.`, `The media link "${cut(url, 40)}" is not a valid https link and was skipped.`, `El enlace multimedia "${cut(url, 40)}" no es un enlace https válido y se ha omitido.`))); return null; };
  if (link.length > 512 || !URL.canParse(link)) return invalid();
  const parsed = new URL(link);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !parsed.hostname.includes('.') || /^\[|^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) return invalid();
  if (upgraded) issues.push(warn(row, tr('De media-link begon met http en is veranderd in https.', 'The media link started with http and was changed to https.', 'El enlace multimedia empezaba por http y se ha cambiado a https.')));
  let kind = mediaKindFromLabel(kindLabel);
  if (kindLabel && !kind) issues.push(warn(row, tr(`Mediatype "${cut(kindLabel, 30)}" is onbekend; ik bepaal het type aan de hand van de link.`, `Media type "${cut(kindLabel, 30)}" is unknown; I work out the type from the link.`, `El tipo de contenido "${cut(kindLabel, 30)}" es desconocido; lo deduzco del enlace.`)));
  const video = youtubeVideo(link);
  if (video) kind = 'youtube';
  else if (isYouTubeHost(parsed.hostname)) {
    issues.push(warn(row, tr('Dit is geen YouTube-videolink die Roundmates kan afspelen en is overgeslagen.', 'This is not a YouTube video link Roundmates can play and was skipped.', 'Este no es un enlace de vídeo de YouTube que Roundmates pueda reproducir y se ha omitido.')));
    return null;
  } else if (!kind || kind === 'youtube') {
    const extension = /\.([a-z0-9]{2,5})$/i.exec(parsed.pathname)?.[1]?.toLowerCase() ?? '';
    kind = /^(mp3|m4a|ogg|oga|wav|aac|flac)$/.test(extension) ? 'audio' : /^(mp4|webm|mov|m4v|ogv)$/.test(extension) ? 'video' : 'image';
    if (!/^(mp3|m4a|ogg|oga|wav|aac|flac|mp4|webm|mov|m4v|ogv|jpe?g|png|gif|webp|avif|svg)$/.test(extension))
      issues.push(warn(row, tr('Ik kon het mediatype niet aan de link zien en ga uit van een afbeelding.', 'I could not tell the media type from the link and assume an image.', 'No pude deducir el tipo de contenido del enlace y supongo que es una imagen.')));
  }
  const media: QuestionMedia = { kind, url: link, description: cut(tidy(description), 180) };
  if (tidy(description).length > 180) issues.push(warn(row, tr('De media-omschrijving is ingekort tot 180 tekens.', 'The media description was shortened to 180 characters.', 'La descripción del contenido se ha acortado a 180 caracteres.')));
  if (!media.description) issues.push(warn(row, tr('Media zonder omschrijving: vul die later aan in de editor.', 'Media without a description: add one later in the editor.', 'Contenido sin descripción: añádela más tarde en el editor.')));
  const start = parseNumber(fragmentCell);
  if (fragmentCell && start === undefined) issues.push(warn(row, tr('Het startpunt van de muziek is geen getal en is genegeerd.', 'The music start is not a number and was ignored.', 'El inicio de la música no es un número y se ha ignorado.')));
  else if (start !== undefined) {
    if (kind !== 'audio' && kind !== 'youtube') issues.push(warn(row, tr('Een startpunt kan alleen bij muziek of YouTube; het is genegeerd.', 'A start point only works for music or YouTube; it was ignored.', 'El punto de inicio solo sirve para música o YouTube; se ha ignorado.')));
    else if (/(^|\.)spotify\.com$/.test(parsed.hostname)) issues.push(warn(row, tr('Spotify ondersteunt geen startpunt; het is genegeerd.', 'Spotify does not support a start point; it was ignored.', 'Spotify no admite un punto de inicio; se ha ignorado.')));
    else {
      media.fragmentStartSeconds = Math.min(7200, Math.max(0, Math.round(start)));
      if (media.fragmentStartSeconds !== start) issues.push(warn(row, tr('Het startpunt is aangepast naar een waarde tussen 0 en 7200 seconden.', 'The start point was adjusted to between 0 and 7200 seconds.', 'El punto de inicio se ha ajustado a un valor entre 0 y 7200 segundos.')));
    }
  }
  return media;
}

type RowInput = { get: (key: ColumnKey) => string; answerCells: string[] };

function readQuestion(input: RowInput, row: number, games: MiniGameDefinition[], language: Language, issues: Issue[]): QuizQuestion | undefined {
  const { get } = input;
  const typeLabel = get('type');
  const gameCell = get('minigame');
  const correctCell = get('correct');
  const cap = (value: string, limit: number, what: string) => {
    if (value.length > limit) issues.push(warn(row, tr(`${what} is ingekort tot ${limit} tekens.`, `${what} was shortened to ${limit} characters.`, `${what} se ha acortado a ${limit} caracteres.`)));
    return cut(value, limit);
  };
  let answers = unique(input.answerCells.map(cell => cut(tidy(cell), 50)).filter(Boolean), answer => answer);
  const rawAnswers = input.answerCells.map(tidy).filter(Boolean);
  if (rawAnswers.some(answer => answer.length > 50)) issues.push(warn(row, tr('Een antwoord is ingekort tot 50 tekens.', 'An answer was shortened to 50 characters.', 'Una respuesta se ha acortado a 50 caracteres.')));
  if (answers.length < rawAnswers.length) issues.push(warn(row, tr('Dubbele antwoorden zijn weggelaten.', 'Duplicate answers were left out.', 'Se han omitido las respuestas duplicadas.')));

  let mode = modeFromLabel(typeLabel);
  if (!mode) {
    mode = gameCell ? 'minigame' : answers.length >= 2 && correctCell ? 'trivia' : answers.length >= 1 ? 'poll' : 'majority';
    if (typeLabel) issues.push(warn(row, tr(`Onbekend type "${cut(typeLabel, 30)}"; ik ga uit van "${fileText.nl.modes[mode]}".`, `Unknown type "${cut(typeLabel, 30)}"; I assume "${fileText.en.modes[mode]}".`, `Tipo desconocido "${cut(typeLabel, 30)}"; supongo "${fileText.es.modes[mode]}".`)));
    else if (mode !== 'majority') issues.push(warn(row, tr(`Geen type ingevuld; ik ga uit van "${fileText.nl.modes[mode]}".`, `No type filled in; I assume "${fileText.en.modes[mode]}".`, `Sin tipo; supongo "${fileText.es.modes[mode]}".`)));
  }

  const double = truthyCell(get('double'), row, issues);
  let seconds: number | undefined;
  const secondsCell = get('seconds');
  if (secondsCell) {
    const value = parseNumber(secondsCell);
    if (value === undefined) issues.push(warn(row, tr(`De tijd "${cut(secondsCell, 20)}" is geen getal; de standaardtijd wordt gebruikt.`, `The time "${cut(secondsCell, 20)}" is not a number; the default time is used.`, `El tiempo "${cut(secondsCell, 20)}" no es un número; se usa el tiempo predeterminado.`)));
    else seconds = Math.round(value);
  }
  const clampSeconds = (value: number, minimum: number) => {
    const clamped = Math.min(180, Math.max(minimum, value));
    if (clamped !== value) issues.push(warn(row, tr(`De tijd is aangepast naar ${clamped} seconden (toegestaan: ${minimum} tot 180).`, `The time was adjusted to ${clamped} seconds (allowed: ${minimum} to 180).`, `El tiempo se ha ajustado a ${clamped} segundos (permitido: de ${minimum} a 180).`)));
    return clamped;
  };

  if (mode === 'minigame') {
    const wanted = normalize(gameCell);
    const game = games.find(candidate => [candidate.id, candidate.name, candidate.englishName, candidate.spanishName ?? ''].some(name => normalize(name) === wanted && wanted !== ''));
    if (!game) {
      issues.push(fail(row, gameCell
        ? tr(`Onbekende minigame "${cut(gameCell, 30)}"; kies er een uit de lijst. De rij is overgeslagen.`, `Unknown mini-game "${cut(gameCell, 30)}"; pick one from the list. The row was skipped.`, `Minijuego desconocido "${cut(gameCell, 30)}"; elige uno de la lista. Se ha omitido la fila.`)
        : tr('Kies een minigame uit de lijst. De rij is overgeslagen.', 'Pick a mini-game from the list. The row was skipped.', 'Elige un minijuego de la lista. Se ha omitido la fila.')));
      return;
    }
    if (answers.length || correctCell || get('mediaUrl') || get('unanimity') || get('speed'))
      issues.push(warn(row, tr('Een minigame heeft geen antwoorden, media of bonussen; die zijn genegeerd.', 'A mini-game has no answers, media or bonuses; those were ignored.', 'Un minijuego no tiene respuestas, contenido multimedia ni bonificaciones; se han ignorado.')));
    const levelCell = get('difficulty');
    const level = difficultyFromLabel(levelCell);
    if (levelCell && !level) issues.push(warn(row, tr(`Onbekende moeilijkheid "${cut(levelCell, 20)}"; standaard is gebruikt.`, `Unknown difficulty "${cut(levelCell, 20)}"; standard was used.`, `Dificultad desconocida "${cut(levelCell, 20)}"; se ha usado la estándar.`)));
    const text = cap(tidy(get('question')), 160, tr('De vraag', 'The question', 'La pregunta'));
    return {
      text: text || gameName(game, language), seconds: clampSeconds(seconds ?? game.seconds, game.minimumSeconds), doublePoints: double, unanimityBonus: false,
      answers: [], excludedNames: [], mode, correctAnswer: null, speedBonus: false, media: null, miniGame: game.id, miniGameDifficulty: (level ?? 'medium') as MiniGameDifficulty,
    };
  }

  if (gameCell) issues.push(warn(row, tr('Een minigame hoort alleen bij het type Minigame; de kolom is genegeerd.', 'A mini-game only goes with the Mini-game type; the column was ignored.', 'Un minijuego solo va con el tipo Minijuego; se ha ignorado la columna.')));
  const answerLimit = mode === 'ranking' ? 6 : 12;
  if (mode === 'open' || mode === 'herd') {
    if (answers.length) issues.push(warn(row, tr('Bij dit type typen spelers zelf antwoorden; de antwoorden zijn genegeerd.', 'With this type players come up with their own answers; the answers were ignored.', 'Con este tipo los participantes escriben sus propias respuestas; se han ignorado las respuestas.')));
    answers = [];
  } else if (mode === 'majority' && answers.length) {
    mode = 'poll';
    issues.push(warn(row, tr('Een vraag met antwoorden is een peiling; het type is aangepast.', 'A question with answers is a poll; the type was adjusted.', 'Una pregunta con respuestas es una encuesta; se ha ajustado el tipo.')));
  }
  if (answers.length > answerLimit) {
    issues.push(warn(row, tr(`Maximaal ${answerLimit} antwoorden; de rest is weggelaten.`, `At most ${answerLimit} answers; the rest was left out.`, `Como máximo ${answerLimit} respuestas; el resto se ha omitido.`)));
    answers = answers.slice(0, answerLimit);
  }

  let correct: string | null = null;
  if (mode === 'trivia') {
    const wanted = cut(tidy(correctCell), 50);
    if (!wanted) issues.push(warn(row, tr('Kennisvraag zonder juist antwoord: vul dat later aan.', 'Trivia question without a correct answer: add it later.', 'Pregunta de conocimientos sin respuesta correcta: añádela más tarde.')));
    else {
      const byText = answers.find(answer => answer.toUpperCase() === wanted.toUpperCase());
      const index = /^\d{1,2}$/.test(wanted) ? Number(wanted) - 1 : /^[A-La-l]$/.test(wanted) ? wanted.toUpperCase().charCodeAt(0) - 65 : -1;
      if (byText) correct = byText;
      else if (index >= 0 && index < answers.length) correct = answers[index];
      else if (answers.length < 12) { answers = [...answers, wanted]; correct = wanted; issues.push(warn(row, tr('Het juiste antwoord stond niet bij de antwoorden en is toegevoegd.', 'The correct answer was not among the answers and was added.', 'La respuesta correcta no estaba entre las respuestas y se ha añadido.'))); }
      else issues.push(warn(row, tr('Het juiste antwoord staat niet bij de antwoorden en is weggelaten.', 'The correct answer is not among the answers and was left out.', 'La respuesta correcta no está entre las respuestas y se ha omitido.')));
    }
  } else if (correctCell) issues.push(warn(row, tr('Een juist antwoord hoort alleen bij een kennisvraag; het is genegeerd.', 'A correct answer only goes with a trivia question; it was ignored.', 'Una respuesta correcta solo va con una pregunta de conocimientos; se ha ignorado.')));
  if (mode === 'trivia' && answers.length < 2) issues.push(warn(row, tr('Een kennisvraag heeft minstens 2 antwoorden nodig.', 'A trivia question needs at least 2 answers.', 'Una pregunta de conocimientos necesita al menos 2 respuestas.')));
  if (mode === 'poll' && answers.length < 2) issues.push(warn(row, tr('Een peiling heeft minstens 2 antwoorden nodig.', 'A poll needs at least 2 answers.', 'Una encuesta necesita al menos 2 respuestas.')));
  if (mode === 'ranking' && answers.length < 3) issues.push(warn(row, tr('Een volgordevraag heeft 3 tot 6 antwoorden nodig.', 'A ranking question needs 3 to 6 answers.', 'Una pregunta de orden necesita de 3 a 6 respuestas.')));

  let unanimity = truthyCell(get('unanimity'), row, issues);
  if (unanimity && mode === 'ranking') { unanimity = false; issues.push(warn(row, tr('Eenstemmigheidsbonus bestaat niet bij een volgordevraag; genegeerd.', 'The unanimity bonus does not exist for ranking questions; ignored.', 'La bonificación por unanimidad no existe en las preguntas de orden; se ha ignorado.'))); }
  let speed = truthyCell(get('speed'), row, issues);
  if (speed && mode !== 'trivia') { speed = false; issues.push(warn(row, tr('Snelheidsbonus kan alleen bij een kennisvraag; genegeerd.', 'The speed bonus only works for trivia questions; ignored.', 'La bonificación por rapidez solo funciona en preguntas de conocimientos; se ha ignorado.'))); }

  const text = cap(tidy(get('question')), 160, tr('De vraag', 'The question', 'La pregunta'));
  if (!text) issues.push(warn(row, tr('Rij zonder vraagtekst: vul die later aan.', 'Row without a question text: add it later.', 'Fila sin texto de pregunta: añádelo más tarde.')));
  return {
    text, seconds: clampSeconds(seconds ?? 30, 5), doublePoints: double, unanimityBonus: unanimity, answers, excludedNames: [], mode,
    correctAnswer: correct, speedBonus: speed, media: readMedia(get('mediaUrl'), get('mediaKind'), get('mediaDescription'), get('fragment'), row, issues),
    miniGame: null, miniGameDifficulty: null,
  };
}

function truthyCell(value: string, row: number, issues: Issue[]) {
  const result = truthy(value);
  if (result === undefined) issues.push(warn(row, tr(`"${cut(value, 20)}" begrijp ik niet als ja of nee; ik ga uit van nee.`, `I do not read "${cut(value, 20)}" as yes or no; I assume no.`, `No entiendo "${cut(value, 20)}" como sí o no; supongo que no.`)));
  return result ?? false;
}

export function parseQuizFile(fileName: string, bytes: Uint8Array, games: MiniGameDefinition[], uiLanguage: Language): ParsedQuiz {
  const issues: Issue[] = [];
  if (bytes.length > maxFileBytes) throw new SpreadsheetError(tr('Dit bestand is groter dan 2 MB.', 'This file is larger than 2 MB.', 'Este archivo supera los 2 MB.'));
  if (bytes.length === 0) throw new SpreadsheetError(tr('Dit bestand is leeg.', 'This file is empty.', 'Este archivo está vacío.'));
  const lower = fileName.toLowerCase();
  if (/\.xls$/.test(lower) || isOle(bytes)) throw new SpreadsheetError(tr('Dit is het oude Excel-formaat (.xls). Sla het bestand op als .xlsx of CSV en probeer opnieuw.', 'This is the old Excel format (.xls). Save the file as .xlsx or CSV and try again.', 'Este es el formato antiguo de Excel (.xls). Guarda el archivo como .xlsx o CSV e inténtalo de nuevo.'));

  let format: ParsedQuiz['format'] = 'csv';
  let questionRows: string[][] = [];
  let settingRows: string[][] = [];
  let header: Header | null = null;
  if (looksLikeXlsx(bytes) || /\.xlsx$/.test(lower)) {
    const sheets = looksLikeXlsx(bytes) ? readXlsx(bytes) : null;
    if (!sheets?.length) throw new SpreadsheetError(tr('Dit bestand is geen leesbaar Excel-bestand (.xlsx).', 'This is not a readable Excel (.xlsx) file.', 'Este no es un archivo de Excel (.xlsx) legible.'));
    format = 'xlsx';
    const quizNames = sheetNames('quiz');
    const skipped = new Set([...sheetNames('readme'), ...sheetNames('example'), ...sheetNames('lists')]);
    const candidates = sheets.filter(sheet => !skipped.has(normalize(sheet.name)));
    const sheet = [...candidates.filter(candidate => !quizNames.has(normalize(candidate.name))), ...candidates.filter(candidate => quizNames.has(normalize(candidate.name)))]
      .find(candidate => findHeader(candidate.rows));
    if (!sheet) throw new SpreadsheetError(tr('Ik vind geen tabblad met een kolom “Vraag”. Gebruik het sjabloon van Roundmates.', 'I cannot find a sheet with a “Question” column. Use the Roundmates template.', 'No encuentro ninguna hoja con una columna «Pregunta». Usa la plantilla de Roundmates.'));
    header = findHeader(sheet.rows);
    questionRows = sheet.rows;
    settingRows = candidates.find(candidate => candidate !== sheet && quizNames.has(normalize(candidate.name)))?.rows ?? [];
  } else {
    questionRows = readCsv(decodeCsv(bytes)).map(row => row.map(unprotect));
    header = findHeader(questionRows);
    if (!header) throw new SpreadsheetError(tr('Ik vind geen kolom “Vraag” in dit bestand. Gebruik het CSV-sjabloon van Roundmates.', 'I cannot find a “Question” column in this file. Use the Roundmates CSV template.', 'No encuentro ninguna columna «Pregunta» en este archivo. Usa la plantilla CSV de Roundmates.'));
  }
  if (!header) throw new SpreadsheetError(tr('Ik vind geen kolom “Vraag”.', 'I cannot find a “Question” column.', 'No encuentro ninguna columna «Pregunta».'));

  const settings = readSettings(settingRows);
  const language = languageFromLabel(settings.language ?? '') ?? header.language ?? uiLanguage;
  const columns = header.columns;
  const rounds: QuizRound[] = [];
  let current: QuizRound | undefined;
  let multiplierSet = false;
  let questions = 0;
  let roundOverflow = false;
  let questionOverflow = false;

  for (let offset = header.index + 1; offset < questionRows.length; offset++) {
    const cells = questionRows[offset] ?? [];
    if (cells.every(cell => !(cell ?? '').trim())) continue;
    const row = offset + 1;
    const get = (key: ColumnKey) => tidy(cells[columns.get(key) ?? -1] ?? '');
    const answerCells = header.answers.map(index => cells[index] ?? '');

    let roundName = get('round');
    if (roundName.length > 60) { issues.push(warn(row, tr('De rondenaam is ingekort tot 60 tekens.', 'The round name was shortened to 60 characters.', 'El nombre de la ronda se ha acortado a 60 caracteres.'))); roundName = cut(roundName, 60); }
    if (roundOverflow && !roundName) continue;
    if (roundName && (!current || roundName.toUpperCase() !== current.name.toUpperCase())) {
      if (rounds.length >= 12) {
        if (!roundOverflow) issues.push(fail(row, tr('Een quiz heeft maximaal 12 rondes; deze rij en alles daarna is overgeslagen.', 'A quiz has at most 12 rounds; this row and everything after it was skipped.', 'Un concurso tiene como máximo 12 rondas; se han omitido esta fila y las siguientes.')));
        roundOverflow = true;
        continue;
      }
      current = { name: roundName, description: '', multiplier: 1, questions: [] };
      rounds.push(current);
      multiplierSet = false;
    } else if (!current) {
      current = { name: `${fileText[language].columns.round} 1`, description: '', multiplier: 1, questions: [] };
      rounds.push(current);
      multiplierSet = false;
    }
    if (roundOverflow) continue;

    const description = get('roundDescription');
    if (description && !current.description) {
      if (description.length > 180) issues.push(warn(row, tr('De rondeomschrijving is ingekort tot 180 tekens.', 'The round description was shortened to 180 characters.', 'La descripción de la ronda se ha acortado a 180 caracteres.')));
      current.description = cut(description, 180);
    }
    const multiplierCell = get('multiplier');
    if (multiplierCell && !multiplierSet) {
      multiplierSet = true;
      const value = parseNumber(multiplierCell);
      if (value === undefined) issues.push(warn(row, tr(`Rondefactor "${cut(multiplierCell, 20)}" is geen getal; 1 is gebruikt.`, `Round multiplier "${cut(multiplierCell, 20)}" is not a number; 1 was used.`, `El multiplicador "${cut(multiplierCell, 20)}" no es un número; se ha usado 1.`)));
      else {
        current.multiplier = Math.min(5, Math.max(1, Math.round(value)));
        if (current.multiplier !== value) issues.push(warn(row, tr(`De rondefactor is aangepast naar ${current.multiplier} (toegestaan: 1 tot 5).`, `The round multiplier was adjusted to ${current.multiplier} (allowed: 1 to 5).`, `El multiplicador se ha ajustado a ${current.multiplier} (permitido: de 1 a 5).`)));
      }
    }

    const hasQuestion = answerCells.some(cell => tidy(cell)) ||
      (['question', 'type', 'correct', 'seconds', 'double', 'unanimity', 'speed', 'minigame', 'difficulty', 'mediaUrl', 'mediaKind', 'mediaDescription', 'fragment'] as ColumnKey[]).some(key => get(key));
    if (!hasQuestion) continue;
    if (questions >= 60) {
      if (!questionOverflow) issues.push(fail(row, tr('Een quiz heeft maximaal 60 vragen; deze rij en alles daarna is overgeslagen.', 'A quiz has at most 60 questions; this row and everything after it was skipped.', 'Un concurso tiene como máximo 60 preguntas; se han omitido esta fila y las siguientes.')));
      questionOverflow = true;
      continue;
    }
    const question = readQuestion({ get, answerCells }, row, games, language, issues);
    if (!question) continue;
    current.questions.push(question);
    questions++;
  }

  const filled = rounds.filter(round => round.questions.length > 0);
  if (filled.length < rounds.length) issues.push(warn(undefined, tr('Rondes zonder vragen zijn weggelaten.', 'Rounds without questions were left out.', 'Se han omitido las rondas sin preguntas.')));
  if (!filled.length) throw new SpreadsheetError(tr('Ik vond geen vragen in dit bestand. Vul minstens één vraag in onder de kolomkoppen.', 'I found no questions in this file. Fill in at least one question under the column headings.', 'No encontré ninguna pregunta en este archivo. Escribe al menos una pregunta bajo los encabezados.'));

  const titleText = tidy(settings.title ?? '');
  const base = tidy(fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  let title = titleText || base || tr('Nieuwe quiz', 'New quiz', 'Nuevo concurso');
  if (title.length > 70) { issues.push(warn(undefined, tr('De titel is ingekort tot 70 tekens.', 'The title was shortened to 70 characters.', 'El título se ha acortado a 70 caracteres.'))); title = cut(title, 70); }
  const themeCell = tidy(settings.theme ?? '');
  const theme = themeFromLabel(themeCell) ?? 'party';
  if (themeCell && !themeFromLabel(themeCell)) issues.push(warn(undefined, tr(`Onbekend thema "${cut(themeCell, 20)}"; Feest is gebruikt.`, `Unknown theme "${cut(themeCell, 20)}"; Party was used.`, `Estilo desconocido "${cut(themeCell, 20)}"; se ha usado Fiesta.`)));

  let teams = unique((settings.teams ?? '').split(/[,;\n]/).map(team => cut(tidy(team), 24)).filter(Boolean), team => team);
  if (teams.length > 6) { issues.push(warn(undefined, tr('Maximaal 6 teams; de rest is weggelaten.', 'At most 6 teams; the rest was left out.', 'Como máximo 6 equipos; el resto se ha omitido.'))); teams = teams.slice(0, 6); }
  if (teams.length === 1) { issues.push(warn(undefined, tr('Eén team is geen teamspel; de teams zijn weggelaten.', 'One team is not a team game; the teams were left out.', 'Un equipo no es un juego por equipos; se han omitido los equipos.'))); teams = []; }
  const flag = (key: SettingKey) => {
    const value = settings[key] ?? '';
    const result = truthy(value);
    if (result === undefined) issues.push(warn(undefined, tr(`Instelling "${cut(value, 20)}" begrijp ik niet als ja of nee; nee is gebruikt.`, `I do not read the setting "${cut(value, 20)}" as yes or no; no was used.`, `No entiendo el ajuste "${cut(value, 20)}" como sí o no; se ha usado no.`)));
    return result ?? false;
  };

  const quiz: Quiz = {
    title, theme, draft: true, anonymous: flag('anonymous'), hostVotes: flag('hostVotes'), doubleFinale: flag('doubleFinale'), jokers: flag('jokers'),
    language, rounds: filled, ...(teams.length ? { teams } : {}),
  };
  return { quiz, issues, rounds: filled.length, questions, language, format };
}
