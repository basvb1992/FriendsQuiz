import { language } from './language';

// The friends' night page exists three times, written separately for each language rather than translated: /en/game-night/ is about a game
// night on the sofa, /es/noche-de-amigos/ about a dinner that turns into a sobremesa. The questions differ too. The static heads of
// all HTML files repeat title and description (tests/occasion-pages.spec.ts compares them). /vriendenavond/ is the Dutch one, in its own\n// Dutch style. /borrel/ is a different page (an 18+ drinks quiz) and not part of this trio.

export type OccasionCode = 'nl' | 'en' | 'es';

type Moment = { id: string; title: string; hint: string; kind: string; questions: string[] };

export type OccasionCopy = {
  code: OccasionCode;
  path: string;
  homePath: string;
  others: { path: string; lang: OccasionCode; label: string }[];
  title: string;
  description: string;
  chrome: {
    skip: string; logo: string; mainNav: string; questions: string; plan: string; tips: string; faq: string; host: string; signIn: string; languages: string; footerNav: string; contact: string;
    tryRound: string; join: string; joinLabel: string; footer: string; footerNote: string; demoNote: string;
    homeName: string;
  };
  badge: string;
  heading: string;
  lead: string;
  sub: string;
  trust: string[];
  sample: { kind: string; question: string; options: string[]; note: string; label: string };
  momentsTitle: string;
  momentsLead: string;
  moments: Moment[];
  planTitle: string;
  planLead: string;
  plan: { time: string; title: string; text: string }[];
  tipsTitle: string;
  tips: [string, string][];
  faqTitle: string;
  faqLead: string;
  faq: [string, string][];
  finalTitle: string;
  finalLead: string;
};

