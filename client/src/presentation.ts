import type { AnswerStyle, ConcreteAnswerStyle, RevealStyle } from './api';
import { tr } from './language';

type Option<T extends string> = { id: T; label: string; hint: string };

export const answerStyleOptions: Option<AnswerStyle>[] = [
  { id: 'classic', label: tr('Pillen', 'Pills', "Píldoras"), hint: tr('Rustige, brede pillen met een letter. Goed leesbaar, ook vanaf de bank.', 'Calm, wide pills with a letter. Easy to read, even from the couch.', "Píldoras amplias y tranquilas con una letra. Fáciles de leer, incluso desde el sofá.") },
  { id: 'gameshow', label: tr('Letters', 'Letters', "Letras"), hint: tr('Donkere tegels in een raster met gekleurde letters, als in een tv-quiz.', 'Dark tiles in a grid with coloured letters, like a TV quiz.', "Casillas oscuras en cuadrícula con letras de colores, como un concurso de TV.") },
  { id: 'bubbles', label: tr('Zeepbellen', 'Bubbles', "Burbujas"), hint: tr('Ronde bellen die bij het openen van de vraag naar binnen ploppen.', 'Round bubbles that pop in when the question opens.', "Burbujas redondas que aparecen al abrir la pregunta.") },
  { id: 'wanted', label: tr('Gezocht', 'Wanted', "Se busca"), hint: tr('Opsporingsaffiches met een stempel. Perfect voor vragen over vrienden.', 'Wanted posters with a stamp. Perfect for questions about friends.', "Carteles de se busca con un sello. Para preguntas sobre amigos.") },
  { id: 'arcade', label: 'Arcade', hint: tr('Speelhalknoppen met highscore-nummers. Het mooist in het thema Nacht.', 'Arcade buttons with high-score numbers. Best in the Night theme.', "Botones arcade con números de récord. Encajan con el tema Noche.") },
  { id: 'surprise', label: tr('Verrassing', 'Surprise me', "Sorpréndeme"), hint: tr('Elke vraag een andere weergave.', 'A different look every question.', "Un aspecto diferente en cada pregunta.") },
];

export const revealStyleOptions: Option<RevealStyle>[] = [
  { id: 'bars', label: tr('Balken', 'Bars', "Barras"), hint: tr('Meteen de uitslag, met balken die snel groeien.', 'The result straight away, with quickly growing bars.', "El resultado al instante, con barras que crecen rápidamente.") },
  { id: 'drumroll', label: tr('Drumroll', 'Drumroll', "Redoble de tambor"), hint: tr('Aftellen 3-2-1, dan een spotlight op de winnaar.', 'Count down 3-2-1, then a spotlight on the winner.', "Cuenta atrás 3-2-1 y después un foco sobre el ganador.") },
  { id: 'race', label: tr('Wedstrijd', 'Race', "Carrera"), hint: tr('Antwoorden rennen naar de finish; de meeste stemmen rennen het verst.', 'Answers sprint to the finish; the most votes run furthest.', "Las respuestas corren hacia la meta; cuantos más votos, más lejos llegan.") },
  { id: 'podium', label: 'Podium', hint: tr('Zuilen rijzen op van de laagste naar de hoogste.', 'Columns rise from the lowest to the highest.', "Las columnas suben de menor a mayor.") },
  { id: 'flip', label: tr('Kaarten omdraaien', 'Card flip', "Giro de cartas"), hint: tr('Kaarten draaien om, van laatste plaats naar winnaar.', 'Cards flip over from last place to the winner.', "Las cartas se giran desde el último puesto hasta el ganador.") },
  { id: 'slots', label: tr('Fruitkast', 'Slot machine', "Tragaperras"), hint: tr('De fruitkast draait en stopt bij de winnaar.', 'The slot machine spins and lands on the winner.', "La tragaperras gira y se detiene en el ganador.") },
  { id: 'surprise', label: tr('Verrassing', 'Surprise me', "Sorpréndeme"), hint: tr('Elke vraag een andere onthulling.', 'A different reveal every question.', "Una revelación diferente en cada pregunta.") },
];

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Pills and Letters carry an A, B, C… disc; Arcade keeps its high-score numbers.
export function answerGlyph(style: ConcreteAnswerStyle, index: number) {
  if (style === 'classic' || style === 'gameshow') return letters[index % letters.length];
  if (style === 'arcade') return String(index + 1).padStart(2, '0');
  return null;
}

export const sampleAnswers = [
  { id: 'a', name: tr('Pizza', 'Pizza', "Pizza"), avatar: 'star' },
  { id: 'b', name: tr('Pannenkoek', 'Pancake', "Tortita"), avatar: 'heart' },
  { id: 'c', name: tr('Sushi', 'Sushi', "Sushi"), avatar: 'sun' },
  { id: 'd', name: tr('Friet', 'Fries', "Patatas fritas"), avatar: 'bolt' },
];

export const sampleEntries = [
  { playerId: 'a', name: tr('Pizza', 'Pizza', "Pizza"), votes: 5, winner: true },
  { playerId: 'b', name: tr('Pannenkoek', 'Pancake', "Tortita"), votes: 3, winner: false },
  { playerId: 'c', name: tr('Sushi', 'Sushi', "Sushi"), votes: 2, winner: false },
  { playerId: 'd', name: tr('Friet', 'Fries', "Patatas fritas"), votes: 1, winner: false },
];
