import { tr } from './language';
import { socialMoodName } from './socialMoods';

export function BorrelRules({ compact = false, level }: { compact?: boolean; level?: number }) {
  return <aside className="notice borrel-rules" aria-label={tr('Afspraken voor de borrelquiz', 'Social quiz house rules', 'Normas del concurso social')}>
    <strong>{tr('Borrelspel (18+)', 'Social edition (18+)', 'Edición social (18+)')}{level ? ` · ${socialMoodName(level)}` : ''}</strong>
    <p>{tr('Met of zonder alcohol. Alleen antwoorden leveren punten op; geen drinkstraffen of drinkopdrachten.',
      'With or without alcohol. Only answers earn points; no drinking penalties or challenges.',
      'Con o sin alcohol. Solo las respuestas dan puntos; no hay castigos ni retos de beber.')}</p>
    {!compact && <>
      <p>{tr('Voorspel bij ervaringsvragen wat de groep zou antwoorden. Je hoeft niets over jezelf te delen. Je mag een vraag laten verlopen, pauzeren of stoppen; overslaan kost geen bestaande punten.',
        'For experience questions, predict what the group would answer. You need not share anything personal. You may let a question expire, pause or stop; skipping never removes existing points.',
        'En las preguntas sobre experiencias, predice lo que respondería el grupo. No tienes que compartir nada personal. Puedes dejar pasar una pregunta, pausar o parar; pasar nunca resta puntos que ya tengas.')}</p>
      <p>{tr('Spreek grenzen af en zet niemand onder druk. Alcoholvrij is een volwaardige keuze. Rijd niet na alcoholgebruik.',
        'Agree on boundaries and never pressure anyone. Alcohol-free is an equal choice. Do not drive after drinking alcohol.',
        'Acordad los límites y no presionéis a nadie. Elegir una bebida sin alcohol es igual de válido. No conduzcas después de beber alcohol.')}</p>
      <p>{tr('Tussen vragen kan de quizmaster een optioneel borrelritueel tonen: een toast, dilemma of verzonnen tafelverhaal. Dat levert geen punten op; passen mag altijd.',
        'Between questions the host can show an optional social ritual: a toast, dilemma or fictional table story. No points; passing is always fine.',
        'Entre preguntas, el anfitrión puede mostrar un ritual social opcional: un brindis, un dilema o una historia inventada. Sin puntos; siempre puedes pasar.')}</p>
    </>}
  </aside>;
}
