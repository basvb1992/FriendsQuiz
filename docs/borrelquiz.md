# Borrelquiz: onderzoek en uitvoering

## Wat is toegevoegd?

**Borrelavond (18+)** is een bewerkbaar sjabloon met drie rondes en twaalf
originele vragen. Het combineert groepsstemmen, voorspellingen over ervaringen,
dilemma's en een verzonnen toast. Er worden geen prompts van andere websites
overgenomen.

De bibliotheek bevat negen borrelvoorbeelden per taal, verdeeld over drie
sferen. Elk heeft drie rondes met twaalf verschillende vragen en dezelfde
afspraken. Kies **Onderwerp → Borrelavond (18+)** in de sjabloonkiezer om alleen
deze negen te zien; de **Quiztaal**-filter werkt onafhankelijk van de taal van
de interface.

| Sfeer | Nederlands | English | Español |
| --- | --- | --- | --- |
| Gezellig | Borrelavond (18+) | Social evening (18+) | Noche de reunión (18+) |
| Gezellig | Borrel: de huiskamerclub (18+) | Social: the living room club (18+) | Reunión: el club del salón (18+) |
| Gezellig | Borrel: op avontuur (18+) | Social: on an adventure (18+) | Reunión: de aventura (18+) |
| Gezellig | Borrel: café op de hoek (18+) | Social: the corner café (18+) | Reunión: el café de la esquina (18+) |
| Gezellig | Borrel: de finale (18+) | Social: the finale (18+) | Reunión: la final (18+) |
| Speels | Borrel: speelse keuzes (18+) | Social: playful choices (18+) | Reunión: elecciones juguetonas (18+) |
| Speels | Borrel: feestkenners (18+) | Social: party people (18+) | Reunión: expertos en fiestas (18+) |
| Gewaagd | Borrel: late avond (18+) | Social: late night (18+) | Reunión: noche tardía (18+) |
| Gewaagd | Borrel: hete meningen (18+) | Social: hot takes (18+) | Reunión: opiniones polémicas (18+) |

Daarnaast zijn er drie losse instellingen:

- **Thema: Lounge**: donkerblauw, mint en warm crème op telefoon en tv. Ook te
  gebruiken bij een gewone quiz.
- **Borrelspel (18+)**: uitleg en afspraken in de editor, de lobby en het
  spelmenu, plus een herkenningslabel tijdens vragen. De optie herschrijft
  bestaande vragen niet. Gebruik het sjabloon voor de aangepaste quizinhoud.
- **Sfeer van de avond** (alleen zichtbaar als Borrelspel aan staat): Gezellig,
  Speels of Gewaagd, zie hieronder. Standaard Gezellig; de sjablonen zetten de
  sfeer waar ze bij horen.

De interface en afspraken zijn Nederlands, Engels en Spaans, en de negen
sjablonen bestaan in alle drie de talen. Zoals bij de andere sjablonen blijven
eigen of bestaande vragen zoals geschreven tot de quizmaster ze zelf vertaalt.

## Drie sferen en veertien rituelen tussen vragen

In een sociale quiz opent de quizmaster **Meer opties > Borrelrituelen (18+)**.
De sfeer van de avond bepaalt hoeveel rituelen er in die lijst staan. Een
hogere sfeer voegt rituelen toe en haalt de rustigere nooit weg:

| Sfeer | Beschikbaar | Toegevoegd |
| --- | --- | --- |
| Gezellig | 8 | Fantasietoast, ervaringsvoorspelling, dilemma, grappige begroeting, cafefantasie, samen proosten, **waterronde** (met een fris drankje of water) en **veilig thuis** (afspraken over hoe iedereen thuiskomt, niemand rijdt na alcohol) |
| Speels | 11 | Complimentenronde, twee waarheden en een leugen over een verzonnen personage, een verboden woord |
| Gewaagd | 14 | Gewaagde meningen, rode en groene vlaggen voor de perfecte feestgast, een restaurantrecensie van de avond |

Gewaagd blijft mild: niets expliciets, niets over personen die aanwezig zijn en
passen mag altijd. De sfeer kan alleen in de editor worden gekozen, vóór de quiz
begint, en de server weigert een ritueel boven de gekozen sfeer.

De opdracht verschijnt op telefoons en tv;
herladen herstelt de actieve opdracht. De host kan haar sluiten en bij de
volgende quizvraag verdwijnt ze automatisch. Tijdens een actieve vraag kan
geen ritueel worden gestart. Gewone quizzes bieden alleen de acht gewone
gespreksstarters; een sociale quiz biedt die acht plus de rituelen van de sfeer.

Deze activiteiten hebben geen punten, timer, antwoordenregistratie of
consumptieregistratie. Passen mag altijd; een glas is niet nodig en drinken is
nooit de opdracht.

## Een eigen pagina voor de borrelavond

