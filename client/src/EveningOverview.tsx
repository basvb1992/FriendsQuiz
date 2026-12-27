import { useState } from 'react';
import type { EveningStats, Highlight, TeamStanding } from './api';
import { Crown } from './Icons';
import { tr } from './language';
import './recap.css';

const labels = (): Record<string, string> => ({
  unanimous: tr('Meeste overeenstemming', 'Most agreement', "Mayor acuerdo"),
  controversial: tr('Meeste verdeeldheid', 'Most divided', "Mayor división"),
  closest: tr('Kleinste verschil', 'Closest result', "Resultado más ajustado"),
  widest: tr('Grootste verschil', 'Biggest winning margin', "Mayor ventaja del ganador"),
  nominated: tr('Het vaakst gekozen', 'Most selected player', "Participante más elegido"),
  streak: tr('Langste scorereeks', 'Longest scoring streak', "Mejor racha de puntuación"),
  comeback: tr('Grootste comeback', 'Biggest comeback', "Mayor remontada"),
  bigScore: tr('Grootste puntensprong', 'Biggest points haul', "Mayor puntuación individual"),
  groupScore: tr('Meeste punten samen', 'Most points together', "Más puntos en grupo"),
  miniCompleted: tr('Een veel uitgespeeld spel', 'A frequently completed game', "Un juego con muchos participantes que lo terminaron"),
});

export function highlightLabel(key: string) {
  return labels()[key] ?? key;
}

export function highlightExplanation(item: Highlight) {
  switch (item.key) {
    case 'unanimous': case 'controversial': return tr('van de stemmen voor het populairste antwoord', 'of votes for the most popular answer', "de los votos para la respuesta más popular");
    case 'closest': case 'widest': return tr('stemmen verschil tussen de twee populairste antwoorden', 'votes between the two most popular answers', "votos entre las dos respuestas más populares");
    case 'nominated': return tr('keer gekozen', 'times selected', "veces elegido");
    case 'streak': return tr('vragen of spellen achter elkaar gescoord', 'questions or games scored in a row', "preguntas o juegos seguidos puntuando");
    case 'comeback': return tr('plaatsen gestegen', 'places climbed', "puestos subidos");
    case 'bigScore': return tr('punten op dit onderdeel', 'points on this item', "puntos en esta pregunta o juego");
    case 'groupScore': return tr('punten samen op dit onderdeel', 'points together on this item', "puntos del grupo en esta pregunta o juego");
    case 'miniCompleted': return tr('spelers speelden dit spel uit', 'players completed this game', "participantes terminaron este juego");
    default: return '';
  }
}
export function TeamScores({ rows }: { rows: TeamStanding[] | null }) {
  if (!rows?.length) return null;
  return <section className="team-scores">
    <h2>{tr('Teamscore', 'Team scores', "Puntuaciones por equipo")}</h2>
    <ol className="leaderboard">{rows.map(row => <li key={row.name} data-leader={row.rank === 1 && row.score > 0 ? '' : undefined}>
      <span className="rank">{row.rank}</span>
      <span className="team-name">{row.name}{row.rank === 1 && row.score > 0 && <Crown />}</span>
      <strong>{row.score} pt</strong>
    </li>)}</ol>
  </section>;
}

export function EveningOverview({ stats, highlights }: { stats: EveningStats; highlights: Highlight[] }) {
  const figures = [
    [tr('Spelers', 'Players', "Participantes"), stats.players],
    [tr('Gespeelde vragen', 'Questions played', "Preguntas jugadas"), stats.questions],
    [tr('Antwoorden', 'Answers', "Respuestas"), stats.votes],
    [tr('Punten gescoord', 'Points scored', "Puntos obtenidos"), stats.points],
    [tr('Jokers ingezet', 'Jokers played', "Comodines usados"), stats.jokers],
  ] as const;
  return <section className="eve">
    <h2>{tr('Quizavond-overzicht', 'Quiz night recap', "Resumen de la noche")}</h2>
    <dl className="eve-stats">{figures.map(([label, count]) => <div className="eve-stat" key={label}>
      <dt>{label}</dt><dd>{count}</dd>
    </div>)}</dl>
    {highlights.length > 0 && <details className="eve-more" open>
      <summary>{tr('Hoogtepunten', 'Highlights', "Momentos destacados")}</summary>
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
    tr('Roundmates · onze quizavond', 'Roundmates · our quiz night', "Roundmates · nuestra noche de concurso"),
    tr(`${stats.players} spelers · ${stats.questions} gespeelde vragen en spellen · ${stats.points} punten samen`,
      `${stats.players} players · ${stats.questions} questions and games played · ${stats.points} points together`, `${stats.players} participantes · ${stats.questions} preguntas y juegos jugados · ${stats.points} puntos en grupo`),
    new URL('/', location.origin).href,
  ].join('\n');
  return <details className="finale-share">
    <summary>{tr('Anonieme avondkaart', 'Anonymous night card', "Tarjeta anónima de la noche")}</summary>
    <p>{tr('Deel alleen deze groepscijfers. Geen quiztitel, spelersnamen, antwoorden, individuele scores of toegangscodes. Er wordt niets automatisch gedeeld.',
      'Share only these group totals. No quiz title, player names, answers, individual scores or access codes. Nothing is shared automatically.', "Comparte solo estos totales del grupo. Sin título del concurso, nombres, respuestas, puntuaciones individuales ni códigos de acceso. No se comparte nada automáticamente.")}</p>
    <pre className="finale-card" aria-label={tr('Voorbeeld van de avondkaart', 'Night card preview', "Vista previa de la tarjeta")}>{text}</pre>
    <button type="button" className="button" onClick={() => {
      setStatus(''); setFailed(false);
      if (!navigator.clipboard) {
        setFailed(true); setStatus(tr('Kopiëren is niet beschikbaar. Je kunt de tekst hierboven zelf selecteren.',
          'Copying is unavailable. You can select the text above manually.', "No se puede copiar. Puedes seleccionar el texto de arriba manualmente."));
        return;
      }
      void navigator.clipboard.writeText(text).then(() => {
        setStatus(tr('Avondkaart gekopieerd. Kies zelf met wie je hem deelt.', 'Night card copied. Choose who to share it with.', "Tarjeta copiada. Elige con quién compartirla."));
      }).catch(() => {
        setFailed(true); setStatus(tr('Kopiëren is niet gelukt. Je kunt de tekst hierboven zelf selecteren.',
          'Copying failed. You can select the text above manually.', "No se pudo copiar. Puedes seleccionar el texto de arriba manualmente."));
      });
    }}>{tr('Kopieer avondkaart', 'Copy night card', "Copiar tarjeta de la noche")}</button>
    {status && <p className={failed ? 'error' : 'notice'} role={failed ? 'alert' : 'status'}>{status}</p>}
  </details>;
}