const english: OccasionCopy = {
  code: 'en',
  path: '/en/game-night/',
  homePath: '/en/',
  others: [{ path: '/vriendenavond/', lang: 'nl', label: 'Deze pagina in het Nederlands' }, { path: '/es/noche-de-amigos/', lang: 'es', label: 'Esta página en español' }],
  title: 'Roundmates — A game night with friends, with a quiz about your own group',
  description: 'Plan a game night around a quiz about the people in the room: sample questions for the warm-up, the debate and the late round, a rough running order, one TV and everyone’s phone. No app or account needed to play.',
  chrome: {
    skip: 'Skip to content', logo: 'Roundmates, the English home page', mainNav: 'Main navigation',
    questions: 'Questions', plan: 'Running order', tips: 'Hosting tips', faq: 'FAQ', host: 'Host a game night', signIn: 'Sign in', languages: 'Other languages', footerNav: 'Footer', contact: 'Contact',
    tryRound: 'Try a round', join: 'Join', joinLabel: 'Already have a room code?',
    footer: 'A good reason to get together again.', footerNote: 'The demo and the screens on this page use fictional players.',
    demoNote: 'The demo plays a short round with fictional players, so you can see it before you plan anything.',
    homeName: 'Roundmates home page',
  },
  badge: 'Game night with friends',
  heading: 'A game night that’s actually about the people in the room.',
  lead: 'Put the TV on, pass the snacks, and let everyone vote on their own phone. How well do you really know each other?',
  sub: 'Board games are decided by the rules. This one is decided by your friends: you write questions about your own group, everyone picks an answer, and the choice with the most votes scores.',
  trust: ['No app or account needed to play', 'One TV, everyone’s phone', '2–50 players'],
  sample: {
    kind: 'Group question', question: 'Who will say “one more round?” at midnight?', options: ['Sam', 'Priya', 'Tom', 'Lena'],
    note: 'Everyone picks on their own phone. The name with the most votes scores, and the table does the arguing.',
    label: 'Example with demo data: a group question as it looks on a phone, with four fictional players as the answers.',
  },
  momentsTitle: 'Sample questions for a night in.',
  momentsLead: 'You write the final list yourself, but a good night has a shape. These twelve fit a sofa, a pile of snacks and a group that already has too many inside jokes.',
  moments: [
    {
      id: 'warm-up', title: 'The warm-up', kind: 'Group questions, answered with a friend’s name',
      hint: 'Easy to answer, easy to laugh at. Nobody needs to think for long.',
      questions: [
        'Who takes the longest to choose what to order?',
        'Who says “I’m not hungry” and then eats half of everyone’s chips?',
        'Whose phone is on 3% before the night has even started?',
        'Who is secretly the sorest loser at board games?',
      ],
    },
    {
      id: 'debate', title: 'The group decides', kind: 'Custom answers, small debates',
      hint: 'Questions without a right answer. Expect a lot of “you can’t be serious”.',
      questions: [
        'What is the best game-night snack: crisps, pizza, a cheese board or something sweet?',
        'Which game would we regret starting after 11 pm?',
        'What time does this night really end: 10:30, midnight, “just one more round” or breakfast?',
        'Who should be the permanent referee when we argue about the rules?',
      ],
    },
    {
      id: 'closer', title: 'Closer to home', kind: 'Questions about your shared history',
      hint: 'Save these for later, when the snacks are gone and the room is relaxed.',
      questions: [
        'Who would we all call first at 2 am with a flat tyre?',
        'Who has changed the least since the day we met?',
        'Which memory belongs to this group: the rainy camping trip, the wrong train, the surprise party or the kitchen at 3 am?',
        'Who would be the first to organise a surprise for someone else here?',
      ],
    },
  ],
  planTitle: 'A rough running order for the night.',
  planLead: 'A suggestion to adapt, not a rule. The quizmaster controls the pace, so you can stretch or skip any part.',
  plan: [
    { time: 'Before anyone arrives', title: 'Pick 15 to 20 questions', text: 'Choose a few from each part above, add at least one about every person coming, and open the room. Put the TV on the welcome screen with its QR code.' },
    { time: 'While people arrive', title: 'Scan, pick a face, grab a snack', text: 'Everyone scans the code or types the room code. Nobody installs anything, so latecomers can join as they walk in.' },
    { time: 'First half hour', title: 'Warm-up round', text: 'Start with the easy group questions. The goal is laughter and everyone understanding how voting works.' },
    { time: 'The middle', title: 'Let the group decide', text: 'Switch to the debates. Pause after a reveal when the table wants to argue: that conversation is the best part.' },
    { time: 'The end', title: 'Closer to home, then stop', text: 'Finish with the questions about your shared history, look at the highlights, and stop while people still want more.' },
  ],
  tipsTitle: 'How to host a good one.',
  tips: [
    ['Write about everyone', 'Make sure each person shows up in at least one question, so nobody is only an observer.'],
    ['Keep it kind', 'Good questions tease with affection. If a question would make someone go quiet, leave it out.'],
    ['Let the table talk', 'The scores are only the excuse. Stop the quiz for a minute whenever the room starts debating.'],
    ['Do a trial round', 'Roundmates is in beta and has not yet been tested at a real event. Run a short round with the demo before the guests arrive.'],
  ],
  faqTitle: 'Questions about a game night.',
  faqLead: 'Short answers, including what Roundmates does not do.',
  faq: [
    ['Do my friends need to install anything?', 'No. They scan the QR code or type the room code in their phone’s browser. No app and no account are needed to play.'],
    ['Do I need an account to organise the night?', 'Playing needs no account. Organising a night needs a quizmaster account. During the beta, requests are reviewed by hand.'],
    ['How many questions fit in an evening?', 'A fair starting point is 15 to 20 questions for an hour or so. Add a few spares and stop when the energy drops.'],
    ['What if someone would rather not take part?', 'Everyone chooses on their own phone, so nobody has to say anything out loud, and they can still watch the screen with the rest.'],
    ['Can I see how it works first?', 'Yes. “Try a round” opens a demo with fictional players. It does not use your own questions or your group’s data.'],
  ],
  finalTitle: 'Plan your game night.',
  finalLead: 'Request a night as a quizmaster, or try a short demo round first. Already playing? Type the room code.',
};

