import { tr } from './language';

export function BorrelRules({ compact = false }: { compact?: boolean }) {
  return <aside className="notice borrel-rules" aria-label={tr('Afspraken voor de borrelquiz', 'Social quiz house rules')}>
    <strong>{tr('Borrelspel (18+)', 'Social edition (18+)')}</strong>
    <p>{tr('Met of zonder alcohol. Alleen antwoorden leveren punten op; geen drinkstraffen of drinkopdrachten.',
      'With or without alcohol. Only answers earn points; no drinking penalties or challenges.')}</p>
    {!compact && <>
      <p>{tr('Voorspel bij ervaringsvragen wat de groep zou antwoorden. Je hoeft niets over jezelf te delen. Je mag een vraag laten verlopen, pauzeren of stoppen; overslaan kost geen bestaande punten.',
        'For experience questions, predict what the group would answer. You need not share anything personal. You may let a question expire, pause or stop; skipping never removes existing points.')}</p>
      <p>{tr('Spreek grenzen af en zet niemand onder druk. Alcoholvrij is een volwaardige keuze. Rijd niet na alcoholgebruik.',
        'Agree on boundaries and never pressure anyone. Alcohol-free is an equal choice. Do not drive after drinking alcohol.')}</p>
      <p>{tr('Tussen vragen kan de quizmaster een optioneel borrelritueel tonen: een toast, dilemma of verzonnen tafelverhaal. Dat levert geen punten op; passen mag altijd.',
        'Between questions the host can show an optional social ritual: a toast, dilemma or fictional table story. No points; passing is always fine.')}</p>
    </>}
  </aside>;
}
