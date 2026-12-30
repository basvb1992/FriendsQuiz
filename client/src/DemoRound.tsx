import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Player } from './api';
import { AnswerChoices, AvatarIcon } from './AnswerChoices';
import { Faces } from './Moments';
import { tr } from './language';
import { prefersReducedMotion } from './RevealStage';
import { ThemeSelector } from './ThemeSelector';
import { joinPath } from './promoPaths';
import './demo.css';

// A public practice round that runs entirely in the browser: no API, no room, no storage. Players and votes are fixed fiction.
const person = (id: string, name: string, avatar: string): Player => ({ id, name, avatar });
const noor = person('noor', 'Noor', 'mate-01');
const sam = person('sam', 'Sam', 'mate-02');
const jip = person('jip', 'Jip', 'mate-03');
const options = [noor, sam, jip];
const friends: { who: Player; pick: string }[] = [
  { who: sam, pick: 'noor' },
  { who: jip, pick: 'noor' },
  { who: person('mila', 'Mila', 'mate-07'), pick: 'noor' },
  { who: person('daan', 'Daan', 'mate-05'), pick: 'noor' },
  { who: noor, pick: 'sam' },
  { who: person('lotte', 'Lotte', 'mate-04'), pick: 'sam' },
  { who: person('fenna', 'Fenna', 'mate-06'), pick: 'jip' },
];
const total = friends.length + 1;
const arrivalMilliseconds = 250;

function tally(choice: string, you: Player) {
  const votes = [{ who: you, pick: choice }, ...friends];
  const rows = options.map(option => {
    const voters = votes.filter(vote => vote.pick === option.id).map(vote => vote.who);
    return { ...option, votes: voters.length, voters };
  });
  const top = Math.max(...rows.map(row => row.votes));
  return { votes, rows: rows.map(row => ({ ...row, winner: row.votes === top })) };
}

