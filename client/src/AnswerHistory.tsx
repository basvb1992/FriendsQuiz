import type { CSSProperties } from 'react';
import { type AnswerRecap } from './api';
import { Check, Crown } from './Icons';
import { tr } from './language';
import { BonusFinaleHistory } from './BonusFinale';
import './recap.css';

const mostCommon = () => tr('Meest gegeven antwoord', 'Most common answer', "Respuesta más común");

function noWinner(question: AnswerRecap) {
  if (question.mode !== 'herd') return tr('Geen winnaar', 'No winner', "Sin ganador");
  return question.total > 0 ? tr('Niemand had hetzelfde antwoord', 'Nobody had the same answer', "Nadie coincidió")
    : tr('Geen antwoorden', 'No answers', "Sin respuestas");
}

function meta(question: AnswerRecap) {
  if (question.miniGame) {
    const { completed, participants, points } = question.miniGame;
    return `${completed}/${participants} ${tr('klaar', 'done', "completado")} · ${points} ${tr('punten', 'points', "puntos")}`;
  }
  const names = question.winners.join(' & ');
  if (question.mode === 'trivia') return names ? `${tr('Juist antwoord', 'Correct answer', "Respuesta correcta")}: ${names}` : tr('Geen juist antwoord', 'No correct answer', "Sin respuesta correcta");
  if (question.correctCount !== null) return `${tr('Juiste volgordes', 'Correct orders', "Órdenes correctos")}: ${question.correctCount}`;
  if (question.mode === 'herd') return names ? `${mostCommon()}: ${names}` : noWinner(question);
  return names ? `${tr('Winnaar', 'Winner', "Ganador")}: ${names}` : tr('Geen winnaar', 'No winner', "Sin ganador");
}

export function AnswerHistory({ questions, finished = false, onShow, busy = false }: {
  questions: AnswerRecap[]; finished?: boolean; onShow?: (number: number) => void; busy?: boolean;
}) {
  questions = questions.filter(question => finished || question.mode !== 'bonusFinale');
  if (!questions.length) return null;
  return <details className="panel mt-4 history">
    <summary data-count={questions.length}>{finished ? tr('Alle antwoorden terugkijken', 'Review all answers', "Revisar todas las respuestas") : tr('Eerdere uitslagen', 'Previous results', "Resultados anteriores")}</summary>
    <p className="history-note">{tr('Alleen onthulde uitslagen. Anonieme stemmen blijven anoniem.',
      'Only revealed results. Anonymous votes stay anonymous.', "Solo resultados revelados. Los votos anónimos siguen siendo anónimos.")}</p>
    {onShow && <p className="history-note">{tr('Open een vraag en kies Bespreek op tv om de antwoorden samen terug te kijken.',
      'Open a question and choose Discuss on TV to review its answers together.', "Abre una pregunta y elige Comentar en TV para revisar sus respuestas juntos.")}</p>}
    <ul className="history-list">{questions.map(question => {
      const total = question.distribution?.reduce((sum, answer) => sum + answer.votes, 0) ?? 0;
      return <li key={question.number}>{question.mode === 'bonusFinale' ? <BonusFinaleHistory recap={question} /> : <details className="history-q">
        <summary data-meta={meta(question)}>{question.number}. {question.question}</summary>
        <div className="history-body">
          {onShow && <button type="button" className="button" disabled={busy} onClick={() => onShow(question.number)}>
            {tr('Bespreek op tv', 'Discuss on TV', "Comentar en TV")}</button>}
          {question.miniGame ? <p>{tr(`${question.miniGame.completed} van ${question.miniGame.participants} spelers hebben het spel uitgespeeld`,
            `${question.miniGame.completed} of ${question.miniGame.participants} players finished the game`, `${question.miniGame.completed} de ${question.miniGame.participants} participantes han terminado el juego`)} · {question.miniGame.points} {tr('punten verdiend', 'points earned', "puntos obtenidos")}</p>
            : <div className="history-facts">
              <p>{tr('Ontvangen antwoorden', 'Answers received', "Respuestas recibidas")}: <strong>{question.total}</strong></p>
              <p>{question.mode === 'trivia' ? tr('Juist antwoord', 'Correct answer', "Respuesta correcta") : question.mode === 'herd' ? mostCommon() : tr('Winnaar', 'Winner', "Ganador")}: <strong>{
                question.winners.join(' & ') || noWinner(question)}</strong></p>
            </div>}
          {question.correctOrder && <ol className="history-order">{question.correctOrder.map((answer, index) =>
            <li key={index}>{answer}</li>)}</ol>}
          {question.correctCount !== null && <p>{tr('Juiste volgordes', 'Correct orders', "Órdenes correctos")}: <strong>{question.correctCount}</strong></p>}
          {question.distribution === null && <p className="muted">{tr('De stemverdeling is niet opgeslagen voor deze oudere vraag.',
            'The vote distribution was not saved for this older question.', "No se guardó la distribución de votos de esta pregunta antigua.")}</p>}
          {question.distribution && question.distribution.length > 0 && <ul className="history-chart" aria-label={question.mode === 'herd'
            ? tr('Antwoordverdeling', 'Answer distribution', "Distribución de respuestas") : tr('Stemverdeling', 'Vote distribution', "Distribución de votos")}>
            {question.distribution.map((answer, index) => <li key={answer.playerId} data-winner={answer.winner ? '' : undefined}>
              <div className="history-row">
                <span className="history-name">{answer.name}
                  {answer.winner && (question.mode === 'trivia' ? <Check /> : <Crown />)}
                  {answer.winner && <span className="sr-only">({question.mode === 'herd' ? tr('meest gegeven', 'most common', "más común") : tr('winnaar', 'winner', "ganador")})</span>}
                </span>
                <strong>{answer.votes}</strong>
              </div>
              <div className="bar" aria-hidden="true"><div className={answer.winner ? 'winning' : undefined}
                style={{ width: `${total ? Math.round(answer.votes / total * 100) : 0}%`, '--i': index } as CSSProperties} /></div>
            </li>)}
          </ul>}
          {question.individualVotes && <ul className="history-votes" aria-label={question.mode === 'herd'
            ? tr('Individuele antwoorden', 'Individual answers', "Respuestas individuales") : tr('Individuele stemmen', 'Individual votes', "Votos individuales")}>
            {question.individualVotes.map((vote, index) => <li key={index}><b>{vote.player}</b> → {vote.answer}</li>)}
          </ul>}
        </div>
      </details>}</li>;
    })}</ul>
  </details>;
}
