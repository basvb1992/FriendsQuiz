import { useEffect, useState } from 'react';
import { setScreenLanguage, tr, type Language } from './language';
import { AnswerSummary } from './AnswerReview';
import type { AnswerRecap } from './api';
import './scoreboard.css';

type Standing = { name: string; score: number; rank: number };
type ScoreboardResult = { number: number; question: string; winners: string[]; mode: string | null;
  distribution: { name: string; votes: number; winner: boolean }[] | null; correctOrder: string[] | null;
  correctCount: number | null; miniGame: AnswerRecap['miniGame'] };
type Scoreboard = { theme: string; individuals: Standing[]; teams: Standing[]; lastResult: ScoreboardResult | null;
  reviewResult: ScoreboardResult | null; reviewPage: number; quizLanguage?: Language };

function screenKey(code: string) { return `friendsquiz:screen:${code}`; }
function initialToken(code: string) {
  const fragment = location.hash.slice(1);
  if (fragment) {
    history.replaceState(null, '', location.pathname + location.search);
    sessionStorage.setItem(screenKey(code), fragment);
    return fragment;
  }
  return sessionStorage.getItem(screenKey(code)) || localStorage.getItem(`friendsquiz:display:${code}`) ||
    localStorage.getItem(`friendsquiz:player:${code}`) || '';
}

export function ScoreboardPage({ code }: { code: string }) {
  const [token] = useState(() => initialToken(code));
  const [data, setData] = useState<Scoreboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(Boolean(token));
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (!token) return;
    let active = true;
    let inFlight = false;
    let queued = false;
    let previous = '';
    let previousReview = '';
    let changes = 0;
    let failures = 0;
    let terminal = false;
    let timer: number | undefined;
    const controller = new AbortController();
    async function read() {
      if (!active || terminal) return;
      if (inFlight) { queued = true; return; }
      window.clearTimeout(timer);
      inFlight = true;
      do {
        queued = false;
        try {
          const response = await fetch(`/api/rooms/${encodeURIComponent(code)}/scoreboard`, {
            headers: { 'X-FriendsQuiz-Room': token }, cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal,
          });
          if (!active) return;
          if (!response.ok) {
            if ([401, 403, 404, 410].includes(response.status)) {
              terminal = true;
              setData(null);
              sessionStorage.removeItem(screenKey(code));
              setError(response.status === 410
                ? tr('Deze scorebordlink is verlopen. Vraag de quizmaster om een nieuwe.', 'This scoreboard link has expired. Ask the host for a new one.', "Este enlace del marcador ha caducado. Pide uno nuevo al anfitrión.")
                : tr('Geen toegang tot deze kamer. Open een geldige scorebordlink.', 'No access to this room. Open a valid scoreboard link.', "No tienes acceso a esta sala. Abre un enlace de marcador válido."));
            } else {
              failures++;
              setError(tr('Scorebord tijdelijk niet beschikbaar. Opnieuw proberen…', 'Scoreboard temporarily unavailable. Retrying…', "El marcador no está disponible temporalmente. Reintentando…"));
            }
          } else {
            const next = await response.json() as Scoreboard;
            if (active) {
              setScreenLanguage(next.quizLanguage ?? 'nl');
              failures = 0;
              const signature = JSON.stringify([next.lastResult, next.individuals, next.teams]);
              const reviewSignature = JSON.stringify([next.reviewResult, next.reviewPage]);
              if (previous && (signature !== previous || reviewSignature !== previousReview)) {
                changes++;
                setAnnouncement(signature !== previous
                  ? tr(`De stand is bijgewerkt. Wijziging ${changes}.`, `The standings have been updated. Change ${changes}.`, `La clasificación se ha actualizado. Cambio ${changes}.`)
                  : tr(`De terugblik is bijgewerkt. Wijziging ${changes}.`, `The review has been updated. Change ${changes}.`, `La revisión se ha actualizado. Cambio ${changes}.`));
              }
              previous = signature;
              previousReview = reviewSignature;
              setData(next);
              setError('');
            }
          }
        } catch {
          if (active) {
            failures++;
            setError(tr('Verbinding verbroken. Opnieuw proberen…', 'Connection lost. Retrying…', "Conexión perdida. Reintentando…"));
          }
        } finally {
          if (active) setLoading(false);
        }
      } while (active && queued && !terminal);
      inFlight = false;
      if (active && !terminal && !document.hidden) {
        const delay = failures ? Math.min(30000, 3000 * 2 ** Math.min(failures - 1, 4) * (1 + Math.random() * 0.2)) : 3000;
        timer = window.setTimeout(() => void read(), delay);
      }
    }
    const visible = () => { if (!document.hidden) void read(); };
    void read();
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', visible);
      setScreenLanguage();
    };
  }, [code, token]);

  const noToken = tr('Open een scorebordlink met een geldige schermsleutel.', 'Open a scoreboard link with a valid screen key.', "Abre un enlace de marcador con una clave de pantalla válida.");
  return <main className="shell screen scoreboard-page" data-theme={data?.theme ?? 'party'}>
    <header><p className="scoreboard-eyebrow">Roundmates · {code}</p>
      <h1>{tr('Scorebord', 'Scoreboard', "Marcador")}</h1></header>
    <p className="scoreboard-status" role="status" aria-live="polite">{!token ? noToken : error || (loading ? tr('Laden…', 'Loading…', "Cargando…") : tr('Wordt automatisch bijgewerkt', 'Updates automatically', "Se actualiza automáticamente"))}</p>
    <p className="sr-only" role="status">{announcement}</p>
    {data && <>
      {!data.lastResult ? <section className="scoreboard-panel"><h2>{tr('Nog geen scores', 'No scores yet', "Aún no hay puntuaciones")}</h2>
        <p>{tr('De standen verschijnen na de eerste onthulling.', 'Standings appear after the first reveal.', "La clasificación aparece después de revelar los primeros resultados.")}</p></section> : <>
        <ScoreboardResultPanel result={data.reviewResult ?? data.lastResult} reviewing={data.reviewResult !== null} reviewPage={data.reviewPage} />
        <div className="scoreboard-grid">
          <Standings title={tr('Individuele stand', 'Individual standings', "Clasificación individual")} rows={data.individuals} />
          {data.teams.length > 0 && <Standings title={tr('Teamstand', 'Team standings', "Clasificación por equipos")} rows={data.teams} />}
        </div>
      </>}
    </>}
  </main>;
}

