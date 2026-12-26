import { type AnswerRecap } from './api';
import { tr } from './language';

export function AnswerHistory({ questions, finished = false }: { questions: AnswerRecap[]; finished?: boolean }) {
  if (!questions.length) return null;
  return <details className="panel mt-4">
    <summary>{finished ? tr('Alle antwoorden terugkijken', 'Review all answers') : tr('Eerdere uitslagen', 'Previous results')}</summary>
    <p className="muted mt-2">{tr('Alleen onthulde uitslagen. Anonieme stemmen blijven anoniem.',
      'Only revealed results. Anonymous votes stay anonymous.')}</p>
    {questions.map(question => <details className="mt-4" key={question.number}>
      <summary>{question.number}. {question.question}</summary>
      {question.miniGame ? <p>{question.miniGame.completed}/{question.miniGame.participants} {
        tr('pogingen afgerond', 'attempts finished')} · {question.miniGame.points} {tr('punten verdiend', 'points earned')}</p>
        : <><p>{tr('Ontvangen antwoorden', 'Answers received')}: {question.total}</p>
          <p>{question.mode === 'trivia' ? tr('Juist antwoord', 'Correct answer') : tr('Winnaar', 'Winner')}: {question.winners.join(' & ') || tr('Geen winnaar', 'No winner')}</p></>}
      {question.correctOrder && <ol className="list-decimal pl-6">{question.correctOrder.map((answer, index) =>
        <li key={index}>{answer}</li>)}</ol>}
      {question.correctCount !== null && <p>{tr('Juiste volgordes', 'Correct orders')}: {question.correctCount}</p>}
      {question.distribution === null && <p className="muted">{tr('De stemverdeling is niet opgeslagen voor deze oudere vraag.',
        'The vote distribution was not saved for this older question.')}</p>}
      {question.distribution && question.distribution.length > 0 && <ul className="chart" aria-label={tr('Stemverdeling', 'Vote distribution')}>
        {question.distribution.map(answer => <li key={answer.playerId}>
          <span>{answer.name}</span> <strong>{answer.votes}</strong>{answer.winner && ' ✓'}
        </li>)}
      </ul>}
      {question.individualVotes && <ul aria-label={tr('Individuele stemmen', 'Individual votes')}>
        {question.individualVotes.map((vote, index) => <li key={index}>{vote.player} → {vote.answer}</li>)}
      </ul>}
    </details>)}
  </details>;
}
