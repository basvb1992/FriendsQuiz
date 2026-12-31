# Pilot-checklist: een bèta-avond draaien en ervan leren

Bij issue #28 (R28, bèta-feedbackloop) en R05 (hardware- en onafhankelijke pilots) uit het productaudit. Deze checklist is afgeleid uit de paragrafen 4.3, 5.1, 8.1, 8.3 en 8.3.1 van dat audit. Er staan geen eigen feiten in: waar een keuze bij Bas ligt, staat **Besluit eigenaar**. Alle streefgetallen zijn hypotheses die Bas kan aanpassen, geen bewijs voor product-market fit.

## 1. Uitgangspunten

- Een pilot is onderzoek, geen bewijs voor onbeheerde massadistributie (audit §5.1).
- De bèta blijft op handmatige toelating. Gecontroleerde self-service (R20) komt pas na alle gates G0–G5 (audit §4.3.1).
- Privacy-first meten: geen GA4, geen advertentiepixels, geen tracking. Leren doe je met vrijwillige feedback, observatie met toestemming en de bestaande beheerpagina's.
- Geen prijsbelofte en geen checkout in de bèta. **Besluit eigenaar:** de bèta blijft gratis en onbetaald, en een prijs wordt pas publiek genoemd nadat Bas dat heeft bevestigd.
- Marketinguitgaven in de bèta: €0 voor advertenties (audit §5.1). **Besluit eigenaar:** bevestigen.

## 2. Doel van de pilotfase

Het audit stelt als fase 1 (R05, §5.1):

| Onderdeel | Doel |
| --- | --- |
| Aantal avonden | Eerst 3–5 begeleide avonden, daarna minstens 20 onafhankelijk gehoste avonden |
| Talen | Minstens 3 onafhankelijke groepen per taal (NL, EN, ES) |
| Hosts | Minstens 3 hosts die zonder aanwijzingen starten |
| Apparaten | Minstens 2 telefoon-besturingssystemen (iOS Safari en Android Chrome), echte tv plus een uitwijkmogelijkheid (alleen telefoons of HDMI) |
| Incidenten | 0 kritieke incidenten (score-, auth- of privacyfouten) |

**Besluit eigenaar:** wie de begeleide avonden zelf host en wie de onafhankelijke hosts zijn. De avonden organiseren is werk van Bas.

## 3. Voor de avond

- [ ] De host is handmatig toegelaten en heeft zelf een quiz klaar, of kiest er een.
- [ ] Twee echte telefoons, de bedoelde tv en het Wi-Fi van de locatie zijn vooraf getest. Er is een uitwijkmogelijkheid: alleen telefoons of een HDMI-laptop.
- [ ] Host en spelers weten dat meekijken en noteren vrijwillig is en hebben daarvoor toestemming gegeven. Ze mogen zelf aangeven of ze gefotografeerd of geciteerd willen worden.
- [ ] Voorgesprek met de host (5 minuten, audit §8.3):
  - Waar en wanneer organiseer je iets?
  - Wat gebruikte je tot nu toe?
  - Wat denk je dat Roundmates doet?
  - Zou je wachten op toegang?
  - Hoeveel voorbereiding heb je over voor zo'n spel?
- [ ] Laat de host zonder uitleg de homepage en de demo gebruiken en noteer waar die blijft hangen.
- [ ] Bij een onafhankelijke avond: geef geen aanwijzingen. Alleen zo weet je of een host zonder hulp kan starten.
- [ ] Bij een grote avond (20+ spelers, één tv): volg ook het [draaiboek voor de quizavond](../ops/event-night-runbook.md) (vriesbeleid, checklist en wat te doen als iets stukgaat).

## 4. Tijdens de avond: wat je observeert

Noteer met toestemming, zonder persoonlijke antwoorden of namen:

