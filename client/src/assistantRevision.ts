import type { Quiz, QuizQuestion, QuizRevision } from './api';
import { tr } from './language';
import { answerStyleOptions, revealStyleOptions } from './presentation';
import { editorMode, modeChips } from './questionModes';
import { socialMoodName } from './socialMoods';

// The quiz a revision was prepared for: the one in the library or editor (id, absent for a quiz that was never saved) and a
// fingerprint of its contents, so a revision is never applied to a quiz that has been edited since Assistmate saw it.
export type RevisionTarget = { id?: string; fingerprint: string };
export type RevisionSummary = { lines: string[]; hidden: number };

// The quiz as Assistmate sees it. A question with media keeps a stub without the address, so the assistant learns which questions
// have media while the links stay on this device.
export function forAssistant(quiz: Quiz): Quiz {
  return { ...quiz, rounds: quiz.rounds.map(round => ({ ...round, questions: round.questions.map(question =>
    ({ ...question, media: question.media ? { ...question.media, url: '' } : null })) })) };
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== null && item !== undefined)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// A short non-cryptographic hash (cyrb53); all it has to do is notice that the quiz was edited.
export function fingerprint(quiz: Quiz): string {
  const text = canonical(forAssistant(quiz));
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }
  first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
  second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
  return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumbers = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every(item => Number.isInteger(item) && item >= 0);

// Revisions are kept in sessionStorage; only a well-formed one may be offered for applying again.
export function isRevision(value: unknown): value is QuizRevision {
  if (!isObject(value) || !isObject(value.quiz) || typeof value.quiz.title !== 'string' || !Array.isArray(value.quiz.rounds)) return false;
  const rounds = value.quiz.rounds;
  if (!rounds.every(round => isObject(round) && Array.isArray(round.questions) &&
    round.questions.every(question => isObject(question) && typeof question.text === 'string' && Array.isArray(question.answers)))) return false;
  const questions = rounds.reduce((total: number, round: { questions: unknown[] }) => total + round.questions.length, 0);
  return isNumbers(value.sources, questions) && isNumbers(value.roundSources, rounds.length);
}

export const isTarget = (value: unknown): value is RevisionTarget =>
  isObject(value) && typeof value.fingerprint === 'string' && (value.id === undefined || typeof value.id === 'string');

// The revised quiz as the editor should get it: the proposal with the media of the kept questions put back.
export function applyRevision(base: Quiz, revision: QuizRevision): Quiz {
  const originals = base.rounds.flatMap(round => round.questions);
  let position = 0;
  return { ...revision.quiz, rounds: revision.quiz.rounds.map(round => ({ ...round, questions: round.questions.map(question => {
    const media = originals[(revision.sources[position++] ?? 0) - 1]?.media;
    return media && question.mode !== 'minigame' ? { ...question, media } : question;
  }) })) };
}

const text = (value: string | null | undefined) => (value ?? '').normalize('NFKC').trim();
const list = (values: string[] | null | undefined) => (values ?? []).map(text).filter(Boolean);
const sameList = (left: string[], right: string[]) => left.length === right.length && left.every((item, index) => item === right[index]);
const quote = (value: string, length = 48) => {
  const flat = text(value).replace(/\s+/g, ' ');
  return `“${flat.length > length ? `${flat.slice(0, length - 1)}…` : flat}”`;
};
const on = (value: boolean) => value ? tr('aan', 'on', 'activado') : tr('uit', 'off', 'desactivado');
const themeNames = {
  party: tr('Feest', 'Party', 'Fiesta'), neon: tr('Nacht', 'Night', 'Noche'), classic: tr('Klassiek', 'Classic', 'Clásico'),
  contrast: tr('Hoog contrast', 'High contrast', 'Alto contraste'), lounge: tr('Lounge', 'Lounge', 'Salón'),
};
const languageNames = { nl: 'Nederlands', en: 'English', es: 'Español' };
const styleName = (options: { id: string; label: string }[], value: string | undefined, fallback: string) =>
  options.find(option => option.id === (value ?? fallback))?.label ?? value ?? fallback;
const switches = [
  { key: 'anonymous', label: tr('Anoniem stemmen', 'Anonymous voting', 'Votación anónima') },
  { key: 'doubleFinale', label: tr('Dubbele punten voor de finale', 'Double points for the finale', 'Puntos dobles en la final') },
  { key: 'jokers', label: tr('Jokers', 'Jokers', 'Comodines') },
  { key: 'socialMode', label: tr('Borrelspel (18+)', 'Social edition (18+)', 'Edición social (18+)') },
] as const;

