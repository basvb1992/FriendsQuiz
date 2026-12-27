import { useEffect, useRef, useState } from 'react';
import type { Phase } from './api';
import { tr } from './language';
import './duck-easter-egg.css';

export type DuckEasterEggProps = {
  roomCode: string;
  phase: Phase;
};

const quietPhases: readonly Phase[] = ['Lobby', 'Leaderboard', 'GameFinished', 'Highlights'];
const storageKey = (roomCode: string) => `friendsquiz:duck:${roomCode}`;

function hasBadge(roomCode: string) {
  try { return sessionStorage.getItem(storageKey(roomCode)) === '1'; }
  catch { return false; }
}

function Duck({ roomCode, phase }: DuckEasterEggProps) {
  const [open, setOpen] = useState(false);
  const [visits, setVisits] = useState(0);
  const [badge, setBadge] = useState(() => hasBadge(roomCode));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const quiet = quietPhases.includes(phase);

  useEffect(() => {
    if (!quiet) setOpen(false);
  }, [quiet]);

  if (!quiet) return null;

  const messages = [
    tr('Kwak. Ik houd alleen de gezelligheid in de gaten.', 'Quack. Just keeping an eye on the good times.', 'Cuac. Solo vigilo que lo paséis bien.'),
    tr('Mijn favoriete antwoord? Brood.', 'My favourite answer? Bread.', '¿Mi respuesta favorita? Pan.'),
    tr('Geen punten, wel veren.', 'No points, just feathers.', 'Sin puntos, pero con plumas.'),
  ];

  function surprise() {
    const next = visits + 1;
    setVisits(next);
    if (next >= 3 && !badge) {
      setBadge(true);
      try { sessionStorage.setItem(storageKey(roomCode), '1'); } catch { /* The badge still works until unmount. */ }
    }
  }

  return <aside className="duck-egg" aria-label={tr('Verborgen eend', 'Hidden duck', 'Pato escondido')}>
    <button ref={triggerRef} className="duck-egg__trigger" type="button" aria-expanded={open}
      aria-label={open ? tr('Sluit de eend', 'Close the duck', 'Cerrar el pato') : tr('Ontdek de eend', 'Discover the duck', 'Descubrir el pato')}
      onClick={() => setOpen(value => !value)}>
      <svg className="duck-egg__art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <path d="M12 37c-3-5-3-10 1-13 1 4 4 6 8 6 0-10 7-17 17-17 9 0 15 6 15 14 0 2 0 3-1 5 5 3 6 7 3 10-5 5-12 8-23 8-10 0-17-4-20-13Z" fill="#ffd45c" stroke="#573a11" strokeWidth="2.5" strokeLinejoin="round"/>
        <path d="M34 34c-2 7-9 10-15 6" fill="none" stroke="#ad7318" strokeWidth="2.5" strokeLinecap="round"/>
        <circle cx="43" cy="24" r="2" fill="#302417"/>
        <path d="M51 29h7c2 0 3 2 1 3l-8 3Z" fill="#db681d" stroke="#78360f" strokeWidth="1.5" strokeLinejoin="round"/>
        <path d="M18 53h29" stroke="#573a11" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    </button>
    {open && <div className="duck-egg__card">
      <div className="duck-egg__heading">
        <strong>{tr('Psst, een eend', 'Psst, a duck', 'Psst, un pato')}</strong>
        <button type="button" className="duck-egg__close" onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
          aria-label={tr('Sluit de eend', 'Close the duck', 'Cerrar el pato')}>×</button>
      </div>
      <p className="duck-egg__message" role="status">{messages[visits % messages.length]}</p>
      <button type="button" className="duck-egg__action" onClick={surprise}>
        {tr('Nog een kwak', 'Another quack', 'Otro cuac')}
      </button>
      {badge && <p className="duck-egg__badge">✦ {tr('Eendenspotter', 'Duck spotter', 'Explorador de patos')}</p>}
      <p className="duck-egg__note">{tr('Alleen voor de lol · geen punten', 'Just for fun · no points', 'Solo por diversión · sin puntos')}</p>
    </div>}
  </aside>;
}

export function DuckEasterEgg(props: DuckEasterEggProps) {
  return <Duck key={props.roomCode} {...props} />;
}
