import { useEffect, useState } from 'react';
import { errorMessage, hostApi, type PilotFeedbackRoleSummary, type PilotFeedbackSummary } from './api';
import { locale, tr } from './language';
import './pilot-feedback.css';
import { confirmDialog } from './confirm';

const count = (value: number) => value.toLocaleString(locale);
const share = (value: number) => value.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 0 });
const day = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
// Below this many answers a percentage suggests more than the data can say, so only counts are shown.
const smallSample = 5;

function Kpi({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return <div className="admin-kpi">
    <dt>{label}</dt>
    <dd>{value}</dd>
    {hint && <dd className="admin-kpi-note"><small className="muted">{hint}</small></dd>}
  </div>;
}

function RoleSummary({ title, data }: { title: string; data: PilotFeedbackRoleSummary }) {
  const answered = data.repeat.yes + data.repeat.maybe + data.repeat.no;
  const asked = data.trouble.yes + data.trouble.no;
  const peak = Math.max(1, ...data.ratings);
  return <section className="panel">
    <h2>{title} <span className="muted">(n = {count(data.count)})</span></h2>
    {data.count === 0 && <p className="muted mt-2">{tr('Nog geen feedback.', 'No feedback yet.', 'Todavía no hay opiniones.')}</p>}
    {data.count > 0 && <>
      <dl className="admin-kpis">
        <Kpi label={tr('Gemiddelde waardering', 'Average rating', 'Valoración media')} value={data.average === null ? '–' : data.average.toLocaleString(locale, { maximumFractionDigits: 1 })}
          hint={tr(`van 5, mediaan ${data.median ?? '–'}, ${count(data.rated)} antwoorden`, `out of 5, median ${data.median ?? '–'}, ${count(data.rated)} answers`,
            `de 5, mediana ${data.median ?? '–'}, ${count(data.rated)} respuestas`)} />
        <Kpi label={tr('Zou opnieuw spelen', 'Would play again', 'Volvería a jugar')} value={answered < smallSample ? `${count(data.repeat.yes)} / ${count(answered)}` : share(data.repeat.yes / answered)}
          hint={tr(`ja ${data.repeat.yes}, misschien ${data.repeat.maybe}, nee ${data.repeat.no}`, `yes ${data.repeat.yes}, maybe ${data.repeat.maybe}, no ${data.repeat.no}`,
            `sí ${data.repeat.yes}, quizás ${data.repeat.maybe}, no ${data.repeat.no}`)} />
        <Kpi label={tr('Iets misgegaan of ongemakkelijk', 'Something went wrong or felt uncomfortable', 'Algo salió mal o fue incómodo')} value={count(data.trouble.yes)}
          hint={tr(`van ${count(asked)} die dit beantwoordden`, `of ${count(asked)} who answered this`, `de ${count(asked)} que respondieron`)} />
      </dl>
      {(answered < smallSample || data.rated < smallSample) && <p className="muted mt-2">{tr(`Minder dan ${smallSample} antwoorden: alleen aantallen, geen percentages.`,
        `Fewer than ${smallSample} answers: counts only, no percentages.`, `Menos de ${smallSample} respuestas: solo cifras, sin porcentajes.`)}</p>}
      <ol className="pf-dist" aria-label={tr('Verdeling van de waarderingen', 'Distribution of ratings', 'Distribución de las valoraciones')}>
        {[5, 4, 3, 2, 1].map(rating => <li key={rating}>
          <span aria-hidden="true">{rating}</span>
          <span className="pf-track" aria-hidden="true"><span className="pf-fill" style={{ width: `${data.ratings[rating - 1] / peak * 100}%` }} /></span>
          <span aria-hidden="true">{count(data.ratings[rating - 1])}</span>
          <span className="sr-only">{tr(`Waardering ${rating}: ${data.ratings[rating - 1]} antwoorden`, `Rating ${rating}: ${data.ratings[rating - 1]} answers`, `Valoración ${rating}: ${data.ratings[rating - 1]} respuestas`)}</span>
        </li>)}
      </ol>
    </>}
  </section>;
}

/** Anonymous feedback after an evening, as counts and averages per role and language, plus the free text without any room code. */
export function AdminPilotFeedback() {
  const [summary, setSummary] = useState<PilotFeedbackSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setLoading(true);
    setError('');
    try { setSummary(await hostApi.adminPilotFeedback()); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  async function erase(id: string) {
    if (!await confirmDialog(tr('Dit antwoord definitief verwijderen, ook de waardering? Doe dit bijvoorbeeld als er persoonsgegevens in staan.',
      'Permanently delete this answer, including its rating? Do this if it contains personal details, for example.',
      '¿Eliminar definitivamente esta respuesta, incluida la valoración? Hazlo, por ejemplo, si contiene datos personales.'),
      tr('Verwijderen', 'Delete', 'Eliminar'))) return;
    setBusy(true);
    setError('');
    try {
      await hostApi.deletePilotFeedback(id);
      await refresh();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  if (!summary) return error
    ? <p className="error" role="alert">{error}</p>
    : <p role="status">{tr('Feedback laden…', 'Loading feedback…', 'Cargando opiniones…')}</p>;

  const { languages, sources, weeks, comments } = summary;
  return <>
    <section className="panel">
      <div className="admin-panel-head">
        <h2>{tr('Feedback na een avond', 'Feedback after an evening', 'Opiniones tras una velada')}</h2>
        <button type="button" className="button" disabled={loading || busy} onClick={() => void refresh()}>{tr('Vernieuwen', 'Refresh', 'Actualizar')}</button>
      </div>
      {error && <p className="error mt-2" role="alert">{error}</p>}
      <p className="muted mt-2">{tr(
        `Vrijwillige, anonieme antwoorden van spelers en quizmasters na afloop. Er is geen kamercode, naam, e-mailadres of IP-adres bij bewaard; alles wordt na ${summary.retentionDays} dagen verwijderd. Lees de tekst op persoonsgegevens en verwijder wat daarin staat.`,
        `Voluntary, anonymous answers from players and quizmasters after an evening. No room code, name, email address or IP address is kept with them; everything is deleted after ${summary.retentionDays} days. Read the text for personal details and delete what contains any.`,
        `Respuestas voluntarias y anónimas de jugadores y anfitriones tras la velada. No se guarda código de sala, nombre, correo ni dirección IP; todo se elimina a los ${summary.retentionDays} días. Revisa el texto por si contiene datos personales y elimina lo que los tenga.`)}</p>
      <dl className="admin-kpis">
        <Kpi label={tr('Antwoorden', 'Responses', 'Respuestas')} value={count(summary.total)} hint={tr(`laatste ${summary.retentionDays} dagen`, `last ${summary.retentionDays} days`, `últimos ${summary.retentionDays} días`)} />
        <Kpi label={tr('Quizmasters', 'Quizmasters', 'Anfitriones')} value={count(summary.host.count)} />
        <Kpi label={tr('Spelers', 'Players', 'Jugadores')} value={count(summary.player.count)} />
        <Kpi label="Nederlands" value={count(languages.nl)} />
        <Kpi label="English" value={count(languages.en)} />
        <Kpi label="Español" value={count(languages.es)} />
      </dl>
    </section>
    <RoleSummary title={tr('Quizmasters', 'Quizmasters', 'Anfitriones')} data={summary.host} />
    <RoleSummary title={tr('Spelers', 'Players', 'Jugadores')} data={summary.player} />
    <section className="panel">
      <h2>{tr('Hoe hoorden quizmasters van Roundmates?', 'How did quizmasters hear about Roundmates?', '¿Cómo conocieron Roundmates los anfitriones?')}</h2>
      <dl className="admin-kpis">
        <Kpi label={tr('Via een vriend of bekende', 'Through a friend', 'Por un amigo')} value={count(sources.friend)} />
        <Kpi label={tr('Via zoeken op internet', 'Searching online', 'Buscando en internet')} value={count(sources.search)} />
        <Kpi label={tr('Anders', 'Something else', 'Otra forma')} value={count(sources.other)} />
        <Kpi label={tr('Niet beantwoord', 'Not answered', 'Sin responder')} value={count(sources.unanswered)} hint={tr('meetellen als ontbrekend', 'counted as missing', 'cuentan como ausentes')} />
      </dl>
    </section>
    <section className="panel">
      <h2>{tr('Antwoorden per week', 'Responses per week', 'Respuestas por semana')}</h2>
      <ul className="admin-list">{weeks.map(week => <li key={week.start} className="admin-row">
        <strong>{tr('Week van', 'Week of', 'Semana del')} {day(week.start)}</strong>
        <span>{tr('Quizmasters', 'Quizmasters', 'Anfitriones')} {count(week.host)} · {tr('Spelers', 'Players', 'Jugadores')} {count(week.player)}</span>
      </li>)}</ul>
    </section>
    <section className="panel">
      <h2>{tr('Opmerkingen', 'Comments', 'Comentarios')}</h2>
      <p className="muted mt-2">{tr('Nieuwste bovenaan, zonder kamercode.', 'Newest first, without any room code.', 'Las más recientes primero, sin código de sala.')}</p>
      {comments.length === 0 && <p className="muted mt-2">{tr('Nog geen opmerkingen.', 'No comments yet.', 'Todavía no hay comentarios.')}</p>}
      <ul className="admin-list pf-comments">{comments.map(comment => <li key={`${comment.id}-${comment.kind}`} className="admin-row">
        <div className="pf-comment">
          <p className="pf-meta">
            <time dateTime={comment.date}>{day(comment.date)}</time>
            <span>{comment.role === 'host' ? tr('Quizmaster', 'Quizmaster', 'Anfitrión') : tr('Speler', 'Player', 'Jugador')}</span>
            <span>{comment.language.toUpperCase()}</span>
            <span className="admin-tag">{comment.kind === 'trouble' ? tr('Misgegaan of ongemakkelijk', 'Went wrong or uncomfortable', 'Salió mal o incómodo') : tr('Verbeterpunt', 'To improve', 'A mejorar')}</span>
          </p>
          <p>{comment.text}</p>
        </div>
        <div className="admin-row-actions">
          <button type="button" className="button danger" disabled={busy} onClick={() => void erase(comment.id)}>{tr('Verwijderen', 'Delete', 'Eliminar')}</button>
        </div>
      </li>)}</ul>
    </section>
  </>;
}
