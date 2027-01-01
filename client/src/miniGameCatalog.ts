import type { MiniGameDefinition, MiniGameDifficulty, MiniGameDifficultyInfo } from './api';

// A copy of server/MiniGames.cs Library for the public practice page, which has no host session to fetch the catalog with.
// tests/minigame-lab.spec.ts compares it with GET /api/host/minigames, so it cannot drift unnoticed.
type Extra = Partial<Pick<MiniGameDifficultyInfo, 'boardSize' | 'moveLimit' | 'minimumDelayMilliseconds' | 'maximumDelayMilliseconds'>>;
const level = (id: MiniGameDifficulty, goal: number, dutch: string, english: string, spanish: string, extra: Extra = {}): MiniGameDifficultyInfo =>
  ({ id, goal, boardSize: 0, moveLimit: 0, minimumDelayMilliseconds: 0, maximumDelayMilliseconds: 0, ...extra, description: { dutch, english, spanish } });

export const miniGameLevels: readonly MiniGameDifficulty[] = ['easy', 'medium', 'hard'];

const banana = [
  level('easy', 1, 'Langere aanlooptijd en ruime reactiemarge.', 'Longer wait and a generous reaction window.', 'Más espera y un margen de reacción generoso.', { minimumDelayMilliseconds: 2500, maximumDelayMilliseconds: 5000 }),
  level('medium', 1, 'Gebalanceerde reactietijd en puntentelling.', 'Balanced reaction time and scoring.', 'Tiempo de reacción y puntuación equilibrados.', { minimumDelayMilliseconds: 2000, maximumDelayMilliseconds: 4000 }),
  level('hard', 1, 'Kortere aanlooptijd en strakkere reactiemarge.', 'Shorter wait and a tighter reaction window.', 'Menos espera y un margen de reacción más estrecho.', { minimumDelayMilliseconds: 1000, maximumDelayMilliseconds: 2500 }),
];
const clock = [
  level('easy', 1, 'Ruime marge rond de zeven seconden.', 'A generous margin around seven seconds.', 'Un margen generoso alrededor de siete segundos.'),
  level('medium', 1, 'Gebalanceerde marge rond de zeven seconden.', 'A balanced margin around seven seconds.', 'Un margen equilibrado alrededor de siete segundos.'),
  level('hard', 1, 'Kleine marge rond de zeven seconden.', 'A narrow margin around seven seconds.', 'Un margen estrecho alrededor de siete segundos.'),
];
const parade = [
  level('easy', 4, 'Onthoud vier voorwerpen; je krijgt langer kijktijd.', 'Remember four items with more study time.', 'Recuerda cuatro objetos con más tiempo para observar.', { minimumDelayMilliseconds: 10000 }),
  level('medium', 6, 'Onthoud zes voorwerpen in de standaard kijktijd.', 'Remember six items in the standard study time.', 'Recuerda seis objetos con el tiempo de observación estándar.', { minimumDelayMilliseconds: 8000 }),
  level('hard', 8, 'Onthoud acht voorwerpen met minder kijktijd.', 'Remember eight items with less study time.', 'Recuerda ocho objetos con menos tiempo para observar.', { minimumDelayMilliseconds: 6000 }),
];
const color = [
  level('easy', 4, 'Vier korte kleurvragen.', 'Four short colour challenges.', 'Cuatro retos breves de colores.'),
  level('medium', 8, 'Acht korte kleurvragen.', 'Eight short colour challenges.', 'Ocho retos breves de colores.'),
  level('hard', 12, 'Twaalf kleurvragen achter elkaar.', 'Twelve colour challenges in a row.', 'Doce retos de colores seguidos.'),
];
const odd = [
  level('easy', 6, 'Zes patronen op een overzichtelijk 3×3-bord.', 'Six patterns on a clear 3×3 board.', 'Seis patrones en un tablero claro de 3×3.', { boardSize: 3 }),
  level('medium', 10, 'Tien patronen op een 4×4-bord.', 'Ten patterns on a 4×4 board.', 'Diez patrones en un tablero de 4×4.', { boardSize: 4 }),
  level('hard', 12, 'Twaalf patronen op een dicht 5×5-bord.', 'Twelve patterns on a dense 5×5 board.', 'Doce patrones en un tablero denso de 5×5.', { boardSize: 5 }),
];
const mole = [
  level('easy', 10, 'Tien kansen op 3×3; de eend blijft langer staan.', 'Ten chances on 3×3; the duck stays longer.', 'Diez oportunidades en 3×3; el pato permanece más tiempo.', { boardSize: 3, minimumDelayMilliseconds: 3000, maximumDelayMilliseconds: 5000 }),
  level('medium', 10, 'Tien kansen op 4×4; de eend verspringt elke 1–5 seconden.', 'Ten chances on 4×4; the duck moves every 1–5 seconds.', 'Diez oportunidades en 4×4; el pato cambia cada 1–5 segundos.', { boardSize: 4, minimumDelayMilliseconds: 1000, maximumDelayMilliseconds: 5000 }),
  level('hard', 10, 'Tien kansen op 5×5; de eend verspringt elke 1–3 seconden.', 'Ten chances on 5×5; the duck moves every 1–3 seconds.', 'Diez oportunidades en 5×5; el pato cambia cada 1–3 segundos.', { boardSize: 5, minimumDelayMilliseconds: 1000, maximumDelayMilliseconds: 3000 }),
];
const socks = [
  level('easy', 3, 'Vind drie paren met twaalf kaartjes omdraaien.', 'Find three pairs with twelve card flips.', 'Encuentra tres parejas girando doce cartas.', { moveLimit: 12 }),
  level('medium', 6, 'Vind zes paren; je mag 24 kaartjes omdraaien.', 'Find six pairs; you may flip 24 cards.', 'Encuentra seis parejas; puedes girar 24 cartas.', { moveLimit: 24 }),
  level('hard', 8, 'Vind acht paren; je mag 32 kaartjes omdraaien.', 'Find eight pairs; you may flip 32 cards.', 'Encuentra ocho parejas; puedes girar 32 cartas.', { moveLimit: 32 }),
];
const maze = [
  level('easy', 1, 'Een 5×5-doolhof met maximaal honderd stappen.', 'A 5×5 maze with up to one hundred moves.', 'Un laberinto de 5×5 con hasta cien movimientos.', { boardSize: 5, moveLimit: 100 }),
  level('medium', 1, 'Een 5×5-doolhof met maximaal tachtig stappen.', 'A 5×5 maze with up to eighty moves.', 'Un laberinto de 5×5 con hasta ochenta movimientos.', { boardSize: 5, moveLimit: 80 }),
  level('hard', 1, 'Een 5×5-doolhof met maximaal 45 stappen.', 'A 5×5 maze with up to 45 moves.', 'Un laberinto de 5×5 con hasta 45 movimientos.', { boardSize: 5, moveLimit: 45 }),
];
const luggage = [
  level('easy', 5, 'Rangschik vijf koffers.', 'Arrange five suitcases.', 'Ordena cinco maletas.'),
  level('medium', 8, 'Rangschik acht koffers.', 'Arrange eight suitcases.', 'Ordena ocho maletas.'),
  level('hard', 10, 'Rangschik tien koffers.', 'Arrange ten suitcases.', 'Ordena diez maletas.'),
];
const sandwich = [
  level('easy', 5, 'Volg vijf ingrediënten in het recept.', 'Follow five ingredients in the recipe.', 'Sigue cinco ingredientes de la receta.'),
  level('medium', 8, 'Volg acht ingrediënten in de juiste volgorde.', 'Follow eight ingredients in the right order.', 'Sigue ocho ingredientes en el orden correcto.'),
  level('hard', 10, 'Volg tien ingrediënten achter elkaar.', 'Follow ten ingredients in a row.', 'Sigue diez ingredientes seguidos.'),
];
const price = [
  level('easy', 1, 'Je antwoord mag maximaal 60% afwijken van de juiste prijs om punten te verdienen.', 'Your answer can differ from the correct price by up to 60% and still earn points.', 'Tu respuesta puede diferir hasta un 60 % del precio correcto y seguir sumando puntos.'),
  level('medium', 1, 'Je antwoord mag maximaal 50% afwijken van de juiste prijs om punten te verdienen.', 'Your answer can differ from the correct price by up to 50% and still earn points.', 'Tu respuesta puede diferir hasta un 50 % del precio correcto y seguir sumando puntos.'),
  level('hard', 1, 'Je antwoord mag maximaal 30% afwijken van de juiste prijs om punten te verdienen.', 'Your answer can differ from the correct price by up to 30% and still earn points.', 'Tu respuesta puede diferir hasta un 30 % del precio correcto y seguir sumando puntos.'),
];
const blitz = [
  level('easy', 2, 'Zet twee gebeurtenissen op volgorde.', 'Order two events.', 'Ordena dos acontecimientos.'),
  level('medium', 3, 'Zet drie gebeurtenissen op volgorde.', 'Order three events.', 'Ordena tres acontecimientos.'),
  level('hard', 5, 'Zet vijf gebeurtenissen op volgorde.', 'Order five events.', 'Ordena cinco acontecimientos.'),
];