function settingChanges(before: Quiz, after: Quiz) {
  const lines: string[] = [];
  const counts = [[before.rounds.length, after.rounds.length], [before.rounds.reduce((sum, round) => sum + round.questions.length, 0),
    after.rounds.reduce((sum, round) => sum + round.questions.length, 0)]];
  if (counts[0][0] !== counts[0][1] || counts[1][0] !== counts[1][1])
    lines.push(tr(`Rondes: ${counts[0][0]} → ${counts[0][1]} · vragen: ${counts[1][0]} → ${counts[1][1]}`,
      `Rounds: ${counts[0][0]} → ${counts[0][1]} · questions: ${counts[1][0]} → ${counts[1][1]}`,
      `Rondas: ${counts[0][0]} → ${counts[0][1]} · preguntas: ${counts[1][0]} → ${counts[1][1]}`));
  if (text(before.title) !== text(after.title))
    lines.push(tr(`Titel: ${quote(before.title)} → ${quote(after.title)}`, `Title: ${quote(before.title)} → ${quote(after.title)}`,
      `Título: ${quote(before.title)} → ${quote(after.title)}`));
  const [fromLanguage, toLanguage] = [before.language ?? 'nl', after.language ?? 'nl'];
  if (fromLanguage !== toLanguage)
    lines.push(tr(`Quiztaal: ${languageNames[fromLanguage]} → ${languageNames[toLanguage]}`, `Quiz language: ${languageNames[fromLanguage]} → ${languageNames[toLanguage]}`,
      `Idioma del concurso: ${languageNames[fromLanguage]} → ${languageNames[toLanguage]}`));
  if (before.theme !== after.theme)
    lines.push(tr(`Thema: ${themeNames[before.theme]} → ${themeNames[after.theme]}`, `Theme: ${themeNames[before.theme]} → ${themeNames[after.theme]}`,
      `Estilo visual: ${themeNames[before.theme]} → ${themeNames[after.theme]}`));
  for (const { key, label } of switches) if (Boolean(before[key]) !== Boolean(after[key])) lines.push(`${label}: ${on(Boolean(after[key]))}`);
  if (after.socialMode && (before.socialLevel ?? 1) !== (after.socialLevel ?? 1))
    lines.push(`${tr('Sfeer van de avond', 'Mood of the evening', 'Ambiente de la noche')}: ${socialMoodName(before.socialLevel)} → ${socialMoodName(after.socialLevel)}`);
  const [fromTeams, toTeams] = [list(before.teams), list(after.teams)];
  if (!sameList(fromTeams, toTeams)) {
    const names = toTeams.length ? toTeams.map(team => quote(team)).join(', ') : tr('geen', 'none', 'ninguno');
    lines.push(`${tr('Teams', 'Teams', 'Equipos')}: ${names}`);
  }
  if ((before.answerStyle ?? 'classic') !== (after.answerStyle ?? 'classic'))
    lines.push(`${tr('Antwoordweergave', 'Answer display', 'Presentación de respuestas')}: ${styleName(answerStyleOptions, before.answerStyle, 'classic')} → ${styleName(answerStyleOptions, after.answerStyle, 'classic')}`);
  if ((before.revealStyle ?? 'bars') !== (after.revealStyle ?? 'bars'))
    lines.push(`${tr('Onthulling', 'Reveal', 'Revelación')}: ${styleName(revealStyleOptions, before.revealStyle, 'bars')} → ${styleName(revealStyleOptions, after.revealStyle, 'bars')}`);
  return lines;
}

function questionChanges(before: QuizQuestion, after: QuizQuestion) {
  const changes: string[] = [];
  const [fromMode, toMode] = [editorMode(before), editorMode(after)];
  if (text(before.text) !== text(after.text)) changes.push(tr('tekst', 'text', 'texto'));
  if (fromMode !== toMode)
    changes.push(tr(`type ${modeChips[fromMode]} → ${modeChips[toMode]}`, `type ${modeChips[fromMode]} → ${modeChips[toMode]}`, `tipo ${modeChips[fromMode]} → ${modeChips[toMode]}`));
  if (!sameList(list(before.answers), list(after.answers))) changes.push(tr('antwoorden', 'answers', 'respuestas'));
  if (toMode === 'trivia' && text(before.correctAnswer) !== text(after.correctAnswer)) changes.push(tr('juiste antwoord', 'correct answer', 'respuesta correcta'));
  if (!sameList(list(before.excludedNames), list(after.excludedNames))) changes.push(tr('uitgesloten namen', 'excluded names', 'nombres excluidos'));
  if (toMode === 'minigame' && (before.miniGame ?? null) !== (after.miniGame ?? null)) changes.push(tr('minigame', 'mini-game', 'minijuego'));
  if (toMode === 'minigame' && (before.miniGameDifficulty ?? 'medium') !== (after.miniGameDifficulty ?? 'medium')) changes.push(tr('moeilijkheid', 'difficulty', 'dificultad'));
  if (before.seconds !== after.seconds) changes.push(tr(`tijd ${before.seconds} → ${after.seconds} s`, `time ${before.seconds} → ${after.seconds} s`, `tiempo ${before.seconds} → ${after.seconds} s`));
  const bonuses = [
    { from: before.doublePoints, to: after.doublePoints, label: tr('dubbele punten', 'double points', 'puntos dobles') },
    { from: before.unanimityBonus, to: after.unanimityBonus, label: tr('bonus bij unanimiteit', 'unanimity bonus', 'bonificación por unanimidad') },
    { from: before.speedBonus ?? false, to: after.speedBonus ?? false, label: tr('snelheidsbonus', 'speed bonus', 'bonificación por rapidez') },
  ];
  for (const { from, to, label } of bonuses) if (from !== to) changes.push(`${label} ${on(to)}`);
  return changes;
}

