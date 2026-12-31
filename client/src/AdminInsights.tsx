import { type CSSProperties, Fragment, type ReactNode, useEffect, useState } from 'react';
import { errorMessage, hostApi } from './api';
import type { InsightBreakdown, InsightFunnelKey, InsightHost, InsightKpi, InsightsSnapshot, InsightUnit } from './insightsTypes';
import { locale, tr } from './language';
import { answerStyleOptions, revealStyleOptions } from './presentation';
import './admin-insights.css';

const periods = [7, 14, 30, 90] as const;
// The chosen period survives switching tabs inside the console.
let remembered = 30;

const number = (value: number, digits = 0, options: Intl.NumberFormatOptions = {}) => value.toLocaleString(locale, { maximumFractionDigits: digits, ...options });
const euro = (cents: number, signed = false) => (cents / 100).toLocaleString(locale, { style: 'currency', currency: 'EUR', ...(signed ? { signDisplay: 'exceptZero' } : {}) });

function show(unit: InsightUnit, value: number, signed = false) {
  const sign: Intl.NumberFormatOptions = signed ? { signDisplay: 'exceptZero' } : {};
  if (unit === 'cents') return euro(value, signed);
  if (unit === 'percent') return `${number(value, 1, sign)}${signed ? ' pp' : '%'}`;
  if (unit === 'minutes') return `${number(value, 1, sign)} min`;
  return number(value, unit === 'players' ? 1 : 0, sign);
}

const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayYear = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const moment = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
const weekdays = () => Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2024, 0, 1 + index, 12)).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }));
const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const kpiLabels: Record<string, string> = {
  opened: tr('Geopende avonden', 'Evenings opened', 'Veladas abiertas'),
  evenings: tr('Begonnen avonden', 'Evenings started', 'Veladas iniciadas'),
  finished: tr('Afgeronde avonden', 'Evenings finished', 'Veladas terminadas'),
  completion: tr('Voltooiingsgraad', 'Completion rate', 'Tasa de finalización'),
  abandoned: tr('Verlaten avonden', 'Abandoned evenings', 'Veladas abandonadas'),
  realEvenings: tr('Echte avonden', 'Real evenings', 'Veladas reales'),
  avgPlayers: tr('Gemiddeld aantal spelers', 'Average players', 'Media de jugadores'),
  medianPlayers: tr('Mediaan aantal spelers', 'Median players', 'Mediana de jugadores'),
  avgDuration: tr('Gemiddelde duur', 'Average duration', 'Duración media'),
  medianDuration: tr('Mediaan duur', 'Median duration', 'Duración mediana'),
  peakConcurrent: tr('Meeste spelers tegelijk', 'Peak players at once', 'Máximo de jugadores a la vez'),
  active: tr('Actieve quizmasters', 'Active quizmasters', 'Anfitriones activos'),
  new: tr('Nieuwe quizmasters', 'New quizmasters', 'Anfitriones nuevos'),
  returning: tr('Terugkerende quizmasters', 'Returning quizmasters', 'Anfitriones que vuelven'),
  perHost: tr('Afgeronde avonden per quizmaster', 'Finished evenings per quizmaster', 'Veladas terminadas por anfitrión'),
  users: tr('Assistmate-gebruikers', 'Assistmate users', 'Usuarios de Assistmate'),
  adoption: tr('Aandeel quizmasters met Assistmate', 'Quizmasters using Assistmate', 'Anfitriones que usan Assistmate'),
  requests: tr('Assistmate-verzoeken', 'Assistmate requests', 'Solicitudes a Assistmate'),
  cost: tr('Geschatte kosten', 'Estimated cost', 'Coste estimado'),
  costPerActive: tr('Geschatte kosten per actieve quizmaster', 'Estimated cost per active quizmaster', 'Coste estimado por anfitrión activo'),
};
const kpiHints: Record<string, string> = {
  opened: tr('Kamers die zijn aangemaakt, ook als de lobby leeg bleef.', 'Rooms that were created, even if the lobby stayed empty.', 'Salas creadas, aunque el vestíbulo quedara vacío.'),
  evenings: tr('Avonden die echt zijn gestart.', 'Evenings that really started.', 'Veladas que realmente empezaron.'),
  finished: tr('Avonden die tot het einde zijn gespeeld.', 'Evenings played to the end.', 'Veladas jugadas hasta el final.'),
  completion: tr('Afgerond ÷ begonnen.', 'Finished ÷ started.', 'Terminadas ÷ iniciadas.'),
  abandoned: tr('Begonnen, niet afgerond en al meer dan 6 uur stil.', 'Started, not finished and idle for over 6 hours.', 'Iniciadas, sin terminar y paradas más de 6 horas.'),
  realEvenings: tr('Afgeronde avonden die de North Star-regels halen.', 'Finished evenings that meet the North Star rules.', 'Veladas terminadas que cumplen las reglas North Star.'),
  peakConcurrent: tr('De hoogste piek van één avond; een schatting van het maximum.', 'The highest peak of a single evening; an estimate of the maximum.', 'El pico más alto de una velada; una estimación del máximo.'),
  perHost: tr('Afgeronde avonden ÷ quizmasters met een afgeronde avond.', 'Finished evenings ÷ quizmasters with a finished evening.', 'Veladas terminadas ÷ anfitriones con una velada terminada.'),
  new: tr('Account in deze periode goedgekeurd of aangemaakt.', 'Account approved or created in this period.', 'Cuenta aprobada o creada en este periodo.'),
  adoption: tr('Gebruikers ÷ quizmasters met een afgeronde avond of Assistmate-gebruik.', 'Users ÷ quizmasters with a finished evening or Assistmate use.', 'Usuarios ÷ anfitriones con una velada terminada o uso de Assistmate.'),
  cost: tr('Schatting op basis van gemeld tokengebruik; Azure Cost Management heeft de echte kosten.', 'Estimate from reported token use; Azure Cost Management has the real costs.', 'Estimación a partir del uso de tokens notificado; Azure Cost Management tiene los costes reales.'),
};
const funnelLabels: Record<InsightFunnelKey, string> = {
  requested: tr('Toegang aangevraagd', 'Access requested', 'Acceso solicitado'),
  confirmed: tr('E-mailadres bevestigd', 'Email confirmed', 'Correo confirmado'),
  approved: tr('Goedgekeurd', 'Approved', 'Aprobado'),
  quiz: tr('Eerste quiz gemaakt', 'First quiz created', 'Primer concurso creado'),
  evening: tr('Eerste avond gestart', 'First evening started', 'Primera velada iniciada'),
  finished: tr('Eerste avond afgerond', 'First evening finished', 'Primera velada terminada'),
  repeat: tr('Tweede avond binnen 28 dagen', 'Second evening within 28 days', 'Segunda velada en 28 días'),
};
const themeLabels: Record<string, string> = {
  party: tr('Feest', 'Party', 'Fiesta'), neon: tr('Nacht', 'Night', 'Noche'), classic: tr('Klassiek', 'Classic', 'Clásico'),
  contrast: tr('Hoog contrast', 'High contrast', 'Alto contraste'), lounge: tr('Lounge', 'Lounge', 'Salón'),
};
const languageLabels: Record<string, string> = { nl: 'Nederlands', en: 'English', es: 'Español' };
const stateLabels: Record<string, string> = {
  active: tr('Actief', 'Active', 'Activo'), pending: tr('Uitgenodigd', 'Invited', 'Invitado'), revoked: tr('Ingetrokken', 'Revoked', 'Revocado'),
  requested: tr('Aanvraag', 'Requested', 'Solicitud'), declined: tr('Afgewezen', 'Declined', 'Rechazado'),
};

