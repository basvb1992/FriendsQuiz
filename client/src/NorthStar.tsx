import { useEffect, useState } from 'react';
import { errorMessage, hostApi, type NorthStarPoint, type NorthStarSummary } from './api';
import { locale, tr } from './language';

const count = (value: number) => value.toLocaleString(locale);
const hours = (value: number | null) => value === null ? '–' : `${value.toLocaleString(locale, { maximumFractionDigits: 1 })} ${tr('uur', 'h', 'h')}`;
const date = (value: string, options: Intl.DateTimeFormatOptions) => new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`)
  .toLocaleDateString(locale, { ...options, timeZone: 'UTC' });

function Series({ title, points, format }: { title: string; points: NorthStarPoint[]; format: (period: string) => string }) {
  return <div className="mt-3">
    <h3>{title}</h3>
    <ul className="admin-north-star-series">
      {points.map(point => <li key={point.period}>
        <span className="muted">{format(point.period)}</span> <strong>{count(point.evenings)}</strong>
      </li>)}
    </ul>
  </div>;
}

// Counts of real group evenings, measured on the server only: no tracking of people, devices or pages.
export function NorthStarCard() {
  const [data, setData] = useState<NorthStarSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    hostApi.adminNorthStar().then(setData, reason => setError(errorMessage(reason)));
  }, []);

  return <section className="panel" aria-labelledby="north-star-title" data-north-star={data ? '' : undefined}>
    <h2 id="north-star-title">{tr('North Star: echte quizavonden', 'North Star: real quiz evenings', 'Estrella polar: veladas reales')}</h2>
    {error && <p className="error mt-2" role="alert">{error}</p>}
    {!data && !error && <p className="muted mt-2">{tr('Statistieken laden…', 'Loading statistics…', 'Cargando estadísticas…')}</p>}
    {data && <>
      <p className="muted mt-2">{tr(
        `Een echte avond heeft minstens ${data.minPlayers} spelers, minstens ${data.minReveals} onthulde scorende vragen en haalt de finale. Testkamers en repetities van de beheerder tellen niet mee.`,
        `A real evening has at least ${data.minPlayers} players, at least ${data.minReveals} revealed scoring questions and reaches the finale. Test rooms and rehearsals by the administrator do not count.`,
        `Una velada real tiene al menos ${data.minPlayers} jugadores, al menos ${data.minReveals} preguntas con puntos reveladas y llega a la final. Las salas de prueba y los ensayos del administrador no cuentan.`)}</p>
      <dl className="admin-kpis">
        <div className="admin-kpi" data-metric="evenings">
          <dt>{tr(`Afgeronde avonden, ${data.windowDays} dagen`, `Completed evenings, ${data.windowDays} days`, `Veladas completadas, ${data.windowDays} días`)}</dt>
          <dd>{count(data.funnel.evenings)}</dd>
        </div>
        <div className="admin-kpi" data-metric="median">
          <dt>{tr('Mediaan aantal spelers', 'Median players', 'Mediana de jugadores')}</dt>
          <dd>{data.players.value === null ? '–' : data.players.value.toLocaleString(locale, { maximumFractionDigits: 1 })}</dd>
          <dd className="admin-kpi-note"><small className="muted">{tr(`op basis van ${count(data.players.evenings)} avonden`, `based on ${count(data.players.evenings)} evenings`, `sobre ${count(data.players.evenings)} veladas`)}</small></dd>
        </div>
      </dl>
      <h3 className="mt-3">{tr(`Van aanmaken tot finale, ${data.windowDays} dagen`, `From created to finale, ${data.windowDays} days`, `De la creación a la final, ${data.windowDays} días`)}</h3>
      <dl className="admin-kpis">
        <div className="admin-kpi" data-metric="created"><dt>{tr('Kamers gemaakt', 'Rooms created', 'Salas creadas')}</dt><dd>{count(data.funnel.created)}</dd></div>
        <div className="admin-kpi" data-metric="joined"><dt>{tr(`≥ ${data.minPlayers} spelers`, `≥ ${data.minPlayers} players`, `≥ ${data.minPlayers} jugadores`)}</dt><dd>{count(data.funnel.joined)}</dd></div>
        <div className="admin-kpi" data-metric="revealed"><dt>{tr('Eerste onthulling', 'First reveal', 'Primera revelación')}</dt><dd>{count(data.funnel.revealed)}</dd></div>
        <div className="admin-kpi" data-metric="finale"><dt>{tr('Finale bereikt', 'Finale reached', 'Final alcanzada')}</dt><dd>{count(data.funnel.finale)}</dd></div>
        <div className="admin-kpi" data-metric="funnel-evenings"><dt>{tr('Echte avonden', 'Real evenings', 'Veladas reales')}</dt><dd>{count(data.funnel.evenings)}</dd></div>
        <div className="admin-kpi" data-metric="rehearsals"><dt>{tr('Repetities (door beheerder, geen North Star)', 'Rehearsals (by the administrator, not North Star)', 'Ensayos (del administrador, no Estrella polar)')}</dt><dd>{count(data.funnel.rehearsals)}</dd></div>
      </dl>
      <h3 className="mt-3">{tr(`Toegangsaanvragen, ${data.windowDays} dagen`, `Access requests, ${data.windowDays} days`, `Solicitudes de acceso, ${data.windowDays} días`)}</h3>
      <dl className="admin-kpis">
        <div className="admin-kpi" data-metric="requests-created"><dt>{tr('Aangevraagd', 'Requested', 'Solicitadas')}</dt><dd>{count(data.requests.created)}</dd></div>
        <div className="admin-kpi" data-metric="requests-approved"><dt>{tr('Goedgekeurd', 'Approved', 'Aprobadas')}</dt><dd>{count(data.requests.approved)}</dd></div>
        <div className="admin-kpi" data-metric="requests-open"><dt>{tr('Nog open', 'Still open', 'Abiertas')}</dt><dd>{count(data.requests.open)}</dd></div>
        <div className="admin-kpi" data-metric="requests-median"><dt>{tr('Mediaan tot goedkeuring', 'Median time to approval', 'Mediana hasta la aprobación')}</dt><dd>{hours(data.requests.medianHours)}</dd></div>
        <div className="admin-kpi" data-metric="requests-max"><dt>{tr('Langste tot goedkeuring', 'Longest to approval', 'Máximo hasta la aprobación')}</dt><dd>{hours(data.requests.maxHours)}</dd></div>
      </dl>
      <h3 className="mt-3">{tr(`Feedback na een avond, ${data.windowDays} dagen`, `Feedback after an evening, ${data.windowDays} days`, `Opiniones tras una velada, ${data.windowDays} días`)}</h3>
      <dl className="admin-kpis">
        <div className="admin-kpi" data-metric="feedback-total"><dt>{tr('Ingestuurd', 'Received', 'Recibidas')}</dt><dd>{count(data.feedback.total)}</dd></div>
        <div className="admin-kpi" data-metric="feedback-rating"><dt>{tr('Mediaan waardering (1-5)', 'Median rating (1-5)', 'Valoración mediana (1-5)')}</dt><dd>{data.feedback.medianRating === null ? '–' : data.feedback.medianRating.toLocaleString(locale, { maximumFractionDigits: 1 })}</dd>
          <dd className="admin-kpi-note"><small className="muted">{tr(`op basis van ${count(data.feedback.rated)}`, `based on ${count(data.feedback.rated)}`, `sobre ${count(data.feedback.rated)}`)}</small></dd></div>
        <div className="admin-kpi" data-metric="feedback-repeat"><dt>{tr('Zou het opnieuw doen', 'Would do it again', 'Lo repetiría')}</dt><dd>{count(data.feedback.wouldRepeat)}</dd></div>
        <div className="admin-kpi" data-metric="feedback-trouble"><dt>{tr('Meldde problemen', 'Reported trouble', 'Informó de problemas')}</dt><dd>{count(data.feedback.trouble)}</dd></div>
      </dl>
      <Series title={tr('Per dag (laatste 28 dagen, alleen dagen met een avond)', 'Per day (last 28 days, days with an evening only)', 'Por día (últimos 28 días, solo días con velada)')}
        points={data.daily.filter(point => point.evenings > 0)} format={period => date(period, { day: 'numeric', month: 'short' })} />
      <Series title={tr('Per week (vanaf maandag)', 'Per week (from Monday)', 'Por semana (desde el lunes)')}
        points={data.weekly} format={period => date(period, { day: 'numeric', month: 'short' })} />
      <Series title={tr('Per maand', 'Per month', 'Por mes')}
        points={data.monthly} format={period => date(period, { month: 'long', year: 'numeric' })} />
      <p className="muted mt-3">{tr(
        'Alleen tellingen vanuit de server, zonder spelers, quizmasters, apparaten of codes. Kleine aantallen staan als aantal, niet als percentage.',
        'Server-side counts only, with no players, quizmasters, devices or codes. Small numbers are shown as counts, not percentages.',
        'Solo recuentos del servidor, sin jugadores, anfitriones, dispositivos ni códigos. Las cifras pequeñas se muestran como número, no como porcentaje.')}</p>
    </>}
  </section>;
}
