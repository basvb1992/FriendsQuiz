import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Mark } from './Mark';
import { Mate, playerFills } from './Mates';
import { tr } from './language';

/** Fictional players for every demo screen on the promo page. */
const names = ['Noor', 'Sam', 'Jip', 'Lotte', 'Daan', 'Fleur', 'Bram', 'Mila', 'Tess', 'Luuk', 'Eva'];
export const cast = names.map((name, index) => ({
  name,
  id: `mate-${String(index + 1).padStart(2, '0')}`,
  fill: playerFills[index % playerFills.length],
}));

const var_ = (values: Record<string, string | number>) => values as CSSProperties;

function Crown() {
  return (
    <svg className="promo-crown" viewBox="14 4 36 17" aria-hidden="true" focusable="false">
      <path d="M15 20l2-12l8 6l7-9l7 9l8-6l2 12Z" fill="currentColor" />
    </svg>
  );
}

const question = () => tr('Wie boekt als eerste een wereldreis?', 'Who would book a round-the-world trip first?', "¿Quién reservaría primero un viaje alrededor del mundo?");
const letters = ['A', 'B', 'C', 'D'];

export function Face({ index, size }: { index: number; size?: string }) {
  const player = cast[index];
  return <Mate id={player.id} fill={player.fill} size={size} />;
}

/** Deterministic QR-lookalike. It is a drawing, not a working code. */
export function QrArt({ className }: { className?: string }) {
  const size = 21;
  let seed = 7;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const inFinder = (x: number, y: number) => (x < 8 && y < 8) || (x > size - 9 && y < 8) || (x < 8 && y > size - 9);
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (inFinder(x, y) || next() < 0.5) continue;
      path += `M${x} ${y}h1v1h-1z`;
    }
  }
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
      <rect x="0.5" y="0.5" width="6" height="6" fill="none" stroke="#2A1230" strokeWidth="1" />
      <rect x="2" y="2" width="3" height="3" fill="#2A1230" />
    </g>
  );
  return (
    <svg className={className} viewBox={`-1 -1 ${size + 2} ${size + 2}`} aria-hidden="true" focusable="false" shapeRendering="crispEdges">
      <rect x="-1" y="-1" width={size + 2} height={size + 2} fill="#FFFDF8" />
      <path d={path} fill="#2A1230" />
      {finder(0, 0)}{finder(size - 7, 0)}{finder(0, size - 7)}
    </svg>
  );
}

export type PhoneProps = { children: ReactNode; className?: string };

/** A phone frame. The screen follows the page theme, like the real phone view. */
export function Phone({ children, className }: PhoneProps) {
  return (
    <div className={className ? `promo-phone ${className}` : 'promo-phone'} aria-hidden="true">
      <div className="promo-phone-screen">{children}</div>
    </div>
  );
}

