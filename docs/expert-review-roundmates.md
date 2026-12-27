# Roundmates: onafhankelijk expertonderzoek

## Oordeel

De zes optionele uitbreidingen passen bij de bestaande spelstructuur: het scorebord toont alleen onthulde standen, de creatieve finale heeft expliciete beoordeling en de geheime finale gebruikt gewone quizvragen. Er zijn geen aangetoonde blokkades voor de bestaande single-instance opzet gevonden. Dit is geen vrijbrief voor grootschalig gebruik of een vervanging voor een echte gebruikerstest.

Tien onafhankelijke AI-reviewers bekeken de implementatie en bestaande testresultaten vanuit verschillende disciplines. Hun bevindingen zijn hieronder samengevoegd en op broncode en tests beoordeeld; voorstellen zijn niet automatisch als feiten overgenomen.

| Discipline | Belangrijkste beoordeling |
| --- | --- |
| UX | De editor vraagt bevestiging en maakt duidelijk dat opslaan nodig is; de bonus kan worden overgeslagen. Begrip in de praktijk is niet met mensen getoetst. |
| Visueel ontwerp | Hiërarchie en mobiele/TV-schaal verdienen toetsing op echte schermen; broncode alleen bewijst geen leesbaarheid op kijkafstand. |
| Toegankelijkheid | De bevestigingsstap en bijgewerkte standen konden beter worden aangekondigd. |
| Spelontwerp | Een gedeelde grootste comeback werd slechts aan één speler toegeschreven; handmatige bonuspunten blijven bewust subjectief. |
| Privacy | Reacties bevatten geen spelersnaam; onthulde scoreborddata en verborgen bonuspunten hebben aparte tests. De schermsleutel geeft ook toegang tot de TV-weergave. |
| Backend en concurrency | Een bonus wordt atomair eenmaal per speler verwerkt en finale-afronding wacht op alle beoordelingen; multi-process en opslagstoringen zijn niet afzonderlijk bewezen. |
| Frontend | De reviewer veronderstelde dat scoreboard-pollingstatus tussen effectinstanties werd gedeeld. De variabelen zijn echter lokaal per effect; die specifieke conclusie is niet overgenomen. |
| Kwaliteit en tests | Overslaan van de bonus, verbroken verbinding en gelijke comebacks waren extra relevante testgevallen. Browseremulatie is geen fysieke apparaattest. |
| Product en tekst | De productuitleg moet blijven onderscheiden tussen ondersteunde capaciteit, simulatie en daadwerkelijk gebruik; bonusbeoordeling is geen objectieve meting. |
| Architectuur en beheer | Polling kan bij fouten onnodig doorgaan; de reactielimiet is proceslokaal en kiest een partitionering vóór autorisatie. De huidige deployment is single-instance. |

## Verwerkt

1. **Gedeelde comeback:** alle spelers met dezelfde grootste positieve stijging worden genoemd. Een test behandelt een gedeelde en een afzonderlijke comeback. Zie `server/Game.cs`, `client/src/App.tsx` en `tests/moments.spec.ts`.
2. **Toegankelijk beoordelen:** de permanente bevestiging beschrijft de gekozen score, wordt aangekondigd en krijgt toetsenbordfocus; Terug brengt focus naar de beoordelingsknop. Op smalle schermen krijgen de knoppen ruimte. Zie `client/src/BonusFinale.tsx`, `client/src/bonus-finale.css` en `tests/bonus-finale.spec.ts`.
3. **Scorebord bijwerken en herstellen:** betekenisvolle wijzigingen worden kort aangekondigd zonder de hele tabel voor te lezen. Tijdelijke fouten leiden tot oplopende, begrensde wachttijden; ongeldige toegang stopt het pollen en verwijdert zichtbare standen. Herstel na offline gaan en het verwijderen van een sessie zijn getest. Zie `client/src/ScoreboardPage.tsx` en `tests/scoreboard.spec.ts`.
4. **Spelregels en controles:** de bonus overslaan is getest met zowel annuleren als bevestigen; geen bonuspunten of bonushistorie verschijnen na overslaan. Een tweede speler kan nog reageren nadat de eerste zijn reactielimiet bereikt. Zie `tests/bonus-finale.spec.ts` en `tests/reactions.spec.ts`.
5. **Eerlijke producttekst:** de website noemde de bestaande buitenbeentje-vermelding ten onrechte iets dat nog gebouwd werd. De tekst beschrijft nu de bestaande voorwaarden en noemt de animatie een illustratie. Zie `client/src/promotion.tsx`.
6. **Betere minigametest:** de sorteertest voor koffers vergeleek gewichten op gedeeltelijke tekst, waardoor bijvoorbeeld 1 en 31 door elkaar konden worden gehaald. De test gebruikt nu exacte knopnamen en een begrensd aantal verplaatsingen. Zie `tests/minigames.spec.ts`.

## Open punten en grenzen

- De scorebordlink bevat een **schermsleutel**, geen afzonderlijke sleutel met uitsluitend scorebordrechten. De interface en README waarschuwen om deze alleen met vertrouwde personen te delen. Een aparte beperkte credential vergt een verdere ontwerpkeuze.
- Reactielimieten zijn per proces en worden op basis van een aangeleverde sleutel verdeeld voordat die is geautoriseerd. Dat kan bij misbruik of meerdere instanties anders uitpakken; er is geen aangetoonde storing, maar vóór scale-out zijn gedeelde begrenzing en SignalR-scale-out nodig. Polling veroorzaakt ook bij ongewijzigde standen periodieke opslaglezingen.
- De visuele beoordeling van de bonusfinale is aangevuld met Chromium-schermafbeeldingen op 320 × 640 en 1920 × 1080; andere aspectverhoudingen, grote hoeveelheden tekst, fysieke televisies, echte schermlezers en kleuren onder uiteenlopende lichtomstandigheden zijn niet gevalideerd. De eend en reactie-overlays verdienen daarbij extra aandacht.
- De geheime finale, de scorebordtoegang en de 25 voorbeeldquizzen zijn geautomatiseerd gecontroleerd, maar niet alle mogelijke netwerkstoringen, invoercombinaties of volledige quizavonden zijn doorlopen. Een echte sessie met deelnemers en verschillende apparaten blijft aanbevolen.
- De creatieve finale berust op het oordeel van de quizmaster; spreek vooraf af hoe punten worden toegekend. Definitief bevestigde scores zijn niet aanpasbaar.

## Testbasis

Voor de review slaagden alle 86 Playwright-tests. Na de verbeteringen slaagden alle 88 tests, waaronder een scenario met tien afzonderlijke spelersvensters en aparte host- en TV-vensters. Dit zijn gesimuleerde browsers, geen tien menselijke deelnemers. Een tussentijdse volledige run had een timeout in de koffersorteertest; na correctie van de tekstvergelijking slaagde de volledige suite opnieuw.
