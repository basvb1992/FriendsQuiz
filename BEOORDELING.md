# Roundmates: product- en spelbeoordeling

Datum: 26 december 2026 (de sectie *Marketing en toegang* is op 28 december 2026
aangevuld met de e-mailaanmeldingen). Beoordeeld tegen de oorspronkelijke opdracht
`friends-quiz.prompt.md`, de huidige broncode, documentatie en bestaande tests.
Dit is een beoordeling van de huidige implementatie, geen garantie dat alle
apparaten, gebruikssituaties of beveiligingsrisico's zijn getest.

## Conclusie

Roundmates is geschikt voor een begeleide, besloten pilot: de kern is een
persoonlijke quiz waarin vrienden op hun telefoon stemmen en de quizmaster de
show regisseert. De feestelijke stijl en de nieuwjaarsvoorbeelden blijven
bruikbaar, maar de propositie kan ook verjaardagen en andere vriendenavonden
bedienen. De mogelijkheden gaan inmiddels verder dan de oorspronkelijke
meerderheidsquiz, met kennisvragen, volgordes en open antwoorden.

Voor brede, onbewaakte verspreiding is het product nog niet klaar. De
belangrijkste redenen zijn de uitnodigingsgebonden quizmastertoegang, het
ontbreken van aantoonbare herstelprocedures en productiemonitoring, en het
ontbreken van praktijktesten met echte apparaten en onafhankelijke groepen.
De huidige werkboom bevat veel nog niet gecommitte wijzigingen; wat lokaal is
gebouwd, staat daardoor niet automatisch op GitHub of in productie.

## Oorspronkelijke opdracht

| Onderdeel | Beoordeling en bewijs | Open punt |
| --- | --- | --- |
| Vriendennamen en meerderheid | Spelers zijn standaard antwoorden; gelijke hoogste scores winnen, stemmen tellen eenmaal en de server bepaalt de punten. Automatische tests dekken onder andere 50 gelijktijdige stemmen. | Een proef met echte telefoons en lokaal netwerk blijft nodig. |
| Quizmaster en meerdere rondes | Concepten, vragen, rondes, publiceren, herordenen, pauze, onthullen, scorebord en geschiedenis zijn aanwezig. | Onervaren quizmasters moeten de voorbereiding zelfstandig kunnen doorlopen. |
| Deelnemen en herstellen | QR of code, naam, avatar en herstel op dezelfde browser zijn aanwezig; vernieuwen is getest. | Bij wissen van browsergegevens of wisselen van apparaat is de speleridentiteit niet overdraagbaar. |
| Tv-presentatie | Aparte tv-weergave, koppeling, fullscreen en live-updates zijn aanwezig en geautomatiseerd getest. | Echte smart-tv, leesbaarheid op afstand en netwerk op locatie zijn niet aangetoond. Geen ingebouwde Chromecast/AirPlay. |
| Bonus en vraagsoorten | Unanimiteit, dubbele punten, rondevermenigvuldiger, finale, trivia, open antwoorden en volgorde worden ondersteund. | De variatie mag de eenvoudige meerderheidsregel niet verdringen; toets begrijpelijkheid met spelers. |
| Herinneringen en terugblik | Scores, ranglijst, hoogtepunten, geschiedenis en CSV bestaan; herleidbare stemmen worden bij anonieme uitslagen niet getoond. | Toets met echte groepen of de hoogtepunten leuk en herkenbaar zijn. |
| Dutch-first en jaarrond | Nederlandse en Engelse bediening bestaan; de feestelijke stijl blijft. Deze wijziging maakt de startpagina minder afhankelijk van oudejaarsavond. | Niet alle browsers en fysieke schermformaten zijn gevalideerd; geschreven quizvragen worden niet automatisch vertaald. |
| Architectuur en levering | React, .NET, SignalR, Azure Tables, Azurite, Bicep en GitHub-workflows zijn aanwezig. Serverdeadline, ETags en sessiescheiding ondersteunen herstel en consistentie. | Een werkende lokale build bewijst geen volledige cloud-release; vergelijk de werkboom met productie en commit bewust. |

## Spelarchitectuur en uitbreidbaarheid

- **Sterk:** duidelijke servergestuurde fasen, stemvalidatie, aparte kijkrollen,
  anonieme uitslagen, bewaartermijnen en een redelijk kleine infrastructuur.
  Een bestaande sessie bewaart haar eigen quizdefinitie wanneer later aan de
  bronquiz wordt gewerkt.
- **Spelregels:** de eerste stem staat vast; laat dit vóór de stem zien. De
  nieuwe spelhulp licht meerderheid, gedeelde winst, kennis en volgorde toe.
  Bonussen staan bij de vraag. Test het begrip ook bij nieuwe gebruikers.
- **Groepsgrootte:** de server beperkt een kamer tot 50 geregistreerde
  spelers; geautomatiseerde gelijktijdige stemmen zijn geen bewijs dat
  meerdere volle kamers of 50 fysieke telefoons stabiel werken.
- **Schaal en herstel:** live-updates zijn ontworpen voor één App Service-
  instantie. Horizontaal opschalen vereist een gedeelde SignalR-oplossing en
  hertesten. Exports van quizzen en scores zijn geen volledige opslagback-up.
