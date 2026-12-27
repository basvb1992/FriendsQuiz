import type { CSSProperties, ReactNode } from 'react';
import { tr } from './language';

/** The eight player colours, handed out by join order. Ink on any of them is at least 6.9:1. */
export const playerFills = [
  '#FF7A98', '#FFC94D', '#7BDCB5', '#8FC8FF', '#C4A9FF', '#FF9A6B', '#C9E265', '#F7A8D8',
] as const;

export const mateNames = [
  tr('Bolle', 'Bolle', 'Redondito'), tr('Knipoog', 'Knipoog', 'Guiño'), tr('Slaapkop', 'Slaapkop', 'Dormilón'),
  tr('Brildrager', 'Brildrager', 'Gafas'), tr('Snor', 'Snor', 'Bigote'), tr('Stekel', 'Stekel', 'Púas'),
  tr('Pet', 'Pet', 'Gorra'), tr('Hapje', 'Hapje', 'Bocadito'), tr('Verbaasd', 'Verbaasd', 'Asombro'),
  tr('Koel', 'Koel', 'Sereno'), tr('Giechel', 'Giechel', 'Risitas'), tr('Diva', 'Diva', 'Diva'),
] as const;

const ink = 'var(--mate-ink, #2A1230)';

// Legacy avatar ids (language.ts) keep a character that fits their old glyph.
const legacyMates: Record<string, string> = {
  star: 'mate-02', spark: 'mate-11', bolt: 'mate-06', heart: 'mate-08', moon: 'mate-03', sun: 'mate-10', crown: 'mate-12',
};

/** Maps a legacy avatar id, a 'mate-NN' id or any unknown id to one of the twelve symbols. */
export function mateIdFor(avatarId: string): string {
  if (/^mate-(0[1-9]|1[0-2])$/.test(avatarId)) return avatarId;
  if (Object.hasOwn(legacyMates, avatarId)) return legacyMates[avatarId];
  let hash = 2166136261;
  for (let i = 0; i < avatarId.length; i++) hash = Math.imul(hash ^ avatarId.charCodeAt(i), 16777619);
  return `mate-${String(((hash >>> 0) % 12) + 1).padStart(2, '0')}`;
}

export function mateNameFor(avatarId: string): string {
  return mateNames[Number(mateIdFor(avatarId).slice(5)) - 1];
}

function Dots({ d, w = 5.5 }: { d: string; w?: number }) {
  return <path d={d} strokeWidth={w} />;
}

function Solid({ d }: { d: string }) {
  return <path d={d} fill={ink} />;
}

