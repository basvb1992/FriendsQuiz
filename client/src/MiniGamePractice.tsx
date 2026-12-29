import { useEffect, useState } from 'react';
import type { MiniGameDifficulty } from './api';
import { tr } from './language';
import { findMiniGame, miniGameCatalog, miniGameLevels } from './miniGameCatalog';
import { LevelPicker, MiniGameSandbox, gameName } from './PracticeSandbox';
import { ThemeSelector } from './ThemeSelector';

const asLevel = (value: string | null): MiniGameDifficulty | null =>
  miniGameLevels.find(level => level === value) ?? null;

// Public, stateless sandbox behind the lab's QR codes: client-only, no API calls, nothing stored.
export function MiniGamePractice() {
  const params = new URLSearchParams(location.search);
  const definition = findMiniGame(params.get('minigame') ?? '');
  const [level, setLevel] = useState<MiniGameDifficulty>(() => asLevel(params.get('level')) ?? definition?.difficulty ?? 'medium');
  const [timed, setTimed] = useState(true);

  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.append(robots);
    const title = document.title;
    return () => { robots.remove(); document.title = title; };
  }, []);
  useEffect(() => {
    document.title = `${definition ? gameName(definition) : tr('Minigame niet gevonden', 'Mini-game not found', 'Minijuego no encontrado')} · Roundmates`;
    if (definition) history.replaceState(null, '', `/?minigame=${definition.id}&level=${level}`);
  }, [definition, level]);

  return <div className="practice-page">
    <div className="practice-bar">
      <a className="text-link" href="/">{tr('Naar Roundmates', 'Go to Roundmates', 'Ir a Roundmates')}</a>
      <ThemeSelector />
    </div>
    {definition ? <>
      <div className="panel practice-controls">
        <LevelPicker definition={definition} level={level} onChange={setLevel} name="practice-level" describe={false} />
        <label className="check"><input type="checkbox" checked={timed} onChange={event => setTimed(event.target.checked)} />
          {tr(`Met tijdslimiet (${definition.seconds} seconden)`, `With a time limit (${definition.seconds} seconds)`, `Con límite de tiempo (${definition.seconds} segundos)`)}</label>
      </div>
      <MiniGameSandbox key={`${definition.id}-${level}-${timed}`} definition={definition} level={level} timed={timed} />
    </> : <section className="panel practice-missing">
      <h1>{tr('Deze minigame bestaat niet', 'This mini-game does not exist', 'Este minijuego no existe')}</h1>
      <p className="lead">{tr('Controleer de QR-code of de link, of kies hieronder een minigame om te proberen.',
        'Check the QR code or the link, or choose a mini-game below to try.', 'Revisa el código QR o el enlace, o elige abajo un minijuego para probar.')}</p>
    </section>}
    <nav className="panel practice-others" aria-label={tr('Alle minigames', 'All mini-games', 'Todos los minijuegos')}>
      <h2>{tr('Andere minigames', 'Other mini-games', 'Otros minijuegos')}</h2>
      <ul>{miniGameCatalog.filter(game => game.id !== definition?.id).map(game => <li key={game.id}>
        <a className="button button-quiet" href={`/?minigame=${game.id}&level=${definition ? level : game.difficulty}`}>{gameName(game)}</a>
      </li>)}</ul>
    </nav>
  </div>;
}
