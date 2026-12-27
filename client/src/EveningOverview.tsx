import { useState } from 'react';
import type { EveningStats, Highlight, TeamStanding } from './api';
import { Crown } from './Icons';
import { tr } from './language';
import './recap.css';

const labels: Record<string, string> = {
  unanimous: tr('Meeste overeenstemming', 'Most agreement'),
  controversial: tr('Meeste verdeeldheid', 'Most divided'),
  closest: tr('Kleinste verschil', 'Closest result'),
  widest: tr('Grootste verschil', 'Biggest winning margin'),
  nominated: tr('Het vaakst gekozen', 'Most selected player'),
  streak: tr('Langste scorereeks', 'Longest scoring streak'),
  comeback: tr('Grootste comeback', 'Biggest comeback'),
  bigScore: tr('Grootste puntensprong', 'Biggest points haul'),
  groupScore: tr('Meeste punten samen', 'Most points together'),
  miniCompleted: tr('Een veel uitgespeeld spel', 'A frequently completed game'),
};

export function highlightLabel(key: string) {
  return labels[key] ?? key;
}

export function highlightExplanation(item: Highlight) {
  switch (item.key) {
    case 'unanimous': case 'controversial': return tr('van de stemmen voor het populairste antwoord', 'of votes for the most popular answer');
    case 'closest': case 'widest': return tr('stemmen verschil tussen de twee populairste antwoorden', 'votes between the two most popular answers');
    case 'nominated': return tr('keer gekozen', 'times selected');
    case 'streak': return tr('vragen of spellen achter elkaar gescoord', 'questions or games scored in a row');
    case 'comeback': return tr('plaatsen gestegen', 'places climbed');
    case 'bigScore': return tr('punten op dit onderdeel', 'points on this item');
    case 'groupScore': return tr('punten samen op dit onderdeel', 'points together on this item');
    case 'miniCompleted': return tr('spelers speelden dit spel uit', 'players completed this game');
    default: return '';
  }
}
export function TeamScores({ rows }: { rows: TeamStanding[] | null }) {
  if (!rows?.length) return null;
  return <section className="team-scores">
    <h2>{tr('Teamscore', 'Team scores')}</h2>
    <ol className="leaderboard">{rows.map(row => <li key={row.name} data-leader={row.rank === 1 && row.score > 0 ? '' : undefined}>
      <span className="rank">{row.rank}</span>
      <span className="team-name">{row.name}{row.rank === 1 && row.score > 0 && <Crown />}</span>
      <strong>{row.score} pt</strong>
    </li>)}</ol>
  </section>;
}

export function EveningOverview({ stats, highlights }: { stats: EveningStats; highlights: Highlight[] }) {
  const figures = [
    [tr('Spelers', 'Players'), stats.players],
    [tr('Gespeelde vragen', 'Questions played'), stats.questions],
    [tr('Antwoorden', 'Answers'), stats.votes],
    [tr('Punten gescoord', 'Points scored'), stats.points],
    [tr('Jokers ingezet', 'Jokers played'), stats.jokers],
  ] as const;
  return <section className="eve">
    <h2>{tr('Quizavond-overzicht', 'Quiz night recap')}</h2>
    <dl className="eve-stats">{figures.map(([label, count]) => <div className="eve-stat" key={label}>
      <dt>{label}</dt><dd>{count}</dd>
    </div>)}</dl>
    {highlights.length > 0 && <details className="eve-more" open>
      <summary>{tr('Hoogtepunten', 'Highlights')}</summary>
      <ul className="eve-highlights">{highlights.map(item => <li key={item.key}>
        <span className="eve-count">{item.count}{item.key === 'unanimous' || item.key === 'controversial' ? '%' : ''}</span>
        <div><strong>{highlightLabel(item.key)}</strong><p>{item.value}</p><small>{highlightExplanation(item)}</small></div>
      </li>)}</ul>
    </details>}
  </section>;
}

export function FinaleCard({ stats }: { stats: EveningStats }) {
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const text = [
    tr('Roundmates · onze quizavond', 'Roundmates · our quiz night'),
    tr(`${stats.players} spelers · ${stats.questions} gespeelde vragen en spellen · ${stats.points} punten samen`,
      `${stats.players} players · ${stats.questions} questions and games played · ${stats.points} points together`),
    new URL('/', location.origin).href,
  ].join('\n');
  return <details className="finale-share">
    <summary>{tr('Anonieme avondkaart', 'Anonymous night card')}</summary>
    <p>{tr('Deel alleen deze groepscijfers. Geen quiztitel, spelersnamen, antwoorden, individuele scores of toegangscodes. Er wordt niets automatisch gedeeld.',
      'Share only these group totals. No quiz title, player names, answers, individual scores or access codes. Nothing is shared automatically.')}</p>
    <pre className="finale-card" aria-label={tr('Voorbeeld van de avondkaart', 'Night card preview')}>{text}</pre>
    <button type="button" className="button" onClick={() => {
      setStatus(''); setFailed(false);
      if (!navigator.clipboard) {
        setFailed(true); setStatus(tr('Kopiëren is niet beschikbaar. Je kunt de tekst hierboven zelf selecteren.',
          'Copying is unavailable. You can select the text above manually.'));
        return;
      }
      void navigator.clipboard.writeText(text).then(() => {
        setStatus(tr('Avondkaart gekopieerd. Kies zelf met wie je hem deelt.', 'Night card copied. Choose who to share it with.'));
      }).catch(() => {
        setFailed(true); setStatus(tr('Kopiëren is niet gelukt. Je kunt de tekst hierboven zelf selecteren.',
          'Copying failed. You can select the text above manually.'));
      });
    }}>{tr('Kopieer avondkaart', 'Copy night card')}</button>
    {status && <p className={failed ? 'error' : 'notice'} role={failed ? 'alert' : 'status'}>{status}</p>}
  </details>;
}
