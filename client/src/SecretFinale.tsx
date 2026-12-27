import { useEffect, useId, useState } from 'react';
import type { Quiz, QuizRound } from './api';

export type SecretFinaleOptions = { word: string; distractors: string[]; language: 'nl' | 'en' };
export type SecretFinaleResult = { quiz: Quiz; changedRounds: { index: number; before: string; after: string }[] };

const marker = /(?:Finale-aanwijzing|Finale clue) \d/i;
const clean = (text: string) => text.normalize('NFKC').trim();
const badText = (text: string, limit: number) => !clean(text) || clean(text).length > limit ||
  /[\u0000-\u001f\u007f-\u009f]/.test(clean(text));

/** Builds an editor value only; the caller must save or publish it through the normal editor flow. */
export function buildSecretFinale(quiz: Quiz, options: SecretFinaleOptions): SecretFinaleResult {
  const en = options.language === 'en';
  const fail = (nl: string, english: string): never => { throw new Error(en ? english : nl); };
  if (badText(quiz.title, 70)) fail('De quiz heeft een titel van maximaal 70 tekens nodig.', 'The quiz needs a title of at most 70 characters.');
  if (quiz.rounds.length < 2 || quiz.rounds.length >= 12)
    fail('Gebruik 2 tot 11 bestaande rondes; de finale voegt een ronde toe.', 'Use 2 to 11 existing rounds; the finale adds one round.');
  if (quiz.rounds.some(round => round.questions.length < 1) ||
      quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0) >= 60)
    fail('Elke ronde heeft een vraag nodig; laat ruimte voor de finale binnen 60 vragen.', 'Every round needs a question; leave room for the finale within 60 questions.');
  if (quiz.rounds.some(round => marker.test(round.description)))
    fail('Er staat al een finale-aanwijzing in deze quiz. Verwijder die eerst handmatig.', 'This quiz already has a finale clue. Remove it manually first.');

  const word = clean(options.word).toUpperCase();
  const distractors = options.distractors.map(value => clean(value).toUpperCase());
  if (!/^[A-Z]{2,50}$/.test(word))
    fail('Gebruik voor het woord 2 tot 50 letters A–Z, zonder spaties.', 'Use 2 to 50 letters A–Z for the word, without spaces.');
  if (distractors.length < 1 || distractors.length > 11 ||
      distractors.some(value => !/^[A-Z]+$/.test(value) || value.length !== word.length) ||
      new Set([word, ...distractors]).size !== distractors.length + 1)
    fail('Gebruik 1 tot 11 unieke afleiders van evenveel letters A–Z als het woord.', 'Use 1 to 11 unique distractors with the same number of A–Z letters as the word.');

  const used = Math.min(quiz.rounds.length, word.length);
  const changedRounds: SecretFinaleResult['changedRounds'] = [];
  const rounds = quiz.rounds.map((round, index) => {
    if (index >= used) return round;
    const start = Math.floor(index * word.length / used);
    const end = Math.floor((index + 1) * word.length / used);
    const numbers = end === start + 1 ? `${end}` : `${start + 1}–${end}`;
    const clue = en ? `Finale clue ${numbers}: ${word.slice(start, end)}.` : `Finale-aanwijzing ${numbers}: ${word.slice(start, end)}.`;
    const instructions = index === 0
      ? (en ? 'Keep the numbered letters in order for the final multiple-choice question. ' : 'Bewaar de genummerde letters op volgorde voor de laatste meerkeuzevraag. ')
      : '';
    const before = round.description;
    if (before !== clean(before) || /[\u0000-\u001f\u007f-\u009f]/.test(before))
      fail(`Ronde ${index + 1}: maak de bestaande introductie eerst zelf schoon.`, `Round ${index + 1}: clean up the existing introduction yourself first.`);
    const after = `${before}${before ? ' ' : ''}${instructions}${clue}`;
    if (clean(after).length > 180)
      fail(`Ronde ${index + 1}: de introductie met aanwijzing is langer dan 180 tekens.`, `Round ${index + 1}: the introduction with its clue exceeds 180 characters.`);
    changedRounds.push({ index, before, after });
    return { ...round, description: after };
  });

  const double = quiz.doubleFinale;
  const intro = en
    ? `Choose the word from the numbered clues. Correct: ${double ? 2 : 1} point${double ? 's' : ''}; wrong: 0. ${quiz.jokers ? 'An available joker doubles your points. ' : ''}No extra clue points.`
    : `Kies het woord uit de genummerde aanwijzingen. Goed: ${double ? 2 : 1} ${double ? 'punten' : 'punt'}; fout: 0. ${quiz.jokers ? 'Een beschikbare joker verdubbelt je punten. ' : ''}Geen extra aanwijzingspunten.`;
  const finale: QuizRound = {
    name: en ? 'The last round' : 'Het laatste rondje', description: intro, multiplier: 1,
    questions: [{
      text: en ? 'Which word did the numbered clues spell?' : 'Welk woord vormen de genummerde aanwijzingen?',
      seconds: 30, doublePoints: false, unanimityBonus: false, speedBonus: false,
      answers: [distractors[0], word, ...distractors.slice(1)], correctAnswer: word, excludedNames: [], mode: 'trivia',
    }],
  };
  if (badText(finale.name, 60) || badText(finale.description, 180) ||
      badText(finale.questions[0].text, 160) || finale.questions[0].answers.some(answer => badText(answer, 50)))
    fail('De finale past niet binnen de tekstlimieten.', 'The finale exceeds the text limits.');
  return { quiz: { ...quiz, rounds: [...rounds, finale] }, changedRounds };
}

