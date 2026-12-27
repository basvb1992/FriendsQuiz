# Borrelquiz: onderzoek en uitvoering

## Wat is toegevoegd?

**Borrelavond (18+)** is een bewerkbaar sjabloon met drie rondes en twaalf
originele vragen. Het combineert groepsstemmen, voorspellingen over ervaringen,
dilemma's en een verzonnen toast. Er worden geen prompts van andere websites
overgenomen.

De bibliotheek bevat vijf borrelvoorbeelden: **Borrelavond (18+)**,
**Borrel: de huiskamerclub (18+)**, **Borrel: op avontuur (18+)**,
**Borrel: café op de hoek (18+)** en **Borrel: de finale (18+)**. Elk heeft
drie rondes met twaalf verschillende vragen en dezelfde afspraken. Kies
**Onderwerp → Borrelavond (18+)** in de sjabloonkiezer om alleen deze vijf te zien.

Daarnaast zijn er twee losse instellingen:

- **Thema: Lounge**: donkerblauw, mint en warm crème op telefoon en tv. Ook te
  gebruiken bij een gewone quiz.
- **Borrelspel (18+)**: uitleg en afspraken in de editor, de lobby en het
  spelmenu, plus een herkenningslabel tijdens vragen. De optie herschrijft
  bestaande vragen niet. Gebruik het sjabloon voor de aangepaste quizinhoud.

De interface en afspraken zijn Nederlands en Engels. Zoals bij de andere
sjablonen blijven de vragen Nederlandstalig tot de quizmaster ze zelf vertaalt.

## Zes rituelen tussen vragen

In een sociale quiz opent de quizmaster **Meer opties > Borrelrituelen (18+)**.
Kies een korte fantasietoast, ervaringsvoorspelling, dilemma, grappige begroeting,
cafefantasie of samen proosten. De opdracht verschijnt op telefoons en tv;
herladen herstelt de actieve opdracht. De host kan haar sluiten en bij de
volgende quizvraag verdwijnt ze automatisch. Tijdens een actieve vraag kan
geen ritueel worden gestart. Gewone quizzes bieden alleen de acht gewone
gespreksstarters.

Deze activiteiten hebben geen punten, timer, antwoordenregistratie of
consumptieregistratie. Passen mag altijd; een glas is niet nodig en drinken is
nooit de opdracht.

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

1. Meld je aan als goedgekeurde quizmaster en open **Kies een quizsjabloon**.
2. Kies **Gebruik Borrelavond (18+)**. Controleer de vragen op geschiktheid voor
   de groep en pas ze aan.
3. **Borrelspel (18+)** en **Lounge** staan aan. Stemmen zijn standaard anoniem.
   Ook bij een bestaande quiz zet het inschakelen van de borreloptie stemmen
   op anoniem. De quizmaster kan daarna bewust open stemmen kiezen.
4. Publiceer, start een kamer en lees de afspraken met de deelnemers door.
   Gebruik gerust alcoholvrije drankjes of helemaal geen drankje.
5. Speel de quiz normaal. De quizmaster kan pauzeren, vragen sluiten of het spel
   beëindigen. Deelnemers mogen een vraag laten verlopen: er is dan geen nieuwe
   opbrengst, maar bestaande punten worden nooit afgetrokken.

Spreek grenzen af, zet niemand onder druk en rijd niet na alcoholgebruik.
De 18+-aanduiding beschrijft de doelgroep; het is **geen leeftijdsverificatie**.
De app vraagt niet naar drankkeuze, consumptie, geboortedatum of gezondheid.

## Scores, opslag en privacy

De borreloptie verandert geen puntentelling. Meerderheidsvragen, trivia,
minigames, teams, jokers en vermenigvuldigers blijven dezelfde serverregels
gebruiken. Er bestaat geen alcoholbonus of strafpuntenmechanisme.

`Quiz.socialMode` is optioneel en standaard `false`. `Game.socialMode` wordt
door de server uit de opgeslagen quiz afgeleid. Oude quizzen blijven gewone
quizzen; geen opslagmigratie is nodig. Duplicatie en versie-1 JSON-import en
-export behouden de optie en het `lounge`-thema. Een reeds gestarte avond
verandert niet als de bronquiz later wordt aangepast.

Anoniem stemmen verbergt de koppeling tussen speler en antwoord, niet de
zichtbare namen, avatars en scores in de kamer. Het sjabloon bevat geen
gevoelige bekentenissen. Eigen vragen moeten door de quizmaster worden beoordeeld.

## Playwright-repetitie

```powershell
npx playwright test tests/borrel.spec.ts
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
- Engelse uitleg in de promopagina en quizeditor.
- zes optionele rituelen in Nederlands en Engels op host, 320px-telefoon en
  1280x720-tv, zonder punten of stemmen, met herladen en fasecontrole.

Met de vastgelegde stemmen zijn de eindscores
`[6, 6, 6, 6, 12, 12, 6, 6, 6, 6]`: samen **72 quizpunten**.
Dit is een browserrepetitie met fictieve deelnemers, geen test met echte
gebruikers, alcohol of fysieke telefoons en tv's.
