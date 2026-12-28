import { type ReactNode } from 'react';
import { tr } from './language';

type Example = { visual: ReactNode; explanation: string };

function Pattern({ different = false }: { different?: boolean }) {
  return <svg viewBox="0 0 72 24" focusable="false">
    <circle cx="12" cy="12" r="5" /><circle cx="36" cy="12" r="5" />
    {different ? <rect x="55" y="7" width="10" height="10" /> : <circle cx="60" cy="12" r="5" />}
  </svg>;
}

export function MiniGameExample({ id }: { id: string }) {
  const examples: Record<string, Example> = {
    banana: {
      visual: <><span className="example-tile">…</span><span className="example-arrow">→</span><span className="example-tile">🍌</span><span className="example-arrow">→</span><span className="example-tile">👆</span></>,
      explanation: tr('Wacht op de banaan en tik dan zo snel mogelijk.', 'Wait for the banana, then tap as quickly as you can.', 'Espera al plátano y toca lo más rápido posible.'),
    },
    clock: {
      visual: <><span className="example-tile">{tr('Start', 'Start', 'Inicio')}</span><span className="example-arrow">→</span><span className="example-tile">🤔</span><span className="example-arrow">→</span><span className="example-tile">STOP</span></>,
      explanation: tr('Tel zeven seconden in je hoofd en tik op stop. Er is geen zichtbare klok.', 'Count seven seconds in your head, then tap stop. There is no visible clock.', 'Cuenta siete segundos mentalmente y pulsa parar. No hay reloj visible.'),
    },
    parade: {
      visual: <><span className="example-tile">🍌</span><span className="example-tile">🧀</span><span className="example-tile">🚀</span><span className="example-arrow">→</span><span className="example-tile">🍌 🧀 🚀</span></>,
      explanation: tr('Onthoud de rij: banaan, kaas, raket. Tik ze daarna in die volgorde.', 'Remember the row: banana, cheese, rocket. Then tap them in that order.', 'Recuerda la fila: plátano, queso, cohete. Después tócalos en ese orden.'),
    },
    color: {
      visual: <><span className="example-ink">{tr('ROOD', 'RED', 'ROJO')}</span><span className="example-arrow">→</span><span className="example-tile">{tr('Blauw', 'Blue', 'Azul')}</span></>,
      explanation: tr('Het woord is rood, maar de inkt is blauw: kies blauw.', 'The word says red, but the ink is blue: choose blue.', 'La palabra dice rojo, pero la tinta es azul: elige azul.'),
    },
    odd: {
      visual: <><span className="example-tile example-pattern"><Pattern /></span><span className="example-tile example-pattern"><Pattern /></span><span className="example-tile example-pattern example-selected"><Pattern different /></span></>,
      explanation: tr('Zoek het patroon dat nét anders is: hier heeft het laatste een vierkantje.', 'Find the slightly different pattern: the last one has a square.', 'Busca el patrón diferente: el último tiene un cuadrado.'),
    },
    mole: {
      visual: <span className="example-grid">{['·', '🦆', '·', '·', '·', '·', '·', '·', '·'].map((tile, index) => <span key={index}>{tile}</span>)}</span>,
      explanation: tr('Tik op de eend, niet op een leeg vak. De eend verspringt.', 'Tap the duck, not an empty hole. The duck moves.', 'Toca al pato, no un hueco vacío. El pato se mueve.'),
    },
    socks: {
      visual: <><span className="example-tile">?</span><span className="example-tile example-selected">🧦</span><span className="example-tile">?</span><span className="example-tile example-selected">🧦</span></>,
      explanation: tr('Draai twee kaartjes om: twee dezelfde voorwerpen vormen een paar.', 'Turn over two cards: two matching objects make a pair.', 'Gira dos cartas: dos objetos iguales forman una pareja.'),
    },
    maze: {
      visual: <><span className="example-tile">🦆</span><span className="example-arrow">→</span><span className="example-tile">↓</span><span className="example-arrow">→</span><span className="example-tile">🎉</span></>,
      explanation: tr('Gebruik de pijlen om langs de muren naar het feest rechtsonder te lopen.', 'Use the arrows to navigate around the walls to the party at the bottom right.', 'Usa las flechas para rodear las paredes y llegar a la fiesta abajo a la derecha.'),
    },
    luggage: {
      visual: <><span className="example-tile">🧳 4 kg</span><span className="example-arrow">→</span><span className="example-tile">🧳 9 kg</span><span className="example-arrow">→</span><span className="example-tile">🧳 12 kg</span></>,
      explanation: tr('Met de pijlen van licht naar zwaar: 4, 9 en 12 kg.', 'Use the arrows to sort from lightest to heaviest: 4, 9 and 12 kg.', 'Usa las flechas para ordenar de menor a mayor peso: 4, 9 y 12 kg.'),
    },
    sandwich: {
      visual: <><span className="example-tile">🍞</span><span className="example-arrow">→</span><span className="example-tile">🧦</span><span className="example-arrow">→</span><span className="example-tile">🧀</span></>,
      explanation: tr('Volg het recept: tik eerst brood, dan sok, dan kaas.', 'Follow the recipe: tap bread, then sock, then cheese.', 'Sigue la receta: toca pan, después calcetín y luego queso.'),
    },
    price: {
      visual: <><span className="example-tile">€20</span><span className="example-arrow">+</span><span className="example-tile">€5</span><span className="example-arrow">−</span><span className="example-tile">€3</span><span className="example-arrow">=</span><span className="example-tile">€22</span></>,
      explanation: tr('Basisprijs €20 + €5 extra − €3 korting = €22.', 'Base price €20 + €5 extra − €3 discount = €22.', 'Precio base 20 € + suplemento 5 € − descuento 3 € = 22 €.'),
    },
    blitz: {
      visual: <><span className="example-tile">1900</span><span className="example-arrow">→</span><span className="example-tile">1950</span><span className="example-arrow">→</span><span className="example-tile">2000</span></>,
      explanation: tr('Zet gebeurtenissen van vroeger naar later, bijvoorbeeld 1900, 1950, 2000.', 'Put events in chronological order, for example 1900, 1950, 2000.', 'Ordena los acontecimientos del más antiguo al más reciente, por ejemplo 1900, 1950, 2000.'),
    },
  };
  const example = examples[id];
  if (!example) return null;
  return <section className="mini-example" aria-label={tr('Voorbeeld', 'Example', 'Ejemplo')} data-example={id}>
    <p className="mini-example-label">{tr('Voorbeeld — niet het echte spel', 'Example — not the real game', 'Ejemplo — no es el juego real')}</p>
    <div className="mini-example-visual" aria-hidden="true">{example.visual}</div>
    <p className="mini-example-explanation">{example.explanation}</p>
  </section>;
}