export function AdminInsights() {
  const [days, setDays] = useState(remembered);
  const [snapshot, setSnapshot] = useState<InsightsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState('');
  const [exporting, setExporting] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    hostApi.adminInsights(days)
      .then(data => { if (current) setSnapshot(data); })
      .catch(reason => { if (current) setError(errorMessage(reason)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [days, round]);

  function choose(next: number) {
    remembered = next;
    setDays(next);
  }

  async function download() {
    setProblem('');
    setExporting(true);
    try {
      const url = URL.createObjectURL(await hostApi.exportInsights(days));
      const link = document.createElement('a');
      link.href = url;
      link.download = `roundmates-insights-${days}d-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) { setProblem(errorMessage(reason)); }
    finally { setExporting(false); }
  }

  return <div className="insight" aria-busy={loading}>
    <section className="panel insight-head" aria-labelledby="insight-title">
      <div className="insight-head-top">
        <div>
          <h2 id="insight-title">{tr('Inzichten', 'Insights', 'Informes')}</h2>
          <p className="muted">{tr('Hoe Roundmates en de quizmasters worden gebruikt. Alleen totalen: nooit spelersnamen, antwoorden of persoonsgegevens.',
            'How Roundmates and its quizmasters are used. Totals only: never player names, answers or personal data.',
            'Cómo se usan Roundmates y sus anfitriones. Solo totales: nunca nombres de jugadores, respuestas ni datos personales.')}</p>
        </div>
        <div className="insight-actions">
          <button className="button" onClick={() => setRound(value => value + 1)} disabled={loading}>{tr('Vernieuwen', 'Refresh', 'Actualizar')}</button>
          <button className="button primary" onClick={() => void download()} disabled={exporting || !snapshot}>{tr('Exporteer als CSV', 'Export as CSV', 'Exportar como CSV')}</button>
        </div>
      </div>
      <div className="insight-periods" role="group" aria-label={tr('Periode', 'Period', 'Periodo')}>
        {periods.map(period => <button key={period} className="insight-choice" aria-pressed={days === period} onClick={() => choose(period)}>
          {tr(`${period} dagen`, `${period} days`, `${period} días`)}
        </button>)}
      </div>
      {problem && <p className="insight-error" role="alert">{problem}</p>}
      {error && <p className="insight-error" role="alert">{error}</p>}
      {loading && !snapshot && !error && <p role="status" className="muted">{tr('Inzichten laden…', 'Loading insights…', 'Cargando informes…')}</p>}
      {snapshot && <PeriodLine snapshot={snapshot} />}
    </section>
    {snapshot && <div className="insight-body" data-days={snapshot.period.days} data-stale={snapshot.period.days !== days || undefined}>
      <Funnel snapshot={snapshot} />
      <Quality snapshot={snapshot} />
      <When snapshot={snapshot} />
      <Content snapshot={snapshot} />
      <Quizmasters snapshot={snapshot} />
      <Assistmate snapshot={snapshot} />
    </div>}
  </div>;
}

function PeriodLine({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { period, limits } = snapshot;
  const notes = [
    limits.truncated && tr(`Alleen de nieuwste ${number(limits.roomsScanned)} avonden zijn doorzocht. De cijfers zijn daardoor onvolledig.`,
      `Only the newest ${number(limits.roomsScanned)} evenings were scanned, so the figures are incomplete.`,
      `Solo se han examinado las ${number(limits.roomsScanned)} veladas más recientes, así que las cifras están incompletas.`),
    !limits.previousComplete && tr(`Afgeronde avonden worden ${limits.finishedRoomDays} dagen bewaard, dus bij deze periode is er geen vergelijking met de periode ervoor.`,
      `Finished evenings are kept for ${limits.finishedRoomDays} days, so this period has no comparison with the one before it.`,
      `Las veladas terminadas se conservan ${limits.finishedRoomDays} días, así que este periodo no se compara con el anterior.`),
    !limits.unfinishedComplete && tr(`Niet-afgeronde avonden worden ${limits.openRoomDays} dagen na het laatste gebruik verwijderd. Bij deze periode is de voltooiingsgraad daardoor een bovengrens en het aantal verlaten avonden een ondergrens.`,
      `Unfinished evenings are removed ${limits.openRoomDays} days after their last use. For this period the completion rate is therefore an upper bound and the number of abandoned evenings a lower bound.`,
      `Las veladas sin terminar se eliminan ${limits.openRoomDays} días después de su último uso. En este periodo la tasa de finalización es un máximo y las veladas abandonadas un mínimo.`),
    tr(`Groepen kleiner dan ${limits.minGroup} worden samengevoegd of weggelaten, zodat niemand herkenbaar wordt.`,
      `Groups smaller than ${limits.minGroup} are merged or left out, so nobody can be recognised.`,
      `Los grupos de menos de ${limits.minGroup} se combinan o se omiten, para que nadie pueda ser reconocido.`),
  ].filter((note): note is string => Boolean(note));
  return <>
    <p className="insight-window">
      <strong>{tr(`Laatste ${period.days} dagen`, `Last ${period.days} days`, `Últimos ${period.days} días`)}</strong>
      {` · ${dayYear(period.from)} – ${dayYear(period.to)} (${period.timeZone})`}
      {limits.previousComplete && ` · ${tr('vergeleken met', 'compared with', 'comparado con')} ${dayYear(period.previousFrom)} – ${dayYear(period.previousTo)}`}
      {` · ${tr('bijgewerkt', 'updated', 'actualizado')} ${moment(snapshot.generatedUtc)}`}
    </p>
    <ul className="insight-notes">{notes.map(note => <li key={note}>{note}</li>)}</ul>
  </>;
}

function Delta({ kpi }: { kpi: InsightKpi }) {
  if (kpi.direction === 'none' || kpi.delta === null) return <span className="insight-delta" data-direction="none">{tr('Geen vergelijking', 'No comparison', 'Sin comparación')}</span>;
  const word = kpi.direction === 'up' ? tr('Hoger', 'Up', 'Más') : kpi.direction === 'down' ? tr('Lager', 'Down', 'Menos') : tr('Gelijk', 'Unchanged', 'Igual');
  const arrow = kpi.direction === 'up' ? '▲' : kpi.direction === 'down' ? '▼' : '►';
  return <span className="insight-delta" data-direction={kpi.direction} data-trend={kpi.trend}>
    <span aria-hidden="true">{arrow}</span> {word}{kpi.direction !== 'flat' && <> {show(kpi.unit, kpi.delta, true)}{kpi.percent !== null && ` (${number(kpi.percent, 1, { signDisplay: 'exceptZero' })}%)`}</>}
  </span>;
}

function Kpis({ kpis }: { kpis: InsightKpi[] }) {
  return <dl className="insight-kpis">
    {kpis.map(kpi => <div key={kpi.key} className="insight-kpi" data-kpi={kpi.key} data-direction={kpi.direction} data-trend={kpi.trend}>
      <dt>{kpiLabels[kpi.key] ?? kpi.key}</dt>
      <dd className="insight-kpi-value">{kpi.value === null ? '–' : show(kpi.unit, kpi.value)}</dd>
      <dd className="insight-kpi-change"><Delta kpi={kpi} />{kpi.previous !== null && <small>{` · ${tr('vorige periode', 'previous period', 'periodo anterior')}: ${show(kpi.unit, kpi.previous)}`}</small>}</dd>
      {kpiHints[kpi.key] && <dd className="insight-kpi-hint">{kpiHints[kpi.key]}</dd>}
    </div>)}
  </dl>;
}

function Scroll({ label, children }: { label: string; children: ReactNode }) {
  return <div className="insight-scroll" role="region" tabIndex={0} aria-label={label}>{children}</div>;
}

function Nothing({ children }: { children: string }) {
  return <p className="insight-empty">{children}</p>;
}

function Funnel({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { steps, maturing } = snapshot.funnel;
  const top = steps[0]?.count ?? 0;
  return <section className="panel insight-section" aria-labelledby="insight-funnel">
    <h2 id="insight-funnel">{tr('Van aanvraag tot terugkerende quizmaster', 'From request to returning quizmaster', 'De la solicitud al anfitrión que vuelve')}</h2>
    <p className="muted">{tr('Quizmasters die in deze periode toegang aanvroegen en hoe ver ze zijn gekomen. Uitgenodigde accounts tellen niet mee.',
      'Quizmasters who requested access in this period and how far they got. Invited accounts are not counted.',
      'Anfitriones que solicitaron acceso en este periodo y hasta dónde llegaron. Las cuentas invitadas no cuentan.')}</p>
    {top === 0 ? <Nothing>{tr('Geen aanvragen in deze periode.', 'No requests in this period.', 'No hay solicitudes en este periodo.')}</Nothing>
      : <ol className="insight-funnel">
        {steps.map(step => <li key={step.key} data-step={step.key}>
          <div className="insight-funnel-head"><span>{funnelLabels[step.key]}</span><strong>{number(step.count)}</strong></div>
          <span className="insight-meter" aria-hidden="true"><span style={{ width: `${top === 0 ? 0 : 100 * step.count / top}%` }} /></span>
          <small>
            {step.fromPrevious !== null && `${number(step.fromPrevious, 1)}% ${tr('van de vorige stap', 'of the previous step', 'del paso anterior')} · `}
            {step.overall !== null && `${number(step.overall, 1)}% ${tr('van alle aanvragen', 'of all requests', 'de todas las solicitudes')}`}
            {step.previous !== null && ` · ${tr('vorige periode', 'previous period', 'periodo anterior')}: ${number(step.previous)}`}
          </small>
        </li>)}
      </ol>}
    {maturing > 0 && <p className="insight-note">{tr(`${maturing} quizmaster(s) hebben hun eerste avond nog geen 28 dagen geleden gespeeld en tellen niet mee in het laatste percentage.`,
      `${maturing} quizmaster(s) played their first evening less than 28 days ago and are left out of the last percentage.`,
      `${maturing} anfitrión(es) jugaron su primera velada hace menos de 28 días y no cuentan en el último porcentaje.`)}</p>}
  </section>;
}

function Bars({ values, finished, labels, label }: { values: number[]; finished?: number[]; labels: string[]; label: string }) {
  const max = Math.max(1, ...values);
  return <div className="insight-bars" role="img" aria-label={label} style={{ '--insight-count': values.length } as CSSProperties}>
    {values.map((value, index) => <span key={index} className="insight-bar-slot" aria-hidden="true">
      <span className="insight-bar" title={`${labels[index]}: ${value}`} style={{ height: `${Math.max(value > 0 ? 4 : 0, 100 * value / max)}%` }}>
        {finished && value > 0 && <span className="insight-bar-done" style={{ height: `${100 * (finished[index] ?? 0) / value}%` }} />}
      </span>
    </span>)}
  </div>;
}

const bucketLabel = (bucket: { from: number; to: number | null }) => bucket.to === null ? `${bucket.from}+` : bucket.from === bucket.to ? `${bucket.from}` : `${bucket.from}–${bucket.to}`;

function Quality({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { quality, limits } = snapshot;
  const { daily, players } = quality;
  const total = players.reduce((sum, bucket) => sum + bucket.count, 0);
  const busiest = daily.reduce((best, item) => item.evenings > best.evenings ? item : best, daily[0] ?? { date: '', evenings: 0, finished: 0, players: 0 });
  return <section className="panel insight-section" aria-labelledby="insight-quality">
    <h2 id="insight-quality">{tr('Kwaliteit van avonden', 'Quality of evenings', 'Calidad de las veladas')}</h2>
    <p className="muted">{tr('Spelers, duur en piek tellen alleen afgeronde avonden, zodat de vergelijking met de vorige periode eerlijk blijft.',
      'Players, duration and peak count finished evenings only, so the comparison with the previous period stays fair.',
      'Jugadores, duración y pico cuentan solo veladas terminadas, para que la comparación con el periodo anterior sea justa.')}</p>
    <Kpis kpis={quality.kpis} />
    <div className="insight-pair">
      <div>
        <h3>{tr('Avonden per dag', 'Evenings per day', 'Veladas por día')}</h3>
        <Bars values={daily.map(item => item.evenings)} finished={daily.map(item => item.finished)} labels={daily.map(item => day(item.date))}
          label={tr(`Avonden per dag, ${daily.length} dagen. Drukste dag: ${busiest.evenings} op ${busiest.date ? day(busiest.date) : '–'}.`,
            `Evenings per day over ${daily.length} days. Busiest day: ${busiest.evenings} on ${busiest.date ? day(busiest.date) : '–'}.`,
            `Veladas por día, ${daily.length} días. Día más activo: ${busiest.evenings} el ${busiest.date ? day(busiest.date) : '–'}.`)} />
        <p className="insight-axis"><span>{daily[0] && day(daily[0].date)}</span><span>{daily.at(-1) && day(daily.at(-1)!.date)}</span></p>
        <p className="insight-legend"><span data-kind="started">{tr('Begonnen', 'Started', 'Iniciadas')}</span><span data-kind="finished">{tr('Afgerond', 'Finished', 'Terminadas')}</span></p>
        {daily.length > snapshot.period.days && <p className="insight-note">{tr('De periode loopt tot nu, dus de eerste en de laatste dag zijn gedeeltelijk.',
          'The period runs up to now, so the first and the last day are partial.', 'El periodo llega hasta ahora, así que el primer y el último día son parciales.')}</p>}
        <details className="insight-details">
          <summary>{tr('Toon als tabel', 'Show as table', 'Mostrar como tabla')}</summary>
          <Scroll label={tr('Avonden per dag', 'Evenings per day', 'Veladas por día')}>
            <table className="insight-table" data-table="daily">
              <thead><tr><th scope="col">{tr('Datum', 'Date', 'Fecha')}</th><th scope="col">{tr('Begonnen', 'Started', 'Iniciadas')}</th>
                <th scope="col">{tr('Afgerond', 'Finished', 'Terminadas')}</th><th scope="col">{tr('Spelers (som van de pieken)', 'Players (sum of peaks)', 'Jugadores (suma de picos)')}</th></tr></thead>
              <tbody>{daily.map(item => <tr key={item.date}><th scope="row">{dayYear(item.date)}</th><td>{item.evenings}</td><td>{item.finished}</td><td>{item.players}</td></tr>)}</tbody>
            </table>
          </Scroll>
        </details>
      </div>
      <div>
        <h3>{tr('Spreiding van het aantal spelers', 'Spread of player counts', 'Distribución de jugadores')}</h3>
        {total === 0 ? <Nothing>{tr('Nog geen avonden met spelers.', 'No evenings with players yet.', 'Aún no hay veladas con jugadores.')}</Nothing>
          : <ul className="insight-hist" data-chart="players">
            {players.filter(bucket => bucket.count > 0).map(bucket => <li key={bucket.from}>
              <span>{bucketLabel(bucket)} {tr('spelers', 'players', 'jugadores')}</span>
              <span className="insight-meter" aria-hidden="true"><span style={{ width: `${100 * bucket.count / total}%` }} /></span>
              <strong>{bucket.count}</strong>
            </li>)}
          </ul>}
        {quality.playersHidden > 0 && <p className="insight-note">{tr(`${quality.playersHidden} avond(en) vallen in een groep kleiner dan ${limits.minGroup} en zijn niet getoond.`,
          `${quality.playersHidden} evening(s) fall in a group smaller than ${limits.minGroup} and are not shown.`,
          `${quality.playersHidden} velada(s) están en un grupo de menos de ${limits.minGroup} y no se muestran.`)}</p>}
        {quality.peak.players > 0 && <p className="insight-note">{tr(`Piek: ${quality.peak.players} spelers tegelijk${quality.peak.atUtc ? `, op ${moment(quality.peak.atUtc)}` : ''}.`,
          `Peak: ${quality.peak.players} players at once${quality.peak.atUtc ? `, on ${moment(quality.peak.atUtc)}` : ''}.`,
          `Pico: ${quality.peak.players} jugadores a la vez${quality.peak.atUtc ? `, el ${moment(quality.peak.atUtc)}` : ''}.`)}</p>}
      </div>
    </div>
    {quality.rehearsals > 0 && <p className="insight-note">{tr(`${quality.rehearsals} proefavond(en) van beheerders zijn niet meegeteld.`,
      `${quality.rehearsals} rehearsal evening(s) by administrators are not counted.`, `${quality.rehearsals} velada(s) de prueba de administradores no se cuentan.`)}</p>}
    {quality.unknownDuration > 0 && <p className="insight-note">{tr(`${quality.unknownDuration} afgeronde avond(en) van voor deze functie hebben geen begintijd en tellen niet mee in de duur.`,
      `${quality.unknownDuration} finished evening(s) from before this feature have no start time and are not counted in the duration.`,
      `${quality.unknownDuration} velada(s) terminadas anteriores a esta función no tienen hora de inicio y no cuentan en la duración.`)}</p>}
  </section>;
}

function When({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { heatMap, limits } = snapshot;
  const names = weekdays();
  const max = Math.max(1, ...heatMap.cells.flat().map(value => value ?? 0));
  let best = { day: 0, hour: 0, count: 0 };
  heatMap.cells.forEach((row, dayIndex) => row.forEach((value, hour) => { if ((value ?? 0) > best.count) best = { day: dayIndex, hour, count: value ?? 0 }; }));
  return <section className="panel insight-section" aria-labelledby="insight-when">
    <h2 id="insight-when">{tr('Wanneer wordt er gespeeld?', 'When do people play?', '¿Cuándo se juega?')}</h2>
    <p className="muted">{tr('Begonnen avonden per weekdag en uur, in Nederlandse tijd (Europe/Amsterdam).', 'Evenings started per weekday and hour, in Dutch time (Europe/Amsterdam).',
      'Veladas iniciadas por día de la semana y hora, en hora neerlandesa (Europe/Amsterdam).')}</p>
    {heatMap.total === 0 ? <Nothing>{tr('Geen avonden in deze periode.', 'No evenings in this period.', 'No hay veladas en este periodo.')}</Nothing> : <>
      <div className="insight-heat" role="img" data-chart="heat"
        aria-label={best.count > 0
          ? tr(`Heatmap van avonden per weekdag en uur. Drukste moment: ${names[best.day]} ${hourLabel(best.hour)} met ${best.count} avonden.`,
            `Heat map of evenings per weekday and hour. Busiest moment: ${names[best.day]} ${hourLabel(best.hour)} with ${best.count} evenings.`,
            `Mapa de calor de veladas por día y hora. Momento más activo: ${names[best.day]} ${hourLabel(best.hour)} con ${best.count} veladas.`)
          : tr('Heatmap van avonden per weekdag en uur. Geen groep is groot genoeg om te tonen.', 'Heat map of evenings per weekday and hour. No group is large enough to show.',
            'Mapa de calor de veladas por día y hora. Ningún grupo es lo bastante grande para mostrarse.')}>
        <span aria-hidden="true" />
        {Array.from({ length: 24 }, (_, hour) => <span key={hour} className="insight-heat-hour" aria-hidden="true">{hour % 6 === 0 ? hour : ''}</span>)}
        {heatMap.cells.map((row, dayIndex) => <Fragment key={dayIndex}>
          <span className="insight-heat-day" aria-hidden="true">{names[dayIndex]}</span>
          {row.map((value, hour) => <span key={hour} className="insight-heat-cell" aria-hidden="true" data-hidden={value === null || undefined}
            style={{ '--insight-level': value ? 0.2 + 0.8 * value / max : 0 } as CSSProperties} />)}
        </Fragment>)}
      </div>
      <p className="insight-legend"><span data-kind="less">{tr('Weinig', 'Few', 'Pocas')}</span><span data-kind="more">{tr('Veel', 'Many', 'Muchas')}</span>
        <span data-kind="hidden">{tr(`Minder dan ${limits.minGroup} (verborgen)`, `Fewer than ${limits.minGroup} (hidden)`, `Menos de ${limits.minGroup} (oculto)`)}</span></p>
      {heatMap.hidden > 0 && <p className="insight-note">{tr(`${heatMap.hidden} avond(en) vallen in een uur met minder dan ${limits.minGroup} avonden en zijn niet getoond.`,
        `${heatMap.hidden} evening(s) fall in an hour with fewer than ${limits.minGroup} evenings and are not shown.`,
        `${heatMap.hidden} velada(s) caen en una hora con menos de ${limits.minGroup} veladas y no se muestran.`)}</p>}
      <details className="insight-details">
        <summary>{tr('Toon als tabel', 'Show as table', 'Mostrar como tabla')}</summary>
        <Scroll label={tr('Avonden per weekdag en uur', 'Evenings per weekday and hour', 'Veladas por día y hora')}>
          <table className="insight-table" data-table="heat">
            <thead><tr><th scope="col">{tr('Uur', 'Hour', 'Hora')}</th>{names.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>{Array.from({ length: 24 }, (_, hour) => <tr key={hour}>
              <th scope="row">{hourLabel(hour)}</th>
              {heatMap.cells.map((row, dayIndex) => <td key={dayIndex}>{row[hour] === null ? `<${limits.minGroup}` : row[hour]}</td>)}
            </tr>)}</tbody>
          </table>
        </Scroll>
      </details>
    </>}
  </section>;
}

function Breakdown({ title, data, label }: { title: string; data: InsightBreakdown; label: (key: string) => string }) {
  const total = data.items.reduce((sum, item) => sum + item.count, 0) + data.other;
  return <div className="insight-breakdown">
    <h3>{title}</h3>
    {total === 0 ? <Nothing>{tr('Nog geen gegevens.', 'No data yet.', 'Aún no hay datos.')}</Nothing>
      : <ul className="insight-hist">
        {data.items.map(item => <li key={item.key}>
          <span>{label(item.key)}</span>
          <span className="insight-meter" aria-hidden="true"><span style={{ width: `${100 * item.count / total}%` }} /></span>
          <strong>{number(100 * item.count / total)}%</strong>
        </li>)}
        {data.other > 0 && <li><span>{tr('Overig', 'Other', 'Otros')}</span><span className="insight-meter" aria-hidden="true"><span style={{ width: `${100 * data.other / total}%` }} /></span>
          <strong>{number(100 * data.other / total)}%</strong></li>}
      </ul>}
    <p className="insight-note">{tr(`Op basis van ${data.known} avond(en).`, `Based on ${data.known} evening(s).`, `Basado en ${data.known} velada(s).`)}</p>
  </div>;
}

function Content({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { content, limits } = snapshot;
  const styleLabel = (options: { id: string; label: string }[]) => (key: string) => options.find(option => option.id === key)?.label ?? key;
  return <section className="panel insight-section" aria-labelledby="insight-content">
    <h2 id="insight-content">{tr('Inhoud', 'Content', 'Contenido')}</h2>
    <p className="muted">{tr('Welke quizzen en stijlen worden gespeeld. Quiztitels staan er alleen bij als ze minimaal ' + limits.minGroup + ' keer zijn gespeeld.',
      'Which quizzes and styles are played. Quiz titles only appear once they were played at least ' + limits.minGroup + ' times.',
      'Qué concursos y estilos se juegan. Los títulos solo aparecen si se jugaron al menos ' + limits.minGroup + ' veces.')}</p>
    <dl className="insight-kpis">
      <div className="insight-kpi" data-kpi="averageQuestions"><dt>{tr('Gemiddeld aantal vragen', 'Average question count', 'Media de preguntas')}</dt>
        <dd className="insight-kpi-value">{content.averageQuestions === null ? '–' : number(content.averageQuestions, 1)}</dd>
        <dd className="insight-kpi-hint">{content.medianQuestions === null ? '' : `${tr('Mediaan', 'Median', 'Mediana')}: ${number(content.medianQuestions, 1)} · ${tr('op basis van', 'based on', 'basado en')} ${content.questionsKnown}`}</dd></div>
      <div className="insight-kpi" data-kpi="miniEvenings"><dt>{tr('Avonden met minigames', 'Evenings with mini-games', 'Veladas con minijuegos')}</dt>
        <dd className="insight-kpi-value">{content.contentKnown === 0 ? '–' : `${number(100 * content.miniEvenings / content.contentKnown)}%`}</dd>
        <dd className="insight-kpi-hint">{tr(`${content.miniEvenings} van ${content.contentKnown} avonden`, `${content.miniEvenings} of ${content.contentKnown} evenings`, `${content.miniEvenings} de ${content.contentKnown} veladas`)}</dd></div>
    </dl>
    <h3>{tr('Meest gespeelde quizzen', 'Most played quizzes', 'Concursos más jugados')}</h3>
    {content.titles.length === 0 ? <Nothing>{tr('Geen quiz is vaak genoeg gespeeld om te tonen.', 'No quiz was played often enough to show.', 'Ningún concurso se jugó las veces suficientes para mostrarse.')}</Nothing>
      : <Scroll label={tr('Meest gespeelde quizzen', 'Most played quizzes', 'Concursos más jugados')}>
        <table className="insight-table" data-table="titles">
          <thead><tr><th scope="col">{tr('Quiz', 'Quiz', 'Concurso')}</th><th scope="col">{tr('Avonden', 'Evenings', 'Veladas')}</th><th scope="col">{tr('Afgerond', 'Finished', 'Terminadas')}</th></tr></thead>
          <tbody>{content.titles.map(item => <tr key={item.title}><th scope="row">{item.title}</th><td>{item.evenings}</td><td>{item.finished}</td></tr>)}</tbody>
        </table>
      </Scroll>}
    {content.titlesHidden > 0 && <p className="insight-note">{tr(`${content.titlesHidden} avond(en) van quizzen die minder dan ${limits.minGroup} keer zijn gespeeld zijn niet getoond.`,
      `${content.titlesHidden} evening(s) of quizzes played fewer than ${limits.minGroup} times are not shown.`,
      `${content.titlesHidden} velada(s) de concursos jugados menos de ${limits.minGroup} veces no se muestran.`)}</p>}
    <div className="insight-grid">
      <Breakdown title={tr('Antwoordstijl', 'Answer style', 'Estilo de respuesta')} data={content.answerStyles} label={styleLabel(answerStyleOptions)} />
      <Breakdown title={tr('Onthullingsstijl', 'Reveal style', 'Estilo de revelación')} data={content.revealStyles} label={styleLabel(revealStyleOptions)} />
      <Breakdown title={tr('Thema', 'Theme', 'Tema')} data={content.themes} label={key => themeLabels[key] ?? key} />
      <Breakdown title={tr('Taal', 'Language', 'Idioma')} data={content.languages} label={key => languageLabels[key] ?? key} />
    </div>
    <p className="insight-note">{tr('Antwoord- en onthullingsstijl zijn die van de quiz; een afwijkende stijl per vraag telt niet mee.',
      'Answer and reveal style are those of the quiz; a different style for a single question is not counted.',
      'Los estilos de respuesta y de revelación son los del concurso; un estilo distinto por pregunta no cuenta.')}</p>
    <h3>{tr('Minigames', 'Mini-games', 'Minijuegos')}</h3>
    {content.miniGames.length === 0 ? <Nothing>{tr('Geen minigame is vaak genoeg gespeeld om te tonen.', 'No mini-game was played often enough to show.', 'Ningún minijuego se jugó las veces suficientes para mostrarse.')}</Nothing>
      : <Scroll label={tr('Minigames', 'Mini-games', 'Minijuegos')}>
        <table className="insight-table" data-table="minigames">
          <thead><tr><th scope="col">{tr('Minigame', 'Mini-game', 'Minijuego')}</th><th scope="col">{tr('Avonden', 'Evenings', 'Veladas')}</th><th scope="col">{tr('Keer gespeeld', 'Plays', 'Veces jugado')}</th>
            <th scope="col">{tr('Deelnemers', 'Participants', 'Participantes')}</th><th scope="col">{tr('Voltooid', 'Completed', 'Completado')}</th></tr></thead>
          <tbody>{content.miniGames.map(game => <tr key={game.id}><th scope="row">{tr(game.dutch, game.english, game.spanish)}</th><td>{game.evenings}</td><td>{game.plays}</td>
            <td>{game.participants}</td><td>{game.successPercent === null ? '–' : `${number(game.successPercent, 1)}%`}</td></tr>)}</tbody>
        </table>
      </Scroll>}
    {content.miniGamesHidden > 0 && <p className="insight-note">{tr(`Minigames die minder dan ${limits.minGroup} avonden zijn gespeeld zijn niet getoond.`,
      `Mini-games played in fewer than ${limits.minGroup} evenings are not shown.`, `Los minijuegos jugados en menos de ${limits.minGroup} veladas no se muestran.`)}</p>}
    {content.contentUnknown > 0 && <p className="insight-note">{tr(`${content.contentUnknown} avond(en) van voor deze functie hebben geen opgeslagen taal, stijl, thema of minigames en tellen als onbekend.`,
      `${content.contentUnknown} evening(s) from before this feature have no stored language, style, theme or mini-games and count as unknown.`,
      `${content.contentUnknown} velada(s) anteriores a esta función no tienen idioma, estilo, tema ni minijuegos guardados y cuentan como desconocidas.`)}</p>}
  </section>;
}

function Quizmasters({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { quizmasters, period } = snapshot;
  const [selected, setSelected] = useState<string | null>(null);
  const host = quizmasters.hosts.find(item => item.name === selected) ?? null;
  const idle = quizmasters.inactive;
  return <section className="panel insight-section" aria-labelledby="insight-quizmasters">
    <h2 id="insight-quizmasters">{tr('Quizmasters', 'Quizmasters', 'Anfitriones')}</h2>
    <p className="muted">{tr('Nieuw is een account dat in deze periode is goedgekeurd of aangemaakt; terugkerend een quizmaster die al langer meedoet.',
      'New is an account approved or created in this period; returning is a quizmaster who joined earlier.',
      'Nuevo es una cuenta aprobada o creada en este periodo; recurrente es un anfitrión que se unió antes.')}</p>
    <Kpis kpis={quizmasters.kpis} />
    <h3>{tr('Niet meer actief', 'No longer active', 'Ya no activos')}</h3>
    <dl className="insight-kpis insight-idle">
      <div className="insight-kpi" data-kpi="idle14"><dt>{tr('14 dagen of langer stil', 'Idle for 14 days or more', 'Inactivos 14 días o más')}</dt><dd className="insight-kpi-value">{idle.days14}</dd></div>
      <div className="insight-kpi" data-kpi="idle30"><dt>{tr('30 dagen of langer stil', 'Idle for 30 days or more', 'Inactivos 30 días o más')}</dt><dd className="insight-kpi-value">{idle.days30}</dd></div>
      <div className="insight-kpi" data-kpi="idle60"><dt>{tr('60 dagen of langer stil', 'Idle for 60 days or more', 'Inactivos 60 días o más')}</dt><dd className="insight-kpi-value">{idle.days60}</dd></div>
      <div className="insight-kpi" data-kpi="never"><dt>{tr('Nog niets gedaan', 'Nothing done yet', 'Aún sin actividad')}</dt><dd className="insight-kpi-value">{idle.never}</dd></div>
    </dl>
    <p className="insight-note">{tr(`Van ${idle.active} actieve accounts. Stil betekent geen quiz opgeslagen en geen avond gespeeld.`,
      `Out of ${idle.active} active accounts. Idle means no quiz saved and no evening played.`, `De ${idle.active} cuentas activas. Inactivo significa sin guardar concursos ni jugar veladas.`)}</p>
    <h3>{tr('Meest actieve quizmasters', 'Most active quizmasters', 'Anfitriones más activos')}</h3>
    {quizmasters.hosts.length === 0 ? <Nothing>{tr('Geen quizmaster heeft in deze periode een avond gestart.', 'No quizmaster started an evening in this period.', 'Ningún anfitrión inició una velada en este periodo.')}</Nothing> : <>
      <Scroll label={tr('Meest actieve quizmasters', 'Most active quizmasters', 'Anfitriones más activos')}>
        <table className="insight-table" data-table="hosts">
          <thead><tr><th scope="col">{tr('Quizmaster', 'Quizmaster', 'Anfitrión')}</th><th scope="col">{tr('Avonden', 'Evenings', 'Veladas')}</th><th scope="col">{tr('Afgerond', 'Finished', 'Terminadas')}</th>
            <th scope="col">{tr('Gem. spelers', 'Avg. players', 'Media jugadores')}</th><th scope="col">{tr('Laatst actief', 'Last active', 'Última actividad')}</th><th scope="col"><span className="sr-only">{tr('Details', 'Details', 'Detalles')}</span></th></tr></thead>
          <tbody>{quizmasters.hosts.map(item => <tr key={item.name} data-host={item.name} data-selected={item.name === selected || undefined}>
            <th scope="row">{item.displayName || item.name}{item.displayName && item.displayName !== item.name && <small>{item.name}</small>}</th>
            <td>{item.evenings}</td><td>{item.finished}</td><td>{item.averagePlayers === null ? '–' : number(item.averagePlayers, 1)}</td>
            <td>{item.lastActiveUtc ? dayYear(item.lastActiveUtc.slice(0, 10)) : '–'}</td>
            <td><button className="insight-choice" aria-expanded={item.name === selected} aria-controls="insight-host-detail"
              onClick={() => setSelected(item.name === selected ? null : item.name)}>{tr('Details', 'Details', 'Detalles')}<span className="sr-only"> {item.displayName || item.name}</span></button></td>
          </tr>)}</tbody>
        </table>
      </Scroll>
      {quizmasters.hostsTotal > quizmasters.hosts.length && <p className="insight-note">{tr(`De ${quizmasters.hosts.length} meest actieve van ${quizmasters.hostsTotal} quizmasters.`,
        `The ${quizmasters.hosts.length} most active of ${quizmasters.hostsTotal} quizmasters.`, `Los ${quizmasters.hosts.length} más activos de ${quizmasters.hostsTotal} anfitriones.`)}</p>}
    </>}
    <div id="insight-host-detail" aria-live="polite">{host && <HostDetail host={host} first={period.from} />}</div>
  </section>;
}

function HostDetail({ host, first }: { host: InsightHost; first: string }) {
  const dates = host.daily.map((_, index) => { const date = new Date(`${first}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + index); return date.toISOString().slice(0, 10); });
  return <div className="insight-host" data-detail={host.name}>
    <h3>{host.displayName || host.name}</h3>
    <p className="insight-note">{`${stateLabels[host.state] ?? host.state} · ${host.newInPeriod ? tr('nieuw in deze periode', 'new in this period', 'nuevo en este periodo') : tr('terugkerend', 'returning', 'recurrente')}`}</p>
    <dl className="insight-facts">
      <div><dt>{tr('Begonnen avonden', 'Evenings started', 'Veladas iniciadas')}</dt><dd>{host.evenings}</dd></div>
      <div><dt>{tr('Afgerond', 'Finished', 'Terminadas')}</dt><dd>{host.finished}</dd></div>
      <div><dt>{tr('Geopende kamers', 'Rooms opened', 'Salas abiertas')}</dt><dd>{host.opened}</dd></div>
      <div><dt>{tr('Gemiddeld aantal spelers', 'Average players', 'Media de jugadores')}</dt><dd>{host.averagePlayers === null ? '–' : number(host.averagePlayers, 1)}</dd></div>
      <div><dt>{tr('Opgeslagen quizzen', 'Saved quizzes', 'Concursos guardados')}</dt><dd>{host.quizzes}</dd></div>
      <div><dt>{tr('Assistmate-verzoeken', 'Assistmate requests', 'Solicitudes a Assistmate')}</dt><dd>{number(host.assistantRequests)}</dd></div>
      <div><dt>{tr('Laatst actief', 'Last active', 'Última actividad')}</dt><dd>{host.lastActiveUtc ? moment(host.lastActiveUtc) : '–'}</dd></div>
    </dl>
    <Bars values={host.daily} labels={dates.map(day)} label={tr(`Avonden per dag voor deze quizmaster: ${host.evenings} in ${host.daily.length} dagen.`,
      `Evenings per day for this quizmaster: ${host.evenings} over ${host.daily.length} days.`, `Veladas por día de este anfitrión: ${host.evenings} en ${host.daily.length} días.`)} />
    <p className="insight-axis"><span>{dates[0] && day(dates[0])}</span><span>{dates.at(-1) && day(dates.at(-1)!)}</span></p>
    <p className="insight-note">{tr('Alleen totalen: geen spelersnamen of antwoorden.', 'Totals only: no player names or answers.', 'Solo totales: sin nombres de jugadores ni respuestas.')}</p>
  </div>;
}

function Assistmate({ snapshot }: { snapshot: InsightsSnapshot }) {
  const { assistmate, limits } = snapshot;
  return <section className="panel insight-section" aria-labelledby="insight-assistmate">
    <h2 id="insight-assistmate">Assistmate</h2>
    <p className="muted">{tr(`Assistmate telt hele dagen (UTC) tot en met vandaag en wordt ${limits.assistantDays} dagen bewaard. Kosten zijn een schatting.`,
      `Assistmate counts whole days (UTC) up to and including today and is kept for ${limits.assistantDays} days. Costs are an estimate.`,
      `Assistmate cuenta días completos (UTC) hasta hoy y se conserva ${limits.assistantDays} días. Los costes son una estimación.`)}</p>
    <Kpis kpis={assistmate.kpis} />
    {!limits.assistantComplete && <p className="insight-note">{tr(`Voor deze periode is alleen de laatste ${limits.assistantDays} dagen beschikbaar.`,
      `Only the last ${limits.assistantDays} days are available for this period.`, `Para este periodo solo están disponibles los últimos ${limits.assistantDays} días.`)}</p>}
    {!limits.assistantPreviousComplete && <p className="insight-note">{tr('Bij deze periode is er geen vergelijking met de periode ervoor.', 'This period has no comparison with the one before it.', 'Este periodo no se compara con el anterior.')}</p>}
  </section>;
}