function PhoneAnswers({ chosen }: { chosen?: number }) {
  const rows = cast.slice(0, 4);
  return (
    <ul className="promo-phone-answers">
      {rows.map((player, index) => (
        <li key={player.id} className={chosen === index ? 'is-mine' : undefined}>
          <span className="promo-letter">{chosen === index ? '✓' : letters[index]}</span>
          <span className="promo-phone-name">{player.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** The hero: a live-rendered TV with a question open, a phone next to it. */
export function StageMock() {
  const answers = cast.slice(0, 4);
  return (
    <figure className="promo-stage">
      <div
        className="promo-stage-art"
        role="img"
        aria-label={tr(
          'Voorbeeld met demo-gegevens: op de tv staat een vraag met vier antwoorden en elf gezichten, op de telefoon kiest een speler een antwoord.',
          'Example with demo data: the TV shows a question with four answers and eleven faces, a phone shows a player choosing an answer.', "Ejemplo con datos ficticios: la tele muestra una pregunta con cuatro respuestas y once avatares; en el móvil, un participante elige una respuesta.")}
      >
        <div className="promo-tv" aria-hidden="true">
          <div className="promo-tv-screen">
            <div className="promo-tv-top">
              <Mark title="" className="promo-tv-mark" />
              <span>{tr('Vraag 3 van 12', 'Question 3 of 12', "Pregunta 3 de 12")}</span>
              <span className="promo-tv-time">0:14</span>
            </div>
            <div className="promo-tv-timer"><i /></div>
            <p className="promo-tv-question">{question()}</p>
            <ul className="promo-tv-answers">
              {answers.map((player, index) => (
                <li key={player.id} style={var_({ '--i': index })}>
                  <span className="promo-letter">{letters[index]}</span>
                  <Face index={index} size="1.6em" />
                  <span>{player.name}</span>
                </li>
              ))}
            </ul>
            <div className="promo-tv-dock">
              <ul>
                {cast.map((player, index) => (
                  <li key={player.id} className={index < 8 ? undefined : 'is-waiting'} style={var_({ '--i': index })}>
                    <Face index={index} />
                  </li>
                ))}
              </ul>
              <span>{tr('8 van 11 hebben gestemd', '8 of 11 have voted', "Han votado 8 de 11")}</span>
            </div>
          </div>
        </div>
        <Phone className="promo-stage-phone">
          <div className="promo-phone-top"><Mark title="" className="promo-phone-mark" /><span>0:14</span></div>
          <p className="promo-phone-q">{question()}</p>
          <PhoneAnswers chosen={0} />
          <p className="promo-phone-note">{tr('Jouw keuze: Noor', 'Your pick: Noor', "Tu elección: Noor")}</p>
        </Phone>
      </div>
      <figcaption>{tr('Demo-gegevens. De tv toont de vraag, iedereen kiest op de eigen telefoon.', 'Demo data. The TV shows the question, everyone picks on their own phone.', "Datos ficticios. La tele muestra la pregunta y cada persona elige en su móvil.")}</figcaption>
    </figure>
  );
}

export function LobbyScreen() {
  return (
    <div className="promo-tv promo-tv-mini" aria-hidden="true">
      <div className="promo-tv-screen promo-lobby">
        <div className="promo-lobby-code">
          <QrArt className="promo-qr" />
          <span className="promo-code">QX7K4M</span>
        </div>
        <div className="promo-lobby-seats">
          <p>{tr('Wie zit er al aan tafel?', 'Who is already at the table?', "¿Quién se ha unido ya?")}</p>
          <ul>{cast.slice(0, 6).map((player, index) => <li key={player.id} style={var_({ '--i': index })}><Face index={index} /></li>)}</ul>
        </div>
      </div>
    </div>
  );
}

export function JoinScreen() {
  return (
    <Phone className="promo-phone-mini">
      <p className="promo-phone-title">{tr('Schuif aan.', 'Take a seat.', "Únete.")}</p>
      <div className="promo-phone-field"><small>{tr('Je naam', 'Your name', "Tu nombre")}</small><span>Noor</span></div>
      <ul className="promo-phone-faces">
        {cast.slice(0, 6).map((player, index) => (
          <li key={player.id} className={index === 0 ? 'is-mine' : undefined}><Face index={index} /></li>
        ))}
      </ul>
      <span className="promo-phone-button">{tr('Meedoen', 'Join', "Entrar")}</span>
    </Phone>
  );
}

export function VoteScreen() {
  return (
    <Phone className="promo-phone-mini">
      <div className="promo-phone-top"><Mark title="" className="promo-phone-mark" /><span>0:14</span></div>
      <p className="promo-phone-q">{question()}</p>
      <PhoneAnswers chosen={1} />
      <p className="promo-phone-note">{tr('Jouw keuze: Sam', 'Your pick: Sam', "Tu elección: Sam")}</p>
    </Phone>
  );
}

const loopColumns = [
  { label: tr('Pizza', 'Pizza', "Pizza"), faces: [0, 1, 3, 4] },
  { label: tr('Friet', 'Fries', "Patatas fritas"), faces: [5, 6] },
  { label: tr('Sushi', 'Sushi', "Sushi"), faces: [2], lone: true },
  { label: tr('Tapas', 'Tapas', "Tapas"), faces: [] as number[] },
];

/**
 * The Buitenbeentje idea as a looping illustration. It shows an idea, not a recording of the app.
 * Without motion the end state is shown; with motion there is a visible pause control.
 */
export function LoneFaceLoop() {
  const [paused, setPaused] = useState(false);
  let order = 0;
  return (
    <figure className="promo-loop" data-paused={paused || undefined}>
      <div className="promo-loop-stage promo-tv-screen" aria-hidden="true">
        <p className="promo-loop-question">{tr('Wat bestellen we vanavond?', 'What do we order tonight?', "¿Qué pedimos esta noche?")}</p>
        <ul className="promo-loop-columns">
          {loopColumns.map(column => (
            <li key={column.label} className={column.lone ? 'is-lone' : undefined}>
              <div className="promo-loop-faces">
                {column.faces.map(index => (
                  <span key={index} className="promo-loop-face" style={var_({ '--i': order++ })}><Face index={index} /></span>
                ))}
              </div>
              <span className="promo-loop-pill">{column.label}<b>{column.faces.length}</b></span>
            </li>
          ))}
        </ul>
        <p className="promo-loop-caption"><Crown />{tr('Eigenwijs! Jip koos als enige Sushi.', 'Maverick! Jip was the only one to pick Sushi.', "¡Una elección diferente! Jip fue la única persona que eligió sushi.")}</p>
      </div>
      <figcaption>
        {tr('Illustratie van het idee, geen opname van de app. Zeven gezichten kiezen, één staat helemaal alleen.',
          'An illustration of the idea, not a recording of the app. Seven faces choose; one stands all alone.', "Ilustración de la idea, no una grabación de la app. Siete avatares eligen; uno queda solo.")}
        <button type="button" className="promo-loop-pause" aria-pressed={paused} onClick={() => setPaused(value => !value)}>
          {paused ? tr('Speel de animatie af', 'Play the animation', "Reproducir la animación") : tr('Pauzeer de animatie', 'Pause the animation', "Pausar la animación")}
        </button>
      </figcaption>
    </figure>
  );
}

const ink = '#2A1230';
const cream = '#FFFDF8';
const lamp = '#FFC94D';
const coral = '#FF7A98';
const line = { stroke: ink, strokeWidth: 3, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

/** One flat drawing per mini-game. Tile colours are player colours, so ink on them always reads. */
export function MiniGameArt({ id }: { id: string }) {
  let art: ReactNode;
  switch (id) {
    case 'banana':
      art = (<>
        <path d="M28 18C34 58 88 66 100 28C84 48 50 46 28 18Z" fill={lamp} {...line} />
        <path d="M28 18l-4-6" {...line} fill="none" />
        <path d="M92 20l6 4M98 36l8 0M92 48l6 6" {...line} fill="none" strokeWidth={2.5} />
      </>);
      break;
    case 'zen':
      art = (<>
        <circle cx="60" cy="36" r="24" fill={cream} {...line} />
        <text x="60" y="46" textAnchor="middle" fontSize="28" fontWeight="800" fill={ink} style={{ fontFamily: 'var(--font-display)' }}>7</text>
        <path d="M60 6v6M60 60v6M30 36h-6M96 36h-6" {...line} fill="none" strokeWidth={2.5} />
      </>);
      break;
    case 'parade':
      art = (<>
        <circle cx="26" cy="38" r="12" fill={coral} {...line} />
        <rect x="48" y="26" width="24" height="24" rx="3" fill={lamp} {...line} />
        <path d="M96 26l13 24H83z" fill="#C4A9FF" {...line} />
        <path d="M40 38h2M80 38h2" {...line} fill="none" />
      </>);
      break;
    case 'colour':
      art = (<>
        <rect x="14" y="16" width="92" height="40" rx="8" fill={cream} {...line} />
        <text x="60" y="46" textAnchor="middle" fontSize="26" fontWeight="800" fill="#3036B5" style={{ fontFamily: 'var(--font-display)' }}>{tr('ROOD', 'RED', 'ROJO')}</text>
      </>);
      break;
    case 'duck':
      art = (<>
        {[0, 1, 2].flatMap(row => [0, 1, 2].map(col => {
          const odd = row === 1 && col === 1;
          const x = 30 + col * 30;
          const y = 14 + row * 22;
          return odd
            ? <rect key={`${row}${col}`} x={x - 8} y={y - 8} width="16" height="16" rx="4" fill={coral} {...line} />
            : <circle key={`${row}${col}`} cx={x} cy={y} r="8" fill={cream} {...line} />;
        }))}
      </>);
      break;
    case 'whack':
      art = (<>
        {[24, 60, 96].map(x => <ellipse key={x} cx={x} cy="58" rx="14" ry="6" fill={ink} />)}
        <circle cx="60" cy="38" r="13" fill={lamp} {...line} />
        <path d="M71 38l12 4-12 4z" fill="#FF9A6B" {...line} />
        <circle cx="64" cy="33" r="2.2" fill={ink} />
      </>);
      break;
    case 'socks':
      art = (<>
        {[0, 1, 2].flatMap(col => [0, 1].map(row => {
          const x = 14 + col * 34;
          const y = 8 + row * 32;
          const open = (col === 0 && row === 0) || (col === 2 && row === 1);
          return (
            <g key={`${col}${row}`}>
              <rect x={x} y={y} width="28" height="26" rx="5" fill={open ? cream : '#C4A9FF'} {...line} strokeWidth={2.5} />
              {open && <path d={`M${x + 9} ${y + 5}h8v10h6a3.5 3.5 0 0 1 0 7h-14z`} fill={coral} stroke={ink} strokeWidth="2" strokeLinejoin="round" />}
            </g>
          );
        }))}
      </>);
      break;
    case 'maze':
      art = (<>
        <path d="M14 58H42V20H70V46H100" fill="none" {...line} strokeWidth={5} stroke={cream} />
        <path d="M14 58H42V20H70V46H100" fill="none" {...line} strokeWidth={1.5} strokeDasharray="1 6" />
        <circle cx="14" cy="58" r="6" fill={coral} {...line} strokeWidth={2.5} />
        <circle cx="104" cy="46" r="8" fill={lamp} {...line} strokeWidth={2.5} />
      </>);
      break;
    case 'suitcases':
      art = (<>
        {[0, 1, 2].map(index => {
          const w = 22 + index * 10;
          const h = 22 + index * 10;
          const x = 14 + [0, 28, 62][index];
          return (
            <g key={index}>
              <path d={`M${x + w / 2 - 6} ${64 - h}v-5h12v5`} fill="none" {...line} strokeWidth={2.5} />
              <rect x={x} y={64 - h} width={w} height={h} rx="4" fill={index === 1 ? lamp : cream} {...line} />
            </g>
          );
        })}
      </>);
      break;
    case 'price':
      art = (<>
        <path d="M22 16h46l30 24-34 24-42-30Z" fill={lamp} {...line} />
        <circle cx="34" cy="28" r="4" fill={cream} {...line} />
        <text x="66" y="47" textAnchor="middle" fontSize="27" fontWeight="800" fill={ink}>€</text>
      </>);
      break;
    case 'blitz':
      art = (<>
        <path d="M16 56h88M28 56V40M60 56V28M92 56V16" fill="none" {...line} />
        {[28, 60, 92].map((x, index) => <circle key={x} cx={x} cy={34 - index * 12} r="6" fill={index === 1 ? coral : lamp} {...line} />)}
      </>);
      break;
    default:
      art = (<>
        <path d="M22 28C22 8 98 8 98 28Z" fill={lamp} {...line} />
        <path d="M20 32q10 7 20 0t20 0t20 0t20 0" fill="none" stroke="#7BDCB5" strokeWidth="5" strokeLinecap="round" />
        <path d="M20 32q10 7 20 0t20 0t20 0t20 0" fill="none" {...line} strokeWidth={1.5} />
        <rect x="22" y="40" width="76" height="8" rx="3" fill={coral} {...line} strokeWidth={2.5} />
        <path d="M22 54h76v2c0 6-6 8-12 8H34c-6 0-12-2-12-8z" fill={lamp} {...line} />
      </>);
  }
  return <svg className="promo-art" viewBox="0 0 120 72" aria-hidden="true" focusable="false">{art}</svg>;
}
