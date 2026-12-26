import type { EveningStats, Highlight, TeamStanding } from './api';
import { Crown } from './Icons';
import { tr } from './language';
import './recap.css';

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
        <div><strong>{highlightLabel(item.key)}</strong><p>{item.value}</p></div>
      </li>)}</ul>
    </details>}
  </section>;
}