// Each face is a circle plus at most four feature elements inside one tilted group
// (one eye set, one mouth, one extra), offset by hand so no two eyes sit level.
const mates: { tilt: number; features: ReactNode }[] = [
  { // Bolle
    tilt: -3,
    features: (<>
      <Dots d="M22.5 27h.01M41 26h.01" />
      <path d="M21 36Q32 50 43 37" />
    </>),
  },
  { // Knipoog
    tilt: 5,
    features: (<>
      <Dots d="M22 29h.01" />
      <path d="M36 29q5.5-5.5 11-.5" />
      <path d="M22 38.5q12 10.5 23-3" />
      <Solid d="M12 25C12 12 21 5 33 5c10 0 18 6 19 18C46 15 39 16 34 21C29 14 20 15 12 25Z" />
    </>),
  },
  { // Slaapkop
    tilt: 4,
    features: (<>
      <path d="M16.5 30q5 5 10 0M37 29q5 5 10 0" />
      <circle cx="32.5" cy="42" r="3.6" />
      <path d="M37 12h7l-7 8h7" />
    </>),
  },
  { // Brildrager
    tilt: -4,
    features: (<>
      <Dots d="M22 30h.01M42 29h.01" w={5} />
      <path d="M14 30a8 8 0 1 0 16 0a8 8 0 1 0-16 0M34 29a8 8 0 1 0 16 0a8 8 0 1 0-16 0M30 29q2-2 4 0" />
      <path d="M25 43q7 5 14 .5" />
    </>),
  },
  { // Snor
    tilt: -5,
    features: (<>
      <Dots d="M22 24h.01M42 25h.01" />
      <Solid d="M32 35C28 30 20 31 18 36C17 41 21 43 25 41C29 39.5 31 39 32 39C33 39 35.5 39.5 39 41C43 43 47.5 41 46.5 36C44.5 31 36 30 32 35Z" />
      <path d="M27 48q5 3.5 10 0" />
    </>),
  },
  { // Stekel
    tilt: 3,
    features: (<>
      <Dots d="M23 32h.01M41 31h.01" w={5} />
      <path d="M15 26l9.5 4.5M49 25l-9.5 4.5" />
      <path d="M20 46l4-4 4 4 4-4 4 4 4-4 4 4" />
      <Solid d="M9 25L10 13L17 17L20 4L27 13L33 2L38 13L45 4L47 17L54 13L55 25Q47 17 41 24Q34 15 28 24Q19 16 9 25Z" />
    </>),
  },
  { // Pet
    tilt: 6,
    features: (<>
      <Dots d="M24 37h.01M42 36h.01" w={5} />
      <path d="M26 47q7 5 14 0" />
      <Solid d="M10 25Q10 8 32 7Q54 8 54 25Z" />
      <path d="M31 30.5h26" strokeWidth={5} />
    </>),
  },
  { // Hapje
    tilt: -6,
    features: (<>
      <path d="M16 30q5-6 10 0M37 29q5-6 10 0" />
      <path d="M20 38q12 10 24 0M29 46v3a3.5 3.5 0 0 0 7 0v-3" />
      <path d="M9.5 38.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M47.5 37.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0" strokeWidth={2} />
    </>),
  },
  { // Verbaasd
    tilt: 2,
    features: (<>
      <path d="M16.5 30a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M36.5 29a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M22.5 31.5m-1.1 0a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0M43 30.5m-1.1 0a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0-2.2 0" />
      <circle cx="32.5" cy="45" r="4.5" />
      <path d="M15 19q6-4.5 12-1M37 17.5q6-3.5 12 1" />
    </>),
  },
  { // Koel
    tilt: -2,
    features: (<>
      <Solid d="M13.5 28a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M33.5 27a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M30 27q2-2.5 4 0" />
      <path d="M25 44h13q3 0 5-2.5" />
      <Dots d="M24 51h.01M30 53h.01M36 52.5h.01M42 50.5h.01" w={3.5} />
    </>),
  },
  { // Giechel
    tilt: 5,
    features: (<>
      <path d="M15 22l9 4.5l-9 4.5M49 21l-9 4.5l9 4.5" />
      <Solid d="M19 37h26q-1 14-13 14t-13-14Z" />
      <circle cx="34" cy="7" r="5.5" fill={ink} />
    </>),
  },
  { // Diva
    tilt: -4,
    features: (<>
      <Dots d="M23 32h.01M41 31h.01" w={6} />
      <path d="M19.5 30l-5.5-4.5M44.5 29l5.5-4.5" />
      <Solid d="M25 44q6-4 7 0q1-4 7 0q-1 7-7 7t-7-7Z" />
      <Solid d="M15 20l2-12l8 6l7-9l7 9l8-6l2 12Z" />
    </>),
  },
];

/** Render once per document; every <Mate> points into this sprite through <use>. */
export function MateSprite() {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: 'absolute' }}>
      <defs>
        {mates.map((mate, index) => (
          <symbol key={index} id={`mate-${String(index + 1).padStart(2, '0')}`} viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="28" fill="var(--mate-fill, #FFC94D)" stroke={ink} strokeWidth="2.5" />
            <g
              transform={`rotate(${mate.tilt} 32 32)`}
              fill="none"
              stroke={ink}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {mate.features}
            </g>
          </symbol>
        ))}
      </defs>
    </svg>
  );
}

type MateProps = {
  /** 'mate-01'..'mate-12', a legacy avatar id from language.ts, or any other string. */
  id: string;
  /** Player colour for the face. Without it the face inherits --mate-fill (gold when unset). */
  fill?: string;
  size?: string | number;
  /** Accessible name; leave empty when the player's name is shown next to the avatar. */
  label?: string;
  className?: string;
  style?: CSSProperties;
};

export function Mate({ id, fill, size = '1em', label, className, style }: MateProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className ? `mate ${className}` : 'mate'}
      style={fill ? ({ '--mate-fill': fill, ...style } as CSSProperties) : style}
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <use href={`#${mateIdFor(id)}`} />
    </svg>
  );
}