De borrelavond heeft een eigen promotiepagina op `/borrel/`, naast de gewone op
`/` (`/ontdek/` verwijst daar permanent naar door), zodat de 18+-spellen niet tussen de gewone quizpagina staan.
Bovenin beide pagina's staat een knop (**Borrelspel (18+)** op de gewone pagina,
**Gewone quiz** op de borrelpagina) om heen en weer te schakelen, en de footer
verwijst ook naar de andere pagina. De borrelpagina legt de avond uit in drie
stappen, toont de drie sferen met hun rituelen, de afspraken en de veelgestelde
vragen, en spreekt Nederlands, Engels en Spaans via dezelfde taalknoppen.

De pagina heeft geen eigen account, editor of dashboard. Haar knop leidt naar
`/?host=dashboard&topic=social`: het bestaande quizmasterdashboard met de
sjabloonkiezer vooraf gefilterd op **Borrelavond (18+)**. Bewerken, de talen en
het beheer blijven dus in dezelfde schermen als bij gewone quizzen.

## Nieuwe spellen en privacy

Prijsgevoel laat spelers een fictieve prijs schatten op basis van drie
aanwijzingen. Bliksemrangschikking laat drie historische gebeurtenissen
ordenen met pijlen. Beide zijn ook in gewone quizzes beschikbaar en leveren
uitsluitend spelpunten op.

Bij persoonlijke vragen kan de host **Geen persoonlijke uitlichting bij deze
vraag** aanvinken. Stemnamen, stemavatars en Eigenwijs-callouts verdwijnen dan
ook uit de terugblik; antwoordnamen en scores blijven zichtbaar en de
puntentelling verandert niet. Quizbrede anonimiteit blijft altijd gelden.

Na de finale kan iemand bewust een anonieme avondkaart kopieren:
groepsaantallen, gezamenlijke punten en een openbare link, zonder namen,
antwoorden, individuele scores of kamerlinks.

## Onderzoek

Geraadpleegd op 27 december 2026:

| Spelvorm | Omzetting naar Roundmates |
| --- | --- |
| Most Likely To / Wie van jullie? | Stem op een speler. De bestaande meerderheidsregel bepaalt quizpunten; gekozen worden is geen straf. |
| Never Have I Ever / Ik heb nog nooit | Voorspel wat de meeste mensen zouden antwoorden op een onschuldige ervaring. Geen verplichte persoonlijke bekentenis en geen punten voor de ervaring zelf. |
| Would You Rather / Dilemma | Kies tussen twee opties en probeer de meerderheid te voorspellen. |
| Creatieve groepsprompt | Stuur een verzonnen toast in. De quizmaster modereert de antwoorden voordat de groep erop stemt. |
| Kaart-, dobbel- en consumptiespellen | Niet omgezet: toeval of alcoholgebruik wordt geen scoremechanisme. Geen drinktempo, hoeveelheden, drinkstraffen of opdrachten om een glas leeg te drinken. |

