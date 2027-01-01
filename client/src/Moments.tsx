import type { CSSProperties } from 'react';
import type { Game, Player, Standing } from './api';
import { tr } from './language';
import { AvatarIcon } from './AnswerChoices';
import { Crown } from './Icons';

type Result = NonNullable<Game['result']>;


function RankMove({ entry }: { entry: Standing }) {
  if (entry.previousRank == null || entry.previousRank === entry.rank) return null;
  const places = Math.abs(entry.previousRank - entry.rank);
  const up = entry.rank < entry.previousRank;
  return <span className="rank-move" data-direction={up ? 'up' : 'down'}>
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M6 2 11 9H1Z" /></svg>
    <span aria-hidden="true">{places}</span>
    <span className="sr-only">{up ? tr(`${places} ${places === 1 ? 'plaats' : 'plaatsen'} omhoog`, `up ${places}`, `sube ${places}`)
      : tr(`${places} ${places === 1 ? 'plaats' : 'plaatsen'} omlaag`, `down ${places}`, `baja ${places}`)}</span>
  </span>;
}

// A crown on seven tied leaders means nothing: only a small group at the top gets one.
export const wearsCrown = (entry: Standing, all: Standing[]) =>
  entry.rank === 1 && entry.score > 0 && all.filter(other => other.rank === 1).length <= 3;

const ordinal = (rank: number) => {
  const tens = rank % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th';
  return `${rank}${suffix}`;
};

function avatarOf(players: Player[] | undefined, playerId: string) {
  const player = players?.find(entry => entry.id === playerId);
  return player ? <AvatarIcon avatar={player.avatar} seed={player.id} size={44} /> : null;
}

// The TV lists everyone, so it packs a long list into columns instead of cutting it off.
export const tvColumns = (rows: number) => rows <= 6 ? 1 : rows <= 16 ? 2 : rows <= 30 ? 3 : 4;

// Ties only count once someone has points: at 0 pt everybody shares first place, and nobody is leading yet.
export function Scoreboard({ rows, all = rows, you, crowns = true, players, columns = 1 }: { rows: Standing[]; all?: Standing[]; you?: string | null; crowns?: boolean; players?: Player[]; columns?: number }) {
  const sharing = new Map<number, number>();
  for (const entry of all) sharing.set(entry.rank, (sharing.get(entry.rank) ?? 0) + 1);
  const compact = columns > 1;
  return <ol className={compact ? 'leaderboard is-compact' : 'leaderboard'}
    style={compact ? { '--columns': columns, '--rows': Math.ceil(rows.length / columns) } as CSSProperties : undefined}>{rows.map(entry => {
    const tied = entry.score > 0 && (sharing.get(entry.rank) ?? 0) > 1;
    const leader = entry.rank === 1 && entry.score > 0;
    const me = entry.playerId === you;
    return <li key={entry.playerId} data-rank={entry.rank} data-leader={leader || undefined} data-you={me || undefined}>
      <span className="rank">{entry.rank}</span>
      <span className="who">
        <span className="who-name">{avatarOf(players, entry.playerId)}<span className="who-text">{entry.name}</span>{crowns && wearsCrown(entry, all) && <Crown />}{me && <em className="you-tag">{tr('Jij', 'You', "Tú")}</em>}</span>
        {tied && <small className="tie-note">{tr(`gedeeld ${entry.rank}e`, `tied ${ordinal(entry.rank)}`, `empate en el puesto ${entry.rank}`)}</small>}
      </span>
      <span className="points"><RankMove entry={entry} /><strong>{entry.score} pt</strong></span>
    </li>;
  })}</ol>;
}

// Faces per answer, only when the room votes openly: an anonymous quiz keeps plain bars.
export function voterFaces(result: Result, players: Player[]) {
  const faces = new Map<string, Player[]>();
  for (const vote of result.individualVotes ?? []) {
    const player = players.find(entry => entry.name === vote.player);
    if (player) faces.set(vote.answer, [...faces.get(vote.answer) ?? [], player]);
  }
  return faces;
}

export function Faces({ people, limit }: { people: Player[]; limit: number }) {
  if (people.length === 0) return null;
  const shown = people.slice(0, limit);
  return <span className="faces" role="img" aria-label={people.map(person => person.name).join(', ')}>
    {shown.map(person => <AvatarIcon key={person.id} avatar={person.avatar} seed={person.id} size={24} />)}
    {people.length > shown.length && <span className="faces-more" aria-hidden="true">+{people.length - shown.length}</span>}
  </span>;
}

function EyeIcon() {
  return <svg className="callout-icon" viewBox="0 0 24 24" width="1.4em" height="1.4em" aria-hidden="true">
    <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" fill="currentColor" />
  </svg>;
}

// One voter against the room. The server decides whether the name may be spoken.
export function LonePickCallout({ game, result, tv }: { game: Game; result: Result; tv: boolean }) {
  const lone = result.lonePick;
  if (!lone) return null;
  const mine = lone.mine;
  const lead = lone.player !== null
    ? mine && !tv
      ? tr(`Eigenwijs! Jij koos als enige ${lone.answer}.`, `Bold! You alone chose ${lone.answer}.`, `¡Qué valentía! Solo tú elegiste ${lone.answer}.`)
      : tr(`Eigenwijs! ${lone.player} koos als enige ${lone.answer}.`, `Bold! Only ${lone.player} chose ${lone.answer}.`, `¡Qué valentía! Solo ${lone.player} eligió ${lone.answer}.`)
    : tr(`Eén van jullie koos ${lone.answer}.`, `One of you chose ${lone.answer}.`, `Uno de vosotros eligió ${lone.answer}.`);
  return <p className="callout" role="status"><EyeIcon /><span>{lead}
    {lone.player === null && mine && !tv && <strong> {tr('Dat was jij.', 'That was you.', "Fuiste tú.")}</strong>}</span></p>;
}

