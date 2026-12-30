import type { Quiz, QuizQuestion } from './api';
import { claims } from './claims';
import { language, tr } from './language';
import { quizTemplatesFor } from './quizTemplates';

export const countQuestions = (quiz: Quiz) => quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);

// Ready group quizzes for "Snel spelen": one per regular topic, only those that fit the quick-play size. The 18+ social packs stay in the template chooser.
export function quickPlayQuizzes(quizLanguage = language) {
  const seen = new Set<string>();
  return quizTemplatesFor(quizLanguage).filter(template => template.topic !== 'social').flatMap(template => {
    const quiz = template.create();
    const count = countQuestions(quiz);
    if (seen.has(template.topic) || count < claims.quickPlayMinQuestions || count > claims.quickPlayMaxQuestions) return [];
    seen.add(template.topic);
    return [{ topic: template.topic, description: template.description, quiz }];
  });
}

export type Occasion = 'birthday' | 'friends' | 'work' | 'family';
export const occasions: readonly Occasion[] = ['birthday', 'friends', 'work', 'family'];
export const occasionLabel = (id: Occasion) => ({
  birthday: tr('Verjaardag', 'Birthday', 'Cumpleaños'),
  friends: tr('Vriendenavond', 'Friends night', 'Noche de amigos'),
  work: tr('Collega’s of team', 'Colleagues or team', 'Compañeros o equipo'),
  family: tr('Familie', 'Family', 'Familia'),
})[id];
const occasionTitle = (id: Occasion) => ({
  birthday: tr('Verjaardagsquiz', 'Birthday quiz', 'Concurso de cumpleaños'),
  friends: tr('Vriendenquiz', 'Friends quiz', 'Concurso de amigos'),
  work: tr('Teamquiz', 'Team quiz', 'Concurso de equipo'),
  family: tr('Familiequiz', 'Family quiz', 'Concurso familiar'),
})[id];
const occasionQuestions = (id: Occasion): string[] => ({
  birthday: [tr('Wie houdt de langste toespraak bij de taart?', 'Who gives the longest speech at the cake?', '¿Quién da el discurso más largo con la tarta?'),
    tr('Wie zou een verrassingsfeest het slechtst geheimhouden?', 'Who would be worst at keeping a surprise party secret?', '¿Quién guardaría peor el secreto de una fiesta sorpresa?')],
  friends: [tr('Wie zegt altijd ja tegen een spontaan plan?', 'Who always says yes to a spontaneous plan?', '¿Quién dice siempre que sí a un plan espontáneo?'),
    tr('Wie gaat als laatste naar huis?', 'Who is the last to go home?', '¿Quién se va a casa el último?')],
  work: [tr('Wie heeft altijd de beste koffiepraatjes?', 'Who always has the best coffee-break stories?', '¿Quién tiene siempre las mejores historias del café?'),
    tr('Wie zou de teamuitjes organiseren?', 'Who would organise the team outings?', '¿Quién organizaría las salidas de equipo?')],
  family: [tr('Wie vertelt elke keer hetzelfde familieverhaal?', 'Who tells the same family story every time?', '¿Quién cuenta siempre la misma historia familiar?'),
    tr('Wie zorgt dat iedereen aan tafel blijft zitten?', 'Who makes sure everyone stays at the table?', '¿Quién consigue que todos se queden en la mesa?')],
})[id];

function question(text: string, mode: QuizQuestion['mode'], seconds = 30): QuizQuestion {
  return { text, mode, answers: [], seconds, doublePoints: false, unanimityBonus: false, excludedNames: [] };
}

export const maxOwnQuestions = 3;
export const maxNamedPlayers = 3;

export function splitNames(value: string) {
  const names = value.split(/[,;\n]/).map(name => name.trim()).filter(Boolean);
  return names.filter((name, index) => names.findIndex(other => other.toLowerCase() === name.toLowerCase()) === index).slice(0, 6);
}

// An ordinary editable draft: the occasion sets title and tone, names become "who knows X best" questions and own questions stay open for votes.
export function personalQuiz(occasion: Occasion, names: string[], own: string[]): Quiz {
  const named = names.slice(0, maxNamedPlayers);
  const ownQuestions = own.map(text => text.trim()).filter(Boolean).slice(0, maxOwnQuestions);
  const title = `${occasionTitle(occasion)}${names.length ? ` · ${names.join(', ')}` : ''}`.slice(0, 70);
  const [first, second] = occasionQuestions(occasion);
  const rounds: Quiz['rounds'] = [
    { name: tr('Wie van jullie?', 'Who among you?', '¿Quién de vosotros?'), description: tr('Kies de speler die het beste bij de vraag past.', 'Pick the player who fits the question best.', 'Elige al jugador que mejor encaje con la pregunta.'), multiplier: 1,
      questions: [question(first, 'majority'), question(second, 'majority'),
        ...named.map(name => question(tr(`Wie kent ${name} het best?`, `Who knows ${name} best?`, `¿Quién conoce mejor a ${name}?`), 'majority'))] },
  ];
  if (ownQuestions.length) rounds.push({ name: tr('Onze eigen vragen', 'Our own questions', 'Nuestras preguntas'), description: tr('Stuur iets origineels in en stem op je favoriet.', 'Send in something original and vote for your favourite.', 'Envía algo original y vota por tu favorita.'),
    multiplier: 1, questions: ownQuestions.map(text => question(text, 'open', 45)) });
  rounds.push({ name: tr('Samen afsluiten', 'Finishing together', 'Cerrar juntos'), description: tr('Eén gedeeld antwoord en een toast.', 'One shared answer and a toast.', 'Una respuesta compartida y un brindis.'), multiplier: 1,
    questions: [question(tr('Noem één ding dat op deze avond niet mag ontbreken.', 'Name one thing that must not be missing tonight.', 'Nombra algo que no puede faltar esta noche.'), 'herd'),
      question(tr('Bedenk een toast op deze groep.', 'Come up with a toast for this group.', 'Inventa un brindis para este grupo.'), 'open', 45)] });
  return { title, theme: 'party', language, draft: true, anonymous: false, hostVotes: false, doubleFinale: false, rounds };
}