| Wat | Waarom |
| --- | --- |
| Tijd tot de eerste keuze en tot de host-start | Hoe snel is een avond gestart? |
| Aantal helpmomenten | Kan de host zelfstandig? |
| Verkeerde verwachtingen over de score | Wordt de meerderheidsregel begrepen? |
| Vraagtypes die lachen of gesprek opleveren | Wat werkt echt? |
| Uitval per browser en apparaat | Waar haken mensen af? |
| Waar de host pauzeert | Waar zit de aarzeling? |

Per avond kan de eigenaar daarnaast intern noteren (zonder persoonsgegevens): taal, gelegenheid (grof), hardwarecontext, groepsgrootte (bucket), duur, aantal helpmomenten, voltooid ja/nee en een eventuele incidentcategorie. De feedback in de app is anoniem en niet aan een avond gekoppeld; deze notities verbinden de avond met wat je later in de feedback leest.

## 5. Na afloop

### 5.1 De feedback in de app (60 seconden)

Na de finale biedt Roundmates de host en elke speler op de eigen telefoon een korte, vrijwillige en anonieme vragenlijst aan. Op het tv-scherm verschijnt die nooit, hij blokkeert niets en verschijnt per kamer en rol (host of speler) niet opnieuw nadat iemand hem heeft ingevuld of weggeklikt. Vragen (audit §8.3.1):

| Vraag | Voor wie |
| --- | --- |
| Hoe makkelijk was het om een avond te starten? (1–5) | alleen host |
| Hoe leuk vond je deze avond? (1–5) | alleen spelers |
| Zou je opnieuw spelen? (ja / misschien / nee) | beiden |
| Wat was het belangrijkste dat beter moet? (vrije tekst, max. 300 tekens) | beiden |
| Is iets niet goed gegaan of voelde iets ongemakkelijk? (ja / nee, met toelichting) | beiden |
| Hoe hoorde je van Roundmates? (via een vriend / zoeken / anders) | alleen host |

Alle vragen zijn optioneel. Vraag de host en de spelers zelf om de vragenlijst in te vullen, maar nooit tijdens het spel.

### 5.2 Nagesprek met de host (audit §8.3)

- Wat zou je volgende keer gebruiken?
- Wat kostte moeite?
- Zou je het opnieuw organiseren?
- Wat is waardevoller: kant-en-klaar, personaliseren, grote groep, AI of een leuke reveal?
- Prijsvraag: pas na 20–30 echte avonden en 10–15 interviews, en alleen als open vraag (welk bedrag zou je voor één afgeronde avond overwegen, en waarom?). Lees de voorgestelde prijs niet voor vóór de open vraag. **Besluit eigenaar:** of en wanneer deze vraag in de pilot wordt gesteld.

### 5.3 Nagesprek met een speler (audit §8.3)

- Wanneer begreep je de punten?
- Was iets ongemakkelijk?
- Zou je een eigen groep uitnodigen?
- Zijn er momenten waarop de telefoon afleidt van het contact?

## 6. De feedback lezen

Open het beheerpaneel (`/?host=admin`) en ga naar het tabblad **Feedback**. Je ziet de laatste 90 dagen.

- **Aantallen eerst.** Het paneel toont aantallen naast gemiddelden. Onder 5 antwoorden staat er geen percentage. Noem in een rapport altijd "8 van 10" en niet alleen "80%".
- **Per rol.** Hosts en spelers staan apart: gemiddelde en mediaan van de waardering, de verdeling over 1–5, de antwoorden op "opnieuw spelen" en het aantal keren dat iets misging of ongemakkelijk voelde.
- **Per taal.** Het aantal antwoorden per taal staat erbij. Vergelijk geen talen met een te kleine steekproef.
- **Bron.** De bronvraag geldt alleen voor hosts. "Niet beantwoord" wordt als ontbrekend getoond.
- **Per week.** De laatste acht weken, inclusief lege weken, zodat een rustige week ook als zodanig zichtbaar is.
- **Opmerkingen.** De vrije tekst staat nieuwste eerst, zonder kamercode. Lees alles op persoonsgegevens en verwijder een antwoord met **Verwijderen** als er namen, e-mailadressen of andere gegevens in staan (audit §8.1: vrije tekst reviewen op persoonlijke informatie). Verwijderen haalt het hele antwoord weg, ook de waardering.