export const miniGameCatalog: readonly MiniGameDefinition[] = [
  { id: 'banana', name: 'Banaanreflex', englishName: 'Banana reflex', spanishName: 'Reflejos de plátano',
    description: 'Wacht tot de banaan verschijnt en tik dan. Te vroeg? Bananenschil! Je hebt één poging; snelle reacties verdienen 1 tot 3 punten.',
    englishDescription: 'Wait for the banana, then tap. Too early? Banana peel! One attempt; quick reactions earn 1 to 3 points.',
    spanishDescription: 'Espera a que aparezca el plátano y tócalo. ¿Demasiado pronto? ¡Resbalón! Tienes un intento; una reacción rápida vale de 1 a 3 puntos.',
    seconds: 30, difficulty: 'easy', goal: 1, minimumSeconds: 5, levels: banana },
  { id: 'clock', name: 'Zeven seconden zen', englishName: 'Seven seconds of zen', spanishName: 'Siete segundos de calma',
    description: 'Start, tel zeven seconden in je hoofd en stop. Geen klok om op te spieken. Hoe dichterbij, hoe meer punten.',
    englishDescription: 'Start, count seven seconds in your head, then stop. No clock to peek at. The closer you get, the more points you earn.',
    spanishDescription: 'Empieza, cuenta siete segundos mentalmente y para. No hay reloj que mirar. Cuanto más te acerques, más puntos obtienes.',
    seconds: 30, difficulty: 'easy', goal: 1, minimumSeconds: 15, levels: clock },
  { id: 'parade', name: 'De gekke optocht', englishName: 'The silly parade', spanishName: 'El desfile disparatado',
    description: 'Bekijk de voorwerpen. Daarna verdwijnen ze: tik ze in dezelfde volgorde. Foutjes breken de optocht niet af.',
    englishDescription: 'Study the objects. They disappear: tap them in the same order. Mistakes do not end the parade.',
    spanishDescription: 'Observa los objetos. Después desaparecen: tócalos en el mismo orden. Los errores no detienen el desfile.',
    seconds: 60, difficulty: 'medium', goal: 6, minimumSeconds: 15, levels: parade },
  { id: 'color', name: 'Kleurkolder', englishName: 'Color chaos', spanishName: 'Caos de colores',
    description: 'Het woord liegt! Kies de kleur van de inkt, niet wat het woord zegt. Dit spel vraagt kleurherkenning.',
    englishDescription: 'The word is lying! Choose the ink color, not what it says. This game requires color recognition.',
    spanishDescription: '¡La palabra miente! Elige el color de la tinta, no lo que dice la palabra. Este juego requiere distinguir colores.',
    seconds: 60, difficulty: 'medium', goal: 8, minimumSeconds: 5, levels: color },
  { id: 'odd', name: 'De vreemde eend', englishName: 'The odd duck', spanishName: 'El intruso',
    description: 'Zoek het subtiele verschil in de patronen. Elk vakjesveld heeft een eigen visuele variant; details kunnen piepklein zijn.',
    englishDescription: 'Find the subtle difference in the patterns. Every grid has its own visual variant; details can be tiny.',
    spanishDescription: 'Encuentra la diferencia sutil en los patrones. Cada cuadrícula tiene una variante visual; los detalles pueden ser diminutos.',
    seconds: 75, difficulty: 'hard', goal: 10, minimumSeconds: 5, levels: odd },
  { id: 'mole', name: 'Eend meppen', englishName: 'Duck-a-tap', spanishName: 'Atrapa al pato',
    description: 'De eend verspringt vanzelf en na elke tik. Tik de eend, niet een leeg gat. Je hebt tien kansen; het raster en de snelheid hangen af van het niveau.',
    englishDescription: 'The duck moves on its own and after each tap. Tap the duck, not an empty hole. You have ten chances; the grid and speed depend on the level.',
    spanishDescription: 'El pato cambia de lugar solo y después de cada toque. Toca al pato, no un hueco vacío. Tienes diez oportunidades; la cuadrícula y la velocidad dependen del nivel.',
    seconds: 45, difficulty: 'medium', goal: 10, minimumSeconds: 5, levels: mole },
  { id: 'socks', name: 'Sokkenchaos', englishName: 'Lost socks', spanishName: 'Calcetines perdidos',
    description: 'Draai twee kaartjes om en zoek de paren. Onthoud waar de sokken liggen; verkeerde paren blijven even zichtbaar.',
    englishDescription: 'Flip two cards and find the pairs. Remember where the socks hide; wrong pairs stay visible briefly.',
    spanishDescription: 'Da la vuelta a dos cartas y encuentra las parejas. Recuerda dónde están los calcetines; las parejas incorrectas permanecen visibles un momento.',
    seconds: 90, difficulty: 'medium', goal: 6, minimumSeconds: 5, levels: socks },
  { id: 'maze', name: 'Verdwaalde feestganger', englishName: 'Lost party guest', spanishName: 'Invitado perdido',
    description: 'Loop door het doolhof naar het feest rechtsonder. Gebruik de pijlen; muren zijn muren. Bereik het feest voor 1 tot 3 punten, met meer punten voor minder omwegen.',
    englishDescription: 'Walk through the maze to the party at the bottom right. Use the arrows; walls are walls. Reach the party for 1 to 3 points, with more points for fewer detours.',
    spanishDescription: 'Recorre el laberinto hasta la fiesta, abajo a la derecha. Usa las flechas y evita las paredes. Llegar da de 1 a 3 puntos; cuantos menos rodeos, más puntos.',
    seconds: 90, difficulty: 'hard', goal: 1, minimumSeconds: 5, levels: maze },
  { id: 'luggage', name: 'Kofferkomedie', englishName: 'Luggage shuffle', spanishName: 'Maletas revueltas',
    description: 'Tik de koffers van licht naar zwaar aan, of verplaats ze met de pijlen. Lever je volgorde in; als de tijd om is, telt wat je hebt. Ook een deels juiste volgorde verdient punten.',
    englishDescription: 'Tap the suitcases from lightest to heaviest, or move them with the arrows. Submit your order; when time runs out, what you have counts. A partly correct order also earns points.',
    spanishDescription: 'Toca las maletas de la más ligera a la más pesada, o muévelas con las flechas. Envía tu orden; si se acaba el tiempo, cuenta lo que tengas. Un orden parcialmente correcto también da puntos.',
    seconds: 60, difficulty: 'medium', goal: 8, minimumSeconds: 5, levels: luggage },
  { id: 'sandwich', name: 'Broodje bizar', englishName: 'Absurd sandwich', spanishName: 'Bocadillo absurdo',
    description: 'Bouw het denkbeeldige broodje volgens het rare recept. Tik de ingrediënten in de juiste volgorde. Een sok op brood? Alleen in dit spel!',
    englishDescription: 'Build an imaginary sandwich following the strange recipe. Tap the ingredients in order. A sock in a sandwich? Only in this game!',
    spanishDescription: 'Prepara un bocadillo imaginario siguiendo la extraña receta. Toca los ingredientes en orden. ¿Un calcetín en el bocadillo? ¡Solo en este juego!',
    seconds: 60, difficulty: 'easy', goal: 8, minimumSeconds: 5, levels: sandwich },
  { id: 'price', name: 'Prijsgevoel', englishName: 'Price sense', spanishName: 'Adivina el precio',
    description: 'Bereken de totaalprijs: tel de extra kosten bij de basisprijs op en trek de korting eraf. Bijvoorbeeld: €20 + €5 − €3 = €22. Vul één bedrag in hele euro\'s in en stuur het één keer in. Hoe dichter bij de juiste prijs, hoe meer punten. Het artikel en de prijzen zijn verzonnen.',
    englishDescription: 'Work out the total: add the extra charge to the base price and subtract the discount. For example: €20 + €5 − €3 = €22. Enter one whole-euro amount and submit it once. The closer to the correct price, the more points you earn. The item and prices are fictional.',
    spanishDescription: 'Calcula el total: suma el suplemento al precio base y resta el descuento. Por ejemplo: 20 € + 5 € − 3 € = 22 €. Introduce una cantidad en euros enteros y envíala una sola vez. Cuanto más te acerques al precio correcto, más puntos obtendrás. El artículo y los precios son ficticios.',
    seconds: 45, difficulty: 'easy', goal: 1, minimumSeconds: 5, levels: price },
  { id: 'blitz', name: 'Bliksemtijdlijn', englishName: 'Lightning timeline', spanishName: 'Cronología relámpago',
    description: 'Tik de gebeurtenissen van oud naar nieuw aan, of verplaats ze met de pijlen. Lever één keer in. Geen slepen of geluid nodig.',
    englishDescription: 'Tap the events from oldest to newest, or move them with the arrows. Submit once. No dragging or audio needed.',
    spanishDescription: 'Toca los acontecimientos del más antiguo al más reciente, o muévelos con las flechas. Envía el orden una sola vez. No hace falta arrastrar ni usar sonido.',
    seconds: 60, difficulty: 'medium', goal: 3, minimumSeconds: 5, levels: blitz },
];

export const findMiniGame = (id: string | null | undefined) => miniGameCatalog.find(game => game.id === id);
export const miniGameLevel = (game: MiniGameDefinition, id: MiniGameDifficulty) =>
  game.levels.find(entry => entry.id === id) ?? game.levels[1];
