import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Mark } from './Mark';
import { Mate, playerFills } from './Mates';
import { tr } from './language';
import { BrandImage } from './BrandArt';
import { gameArt } from './MiniGameArt';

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

/** Promo ids that differ from the game ids the art is keyed on. */
const gameArtIds: Record<string, string> = { zen: 'clock', colour: 'color', duck: 'odd', whack: 'mole', suitcases: 'luggage' };

export function MiniGameArt({ id }: { id: string }) {
  return <BrandImage id={gameArt[gameArtIds[id] ?? id]} decorative sizes="6.5rem" className="promo-art" />;
}
