import { useEffect, useId, useRef, useState } from 'react';
import { awardBonus, errorMessage, type AnswerRecap, type BonusAward, type BonusFinaleConfig, type Game, type Role } from './api';
import { tr } from './language';
import { confirmDialog } from './confirm';
import './bonus-finale.css';

export function BonusFinaleEditor({ value, onChange }: {
  value: BonusFinaleConfig | null | undefined;
  onChange: (value: BonusFinaleConfig | null) => void;
}) {
  return <fieldset>
    <legend>{tr('Creatieve bonusfinale', 'Creative bonus finale', "Final creativa de bonificación")}</legend>
    <label>
      <input type="checkbox" checked={!!value}
        onChange={event => onChange(event.target.checked ? { prompt: '', pointsCap: 3 } : null)} />
      {tr('Bonusfinale inschakelen', 'Enable bonus finale', "Activar final de bonificación")}
    </label>
    {value && <>
      <label>{tr('Opdracht', 'Task', "Prueba")}
        <input value={value.prompt} maxLength={160} required
          onChange={event => onChange({ ...value, prompt: event.target.value })} />
      </label>
      <label>{tr('Maximum punten per speler (1–10)', 'Maximum points per player (1–10)', "Máximo de puntos por participante (1–10)")}
        <input type="number" min={1} max={10} step={1} required value={Number.isFinite(value.pointsCap) ? value.pointsCap : ''}
          onChange={event => onChange({ ...value, pointsCap: event.target.valueAsNumber })} />
      </label>
      <p>{tr('De quizmaster beoordeelt iedere speler één keer, zonder jokers of vermenigvuldigers.',
        'The quizmaster scores each player once, without jokers or multipliers.', "El anfitrión puntúa una sola vez a cada participante, sin comodines ni multiplicadores.")}</p>
    </>}
  </fieldset>;
}

