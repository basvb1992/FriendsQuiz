import type { EveningStats, Highlight, TeamStanding } from './api';
import { tr } from './language';

const labels: Record<string, string> = {
  unanimous: tr('Meest unanieme vraag', 'Most unanimous question'),
  controversial: tr('Meest verdeelde vraag', 'Most controversial question'),
  closest: tr('Kleinste verschil', 'Closest result'),
  widest: tr('Grootste verschil', 'Biggest winning margin'),
  nominated: tr('Het vaakst gekozen', 'Most selected player'),
  streak: tr('Langste reeks juiste stemmen', 'Longest correct streak'),
  comeback: tr('Grootste comeback', 'Biggest comeback'),
  bigScore: tr('Grootste puntensprong', 'Biggest points haul'),
};

export function highlightLabel(key: string) {
  return labels[key] ?? key;
}

export function TeamScores({ rows }: { rows: TeamStanding[] | null }) {
  if (!rows?.length) return null;
  return <section className="mt-4">
    <h2>{tr('Teamscore', 'Team scores')}</h2>
    <ol className="leaderboard">{rows.map(row => <li key={row.name}>
      <span className="rank">{row.rank}</span><span>{row.name}</span><strong>{row.score} pt</strong>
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
  return <section className="evening-overview mt-6">
    <h2>{tr('Quizavond-overzicht', 'Quiz night recap')}</h2>
    <dl className="evening-grid">{figures.map(([label, count]) => <div className="notice" key={label}>
      <dt>{label}</dt><dd>{count}</dd>
    </div>)}</dl>
    {highlights.length > 0 && <details className="mt-4" open>
      <summary>{tr('Hoogtepunten', 'Highlights')}</summary>
      <ul className="evening-grid">{highlights.map(item => <li className="notice" key={item.key}>
        <strong>{highlightLabel(item.key)}</strong>
        <p>{item.value}</p>
        <span>{item.count}{item.key === 'unanimous' || item.key === 'controversial' ? '%' : ''}</span>
      </li>)}</ul>
    </details>}
  </section>;
}