- **Operationeel:** een lokale opslag-readinesscheck is ontwikkeld maar moet
  nog worden uitgerold en aangesloten op echte alarmering. Die check toetst
  alleen lezen van de kamertabel, niet schrijven of een volledig spel.
- **Onderhoud:** de uitgebreide spelstatus is centraal in `server/Game.cs`
  ondergebracht. Breid modi uit met contract- en regressietests; splits pas
  verantwoordelijkheden op als dat gedrag en bestaande opgeslagen sessies
  aantoonbaar behoudt.

## Marketing en toegang

- **Primaire doelgroep:** vriendengroepen met één organisator; verjaardagen,
  spelletjesavonden en feestdagen zijn logische hypothesen, geen gevalideerde
  marktsegmenten.
- **Onderscheid:** vrienden zijn zelf de antwoorden en de groep bepaalt de
  winnaar. Zet dit vóór de lange lijst met functies en leg uit dat kennisvragen
  anders werken.
- **Instap:** spelers hebben geen account of e-mailadres nodig om mee te doen;
  na afloop kunnen ze er vrijwillig een achterlaten (zie *Aanmeldingen*). Een
  quizmasteraccount vereist momenteel een uitnodiging van de beheerder; doe geen
  belofte van openbare registratie. Een tv is optioneel en internet is nodig.
- **Aanmeldingen:** na afloop van een quiz (alleen op de telefoon van de
  deelnemer) en onderaan de website kan iemand een e-mailadres achterlaten voor
  een toekomstig account en/of nieuws. Beide keuzes staan los van elkaar en
  zijn nooit vooraf aangevinkt. Nieuws geldt pas na bevestiging via een link in
  de mail (dubbele opt-in). De beheerder ziet aantallen, kan de bevestigde
  nieuwslijst en de niet-geverifieerde accountlijst exporteren en één adres
  wissen. Er is nog geen verzendtool en er bestaan nog geen deelnemersaccounts:
  het legt alleen toestemming vast. Open punten: laat privacyverklaring en
  toestemmingstekst juridisch beoordelen vóór echte verzameling; het door Azure
  beheerde maildomein staat 10 mails per uur toe, dus voor meer is een eigen
  afzenderdomein nodig; verifieer accountadressen vóór je ze mailt; vernieuw
  toestemming en voeg een afmeldlink toe aan elke campagne.
- **Vertrouwen:** vermeld eerlijk dat namen in de kamer zichtbaar zijn en de
  quizmaster kiest of stemmen anoniem zijn. Een privacyverklaring,
  contactmogelijkheid en juridisch getoetste voorwaarden zijn nog nodig vóór
  brede verspreiding, en nu e-mailadressen worden bewaard is dat extra
  belangrijk; de interne README is daarvoor geen vervanging.
- **Validatie:** laat onafhankelijke quizmasters een quiz voorbereiden en een
  groep zonder hulp deelnemen. Meet met hun toestemming voorbereidingstijd,
  aansluitproblemen en of zij de meerderheidsscore begrijpen. Er zijn nog geen
  onderbouwde conclusies over vraag, conversie, prijs of retentie.

## Geprioriteerde mijlpalen

1. **Heldere eerste ervaring — lokaal gebouwd.** Jaarronde propositie met
   feestelijke voorbeelden, eerlijke uitleg over uitnodigingen, meedoen en
   privacy, privacy-informatie direct bij het meedoen, plus speluitleg bij
   vragen. Nederlandse en Engelse routes en de spelhulp zijn automatisch getest;
   gebruiksonderzoek met echte groepen staat nog open.
2. **Begeleide pilots.** Laat minimaal drie onafhankelijke quizmasters elk met
   een groep spelen; registreer vooraf de testopzet en onverwachte problemen,
   zonder stemgegevens of contactgegevens onnodig te verzamelen. Test iOS,
   Android, tv en de echte locatieverbinding. Succescriteria en resultaten zijn
   nog niet vastgesteld.
3. **Betrouwbare operatie.** Rol de opslagcheck uit; richt doelgerichte
   monitoring en meldingen in. Test herstel van alle relevante Azure Tables in
   een geïsoleerde omgeving en documenteer hersteldoelen en kosten. Doe geen
   productierestore als oefening.
4. **Verantwoord delen.** Maak privacyverklaring, contact- en
   verwijderprocedure, incidentafhandeling, voorwaarden en beleid voor door
   gebruikers geplaatste content. Laat de toepasselijkheid juridisch beoordelen.
   Een e-mailadres wissen kan al via de link in de mail en via de beheerder;
   leg dat proces en de toestemmingstekst vast en laat ze meebeoordelen.
   Behoud privé-uitnodigingen totdat toegang en misbruikbeheersing klaar zijn.
5. **Gemeten groei.** Bepaal met pilots de doelgroep, toegangs- en prijsstrategie;
   bouw alleen daarna een passend onboarding- of registratieproces. Verzamel
   uitsluitend noodzakelijke gegevens en implementeer geen tracking zonder
   passende grondslag en transparantie.
6. **Meerdere groepen tegelijk.** Meet belasting met meerdere kamers,
   echte reconnects, langdurige sessies en gedeelde netwerken; ontwerp en test
   SignalR-schaalbaarheid, limieten en kosten vóór het aantal instanties groeit.

De fysieke pilots, privacy-/juridische beoordeling, herstelproef, monitoring en
groeikeuzes zijn bewust niet als voltooid aangemerkt.
