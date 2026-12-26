import type { Quiz } from './api';

const rounds = [
  ['Vriendschap', [
    'Wie onthoudt ieders verjaardag?', 'Wie brengt als eerste een toast uit?', 'Wie zegt altijd ja tegen een spontaan plan?',
    'Wie komt met de beste bijnaam?', 'Wie gaat als laatste naar huis?', 'Wie luistert het beste?',
    'Wie regelt de leukste groepsfoto?', 'Wie kent de meeste inside jokes?', 'Wie zou een vriendenreünie organiseren?',
    'Wie sleept de rest de dansvloer op?',
  ]],
  ['Gewoontes', [
    'Wie zet tien wekkers?', 'Wie verliest het vaakst de sleutels?', 'Wie is altijd als eerste klaar?',
    'Wie maakt van boodschappen doen een uitje?', 'Wie vergeet te antwoorden in de groepschat?', 'Wie kan nooit stilzitten?',
    'Wie leest de menukaart al thuis?', 'Wie geeft planten allemaal een naam?', 'Wie bewaart de vreemdste souvenirs?',
    'Wie heeft altijd snacks mee?',
  ]],
  ['Op avontuur', [
    'Wie pakt het lichtst voor een weekend weg?', 'Wie kiest de mooiste route?', 'Wie maakt vrienden in de trein?',
    'Wie zou gaan kamperen zonder routekaart?', 'Wie onthoudt waar de auto staat?', 'Wie boekt een vakantie op het laatste moment?',
    'Wie maakt altijd foto’s van het eten?', 'Wie kiest voor een extra dag aan zee?', 'Wie klimt als eerste op een uitkijktoren?',
    'Wie kent de beste plekken die niet in de gids staan?',
  ]],
  ['Toen en nu', [
    'Wie vertelt hetzelfde verhaal op drie manieren?', 'Wie kent complete reclames van vroeger uit het hoofd?',
    'Wie zou een oude hobby weer oppakken?', 'Wie bewaarde de beste schoolfoto?', 'Wie kent de tekst van elk feestlied?',
    'Wie zou een verrassingsfeest het langst geheimhouden?', 'Wie heeft de grappigste oude foto op de telefoon?',
    'Wie maakt het beste fotoboek?', 'Wie had de opvallendste modefase?', 'Wie wint een wedstrijd nostalgische snacks proeven?',
  ]],
  ['De toekomst', [
    'Wie leert volgend jaar een nieuwe taal?', 'Wie begint ooit een eigen koffiezaak?', 'Wie gaat als eerste een marathon lopen?',
    'Wie wordt beroemd om een hobby?', 'Wie geeft volgend jaar de beste filmavond?', 'Wie verhuist het liefst naar een andere stad?',
    'Wie schrijft ooit een boek?', 'Wie vindt een nieuwe feesttraditie uit?', 'Wie plant de volgende vriendenvakantie?',
    'Wie ziet ons over twintig jaar nog steeds deze quiz spelen?',
  ]],
] as const;

export function sampleQuiz(): Quiz {
  return {
    title: 'Wie van jullie? — Feesteditie', theme: 'party', draft: true, anonymous: false, hostVotes: false, doubleFinale: true,
    rounds: rounds.map(([name, questions]) => ({
      name, description: '', multiplier: 1,
      questions: questions.map(text => ({ text, seconds: 30, doublePoints: false, unanimityBonus: true, answers: [], excludedNames: [] })),
    })),
  };
}