export type SecretFinaleProps = {
  quiz: Quiz;
  onChange: (quiz: Quiz) => void | Promise<void>;
  language?: 'nl' | 'en';
};

/** Optional opt-in editor. onChange receives a new Quiz, not an automatically persisted update. */
export function SecretFinale({ quiz, onChange, language = 'nl' }: SecretFinaleProps) {
  const id = useId();
  const [word, setWord] = useState('ROND');
  const [distractors, setDistractors] = useState('RAND\nRUND\nREND');
  const [confirmed, setConfirmed] = useState('');
  const [error, setError] = useState('');
  const [applied, setApplied] = useState(false);
  const [busy, setBusy] = useState(false);
  const tr = (nl: string, en: string) => language === 'en' ? en : nl;
  const key = JSON.stringify([quiz, word, distractors, language]);
  useEffect(() => { setConfirmed(''); }, [key]);
  let result: SecretFinaleResult | undefined;
  let problem = '';
  try { result = buildSecretFinale(quiz, { word, distractors: distractors.split('\n'), language }); }
  catch (reason) { problem = reason instanceof Error ? reason.message : String(reason); }

  async function apply() {
    if (!result || confirmed !== key || busy) return;
    setError('');
    setBusy(true);
    try {
      const rounds = [...result.quiz.rounds];
      const last = rounds[rounds.length - 1];
      const question = last.questions[0];
      const answers = [...question.answers];
      for (let index = answers.length - 1; index > 0; index--) {
        const next = Math.floor(Math.random() * (index + 1));
        [answers[index], answers[next]] = [answers[next], answers[index]];
      }
      rounds[rounds.length - 1] = { ...last, questions: [{ ...question, answers }] };
      await onChange({ ...result.quiz, rounds });
      setApplied(true);
      setConfirmed('');
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  return <section aria-labelledby={`${id}-title`} style={{ display: 'grid', gap: '0.75rem', minWidth: 0 }}>
    <h3 id={`${id}-title`}>{tr('Optioneel: Het laatste rondje', 'Optional: The last round')}</h3>
    <p>{tr('Voeg alleen bewust een finale toe. Aanwijzingen worden achter bestaande introducties geplaatst; de normale laatste triviavraag gebruikt gewone punten.',
      'Add a finale only when you choose to. Clues are appended to existing introductions; the normal final trivia question uses standard points.')}</p>
    <p>{tr('De quizmaster ziet het juiste antwoord in de editor. Spelers zien de opties, maar het juiste antwoord pas bij de onthulling.',
      'The host sees the correct answer in the editor. Players see the options, but not the correct answer until reveal.')}</p>
    <label htmlFor={`${id}-word`}>{tr('Geheim woord (A–Z)', 'Secret word (A–Z)')}</label>
    <input id={`${id}-word`} value={word} maxLength={50} disabled={busy} onChange={event => { setWord(event.target.value); setApplied(false); }} />
    <label htmlFor={`${id}-distractors`}>{tr('Afleiders, één per regel', 'Distractors, one per line')}</label>
    <textarea id={`${id}-distractors`} value={distractors} rows={4} disabled={busy}
      onChange={event => { setDistractors(event.target.value); setApplied(false); }} />
    {problem && !(applied && quiz.rounds.some(round => marker.test(round.description))) && <p role="alert">{problem}</p>}
    {result && <>
      <p>{tr('Controleer de aangepaste introducties en de nieuwe finale:', 'Review the changed introductions and the new finale:')}</p>
      <ul>{result.changedRounds.map(change => <li key={change.index} style={{ overflowWrap: 'anywhere' }}>
        <strong>{quiz.rounds[change.index].name || `${tr('Ronde', 'Round')} ${change.index + 1}`}:</strong> {change.after}
      </li>)}</ul>
      <p>{result.quiz.rounds.at(-1)!.description}</p>
      <p>{result.quiz.rounds.at(-1)!.questions[0].text} {result.quiz.rounds.at(-1)!.questions[0].answers.join(' / ')}</p>
      <p>{tr('Bij het toevoegen wordt de antwoordvolgorde gehusseld.', 'Answers are shuffled when added.')}</p>
      {quiz.doubleFinale && <p>{tr('Dubbele finalepunten verhuizen van de huidige laatste vraag naar deze nieuwe laatste vraag.',
        'Double finale points move from the current last question to this new last question.')}</p>}
      <label><input type="checkbox" checked={confirmed === key} disabled={busy}
        onChange={event => setConfirmed(event.target.checked ? key : '')} />{' '}
        {tr('Ik bevestig deze toevoegingen aan de introducties en de nieuwe ronde.', 'I confirm these additions to the introductions and the new round.')}</label>
      <button type="button" className="button" style={{ minHeight: 44 }} disabled={confirmed !== key || busy} onClick={() => void apply()}>
        {tr('Finale toevoegen aan editor', 'Add finale to editor')}
      </button>
    </>}
    {error && <p role="alert">{error}</p>}
    {applied && <p role="status">{tr('Toegevoegd aan de editor. Sla de quiz op of publiceer om te bewaren.', 'Added to the editor. Save or publish the quiz to keep it.')}</p>}
    <p>{tr('Deze knop slaat of publiceert niet automatisch. Gebruik daarna de bestaande knoppen Opslaan of Publiceren.',
      'This button does not save or publish automatically. Afterwards use the existing Save or Publish controls.')}</p>
  </section>;
}