[Drinking Dojo](https://blog.drinkingdojo.com/drinking-games-guide/) beschrijft
groepsstemmen en ervaringsvragen als sociale spelvormen en noemt alcoholvrij
spelen, grenzen afspreken en vragen overslaan. Dit is een commerciële bron voor
spelvormen, geen medisch advies.

De [NHS](https://www.nhs.uk/live-well/alcohol-advice/the-risks-of-drinking-too-much/)
beschrijft dat er geen veilig alcoholniveau is en dat snel veel drinken extra
risico's oplevert. De [Alcoholinfo-pagina over jongeren](https://www.alcoholinfo.nl/risicos-voor-jongeren/drinkadvies-jongeren/)
adviseert onder de achttien niet te drinken; voor deze bron was het zoekresultaat
beschikbaar, maar de volledige pagina gaf bij ophalen HTTP 401.

Conclusie: neem de **sociale interactie** over, niet het drinken als beloning of
straf. Dit is een borrelvariant van een quiz, geen alcoholconsumptiesimulator.

## Een avond instellen

1. Meld je aan als goedgekeurde quizmaster en open **Kies een quizsjabloon**
   (of ga via **Naar de borrelsjablonen** op `/borrel/` meteen naar het
   borrelonderwerp).
2. Kies een sjabloon, bijvoorbeeld **Gebruik Borrelavond (18+)**. Controleer de
   vragen op geschiktheid voor de groep en pas ze aan.
3. **Borrelspel (18+)** en **Lounge** staan aan. Kies onder **Spelregels** de
   **Sfeer van de avond**: Gezellig, Speels of Gewaagd. Stemmen zijn standaard
   anoniem. Ook bij een bestaande quiz zet het inschakelen van de borreloptie
   stemmen op anoniem. De quizmaster kan daarna bewust open stemmen kiezen.
4. Publiceer, start een kamer en lees de afspraken met de deelnemers door.
   Gebruik gerust alcoholvrije drankjes of helemaal geen drankje.
5. Speel de quiz normaal. De quizmaster kan pauzeren, vragen sluiten of het spel
   beëindigen. Deelnemers mogen een vraag laten verlopen: er is dan geen nieuwe
   opbrengst, maar bestaande punten worden nooit afgetrokken.

Spreek grenzen af, zet niemand onder druk en rijd niet na alcoholgebruik.
De 18+-aanduiding beschrijft de doelgroep; het is **geen leeftijdsverificatie**.
De app vraagt niet naar drankkeuze, consumptie, geboortedatum of gezondheid.

De Assistmate-assistent kent de sfeer ook: hij kan een borrelquiz opzetten of een
nog niet gestarte quiz aanpassen, inclusief de sfeer, en blijft binnen dezelfde
afspraken (geen drinkopdrachten, passen mag altijd).

## Scores, opslag en privacy

De borreloptie verandert geen puntentelling. Meerderheidsvragen, trivia,
minigames, teams, jokers en vermenigvuldigers blijven dezelfde serverregels
gebruiken. Er bestaat geen alcoholbonus of strafpuntenmechanisme. De sfeer
bepaalt alleen welke rituelen de quizmaster kan kiezen.

`Quiz.socialMode` is optioneel en standaard `false`. `Quiz.socialLevel` is de
sfeer, 1 (Gezellig), 2 (Speels) of 3 (Gewaagd), standaard 1; elke andere waarde
wordt afgewezen. `Game.socialMode` en `Game.socialLevel` worden door de server uit
de opgeslagen quiz afgeleid (`socialLevel` is 0 in een gewone quiz). Oude quizzen
blijven gewone quizzen of krijgen de zachtste sfeer; geen opslagmigratie is
nodig. Duplicatie en versie-1 JSON-import en -export behouden de opties, de sfeer
en het `lounge`-thema. Een reeds gestarte avond verandert niet als de bronquiz
later wordt aangepast.

Anoniem stemmen verbergt de koppeling tussen speler en antwoord, niet de
zichtbare namen, avatars en scores in de kamer. Het sjabloon bevat geen
gevoelige bekentenissen. Eigen vragen moeten door de quizmaster worden beoordeeld.

## Playwright-repetitie

```powershell
npx playwright test tests/borrel.spec.ts tests/borrel-page.spec.ts
```

De tests doorlopen:

- aparte thema- en borrelopties, inschakelen met anonieme stemmen,
  publiceren, herladen, dupliceren en importeren;
- compatibiliteit met quizzen zonder `socialMode`, en afwijzing van een
  onbekend thema of een verkeerd getypeerde optie;
- twaalf afzonderlijke Chromium-vensters: tien spelers, een quizmaster en een
  tv van 1920×1080, met alle twaalf sjabloonvragen;
- punten per speler na iedere vraag, een overgeslagen vraag, anonieme
  uitslagen, finale, herladen en de volledige antwoordrecap;
- Lounge-tekstcontrast van minstens 4,5:1 en onderscheid tussen winnende en
  andere balken van minstens 3:1;
- Engelse uitleg in de quizeditor en de aparte borrelpagina;
- de acht rituelen van de gezellige sfeer in Nederlands en Engels op host,
  320px-telefoon en 1280x720-tv, zonder punten of stemmen, met herladen en
  fasecontrole;
- per sfeer de rituelen die erbij horen (8, 11 en 14), de weigering van een
  gewaagder ritueel dan de sfeer, geen rituelen in een gewone quiz, en
  validatie en behoud van de sfeer bij opslaan, dupliceren en importeren;
- alle veertien rituelen passen op een telefoon van 320 px en een tv van
  1280×720 in het Spaans;
- de `/borrel/`-pagina in drie talen: dezelfde veertien rituelen als de server,
  de schakelknop heen en weer (ook op een telefoon), de knop naar de
  borrelsjablonen voor een ingelogde quizmaster en de sfeerkeuze in de editor
  met het opgeslagen gegeven in de bibliotheek.

Met de vastgelegde stemmen zijn de eindscores
`[6, 6, 6, 6, 12, 12, 6, 6, 6, 6]`: samen **72 quizpunten**.
Dit is een browserrepetitie met fictieve deelnemers, geen test met echte
gebruikers, alcohol of fysieke telefoons en tv's.

## Gelegenheidspagina's per taal

`/borrel/` is een 18+-borrelpagina en dus geen vriendenavond-equivalent. De vriendenavond bestaat in drie apart geschreven pagina's (geen vertalingen van elkaar, elk met eigen voorbeeldvragen, titel/OG en demo-link): `/vriendenavond/` (NL), `/en/game-night/` (gezellige game night) en `/es/noche-de-amigos/` (vriendenavond met sobremesa). Zij zijn echte equivalenten en vormen samen één hreflang-cluster nl/en/es met x-default naar `/vriendenavond/` (zoals de homepage naar `/`); `/borrel/` blijft onafhankelijk en heeft geen hreflang. De pagina's worden geprerenderd (`scripts/prerender-public-home.mjs`), staan met alternates in de sitemap en hebben een eigen bundelbudget. De Spaanse en Engelse tekst is nog niet door een moedertaalspreker gelezen.