const spanish: OccasionCopy = {
  code: 'es',
  path: '/es/noche-de-amigos/',
  homePath: '/es/',
  others: [{ path: '/vriendenavond/', lang: 'nl', label: 'Deze pagina in het Nederlands' }, { path: '/en/game-night/', lang: 'en', label: 'This page in English' }],
  title: 'Roundmates — Noche de amigos con sobremesa: un concurso sobre vosotros',
  description: 'Preparad una noche de amigos que no termina con el postre: un concurso sobre vuestro propio grupo, con preguntas para romper el hielo, para la sobremesa y para cuando ya nadie mira el reloj. Una tele y el móvil de cada persona; sin app ni cuenta para jugar.',
  chrome: {
    skip: 'Saltar al contenido', logo: 'Roundmates, la página de inicio en español', mainNav: 'Navegación principal',
    questions: 'Preguntas', plan: 'Cómo plantearla', tips: 'Consejos', faq: 'Preguntas frecuentes', host: 'Organiza una noche', signIn: 'Iniciar sesión', languages: 'Otros idiomas', footerNav: 'Pie de página', contact: 'Contacto',
    tryRound: 'Prueba una ronda', join: 'Entrar', joinLabel: '¿Ya tienes un código de sala?',
    footer: 'Un buen motivo para volver a reuniros.', footerNote: 'La demo y las pantallas de esta página usan participantes ficticios.',
    demoNote: 'La demo juega una ronda corta con participantes ficticios, para que lo veáis antes de preparar nada.',
    homeName: 'Página de inicio de Roundmates',
  },
  badge: 'Noche de amigos',
  heading: 'Una noche de amigos que acaba en sobremesa.',
  lead: 'Cena, concurso y esa charla que se alarga: el juego en el que decide el grupo, en la tele y en el móvil de cada persona. ¿Cuánto os conocéis de verdad?',
  sub: 'Vosotros escribís las preguntas sobre vuestro propio grupo, cada persona elige en su móvil y puntúa la opción con más votos. Lo mejor viene después de cada resultado: la discusión.',
  trust: ['No hace falta app ni cuenta para jugar', 'Una tele y el móvil de cada persona', '2–50 participantes'],
  sample: {
    kind: 'Pregunta de grupo', question: '¿Quién se queda media hora hablando en el portal al despedirse?', options: ['Marta', 'Álvaro', 'Lucía', 'Dani'],
    note: 'Cada persona elige en su móvil. Puntúa el nombre con más votos, y la mesa se encarga del resto.',
    label: 'Ejemplo con datos ficticios: una pregunta de grupo tal como se ve en el móvil, con cuatro participantes ficticios como respuestas.',
  },
  momentsTitle: 'Preguntas de ejemplo para una noche de amigos.',
  momentsLead: 'La lista final la escribís vosotros, pero una buena noche tiene su ritmo. Estas doce encajan con una cena en casa, un postre para compartir y un grupo con demasiadas bromas internas.',
  moments: [
    {
      id: 'romper-el-hielo', title: 'Para romper el hielo', kind: 'Preguntas de grupo: se responde con un nombre',
      hint: 'Mientras llega la pizza o se enfría el café. Se responde rápido y da risa.',
      questions: [
        '¿Quién dice «llego en cinco minutos» y aparece a la media hora?',
        '¿Quién se apunta a todo y cancela en el último momento?',
        '¿Quién pone la música y no deja que nadie la cambie?',
        '¿Quién dice «yo no tengo hambre» y se come la mitad de tu plato?',
      ],
    },
    {
      id: 'sobremesa', title: 'Para la sobremesa', kind: 'Respuestas libres y pequeños debates',
      hint: 'Preguntas sin respuesta correcta. Lo importante es lo que se discute después.',
      questions: [
        '¿Tortilla de patatas con cebolla o sin cebolla?',
        '¿A qué hora acaba de verdad esta noche: a las once, a medianoche, «una última» o con el desayuno?',
        '¿Cuál sería el nombre perfecto para nuestro grupo de WhatsApp?',
        '¿Quién debería ser el árbitro oficial cuando discutimos?',
      ],
    },
    {
      id: 'sentimentales', title: 'Para ponerse sentimentales', kind: 'Preguntas sobre vuestra historia en común',
      hint: 'Para el final, cuando ya nadie mira el reloj y la mesa está llena de migas.',
      questions: [
        '¿A quién llamaríamos todos primero a las dos de la madrugada con el coche averiado?',
        '¿Quién ha cambiado menos desde que nos conocemos?',
        '¿Qué recuerdo es de este grupo: el camping bajo la lluvia, el tren equivocado, la fiesta sorpresa o la cocina a las tres de la mañana?',
        '¿Quién sería el primero en organizar una sorpresa para otra persona de la mesa?',
      ],
    },
  ],
  planTitle: 'Cómo plantear la noche.',
  planLead: 'Una sugerencia para adaptar, no una norma. El anfitrión marca el ritmo, así que podéis alargar o saltarse cualquier parte.',
  plan: [
    { time: 'Antes de que lleguen', title: 'Elige de 15 a 20 preguntas', text: 'Coge unas cuantas de cada bloque, añade al menos una sobre cada persona que viene y abre la sala. Deja la tele en la pantalla de bienvenida, con su código QR.' },
    { time: 'Durante la cena', title: 'Escanear, elegir avatar y sentarse', text: 'Cada persona escanea el código o escribe el código de sala. Nadie instala nada, así que quien llega tarde se une sobre la marcha.' },
    { time: 'Con el postre', title: 'Primera ronda para romper el hielo', text: 'Empezad con las preguntas fáciles. La idea es reírse y que todos entiendan cómo se vota.' },
    { time: 'En plena sobremesa', title: 'Que decida el grupo', text: 'Pasad a los debates. Si después de un resultado la mesa quiere discutir, dejadla: esa conversación es lo mejor de la noche.' },
    { time: 'Al final', title: 'Lo sentimental y a casa', text: 'Cerrad con las preguntas sobre vuestra historia, mirad los momentos destacados y parad cuando todavía os queden ganas de más.' },
  ],
  tipsTitle: 'Cómo organizar una buena.',
  tips: [
    ['Escribe sobre todos', 'Procura que cada persona salga en alguna pregunta, para que nadie se quede solo mirando.'],
    ['Con cariño', 'Las buenas preguntas pican con afecto. Si una pregunta puede dejar a alguien callado, descártala.'],
    ['Dejad hablar a la mesa', 'Los puntos son la excusa. Parad el concurso un minuto cada vez que la mesa se ponga a discutir.'],
    ['Haced una prueba', 'Roundmates está en beta y aún no se ha probado en un evento real. Jugad antes una ronda corta con la demo, cuando no haya invitados.'],
  ],
  faqTitle: 'Preguntas sobre una noche de amigos.',
  faqLead: 'Respuestas cortas, también sobre lo que Roundmates no hace.',
  faq: [
    ['¿Mis amigos tienen que instalar algo?', 'No. Escanean el código QR o escriben el código de sala en el navegador del móvil. Para jugar no hace falta app ni cuenta.'],
    ['¿Necesito una cuenta para organizar la noche?', 'Jugar no requiere cuenta. Organizar una noche requiere una cuenta de anfitrión. Durante la beta, las solicitudes se revisan manualmente.'],
    ['¿Cuántas preguntas caben en una noche?', 'Un buen punto de partida son de 15 a 20 preguntas para una hora más o menos. Ten alguna de reserva y deja de preguntar cuando baje la energía.'],
    ['¿Y si alguien prefiere no participar?', 'Cada persona elige en su móvil, así que nadie tiene que decir nada en voz alta, y también puede limitarse a mirar la pantalla con los demás.'],
    ['¿Puedo ver antes cómo funciona?', 'Sí. «Prueba una ronda» abre una demo con participantes ficticios. No usa vuestras preguntas ni datos de vuestro grupo.'],
  ],
  finalTitle: 'Organiza vuestra noche de amigos.',
  finalLead: 'Solicita una noche como anfitrión o prueba primero una ronda de demo. ¿Ya estáis jugando? Escribe el código de sala.',
};