const maximumLines = 12;

// What applying a revision would change, in the words of the editor. Numbers refer to the quiz as it is now: the round and
// question numbers that the editor shows.
export function summarize(base: Quiz, revision: QuizRevision): RevisionSummary {
  const next = revision.quiz;
  const lines = settingChanges(base, next);
  const originals = base.rounds.flatMap((round, roundIndex) => round.questions.map((question, index) => ({ question, round: roundIndex + 1, index: index + 1 })));
  const place = (source: number) => {
    const { round, index } = originals[source - 1];
    return tr(`Ronde ${round}, vraag ${index}`, `Round ${round}, question ${index}`, `Ronda ${round}, pregunta ${index}`);
  };

  const keptRounds = revision.roundSources.filter(source => source > 0);
  next.rounds.forEach((round, index) => {
    const source = revision.roundSources[index] ?? 0;
    const original = base.rounds[source - 1];
    if (!original) {
      lines.push(tr(`Nieuwe ronde ${quote(round.name)} met ${round.questions.length} vragen`,
        `New round ${quote(round.name)} with ${round.questions.length} questions`, `Nueva ronda ${quote(round.name)} con ${round.questions.length} preguntas`));
      return;
    }
    const changes: string[] = [];
    if (text(original.name) !== text(round.name))
      changes.push(tr(`naam ${quote(original.name)} → ${quote(round.name)}`, `name ${quote(original.name)} → ${quote(round.name)}`, `nombre ${quote(original.name)} → ${quote(round.name)}`));
    if (original.multiplier !== round.multiplier) changes.push(`multiplier ${original.multiplier}× → ${round.multiplier}×`);
    if (text(original.description) !== text(round.description)) changes.push(tr('introductie', 'introduction', 'introducción'));
    if (changes.length) lines.push(`${tr('Ronde', 'Round', 'Ronda')} ${source}: ${changes.join(', ')}`);
  });
  base.rounds.forEach((round, index) => {
    if (!keptRounds.includes(index + 1))
      lines.push(tr(`Ronde ${index + 1} ${quote(round.name)} verwijderd (${round.questions.length} vragen)`,
        `Round ${index + 1} ${quote(round.name)} removed (${round.questions.length} questions)`, `Ronda ${index + 1} ${quote(round.name)} eliminada (${round.questions.length} preguntas)`));
  });
  if (keptRounds.some((source, index) => index > 0 && source < keptRounds[index - 1]))
    lines.push(tr('De volgorde van de rondes verandert', 'The order of the rounds changes', 'Cambia el orden de las rondas'));

  let position = 0;
  next.rounds.forEach((round, roundIndex) => {
    const roundSource = revision.roundSources[roundIndex] ?? 0;
    const stayed: number[] = [];
    for (const question of round.questions) {
      const source = revision.sources[position++] ?? 0;
      const original = originals[source - 1];
      if (!original) {
        if (roundSource > 0)
          lines.push(tr(`Nieuwe vraag in ronde ${roundSource}: ${quote(question.text)}`, `New question in round ${roundSource}: ${quote(question.text)}`,
            `Nueva pregunta en la ronda ${roundSource}: ${quote(question.text)}`));
        continue;
      }
      const changes = questionChanges(original.question, question);
      if (original.round !== roundSource)
        changes.push(roundSource > 0 ? tr(`verplaatst naar ronde ${roundSource}`, `moved to round ${roundSource}`, `movida a la ronda ${roundSource}`)
          : tr('verplaatst naar een nieuwe ronde', 'moved to a new round', 'movida a una ronda nueva'));
      else stayed.push(source);
      if (changes.length) lines.push(`${place(source)} ${quote(original.question.text)}: ${changes.join(', ')}`);
    }
    if (stayed.some((source, index) => index > 0 && source < stayed[index - 1]))
      lines.push(tr(`In ronde ${roundSource} verandert de volgorde van de vragen`, `The order of the questions in round ${roundSource} changes`,
        `Cambia el orden de las preguntas de la ronda ${roundSource}`));
  });
  originals.forEach(({ question, round }, index) => {
    if (!revision.sources.includes(index + 1) && keptRounds.includes(round))
      lines.push(tr(`${place(index + 1)} ${quote(question.text)} verwijderd`, `${place(index + 1)} ${quote(question.text)} removed`, `${place(index + 1)} ${quote(question.text)} eliminada`));
  });
  return { lines: lines.slice(0, maximumLines), hidden: Math.max(0, lines.length - maximumLines) };
}
