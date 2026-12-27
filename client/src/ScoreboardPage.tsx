import { useEffect, useState } from 'react';
import { tr } from './language';
import './scoreboard.css';

type Standing = { name: string; score: number; rank: number };
type Scoreboard = { theme: string; individuals: Standing[]; teams: Standing[];
  lastResult: { number: number; question: string; winners: string[] } | null };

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
            if ([401, 403, 404].includes(response.status)) {
              terminal = true;
              setData(null);
              sessionStorage.removeItem(screenKey(code));
              setError(tr('Geen toegang tot deze kamer. Open een geldige scorebordlink.', 'No access to this room. Open a valid scoreboard link.'));
            } else {
              failures++;
              setError(tr('Scorebord tijdelijk niet beschikbaar. Opnieuw proberen…', 'Scoreboard temporarily unavailable. Retrying…'));
            }
          } else {
            const next = await response.json() as Scoreboard;
            if (active) {
              failures = 0;
              const signature = JSON.stringify([next.lastResult, next.individuals, next.teams]);
              if (previous && signature !== previous) {
                changes++;
                setAnnouncement(tr(`De stand is bijgewerkt. Wijziging ${changes}.`, `The standings have been updated. Change ${changes}.`));
              }
              previous = signature;
              setData(next);
              setError('');
            }
          }
        } catch {
          if (active) {
            failures++;
            setError(tr('Verbinding verbroken. Opnieuw proberen…', 'Connection lost. Retrying…'));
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
    };
  }, [code, token]);

  const noToken = tr('Open een scorebordlink met een geldige schermsleutel.', 'Open a scoreboard link with a valid screen key.');
  return <main className="shell screen scoreboard-page" data-theme={data?.theme ?? 'party'}>
    <header><p className="scoreboard-eyebrow">Roundmates · {code}</p>
      <h1>{tr('Scorebord', 'Scoreboard')}</h1></header>
    <p className="scoreboard-status" role="status" aria-live="polite">{!token ? noToken : error || (loading ? tr('Laden…', 'Loading…') : tr('Wordt automatisch bijgewerkt', 'Updates automatically'))}</p>
    <p className="sr-only" role="status">{announcement}</p>
    {data && <>
      {!data.lastResult ? <section className="scoreboard-panel"><h2>{tr('Nog geen scores', 'No scores yet')}</h2>
        <p>{tr('De standen verschijnen na de eerste onthulling.', 'Standings appear after the first reveal.')}</p></section> : <>
        <section className="scoreboard-panel" aria-labelledby="scoreboard-result"><h2 id="scoreboard-result">{tr('Laatst onthuld', 'Last revealed')} · {data.lastResult.number}</h2>
          <p className="scoreboard-question">{data.lastResult.question}</p>
          <p>{data.lastResult.winners.length ? `${tr('Winnende antwoorden', 'Winning answers')}: ${data.lastResult.winners.join(', ')}` : tr('Geen winnend antwoord onthuld.', 'No winning answer revealed.')}</p></section>
        <div className="scoreboard-grid">
          <Standings title={tr('Individuele stand', 'Individual standings')} rows={data.individuals} />
          {data.teams.length > 0 && <Standings title={tr('Teamstand', 'Team standings')} rows={data.teams} />}
        </div>
      </>}
    </>}
  </main>;
}

function Standings({ title, rows }: { title: string; rows: Standing[] }) {
  return <section className="scoreboard-panel"><h2>{title}</h2>
    {rows.length ? <table><thead><tr><th scope="col">{tr('Plaats', 'Rank')}</th><th scope="col">{tr('Naam', 'Name')}</th><th scope="col">{tr('Punten', 'Points')}</th></tr></thead>
      <tbody>{rows.map((row, i) => <tr key={`${row.name}-${i}`}><td>{row.rank}</td><th scope="row">{row.name}</th><td>{row.score}</td></tr>)}</tbody></table> :
      <p>{tr('Nog geen spelers.', 'No players yet.')}</p>}
  </section>;
}