const dutch: OccasionCopy = {
  code: 'nl',
  path: '/vriendenavond/',
  homePath: '/',
  others: [{ path: '/en/game-night/', lang: 'en', label: 'This page in English' }, { path: '/es/noche-de-amigos/', lang: 'es', label: 'Esta página en español' }],
  title: 'Roundmates — Vriendenavond met een quiz over jullie eigen groep',
  description: 'Een vriendenavond waar de groep zelf de show is: voorbeeldvragen voor de opwarmer, de discussie en het late uur, een globaal draaiboek, één tv en ieders telefoon. Geen app of account nodig om mee te spelen.',
  chrome: {
    skip: 'Naar de inhoud', logo: 'Roundmates, de Nederlandse startpagina', mainNav: 'Hoofdmenu',
    questions: 'Vragen', plan: 'Draaiboek', tips: 'Tips', faq: 'Veelgestelde vragen', host: 'Organiseer een avond', signIn: 'Inloggen',
    languages: 'Andere talen', footerNav: 'Voettekst', contact: 'Contact',
    tryRound: 'Probeer een ronde', join: 'Meedoen', joinLabel: 'Heb je al een roomcode?',
    footer: 'Een goede reden om weer af te spreken.', footerNote: 'De demo en de schermen op deze pagina gebruiken verzonnen spelers.',
    demoNote: 'De demo speelt een korte ronde met verzonnen spelers, zodat je het ziet voordat je iets plant.',
    homeName: 'Roundmates startpagina',
  },
  badge: 'Vriendenavond',
  heading: 'Een vriendenavond waarop iedereen aan het woord komt.',
  lead: 'Tv aan, telefoons erbij en dan stemmen: wie van jullie doet dit nou altijd? Wie kent jullie écht?',
  sub: 'Je schrijft vragen over jullie eigen groep, iedereen kiest op zijn of haar eigen telefoon en het antwoord met de meeste stemmen scoort. De beste momenten zijn de discussies die daarna losbarsten.',
  trust: ['Geen app of account nodig om mee te spelen', 'Eén tv, ieders telefoon', '2–50 spelers'],
  sample: {
    kind: 'Groepsvraag', question: 'Wie zegt na afloop “ik ga echt zo” en staat een uur later nog in de gang?', options: ['Sanne', 'Daan', 'Fatima', 'Joost'],
    note: 'Iedereen kiest op de eigen telefoon. De naam met de meeste stemmen scoort, en de tafel doet de rest.',
    label: 'Voorbeeld met demogegevens: een groepsvraag zoals die op een telefoon verschijnt, met vier verzonnen spelers als antwoord.',
  },
  momentsTitle: 'Voorbeeldvragen voor een avondje thuis.',
  momentsLead: 'De definitieve lijst schrijf je zelf, maar een goede avond heeft een opbouw. Deze twaalf passen bij een bank, een schaal bitterballen of pizza en een vriendengroep met een volle groepsapp.',
  moments: [
    {
      id: 'opwarmer', title: 'De opwarmer', kind: 'Groepsvragen: je antwoordt met een naam',
      hint: 'Makkelijk te beantwoorden, makkelijk om om te lachen. Niemand hoeft lang na te denken.',
      questions: [
        'Wie reageert op een datumprikker pas als iedereen al gekozen heeft?',
        'Wie stuurt de meeste spraakberichten van drie minuten in de groepsapp?',
        'Wie zegt “ik kom alleen even” en is er om twaalf uur nog?',
        'Wie weet in elk gezelschap precies wie er met wie iets heeft?',
      ],
    },
    {
      id: 'discussie', title: 'De groep beslist', kind: 'Eigen antwoorden en kleine discussies',
      hint: 'Vragen zonder goed antwoord. Reken op veel “dat meen je niet”.',
      questions: [
        'Wat hoort er altijd op tafel bij een vriendenavond: kaas en worst, pizza, chips of iets zoets?',
        'Wat is het beste moment om naar huis te gaan: voor de laatste tram, na het toetje of als de afwas al gedaan is?',
        'Welk onderwerp komt bij ons altijd terug, hoe vaak we ook zeggen dat het nu klaar is?',
        'Wie moet voortaan bepalen welke muziek er op staat?',
      ],
    },
    {
      id: 'dichterbij', title: 'Dichter bij huis', kind: 'Vragen over jullie gedeelde geschiedenis',
      hint: 'Bewaar deze voor later, als de borden leeg zijn en de sfeer ontspannen is.',
      questions: [
        'Wie zou je als eerste bellen als je fiets midden in de nacht kapot is?',
        'Wie is het minst veranderd sinds we elkaar kennen?',
        'Welke herinnering hoort bij ons: het weekendje weg in de regen, de gemiste trein, de verrassingsparty of die nacht in de keuken?',
        'Wie regelt als eerste iets leuks voor een ander als die het even zwaar heeft?',
      ],
    },
  ],
  planTitle: 'Een globaal draaiboek voor de avond.',
  planLead: 'Een voorstel om aan te passen, geen regel. De quizmaster bepaalt het tempo, dus je kunt elk onderdeel rekken of overslaan.',
  plan: [
    { time: 'Voordat iemand komt', title: 'Kies 15 tot 20 vragen', text: 'Pak een paar vragen uit elk onderdeel hierboven, voeg minstens één vraag toe over iedereen die komt en open de room. Zet de tv op het welkomstscherm met de QR-code.' },
    { time: 'Als de eerste mensen binnenkomen', title: 'Scan, kies een gezicht, pak een hapje', text: 'Iedereen scant de code of typt de roomcode in. Er wordt niets geïnstalleerd, dus wie later komt, sluit gewoon aan.' },
    { time: 'Het eerste half uur', title: 'De opwarmer', text: 'Begin met de makkelijke groepsvragen. Het doel is lachen en dat iedereen snapt hoe het stemmen werkt.' },
    { time: 'Het middenstuk', title: 'Laat de groep beslissen', text: 'Schakel over op de discussievragen. Pauzeer na een uitslag als de tafel wil napraten: dat gesprek is het beste deel.' },
    { time: 'Het slot', title: 'Dichter bij huis, en dan stoppen', text: 'Sluit af met de vragen over jullie gedeelde geschiedenis, kijk naar de hoogtepunten en stop als het nog leuk is.' },
  ],
  tipsTitle: 'Zo organiseer je een goede avond.',
  tips: [
    ['Schrijf over iedereen', 'Zorg dat elke deelnemer in minstens één vraag voorkomt, zodat niemand alleen toeschouwer is.'],
    ['Houd het vriendelijk', 'Goede vragen plagen met liefde. Als een vraag iemand stil maakt, laat je hem weg.'],
    ['Laat de tafel praten', 'De scores zijn maar een aanleiding. Zet de quiz even stil zodra het gesprek op gang komt.'],
    ['Doe eerst een proefronde', 'Roundmates is in bèta en is nog niet getest bij een echt evenement. Speel vooraf een korte ronde met de demo, voordat de gasten komen.'],
  ],
  faqTitle: 'Vragen over een vriendenavond.',
  faqLead: 'Korte antwoorden, ook over wat Roundmates niet doet.',
  faq: [
    ['Moeten mijn vrienden iets installeren?', 'Nee. Ze scannen de QR-code of typen de roomcode in de browser van hun telefoon. Je hebt geen app en geen account nodig om mee te spelen.'],
    ['Heb ik een account nodig om de avond te organiseren?', 'Meespelen kan zonder account. Een avond organiseren vraagt een quizmasteraccount. In de bèta worden aanvragen handmatig beoordeeld.'],
    ['Hoeveel vragen passen er in een avond?', 'Een redelijk startpunt is 15 tot 20 vragen voor ongeveer een uur. Houd er een paar achter de hand en stop als de energie zakt.'],
    ['En als iemand liever niet meedoet?', 'Iedereen kiest op de eigen telefoon, dus niemand hoeft iets hardop te zeggen. Meekijken naar het scherm kan ook.'],
    ['Kan ik eerst zien hoe het werkt?', 'Ja. “Probeer een ronde” opent een demo met verzonnen spelers. Je eigen vragen en de gegevens van jullie groep worden daarbij niet gebruikt.'],
  ],
  finalTitle: 'Organiseer jullie vriendenavond.',
  finalLead: 'Vraag een avond aan als quizmaster of probeer eerst een korte demoronde. Speel je al mee? Typ de roomcode.',
};

export const copies: Record<OccasionCode, OccasionCopy> = { nl: dutch, en: english, es: spanish };
export const copy: OccasionCopy = language === 'es' ? spanish : language === 'en' ? english : dutch;
