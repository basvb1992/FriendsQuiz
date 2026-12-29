import { useState, type ReactNode } from 'react';
import { brandArt, type BrandArtId } from './brandArt.generated';

const artwork: Record<string, ReactNode> = {
  banana: <><path d="M24 24c3 23 22 38 51 24-9 23-38 30-54 13-9-9-9-23 3-37Z" /><path d="m23 24 5-6M75 48l6-3" /></>,
  clock: <><circle cx="50" cy="50" r="31" /><path d="M50 30v20l13 9M50 14v5M86 50h-5M50 86v-5M14 50h5" /></>,
  parade: <><circle cx="26" cy="56" r="10" /><rect x="40" y="35" width="20" height="20" rx="4" /><path d="m73 30 3 8 8 1-6 6 2 8-7-4-7 4 2-8-6-6 8-1ZM19 78h62" /></>,
  color: <><circle cx="38" cy="41" r="18" /><circle cx="62" cy="41" r="18" /><circle cx="50" cy="61" r="18" /></>,
  odd: <>{[23, 50, 77].flatMap(x => [23, 50, 77].map(y =>
    <circle key={`${x}-${y}`} cx={x} cy={y} r={x === 77 && y === 50 ? 9 : 6} fill={x === 77 && y === 50 ? 'currentColor' : 'none'} />))}</>,
  mole: <><ellipse cx="50" cy="73" rx="32" ry="9" /><path d="M28 70c2-20 8-32 22-32 13 0 21 11 22 32M39 42c-3-11 0-17 6-16l5 8 5-8c6-1 9 5 6 16M45 52h.1M55 52h.1M45 62c3 3 7 3 10 0" /></>,
  socks: <><path d="M27 21h20v24l7 7c7 7 4 18-4 22l-5 2c-6 2-12 0-15-5L20 60c-3-3-3-8-1-11l8-8ZM53 23h18v20l8 9c6 7 3 17-5 20l-5 2" /><path d="M27 31h20M54 33h17" /></>,
  maze: <><rect x="19" y="19" width="62" height="62" rx="4" /><path d="M39 19v21H19m40-21v21h22M19 60h20v21m20 0V60h22M39 40h20v20H39" /><circle cx="29" cy="29" r="3" fill="currentColor" /><circle cx="70" cy="70" r="4" fill="currentColor" /></>,
  luggage: <><rect x="23" y="31" width="54" height="49" rx="8" /><path d="M39 31v-9h22v9M34 40v31m32-31v31M33 80v5m34-5v5" /></>,
  sandwich: <><path d="M21 39c0-15 13-23 29-23s29 8 29 23ZM20 47h60M23 56c7-8 12 8 19 0s12 8 19 0 12 8 16 0M22 66h56v6a9 9 0 0 1-9 9H31a9 9 0 0 1-9-9Z" /><path d="M37 29h.1M51 25h.1M64 30h.1" /></>,
  price: <><path d="M19 23h39l24 27-32 32-31-31Z" /><circle cx="33" cy="37" r="4" /><path d="M59 43c-12-5-22 14-10 19M42 48h18M40 55h16" /></>,
  blitz: <><path d="M18 70h64M50 70V45M27 70V55M73 70V35" /><circle cx="27" cy="50" r="5" /><circle cx="50" cy="40" r="5" /><circle cx="73" cy="30" r="5" /><path d="m40 18-7 15h12l-5 12 17-21H45l6-6" /></>,
};

export const gameArt: Record<string, BrandArtId> = {
  banana: 'game-banana', clock: 'game-clock', parade: 'game-parade', color: 'game-color', odd: 'game-odd', mole: 'game-mole',
  socks: 'game-socks', maze: 'game-maze', luggage: 'game-luggage', sandwich: 'game-sandwich', price: 'game-price', blitz: 'game-blitz',
};

export function MiniGameArt({ id, className }: { id: string; className: string }) {
  const [failedId, setFailedId] = useState<string | null>(null);
  if (Object.hasOwn(gameArt, id) && failedId !== id) {
    const art = brandArt[gameArt[id]];
    // The TV stage draws the picture large; everywhere else it is a thumbnail.
    const large = className === 'mini-stage-art';
    return <img className={className} src={large ? art.src : art.srcSm}
      width={large ? art.width : art.widthSm} height={large ? art.height : art.heightSm}
      alt="" aria-hidden="true" decoding="async" onError={() => setFailedId(id)} />;
  }
  return <svg className={className} viewBox="0 0 100 100" fill="none" stroke="currentColor"
    strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {artwork[id]}
  </svg>;
}
