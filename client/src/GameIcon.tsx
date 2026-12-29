import type { ReactNode } from 'react';

// Flat sticker pieces (STYLEGUIDE §6): plum outline, flat palette fills. Drawn inline so they are identical on every phone
// and already there the moment a memory game shows them.
const gold = '#FFC94D', crimson = '#B11F4B', coral = '#FF7A98', mint = '#7BDCB5', sky = '#8FC8FF', lilac = '#C4A9FF',
  orange = '#FF9A6B', lime = '#C9E265', cream = '#FBF3E4', ink = '#2A1230';

const dot = (cx: number, cy: number, r: number, fill: string = ink) => <circle cx={cx} cy={cy} r={r} fill={fill} stroke="none" />;

const icons = {
  banana: <><path d="M9 11c-4 12 1 25 14 29 8 2 15 0 19-5 2-3 0-5-3-4-11 3-22-4-22-17l1-4Z" fill={gold} />
    <path d="M9 11 10 5l5 1 2 8" fill={lime} /><path d="M14 17c1 10 9 18 20 18" fill="none" /></>,
  sock: <><path d="M16 5h15v19l9 8c4 4 2 11-4 11-4 0-7-1-10-4l-9-9c-1-1-1-3-1-5Z" fill={sky} />
    <path d="M16 11h15v5H16Z" fill={crimson} /><path d="M31 34c2-4 5-5 9-2" fill="none" /></>,
  pizza: <><path d="M5 12c12-7 26-7 38 0L24 45Z" fill={gold} /><path d="M5 12c12-7 26-7 38 0l-3 6c-10-6-22-6-32 0Z" fill={orange} />
    <circle cx="18" cy="23" r="4" fill={crimson} /><circle cx="29" cy="22" r="3.5" fill={crimson} /><circle cx="24" cy="33" r="3.5" fill={crimson} /></>,
  duck: <><path d="M10 29c0-5 5-7 11-7h9c5 0 9-2 13-6 2 14-4 26-18 26-9 0-15-5-15-13Z" fill={gold} />
    <circle cx="18" cy="16" r="10" fill={gold} /><path d="M9 15 2 19c2 3 6 4 10 3" fill={orange} />
    <path d="M22 31c3 4 9 4 13 0" fill="none" />{dot(16, 13, 2.2)}</>,
  crown: <><path d="M8 36 5 13l11 10 8-15 8 15 11-10-3 23Z" fill={gold} /><path d="M8 36h32v7H8Z" fill={crimson} />
    <circle cx="5" cy="13" r="3" fill={coral} /><circle cx="24" cy="8" r="3" fill={coral} /><circle cx="43" cy="13" r="3" fill={coral} />{dot(24, 29, 3, sky)}</>,
  rocket: <><path d="M16 25 8 33v9l9-5M32 25l8 8v9l-9-5" fill={crimson} /><path d="M19 37c0 5 5 9 5 9s5-4 5-9Z" fill={gold} />
    <path d="M24 3c8 6 12 16 9 34H15C12 19 16 9 24 3Z" fill={coral} /><circle cx="24" cy="18" r="5" fill={sky} /></>,
  frog: <><circle cx="13" cy="15" r="8" fill={mint} /><circle cx="35" cy="15" r="8" fill={mint} />
    <ellipse cx="24" cy="29" rx="20" ry="14" fill={mint} />{dot(13, 14, 3)}{dot(35, 14, 3)}
    <path d="M14 30c5 6 15 6 20 0" fill="none" />{dot(10, 30, 2.6, coral)}{dot(38, 30, 2.6, coral)}</>,
  bread: <><path d="M8 20c-5-4-2-13 7-14 6-2 12-2 18 0 9 1 12 10 7 14v21a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2Z" fill={orange} />
    <path d="M13 21c-4-4-1-9 4-9h14c5 0 8 5 4 9v17H13Z" fill={cream} />{dot(20, 24, 1.6, orange)}{dot(28, 31, 1.6, orange)}</>,
  cheese: <><path d="M4 26 30 9c8 2 14 9 14 17Z" fill={orange} /><path d="M4 26h40v15H4Z" fill={gold} />
    <circle cx="14" cy="33" r="3.5" fill={orange} /><circle cx="30" cy="35" r="2.5" fill={orange} /><circle cx="37" cy="31" r="2" fill={orange} /></>,
  pickle: <><g transform="rotate(42 24 24)"><rect x="16" y="3" width="16" height="42" rx="8" fill={lime} />
    {dot(21, 13, 1.8, mint)}{dot(27, 20, 1.8, mint)}{dot(21, 27, 1.8, mint)}{dot(27, 35, 1.8, mint)}</g></>,
  party: <><path d="M5 43 15 18l15 15Z" fill={crimson} /><path d="m10 31 7 7M13 24l11 11" fill="none" stroke={gold} />
    <path d="M22 17c0-6 5-5 5-10M31 24c6 0 5-5 11-5" fill="none" />
    <circle cx="36" cy="9" r="3" fill={gold} /><circle cx="14" cy="8" r="2.5" fill={sky} /><circle cx="40" cy="33" r="2.5" fill={mint} />
    <rect x="31" y="14" width="5" height="5" rx="1" fill={lilac} transform="rotate(20 33 16)" /></>,
  tap: <><circle cx="24" cy="24" r="20" fill={gold} /><circle cx="24" cy="24" r="12" fill={coral} />{dot(24, 24, 5, crimson)}</>,
  think: <><path d="M13 32c-8 0-10-11-2-13 0-9 12-13 18-7 9-4 17 5 12 12 3 7-5 12-11 9-5 5-14 4-17-1Z" fill={lilac} />
    {dot(17, 22, 2.6)}{dot(25, 22, 2.6)}{dot(33, 22, 2.6)}<circle cx="11" cy="40" r="3.5" fill={lilac} /></>,
  suitcase: <><path d="M17 14V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6" fill="none" /><rect x="6" y="14" width="36" height="28" rx="5" fill={crimson} />
    <path d="M15 14v28M33 14v28" fill="none" stroke={gold} /></>,
} satisfies Record<string, ReactNode>;

export type GameIconName = keyof typeof icons;

export function GameIcon({ name }: { name: GameIconName }) {
  return <svg className="game-icon" data-icon={name} viewBox="0 0 48 48" stroke={ink} strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{icons[name]}</svg>;
}
