import type { AnswerRecap, Control } from './api';
import { tr } from './language';
import './recap.css';

export function AnswerSummary({ answer, page = 0 }: { answer: AnswerRecap; page?: number }) {
  const distribution = answer.distribution ?? [];
  const total = distribution.reduce((sum, item) => sum + item.votes, 0);
  const pages = Math.ceil(distribution.length / 4);
  const herd = answer.mode === 'herd';
  return <div className="shared-answer-summary">
    {answer.miniGame ? <p>{tr(`${answer.miniGame.completed} van ${answer.miniGame.participants} spelers uitgespeeld`,
      `${answer.miniGame.completed} of ${answer.miniGame.participants} players finished`, `${answer.miniGame.completed} de ${answer.miniGame.participants} participantes han terminado`)} · {answer.miniGame.points} {tr('punten', 'points', "puntos")}</p>
      : answer.correctOrder ? <>
        <p>{tr('Juiste volgorde', 'Correct order', "Orden correcto")} · {answer.correctCount ?? 0} {tr('goed', 'correct', "aciertos")}</p>
        <ol className="shared-order">{answer.correctOrder.map((item, index) => <li key={index}>{item}</li>)}</ol>
      </> : distribution.length ? <>
        <p>{herd
          ? tr(`${total} ${total === 1 ? 'antwoord' : 'antwoorden'}`, `${total} ${total === 1 ? 'answer' : 'answers'}`, `${total} respuesta${total === 1 ? '' : 's'}`)
          : tr(`${total} ${total === 1 ? 'stem' : 'stemmen'}`, `${total} ${total === 1 ? 'vote' : 'votes'}`, `${total} voto${total === 1 ? '' : 's'}`)}{pages > 1 &&
          ` · ${tr('Antwoorden', 'Answers', "Respuestas")} ${page * 4 + 1}–${Math.min((page + 1) * 4, distribution.length)} / ${distribution.length}`}</p>
        <ul className="shared-chart" aria-label={herd ? tr('Antwoordverdeling', 'Answer distribution', "Distribución de respuestas") : tr('Stemverdeling', 'Vote distribution', "Distribución de votos")}>
          {distribution.slice(page * 4, (page + 1) * 4).map((item, index) => <li key={`${item.playerId}-${index}`}>
            <div><strong>{item.name}</strong><span>{item.votes} · {total ? Math.round(item.votes / total * 100) : 0}%
              {item.winner && ` · ${answer.mode === 'trivia' ? tr('juist', 'correct', "aciertos") : herd ? tr('meest gegeven', 'most common', "más común") : tr('meeste stemmen', 'most votes', "más votos")}`}</span></div>
            <div className="shared-bar" aria-hidden="true"><span style={{ width: `${total ? item.votes / total * 100 : 0}%` }} /></div>
          </li>)}
        </ul>
      </> : <p>{answer.distribution === null
        ? tr('De stemverdeling is voor deze oudere vraag niet opgeslagen.', 'The vote distribution was not saved for this older question.', "No se guardó la distribución de votos de esta pregunta antigua.")
        : tr('Er zijn geen antwoorden om te tonen.', 'There are no answers to show.', "No hay respuestas que mostrar.")}</p>}
  </div>;
}

export function AnswerReview({ answer, page, host, busy, onControl }: {
  answer: AnswerRecap; page: number; host: boolean; busy: boolean; onControl: (action: Control) => void;
}) {
  const pages = Math.max(1, Math.ceil((answer.distribution?.length ?? 0) / 4));
  return <section className="panel stage shared-review">
    <p className="eyebrow">{tr('Samen terugkijken', 'Review together', "Revisar juntos")} · {tr('Vraag', 'Question', "Pregunta")} {answer.number}</p>
    <h1>{answer.question}</h1>
    <AnswerSummary answer={answer} page={page} />
    {host && pages > 1 && <div className="actions shared-review-actions">
      <button type="button" className="button" disabled={busy || page === 0} onClick={() => onControl('reviewPreviousPage')}>
        {tr('Vorige antwoorden', 'Previous answers', "Respuestas anteriores")}</button>
      <span>{page + 1}/{pages}</span>
      <button type="button" className="button" disabled={busy || page + 1 >= pages} onClick={() => onControl('reviewNextPage')}>
        {tr('Volgende antwoorden', 'Next answers', "Siguientes respuestas")}</button>
    </div>}
    {host && <p className="muted">{tr('Deze vraag blijft op de tv totdat je de terugblik sluit. Er worden geen individuele stemmen getoond.',
      'This question stays on the TV until you close the review. Individual votes are not shown.', "Esta pregunta permanece en la TV hasta que cierres la revisión. No se muestran votos individuales.")}</p>}
  </section>;
}