function ScoreboardResultPanel({ result, reviewing, reviewPage }: { result: ScoreboardResult; reviewing: boolean; reviewPage: number }) {
  return <section className="scoreboard-panel" aria-labelledby="scoreboard-result">
    <h2 id="scoreboard-result">{reviewing ? tr('Samen terugkijken', 'Review together', "Revisar juntos") : tr('Laatst onthuld', 'Last revealed', "Últimos resultados revelados")} · {result.number}</h2>
    <p className="scoreboard-question">{result.question}</p>
    {!result.miniGame && !result.correctOrder && <p>{result.winners.length
      ? `${result.mode === 'trivia' ? tr('Juist antwoord', 'Correct answer', "Respuesta correcta") : result.mode === 'herd' ? tr('Meest gegeven antwoord', 'Most common answer', "Respuesta más común") : tr('Winnende antwoorden', 'Winning answers', "Respuestas ganadoras")}: ${result.winners.join(', ')}`
      : tr('Geen winnend antwoord onthuld.', 'No winning answer revealed.', "No se ha revelado ninguna respuesta ganadora.")}</p>}
    <ScoreboardAnswers key={`${reviewing ? 'review' : 'last'}-${result.number}`}
      result={result} fixedPage={reviewing ? reviewPage : undefined} />
  </section>;
}

function ScoreboardAnswers({ result, fixedPage }: { result: ScoreboardResult; fixedPage?: number }) {
  const [page, setPage] = useState(0);
  const distribution = result.distribution?.map((item, index) => ({ ...item, playerId: String(index) })) ?? null;
  const answer: AnswerRecap = { ...result, mode: result.mode ?? '', distribution,
    total: distribution?.reduce((sum, item) => sum + item.votes, 0) ?? 0, individualVotes: null };
  const pages = Math.max(1, Math.ceil((distribution?.length ?? 0) / 4));
  const current = Math.min(fixedPage ?? page, pages - 1);
  return <div key={result.number}>
    <AnswerSummary answer={answer} page={current} />
    {pages > 1 && fixedPage === undefined && <div className="actions">
      <button type="button" className="button" disabled={current === 0} onClick={() => setPage(current - 1)}>{tr('Vorige antwoorden', 'Previous answers', "Respuestas anteriores")}</button>
      <span>{current + 1}/{pages}</span>
      <button type="button" className="button" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>{tr('Volgende antwoorden', 'Next answers', "Siguientes respuestas")}</button>
    </div>}
  </div>;
}

function Standings({ title, rows }: { title: string; rows: Standing[] }) {
  return <section className="scoreboard-panel"><h2>{title}</h2>
    {rows.length ? <table><thead><tr><th scope="col">{tr('Plaats', 'Rank', "Puesto")}</th><th scope="col">{tr('Naam', 'Name', "Nombre")}</th><th scope="col">{tr('Punten', 'Points', "Puntos")}</th></tr></thead>
      <tbody>{rows.map((row, i) => <tr key={`${row.name}-${i}`}><td>{row.rank}</td><th scope="row">{row.name}</th><td>{row.score}</td></tr>)}</tbody></table> :
      <p>{tr('Nog geen spelers.', 'No players yet.', "Aún no hay participantes.")}</p>}
  </section>;
}
