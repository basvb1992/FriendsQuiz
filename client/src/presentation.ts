import type { AnswerStyle, ConcreteAnswerStyle, RevealStyle } from './api';
import { tr } from './language';

type Option<T extends string> = { id: T; label: string; hint: string };

export const answerStyleOptions: Option<AnswerStyle>[] = [
  { id: 'classic', label: tr('Klassiek', 'Classic'), hint: tr('Rustige knoppen, precies zoals altijd.', 'Calm buttons, just like always.') },
  { id: 'gameshow', label: tr('Spelshow', 'Game show'), hint: tr('Grote gekleurde tegels met symbolen, als in een tv-quiz.', 'Big coloured tiles with symbols, like a TV quiz.') },
  { id: 'bubbles', label: tr('Zeepbellen', 'Bubbles'), hint: tr('Zwevende bellen die zachtjes op en neer dobberen.', 'Floating bubbles that gently bob up and down.') },
  { id: 'wanted', label: tr('Gezocht', 'Wanted'), hint: tr('Scheve opsporingsaffiches. Perfect voor vragen over vrienden.', 'Tilted wanted posters. Perfect for questions about friends.') },
  { id: 'arcade', label: 'Arcade', hint: tr('Gloeiende speelhalknoppen met highscore-nummers.', 'Glowing arcade buttons with high-score numbers.') },
  { id: 'surprise', label: tr('Verrassing', 'Surprise me'), hint: tr('Elke vraag een andere weergave.', 'A different look every question.') },
];

export const revealStyleOptions: Option<RevealStyle>[] = [
  { id: 'bars', label: tr('Balken', 'Bars'), hint: tr('Meteen de uitslag, met balken die snel groeien.', 'The result straight away, with quickly growing bars.') },
  { id: 'drumroll', label: tr('Drumroll', 'Drumroll'), hint: tr('Aftellen 3-2-1, dan een spotlight op de winnaar.', 'Count down 3-2-1, then a spotlight on the winner.') },
  { id: 'race', label: tr('Wedstrijd', 'Race'), hint: tr('Antwoorden rennen naar de finish; de meeste stemmen rennen het verst.', 'Answers sprint to the finish; the most votes run furthest.') },
  { id: 'podium', label: 'Podium', hint: tr('Zuilen rijzen op van de laagste naar de hoogste.', 'Columns rise from the lowest to the highest.') },
  { id: 'flip', label: tr('Kaarten omdraaien', 'Card flip'), hint: tr('Kaarten draaien om, van laatste plaats naar winnaar.', 'Cards flip over from last place to the winner.') },
  { id: 'slots', label: tr('Fruitkast', 'Slot machine'), hint: tr('De fruitkast draait en stopt bij de winnaar.', 'The slot machine spins and lands on the winner.') },
  { id: 'surprise', label: tr('Verrassing', 'Surprise me'), hint: tr('Elke vraag een andere onthulling.', 'A different reveal every question.') },
];

const gameshowGlyphs = ['▲', '●', '■', '◆', '★', '✚', '⬢', '☾', '♣', '♠', '☀', '♥'];

export function answerGlyph(style: ConcreteAnswerStyle, index: number) {
  if (style === 'gameshow') return gameshowGlyphs[index % gameshowGlyphs.length];
  if (style === 'arcade') return String(index + 1).padStart(2, '0');
  return null;
}

export const sampleAnswers = [
  { id: 'a', name: tr('Pizza', 'Pizza'), avatar: 'star' },
  { id: 'b', name: tr('Pannenkoek', 'Pancake'), avatar: 'heart' },
  { id: 'c', name: tr('Sushi', 'Sushi'), avatar: 'sun' },
  { id: 'd', name: tr('Friet', 'Fries'), avatar: 'bolt' },
];

export const sampleEntries = [
  { playerId: 'a', name: tr('Pizza', 'Pizza'), votes: 5, winner: true },
  { playerId: 'b', name: tr('Pannenkoek', 'Pancake'), votes: 3, winner: false },
  { playerId: 'c', name: tr('Sushi', 'Sushi'), votes: 2, winner: false },
  { playerId: 'd', name: tr('Friet', 'Fries'), votes: 1, winner: false },
];
