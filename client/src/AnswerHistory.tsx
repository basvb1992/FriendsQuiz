import type { CSSProperties } from 'react';
import { type AnswerRecap } from './api';
import { Check, Crown } from './Icons';
import { tr } from './language';
import { BonusFinaleHistory } from './BonusFinale';
import './recap.css';

function meta(question: AnswerRecap) {
  if (question.miniGame) {
    const { completed, participants, points } = question.miniGame;
    return `${completed}/${participants} ${tr('klaar', 'done')} · ${points} ${tr('punten', 'points')}`;
  }
  const names = question.winners.join(' & ');
  if (question.mode === 'trivia') return names ? `${tr('Juist antwoord', 'Correct answer')}: ${names}` : tr('Geen juist antwoord', 'No correct answer');
  if (question.correctCount !== null) return `${tr('Juiste volgordes', 'Correct orders')}: ${question.correctCount}`;
  return names ? `${tr('Winnaar', 'Winner')}: ${names}` : tr('Geen winnaar', 'No winner');
}

export function AnswerHistory({ questions, finished = false, onShow, busy = false }: {
  questions: AnswerRecap[]; finished?: boolean; onShow?: (number: number) => void; busy?: boolean;
}) {
  questions = questions.filter(question => finished || question.mode !== 'bonusFinale');
  if (!questions.length) return null;
  return <details className="panel mt-4 history">
    <summary data-count={questions.length}>{finished ? tr('Alle antwoorden terugkijken', 'Review all answers') : tr('Eerdere uitslagen', 'Previous results')}</summary>
    <p className="history-note">{tr('Alleen onthulde uitslagen. Anonieme stemmen blijven anoniem.',
      'Only revealed results. Anonymous votes stay anonymous.')}</p>
    {onShow && <p className="history-note">{tr('Open een vraag en kies Bespreek op tv om de antwoorden samen terug te kijken.',
      'Open a question and choose Discuss on TV to review its answers together.')}</p>}
    <ul className="history-list">{questions.map(question => {
      const total = question.distribution?.reduce((sum, answer) => sum + answer.votes, 0) ?? 0;
      return <li key={question.number}>{question.mode === 'bonusFinale' ? <BonusFinaleHistory recap={question} /> : <details className="history-q">
        <summary data-meta={meta(question)}>{question.number}. {question.question}</summary>
        <div className="history-body">
          {onShow && <button type="button" className="button" disabled={busy} onClick={() => onShow(question.number)}>
            {tr('Bespreek op tv', 'Discuss on TV')}</button>}
          {question.miniGame ? <p>{tr(`${question.miniGame.completed} van ${question.miniGame.participants} spelers hebben het spel uitgespeeld`,
            `${question.miniGame.completed} of ${question.miniGame.participants} players finished the game`)} · {question.miniGame.points} {tr('punten verdiend', 'points earned')}</p>
            : <div className="history-facts">
              <p>{tr('Ontvangen antwoorden', 'Answers received')}: <strong>{question.total}</strong></p>
              <p>{question.mode === 'trivia' ? tr('Juist antwoord', 'Correct answer') : tr('Winnaar', 'Winner')}: <strong>{
                question.winners.join(' & ') || tr('Geen winnaar', 'No winner')}</strong></p>
            </div>}
          {question.correctOrder && <ol className="history-order">{question.correctOrder.map((answer, index) =>
            <li key={index}>{answer}</li>)}</ol>}
          {question.correctCount !== null && <p>{tr('Juiste volgordes', 'Correct orders')}: <strong>{question.correctCount}</strong></p>}
          {question.distribution === null && <p className="muted">{tr('De stemverdeling is niet opgeslagen voor deze oudere vraag.',
            'The vote distribution was not saved for this older question.')}</p>}
          {question.distribution && question.distribution.length > 0 && <ul className="history-chart" aria-label={tr('Stemverdeling', 'Vote distribution')}>
            {question.distribution.map((answer, index) => <li key={answer.playerId} data-winner={answer.winner ? '' : undefined}>
              <div className="history-row">
                <span className="history-name">{answer.name}
                  {answer.winner && (question.mode === 'trivia' ? <Check /> : <Crown />)}
                  {answer.winner && <span className="sr-only">({tr('winnaar', 'winner')})</span>}
                </span>
                <strong>{answer.votes}</strong>
              </div>
              <div className="bar" aria-hidden="true"><div className={answer.winner ? 'winning' : undefined}
                style={{ width: `${total ? Math.round(answer.votes / total * 100) : 0}%`, '--i': index } as CSSProperties} /></div>
            </li>)}
          </ul>}
          {question.individualVotes && <ul className="history-votes" aria-label={tr('Individuele stemmen', 'Individual votes')}>
            {question.individualVotes.map((vote, index) => <li key={index}><b>{vote.player}</b> → {vote.answer}</li>)}
          </ul>}
        </div>
      </details>}</li>;
    })}</ul>
  </details>;
}