// Phone only: how my own pick landed against the room.
export function VersusGroup({ game, result }: { game: Game; result: Result }) {
  const lone = result.lonePick;
  if (!['majority', 'poll', 'trivia'].includes(game.questionMode) || game.myVote === null || lone?.mine) return null;
  const mine = result.distribution.find(entry => entry.playerId === game.myVote);
  if (!mine) return null;
  const total = result.distribution.reduce((sum, entry) => sum + entry.votes, 0);
  const trivia = game.questionMode === 'trivia';
  const label = trivia ? (mine.winner ? tr('Goed', 'Correct', "Correcto") : tr('Helaas', 'Not quite', "No del todo"))
    : mine.winner ? tr('Met de groep', 'With the group', "Con el grupo") : tr('Eigenwijs', 'Bold', "Valiente");
  const detail = trivia
    ? mine.winner ? tr(`${mine.name} was juist.`, `${mine.name} was right.`, `${mine.name} era correcto.`)
      : tr(`Het goede antwoord was ${result.distribution.filter(entry => entry.winner).map(entry => entry.name).join(' & ')}.`,
        `The right answer was ${result.distribution.filter(entry => entry.winner).map(entry => entry.name).join(' & ')}.`, `La respuesta correcta era ${result.distribution.filter(entry => entry.winner).map(entry => entry.name).join(' & ')}.`)
    : tr(`${mine.votes} van ${total} stemmen gingen naar ${mine.name}.`, `${mine.votes} of ${total} votes went to ${mine.name}.`, `${mine.votes} de ${total} votos fueron para ${mine.name}.`);
  return <p className="versus" data-good={mine.winner || undefined}>
    <span className="versus-badge">
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        {mine.winner ? <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m2 6.5 2.6 2.6L10 3.4" />
          : <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M2.5 9.5 9.5 2.5M5 2.5h4.5V7" />}
      </svg>{label}
    </span>
    <span>{detail}</span>
  </p>;
}

type Step = { rank: number; people: Standing[]; score: number };

// Shared places stand on one step: a tie for first never pushes anyone off the podium.
export function podiumSteps(rows: Standing[]): Step[] {
  const steps: Step[] = [];
  for (const entry of rows) {
    if (entry.rank > 3) break;
    const step = steps.find(candidate => candidate.rank === entry.rank);
    if (step) step.people.push(entry);
    else steps.push({ rank: entry.rank, people: [entry], score: entry.score });
  }
  return steps.length === 3 ? [steps[1], steps[0], steps[2]] : steps;
}

// A TV step with nothing beside it has room for more names.
const stepLimit = (steps: Step[], tv: boolean) => tv && steps.length === 1 ? 8 : 4;

export function Podium({ rows, players, tv = false }: { rows: Standing[]; players: Player[]; tv?: boolean }) {
  const steps = podiumSteps(rows);
  const limit = stepLimit(steps, tv);
  const height = (rank: number) => rank === 1 ? 1 : rank === 2 ? .72 : .52;
  return <ol className="podium-stage" aria-label={tr('Podium', 'Podium', "Podio")}>{steps.map(step => {
    const people = <span className="podium-people">{step.people.slice(0, limit).map(person => {
      const player = players.find(entry => entry.id === person.playerId);
      return <span key={person.playerId} className="podium-person">
        {step.rank === 1 && step.score > 0 && <Crown />}
        {player && <AvatarIcon avatar={player.avatar} seed={player.id} size={56} />}
        <span className="podium-name" data-long={person.name.length > 14 ? '' : undefined}>{person.name}</span>
      </span>;
    })}{step.people.length > limit && <span className="podium-more">{tr(`+${step.people.length - limit} met dezelfde score`, `+${step.people.length - limit} with the same score`, `+${step.people.length - limit} con la misma puntuación`)}</span>}</span>;
    // On the TV a shared place is one block: everyone who shares it stands inside the step.
    const together = tv && step.people.length > 1;
    return <li key={step.rank} data-rank={step.rank} data-shared={together || undefined} style={{ '--step': height(step.rank) } as CSSProperties}>
      {!together && people}
      <span className="podium-step">{together && people}<strong>{step.rank}</strong><span>{step.score} pt</span>
        {step.people.length > 1 && step.score > 0 && <small>{tr('gedeeld', 'shared', "compartido")}</small>}</span>
    </li>;
  })}</ol>;
}

export function podiumShown(rows: Standing[], tv: boolean) {
  const steps = podiumSteps(rows);
  return new Set(steps.flatMap(step => step.people.slice(0, stepLimit(steps, tv))).map(entry => entry.playerId));
}

export function MyNight({ night, players }: { night: NonNullable<Game['myNight']>; players: number }) {
  const withGroup = night.voted >= 3 ? Math.round(100 * night.withGroup / night.voted) : null;
  return <section className="my-night" aria-label={tr('Jouw avond', 'Your night', "Tu noche")}>
    <h2>{tr('Jouw avond', 'Your night', "Tu noche")}</h2>
    <dl>
      <div><dt>{tr('Plek', 'Place', "Puesto")}</dt><dd>{night.rank}<small>/{players}</small></dd></div>
      <div><dt>{tr('Punten', 'Points', "Puntos")}</dt><dd>{night.score}</dd></div>
      {withGroup !== null && <div><dt>{tr('Met de groep', 'With the group', "Con el grupo")}</dt><dd>{withGroup}<small>%</small></dd></div>}
      {withGroup !== null && <div><dt>{tr('Eigenwijs', 'Bold', "Valiente")}</dt><dd>{night.voted - night.withGroup}<small>×</small></dd></div>}
    </dl>
  </section>;
}