Streefwaarden uit het audit (§8.1, §4.3.1 G1), hypotheses en **Besluit eigenaar**:

- minstens 80% van de vrijwillige beantwoorders zou opnieuw spelen (aantallen vermelden);
- mediaan 4 van 5 over de eerste 20 avonden.

Beperkingen om bij het lezen te onthouden:

- Het is vrijwillig, dus het zijn de mensen die zin hadden om te antwoorden. Kleine pilotsteekproeven zijn richtinggevend en geen statistisch bewijs.
- De antwoorden zijn niet aan een avond of persoon gekoppeld. Er is geen controle op dubbele inzendingen door dezelfde persoon; de server begrenst alleen hoeveel feedback één kamer per uur mag insturen (host 3, spelers 60).
- Het contact voor een vervolggesprek is bewust apart. Spelers kunnen na de finale los van deze antwoorden hun e-mailadres achterlaten via "Blijf in contact"; dat wordt niet met de feedback verbonden.

## 7. Wekelijks overzicht

Maak elke week een kort overzicht (intern, zonder persoonsgegevens). Eerst showstoppers, daarna de tijd tot plezier, dan wensen (audit §8.3.1).

- Aantallen: avonden, antwoorden van hosts en spelers, per taal.
- Drie terugkerende problemen. Terugkerende problemen gaan voor losse wensen.

| Probleem | Impact | Fix | Volgende test | Verantwoordelijke |
| --- | --- | --- | --- | --- |
| | | | | **Besluit eigenaar** |

## 8. Rapportage per 10 en per 20 hosts

- Showstoppers afzonderlijk.
- Aantallen per 10 en per 20 hosts.
- De drie taken die niet lukten.
- Welk alternatief men zou kiezen en waarom.
- Verzamel ook negatieve feedback, niet alleen van vrienden die beleefd positief zijn.

## 9. Beslisweek na 20 avonden

Na 20 voltooide avonden: de drie doorslaggevende inzichten, doorgaan, aanpassen of stoppen voor self-service, en de eerstvolgende pilotgolf. De gates G0–G5 uit het audit (§4.3.1) blijven conjunctief; **Besluit eigenaar** over de uitkomst.

## 10. Wat de app bewaart

- Per antwoord: rol (host of speler), taal, de gekozen antwoorden en vrije tekst, en het tijdstip van insturen. Niet: kamercode, sleutel, naam, e-mailadres, IP-adres, user agent of andere spelers.
- Bewaartermijn: 90 dagen. Een opruiming draait elke zes uur en verwijdert oudere antwoorden. De beheerder kan een antwoord eerder verwijderen.
- Er worden geen analyse- of advertentietrackers gebruikt.
- De bewaartermijn staat in de app bij het formulier ("Wat bewaren we?"). **Besluit eigenaar:** controleren of dezelfde termijn ook in de privacytekst op de website staat.

## 11. Open beslissingen voor de eigenaar

- [ ] Streefwaarden (≥ 80% opnieuw spelen, mediaan 4/5) bevestigen of aanpassen.
- [ ] Wie de avonden host en wie de onafhankelijke hosts zijn.
- [ ] Of de prijsvraag in de pilot wordt gesteld en vanaf hoeveel avonden.
- [ ] Bèta gratis houden en €0 advertentiebudget bevestigen.
- [ ] Verantwoordelijke per terugkerend probleem in het weekoverzicht.
- [ ] Bewaartermijn van 90 dagen bevestigen en in de privacytekst opnemen.