function AwardRow({ entry, cap, code, token, onChanged }: {
  entry: BonusAward; cap: number; code: string; token: string; onChanged?: () => void;
}) {
  const [points, setPoints] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const confirmationId = useId();
  const reviewRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
    else if (wasConfirming.current) reviewRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  if (entry.points !== null) return <li className="bonus-award">{entry.name}: {entry.points} {tr('punten bevestigd', 'points confirmed', "puntos confirmados")}</li>;
  if (sent) return <li className="bonus-award">{entry.name}: {tr('bevestigd; wacht op verversen', 'confirmed; waiting for refresh', "confirmado; esperando actualización")}</li>;
  const valid = points !== '' && Number.isInteger(Number(points)) && Number(points) >= 0 && Number(points) <= cap;
  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await awardBonus(code, token, entry.playerId, Number(points));
      setSent(true);
      onChanged?.();
    } catch (failure) {
      setError(errorMessage(failure));
      onChanged?.();
    } finally { setBusy(false); }
  }
  return <li className="bonus-award">
    <label>{entry.name} — {tr('punten', 'points', "puntos")}
      <select value={points} disabled={busy || confirming} onChange={event => setPoints(event.target.value)}>
        <option value="">{tr('Kies punten', 'Choose points', "Elige puntos")}</option>
        {Array.from({ length: cap + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
    {!confirming ? <button ref={reviewRef} type="button" className="button" disabled={!valid || busy} onClick={() => setConfirming(true)}>
      {tr('Controleer', 'Review', "Revisar")}
    </button> : <>
      <p id={confirmationId} role="status">{tr(`Bevestig ${points} punten voor ${entry.name}? Dit kan niet worden gewijzigd.`,
        `Confirm ${points} points for ${entry.name}? This cannot be changed.`, `¿Confirmar ${points} puntos para ${entry.name}? No se podrá cambiar.`)}</p>
      <button ref={confirmRef} type="button" className="button primary" aria-describedby={confirmationId} disabled={busy} onClick={() => void submit()}>{tr('Definitief bevestigen', 'Confirm permanently', "Confirmar definitivamente")}</button>
      <button type="button" className="button" disabled={busy} onClick={() => setConfirming(false)}>{tr('Terug', 'Back', "Volver")}</button>
    </>}
    {error && <p role="alert">{error}</p>}
  </li>;
}

function ZeroForAll({ awards, code, token, onChanged }: { awards: BonusAward[]; code: string; token: string; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    if (!await confirmDialog(tr('Iedereen die nog niet beoordeeld is 0 punten geven? Dit kan niet worden gewijzigd.',
      'Give 0 points to everyone not scored yet? This cannot be changed.', "¿Dar 0 puntos a todos los que aún no tienen puntuación? No se podrá cambiar."),
      tr('Geef iedereen 0 punten', 'Give everyone 0 points', "Dar 0 puntos a todos"))) return;
    setBusy(true);
    setError('');
    try {
      for (const entry of awards) if (entry.points === null) await awardBonus(code, token, entry.playerId, 0);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
      onChanged?.();
    }
  }
  return <div className="bonus-zero">
    <button type="button" className="button" disabled={busy} onClick={() => void run()}>
      {tr('Geef iedereen 0 punten', 'Give everyone 0 points', "Dar 0 puntos a todos")}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function BonusFinalePanel({ game, role, token, onChanged }: {
  game: Game; role: Role; token?: string; onChanged?: () => void;
}) {
  const finale = game.bonusFinale;
  if (game.phase !== 'BonusFinale' || !finale) return null;
  return <section className="panel bonus-finale">
    <p className="eyebrow">{tr('Het laatste extra rondje', 'One last extra round', "Una última ronda extra")}</p>
    <h1>{tr('Creatieve bonusfinale', 'Creative bonus finale', "Final creativa de bonificación")}</h1>
    <p className="bonus-prompt">{finale.prompt}</p>
    <p className="bonus-cap">{tr(`Maximaal ${finale.pointsCap} punten per speler`, `Up to ${finale.pointsCap} points per player`, `Hasta ${finale.pointsCap} puntos por participante`)}</p>
    {role === 'host' && token && finale.awards ? <>
      <p>{tr('Laat iedereen de opdracht buiten de app uitvoeren. Beoordeel daarna iedere speler en bevestig ook nul punten.',
        'Have everyone do the task away from the app. Then score each player, including zero points.', "Haced la prueba fuera de la aplicación. Después puntúa a cada participante, incluso con cero puntos.")}</p>
      <ul className="bonus-awards">{finale.awards.map(entry => <AwardRow key={entry.playerId} entry={entry} cap={finale.pointsCap}
        code={game.code} token={token} onChanged={onChanged} />)}</ul>
      {finale.awards.some(entry => entry.points === null) && <ZeroForAll awards={finale.awards} code={game.code} token={token} onChanged={onChanged} />}
    </> : <p>{tr('Voer de opdracht buiten de app uit. De quizmaster beoordeelt; de scores verschijnen op het eindpodium.',
      'Do the task away from the app. The quizmaster judges it; scores appear on the final podium.', "Haz la prueba fuera de la aplicación. El anfitrión la valora; las puntuaciones aparecen en el podio final.")}</p>}
  </section>;
}

export function BonusFinaleHistory({ recap }: { recap: AnswerRecap }) {
  if (recap.mode !== 'bonusFinale' || !recap.bonusAwards) return null;
  return <details>
    <summary>{tr('Creatieve bonusfinale', 'Creative bonus finale', "Final creativa de bonificación")}: {recap.question}</summary>
    <ul>{recap.bonusAwards.map(award => <li key={award.playerId}>{award.name}: {award.points === null
      ? tr('nog niet bevestigd', 'not yet confirmed', "sin confirmar")
      : `${award.points} ${tr('punten', 'points', "puntos")}`}</li>)}</ul>
  </details>;
}
