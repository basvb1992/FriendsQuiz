import type { Quiz } from './api';
import { spanish } from './language';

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

const spanishRounds = [
  ['Amistad', [
    '¿Quién recuerda todos los cumpleaños?', '¿Quién propone el primer brindis?', '¿Quién acepta siempre un plan espontáneo?',
    '¿Quién inventa los mejores apodos?', '¿Quién se va el último a casa?', '¿Quién escucha mejor?',
    '¿Quién consigue la mejor foto del grupo?', '¿Quién conoce más bromas internas?', '¿Quién organizaría una reunión de amigos?',
    '¿Quién lleva a los demás a la pista de baile?',
  ]],
  ['Costumbres', [
    '¿Quién pone diez alarmas?', '¿Quién pierde las llaves más a menudo?', '¿Quién está listo primero?',
    '¿Quién convierte la compra en una excursión?', '¿Quién se olvida de responder en el chat del grupo?', '¿Quién nunca puede estar quieto?',
    '¿Quién lee el menú antes de salir de casa?', '¿Quién pone nombre a todas las plantas?', '¿Quién guarda los recuerdos más raros?',
    '¿Quién lleva siempre algo para picar?',
  ]],
  ['A la aventura', [
    '¿Quién lleva menos equipaje para un fin de semana?', '¿Quién elige la ruta más bonita?', '¿Quién hace amigos en el tren?',
    '¿Quién iría de acampada sin un mapa?', '¿Quién recuerda dónde está el coche?', '¿Quién reserva vacaciones a última hora?',
    '¿Quién siempre hace fotos a la comida?', '¿Quién se quedaría un día más junto al mar?', '¿Quién sube primero a un mirador?',
    '¿Quién conoce los mejores sitios que no salen en la guía?',
  ]],
  ['Antes y ahora', [
    '¿Quién cuenta la misma historia de tres formas?', '¿Quién se sabe de memoria anuncios antiguos?',
    '¿Quién retomaría una afición de antes?', '¿Quién guardó la mejor foto del colegio?', '¿Quién se sabe todas las canciones de fiesta?',
    '¿Quién guardaría más tiempo el secreto de una fiesta sorpresa?', '¿Quién tiene la foto antigua más graciosa en el móvil?',
    '¿Quién hace el mejor álbum de fotos?', '¿Quién tuvo la etapa de moda más llamativa?', '¿Quién ganaría una cata de aperitivos nostálgicos?',
  ]],
  ['El futuro', [
    '¿Quién aprenderá un idioma el año que viene?', '¿Quién abrirá algún día una cafetería?', '¿Quién correrá primero una maratón?',
    '¿Quién se hará famoso por una afición?', '¿Quién organizará la mejor noche de cine el año que viene?', '¿Quién querría mudarse a otra ciudad?',
    '¿Quién escribirá un libro algún día?', '¿Quién inventará una nueva tradición festiva?', '¿Quién planea las próximas vacaciones del grupo?',
    '¿Quién nos imagina jugando a este concurso dentro de veinte años?',
  ]],
] as const;

export function sampleQuiz(): Quiz {
  return {
    title: spanish ? '¿Quién de vosotros? — Edición de fiesta' : 'Wie van jullie? — Feesteditie',
    language: spanish ? 'es' : 'nl',
    theme: 'party', draft: true, anonymous: false, hostVotes: false, doubleFinale: true,
    rounds: (spanish ? spanishRounds : rounds).map(([name, questions]) => ({
      name, description: '', multiplier: 1,
      questions: questions.map(text => ({ text, seconds: 30, doublePoints: false, unanimityBonus: true, answers: [], excludedNames: [] })),
    })),
  };
}