export function DemoRound() {
  const [choice, setChoice] = useState<string | null>(null);
  const [arrived, setArrived] = useState(0);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const screenRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const you = person('you', tr('Jij', 'You', 'Tú'), 'mate-09');
  const done = choice !== null && arrived >= total;

  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, follow';
    document.head.append(robots);
    const title = document.title;
    document.title = `${tr('Probeer een ronde', 'Try a round', 'Prueba una ronda')} · Roundmates`;
    return () => { robots.remove(); document.title = title; };
  }, []);

  useEffect(() => {
    if (choice === null || prefersReducedMotion()) return;
    let count = 1;
    const timer = window.setInterval(() => {
      count += 1;
      setArrived(count);
      if (count >= total) window.clearInterval(timer);
    }, arrivalMilliseconds);
    return () => window.clearInterval(timer);
  }, [choice]);

  useEffect(() => { if (choice !== null) screenRef.current?.focus(); }, [choice]);
  useEffect(() => {
    const active = document.activeElement;
    if (done && (active === document.body || active === screenRef.current)) resultRef.current?.focus();
  }, [done]);

  function pick(id: string) {
    setChoice(id);
    setArrived(prefersReducedMotion() ? total : 1);
  }
  function restart() {
    setChoice(null);
    setArrived(0);
    questionRef.current?.focus();
  }

  const outcome = choice !== null ? tally(choice, you) : null;
  const winners = outcome?.rows.filter(row => row.winner) ?? [];
  const winnerNames = winners.map(row => row.name).join(' & ');
  const mine = outcome?.rows.find(row => row.id === choice);
  const count = tr(`${arrived} van ${total} stemmen binnen (gesimuleerd)`, `${arrived} of ${total} votes in (simulated)`, `${arrived} de ${total} votos recibidos (simulado)`);

  return <div className="demo">
    <div className="demo-bar">
      <a className="text-link" href="/">{tr('Terug naar home', 'Back to home', 'Volver al inicio')}</a>
      <ThemeSelector />
    </div>
    <header className="demo-intro">
      <h1>{tr('Probeer een ronde', 'Try a round', 'Prueba una ronda')}</h1>
      <p className="demo-label">{tr('Oefenronde met fictieve spelers', 'Practice round with fictional players', 'Ronda de práctica con participantes ficticios')}</p>
      <p className="muted demo-note">{tr('Noor, Sam, Jip en de anderen bestaan niet. Alles gebeurt in je browser: er wordt niets verstuurd of bewaard.',
        'Noor, Sam, Jip and the others are made up. Everything happens in your browser: nothing is sent or saved.',
        'Noor, Sam, Jip y los demás no existen. Todo ocurre en tu navegador: no se envía ni se guarda nada.')}</p>
    </header>

    <div className="demo-grid">
      <section className="panel demo-phone" aria-labelledby="demo-question">
        <p className="eyebrow">{tr('Op jouw telefoon', 'On your phone', 'En tu móvil')}</p>
        <h2 id="demo-question" className="demo-question" tabIndex={-1} ref={questionRef}>
          {tr('Wie zou altijd te laat komen voor het etentje?', 'Who would always be late for dinner?', '¿Quién llegaría siempre tarde a la cena?')}</h2>
        <p className="muted">{tr('Kies een naam. Je scoort een punt als je kiest wat de meeste anderen kiezen.',
          'Pick a name. You score a point if you pick what most others pick.', 'Elige un nombre. Sumas un punto si eliges lo que elige la mayoría.')}</p>
        <AnswerChoices style="classic" answers={options} busy={false} chosenId={choice} onPick={pick} />
      </section>

      <section className="panel demo-screen" aria-labelledby="demo-screen-title">
        <p className="eyebrow">{tr('Op het grote scherm', 'On the big screen', 'En la pantalla grande')}</p>
        <h2 id="demo-screen-title" tabIndex={-1} ref={screenRef}>{tr('De uitslag', 'The result', 'El resultado')}</h2>
        <p className="demo-count" role="status">
          {choice === null
            ? tr('Nog geen stemmen. Kies eerst een naam.', 'No votes yet. Pick a name first.', 'Aún no hay votos. Elige primero un nombre.')
            : <span aria-hidden={!done}>{count}</span>}
        </p>
        {choice !== null && !done && <ul className="demo-dock" aria-hidden="true">
          {Array.from({ length: total }, (_, index) => <li key={index} data-in={index < arrived || undefined} style={{ '--i': index } as CSSProperties}>
            {index < arrived && <AvatarIcon avatar={(index === 0 ? you : friends[index - 1].who).avatar} seed={index === 0 ? you.id : friends[index - 1].who.id} size={32} />}
          </li>)}
        </ul>}

        {done && outcome && mine && <div className="demo-result">
          <h3 tabIndex={-1} ref={resultRef}>{winners.length === 1
            ? tr(`${winnerNames} krijgt de meeste stemmen`, `${winnerNames} gets the most votes`, `${winnerNames} recibe más votos`)
            : tr(`Gelijke stand: ${winnerNames}`, `A tie: ${winnerNames}`, `Empate: ${winnerNames}`)}</h3>
          <p className="versus" data-good={mine.winner || undefined}>
            <span className="versus-badge">
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                {mine.winner ? <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m2 6.5 2.6 2.6L10 3.4" />
                  : <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M2.5 9.5 9.5 2.5M5 2.5h4.5V7" />}
              </svg>
              {mine.winner ? tr('Met de groep', 'With the group', 'Con el grupo') : tr('Eigenwijs', 'Bold', 'Valiente')}
            </span>
            <span>{mine.winner
              ? tr(`${mine.votes} van ${total} stemmen gingen naar ${mine.name}. Jij scoort 1 punt.`, `${mine.votes} of ${total} votes went to ${mine.name}. You score 1 point.`, `${mine.votes} de ${total} votos fueron para ${mine.name}. Sumas 1 punto.`)
              : tr(`${mine.votes} van ${total} stemmen gingen naar ${mine.name}, de meeste naar ${winnerNames}. Dit keer geen punt voor jou.`,
                `${mine.votes} of ${total} votes went to ${mine.name}, most went to ${winnerNames}. No point for you this time.`,
                `${mine.votes} de ${total} votos fueron para ${mine.name}, la mayoría para ${winnerNames}. Esta vez no sumas punto.`)}</span>
          </p>
          <ul className="chart" aria-label={tr('Stemverdeling (gesimuleerd)', 'Vote distribution (simulated)', 'Distribución de votos (simulada)')}>
            {outcome.rows.map((row, index) => <li key={row.id}>
              <div className="demo-row">
                <span className="chart-name">{row.name}<Faces people={row.voters} limit={total} />
                  {row.winner && <small className="demo-top">{tr('meeste stemmen', 'most votes', 'más votos')}</small>}</span>
                <strong>{row.votes}</strong>
              </div>
              <div className="bar" aria-hidden="true">
                <div className={row.winner ? 'winning' : ''} style={{ width: `${row.votes / total * 100}%`, '--i': index } as CSSProperties} />
              </div>
            </li>)}
          </ul>
          <p className="notice demo-rule"><strong>{tr('Zo scoor je. ', 'How you score. ', 'Así puntúas. ')}</strong>
            {tr('Kies je wat de meeste anderen kiezen, dan scoor je een punt. Bij een gelijke stand scoren alle winnaars. Kies je iets anders, dan krijg je voor die vraag geen punt.',
              'If you pick what most others pick, you score a point. With a tie, all winners score. If you pick something else, you get no point for that question.',
              'Si eliges lo que elige la mayoría, sumas un punto. En caso de empate, puntúan todos los ganadores. Si eliges otra cosa, no sumas punto en esa pregunta.')}</p>
          <details className="demo-votes">
            <summary>{tr('Wie stemde op wie? (gesimuleerd)', 'Who voted for whom? (simulated)', '¿Quién votó a quién? (simulado)')}</summary>
            <ul>{outcome.votes.map(vote => <li key={vote.who.id}>{vote.who.name} → {options.find(option => option.id === vote.pick)?.name}</li>)}</ul>
          </details>
        </div>}
      </section>
    </div>

    {done && <section className="panel demo-next" aria-labelledby="demo-next-title">
      <h2 id="demo-next-title">{tr('Dit kan ook met jullie eigen vrienden', 'This works with your own friends too', 'Esto también se puede con tus propios amigos')}</h2>
      <p className="lead">{tr('Wil je dit met je eigen vrienden spelen? Vraag toegang aan voor je eerste avond. We laten na bevestiging van je e-mailadres weten wanneer je account klaar is.',
        'Want to play this with your own friends? Request access for your first night. Once you confirm your email address, we will let you know when your account is ready.',
        '¿Quieres jugar esto con tus propios amigos? Solicita acceso para tu primera velada. Cuando confirmes tu correo, te avisaremos de cuándo estará lista tu cuenta.')}</p>
      <div className="actions demo-actions">
        <a className="button primary" href="/#organiseer">{tr('Organiseer een avond', 'Host a night', 'Organiza una velada')}</a>
        <a className="button" href={joinPath}>{tr('Ik heb een kamercode', 'I have a room code', 'Tengo un código de sala')}</a>
        <button type="button" className="button button-quiet" onClick={restart}>{tr('Nog een keer proberen', 'Try again', 'Probar otra vez')}</button>
      </div>
      <a className="text-link" href="/">{tr('Terug naar home', 'Back to home', 'Volver al inicio')}</a>
    </section>}
  </div>;
}
