import type { QuestionMode, QuizQuestion } from './api';
import { tr } from './language';

// How the editor names the type of a question in its short form.
export const modeChips = {
  majority: tr('Wie van jullie?', 'Who among you?', '¿Quién de vosotros?'),
  poll: tr('Peiling', 'Poll', 'Encuesta'),
  trivia: tr('Kennisvraag', 'Trivia', 'Conocimientos'),
  open: tr('Open vraag', 'Open question', 'Pregunta abierta'),
  ranking: tr('Volgorde', 'Ranking', 'Orden'),
  minigame: tr('Minigame', 'Mini-game', 'Minijuego'),
  herd: tr('Zelfde antwoord', 'Same answer', 'Misma respuesta'),
} satisfies Record<QuestionMode, string>;

// A majority question that offers its own answers is played as a poll, and the editor shows it as one.
export const editorMode = (question: QuizQuestion): QuestionMode =>
  (!question.mode || question.mode === 'majority') && question.answers.length > 0 ? 'poll' : question.mode ?? 'majority';
