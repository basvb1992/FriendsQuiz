import type { AnswerStyle, ConcreteAnswerStyle, RevealStyle } from './api';
import { tr } from './language';

type Option<T extends string> = { id: T; label: string; hint: string };

export const answerStyleOptions: Option<AnswerStyle>[] = [
  { id: 'classic', label: tr('Pillen', 'Pills'), hint: tr('Rustige, brede pillen met een letter. Goed leesbaar, ook vanaf de bank.', 'Calm, wide pills with a letter. Easy to read, even from the couch.') },
  { id: 'gameshow', label: tr('Letters', 'Letters'), hint: tr('Donkere tegels in een raster met gekleurde letters, als in een tv-quiz.', 'Dark tiles in a grid with coloured letters, like a TV quiz.') },
  { id: 'bubbles', label: tr('Zeepbellen', 'Bubbles'), hint: tr('Ronde bellen die bij het openen van de vraag naar binnen ploppen.', 'Round bubbles that pop in when the question opens.') },
  { id: 'wanted', label: tr('Gezocht', 'Wanted'), hint: tr('Opsporingsaffiches met een stempel. Perfect voor vragen over vrienden.', 'Wanted posters with a stamp. Perfect for questions about friends.') },
  { id: 'arcade', label: 'Arcade', hint: tr('Speelhalknoppen met highscore-nummers. Het mooist in het thema Nacht.', 'Arcade buttons with high-score numbers. Best in the Night theme.') },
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

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Pills and Letters carry an A, B, C… disc; Arcade keeps its high-score numbers.
export function answerGlyph(style: ConcreteAnswerStyle, index: number) {
  if (style === 'classic' || style === 'gameshow') return letters[index % letters.length];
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
