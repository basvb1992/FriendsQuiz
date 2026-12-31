# Vragen voor de jurist, afwijkingen en claim-bewijsmatrix

> **Status: concept — niet getoetst door een jurist.** Gecontroleerd tegen de code op commit `db8dd2c` en `legalVersion = '2026-12-30'` (`client/src/legalContent.ts`). Dit document is het **startpunt voor de jurist/DPO**: §2 bevat de open vragen, §3 de afwijkingen tussen de publieke tekst en de code (de publieke tekst is bewust **niet** aangepast), §4 koppelt elke claim in de publieke pagina's aan bewijs in de code, §5 noemt claims op andere plekken in de app. Wat niet uit de repository te bewijzen is, staat als **onbekend** of **te controleren door owner**.

Bijbehorende documenten: [`verwerkingsregister.md`](verwerkingsregister.md) (V01–V13) · [`verwerkers-en-doorgifte.md`](verwerkers-en-doorgifte.md) (P1–P11) · [`risico-en-dpia-light.md`](risico-en-dpia-light.md) (R01–R16) · [`rechten-en-verwijderroute.md`](rechten-en-verwijderroute.md) (G01–G11) · [`incidentprocedure.md`](incidentprocedure.md) · [`README.md`](README.md).

## 1. Hoe te lezen

- **Prio:** **P0** = beantwoorden vóór livegang buiten de pilot · **P1** = vóór publieke lancering · **P2** = later/nice-to-have.
- Elke vraag noemt de feiten uit de code en een verwijzing naar de plek waar het onderbouwd staat. De jurist hoeft de code niet te lezen; de **Bron in de code**-kolom is er voor verificatie.
- De **owner** (Bas) beslist over tekst- of codewijzigingen. Dit document wijzigt niets aan de publieke pagina's.
- De publieke pagina's bestaan in NL, EN en ES met dezelfde structuur en cijfers (zie §5 voor de taalverschillen). Claims worden daarom één keer (NL) vermeld; afwijkingen per taal staan in §5.

## 2. Open vragen

### 2.1 Identiteit, rollen en contact

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q01 | **Wie is de verwerkingsverantwoordelijke?** Natuurlijk persoon, eenmanszaak (KvK) of rechtspersoon? Welke naam, vestigings- en contactgegevens moeten in de privacyverklaring (art. 13 lid 1 sub a)? | De tekst noemt alleen "de beheerder van Roundmates"; "naam en volledige gegevens … worden nog toegevoegd". Er staat geen naam, KvK-nummer of adres in de repository. | `client/src/legalContent.ts` (sectie "Wie is verantwoordelijk") | P0 |
| Q02 | **Rol van de quizmaster.** Is de quizmaster een eigen verantwoordelijke, gezamenlijk verantwoordelijke (art. 26) of verwerker van Roundmates? Is de huishoudelijke uitzondering (art. 2 lid 2 sub c AVG) van toepassing op een privé-avond, en wat bij een bedrijfsuitje, school of buurthuis? | De quizmaster kiest vragen, foto's, anonimiteit en kan een sessie verwijderen; Roundmates levert de middelen en bewaart de gegevens. De publieke tekst zegt alleen dat de quizmaster "zelf bepaalt welke vragen en foto's" in een quiz staan. | `server/Game.cs` (kamer-eigenaar), `server/HostEndpoints.cs` (`/sessions/{code}`), `client/src/legalContent.ts` | P0 |
| Q03 | **Contactadres en privacyroute.** Wat is minimaal vereist als er nog geen privacy-contactadres is (de owner heeft dit bewust "in voorbereiding" gelaten)? Volstaat tijdelijk "via de quizmaster en de contactpagina"? Kan Roundmates een rechtenverzoek van een speler faciliteren (art. 12 lid 2) zonder adres? | Er is geen adres in de code; de contactpagina zegt "algemeen contactadres nog in voorbereiding". Spelerrechten lopen nu alleen via de quizmaster (G01, G02, G10). | `client/src/legalContent.ts` (contact, "Hulp en meldingen"), `rechten-en-verwijderroute.md` | P0 |
| Q04 | **FG en DPIA.** Is een functionaris gegevensbescherming verplicht? Is een DPIA nodig (kleine schaal, mogelijk minderjarigen, geen profilering, foto's)? Klopt de screening in `risico-en-dpia-light.md` §2? | Geen FG aangesteld; geen profilering of grootschalige monitoring gevonden; wel optionele foto's van mogelijk minderjarigen. | `risico-en-dpia-light.md` | P1 |

### 2.2 Grondslagen en gegevenscategorieën

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q05 | **Grondslag per activiteit.** Bevestig of corrigeer de VOORSTELLEN per verwerkingsactiviteit: V01 account (art. 6 lid 1 b, f voor audit) · V02 naam/avatar/team (b of f) · V02 foto (a) · V03 stemmen/punten (b) · V04 quizinhoud (b) · V05/V06 hulp en feedback (b/f) · V07 pilotfeedback (a of f, of buiten AVG) · V08 Assistmate (b) · V09 nieuws en accountinteresse (a) · V10 e-mail (volgt V01/V09) · V11 aggregaten/audit (f) · V12 logs/rate limiting (f) · V13 opslag/cookies (strikt noodzakelijk/functioneel). De publieke sectie "Grondslagen" is leeg ("worden … toegevoegd"). | Zie het register per activiteit. | `verwerkingsregister.md` (rij "Rechtsgrond"), `client/src/legalContent.ts` ("Grondslagen") | P0 |
| Q06 | **Foto's van spelers: toestemming.** Is vrijwillig een optionele foto kiezen of een selfie nemen, met uitleg in de join-notitie, een geldige toestemming (art. 4 sub 11, art. 7)? Hoe kan de speler intrekken (nu alleen via de quizmaster; G02)? Is een gewone foto zonder herkenningstechniek géén bijzonder persoonsgegeven (art. 9)? | Foto is optioneel; selfiecamera via `capture="user"`; ≤ 128×128 px; zichtbaar voor iedereen in de kamer; bewaard met de sessie; geen gezichtsherkenning. | `client/src/ProfilePhoto.tsx`, `server/Quiz.cs` (`Avatar`), `client/src/App.tsx` (join-notitie), `verwerkingsregister.md` V02 | P0 |
| Q07 | **Foto's en namen van derden in quizinhoud** (herinneringsfoto's, namen in vragen, teamnamen, "uitgesloten namen"): wie is verantwoordelijk, welke grondslag, en hoe kunnen derden verwijdering vragen? | Max. 6 herinneringsfoto's per quiz (JPEG ≤ 24 576 bytes); verwijdering alleen via de quizmaster of beheerder (account intrekken en verwijderen). Quizinhoud kan naar Azure OpenAI gaan (Q13). | `server/Quiz.cs` (`ValidateMedia`), `client/src/MemoryPhoto.tsx`, `rechten-en-verwijderroute.md` scenario E | P1 |
| Q08 | **Vrije tekst en bijzondere persoonsgegevens.** Spelers en quizmasters kunnen in vrije tekst alles invullen (open antwoorden, "Zelfde antwoord", motivatie, feedback, supportchat). Is "afraden" in de voorwaarden genoeg, of zijn extra maatregelen nodig (art. 9)? De borrel-modus raakt aan alcoholgebruik. | Open-antwoordsuggesties worden door de quizmaster gemodereerd; "Zelfde antwoord"-tekst niet vóór de onthulling. Voorwaarden: "deel geen gevoelige persoonsgegevens". | `server/Game.cs` (`Suggestions`), `README.md` ("Zelfde antwoord"), `risico-en-dpia-light.md` R03, R09 | P1 |
| Q09 | **Niet-identificeerbare gegevens (art. 11).** Vallen anonieme pilotfeedback en spelers zonder account (alleen een gekozen naam) onder art. 11, zodat inzage en verwijdering per persoon niet hoeven? Moet de tekst dat uitleggen? | Pilotfeedback heeft geen kamercode, naam, e-mail of IP (partitie = UTC-dag). Spelers hebben een naam/foto, dus waarschijnlijk wél persoonsgegevens; de beheerder kan ze niet opzoeken. | `server/PilotFeedback.cs`, `server/Game.cs`, `rechten-en-verwijderroute.md` G06, G10 | P1 |

### 2.3 Minderjarigen, leeftijd en 18+

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q10 | **Leeftijdsgrens en toestemming van minderjarigen.** Moet er een leeftijdsgrens of ouderlijke toestemming komen (art. 8 AVG / art. 5 UAVG), en voor welke verwerkingen (foto, naam, account)? Wat is de rol van de quizmaster ("ouder of verzorger")? | Er is geen leeftijdsvraag, -poort of -grens in de code. De privacytekst zegt alleen dat toestemming van een ouder "nog juridisch te beoordelen" is. Quizmasters moeten een e-mailadres bevestigen en worden handmatig goedgekeurd. | `client/src/legalContent.ts` ("Kinderen en 18+"), `server/HostAccountStore.cs`, `risico-en-dpia-light.md` R01, R04 | P0 |
| Q11 | **18+ borrelcontext.** Is de huidige aanpak ("18+ is een afspraak binnen de groep: Roundmates controleert geen leeftijd") toereikend, of is een expliciete bevestiging nodig vóór het openen van een borrelquiz? Zijn er alcohol- of reclamegerelateerde regels om rekening mee te houden? | Borrelmodus zet anoniem stemmen aan; geen leeftijdsverwerking; alcohol nooit verplicht; geen drinkstraffen of consumptietracking. | `client/src/borrelContent.ts` (regels 135, 165, 193), `README.md` (Borrelavond), `risico-en-dpia-light.md` R03 | P1 |

### 2.4 Verwerkers en doorgifte

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q12 | **Azure-regio's en verwerkersovereenkomst.** Dekt de Microsoft-verwerkersvoorwaarde (DPA/Product Terms) Azure App Service, Table Storage en ACS Email, of is er iets extra's nodig? Welke regio's zijn gekozen (de owner moet dat controleren)? | `infra/` gebruikt `resourceGroup().location`; README noemt `westeurope` alleen als voorbeeld; ACS `dataLocation` = `Europe`. Geen App Insights of diagnostische instellingen. DPA-status: **te controleren door owner**. | `infra/main.bicep`, `infra/invitation-email.bicep`, `verwerkers-en-doorgifte.md` P1–P3 | P0 |
| Q13 | **Azure OpenAI buiten de EER?** De standaard-SKU is `GlobalStandard` (verwerking in een willekeurige Azure-regio). Is dat aanvaardbaar, of kiezen we `DataZoneStandard`/een vaste EU-regio? Wat is Microsoft's bewaring van prompts (abuse monitoring)? De publieke tekst zegt "hangt af van de ingestelde implementatie". Moet een quizmaster expliciet worden gewaarschuwd dat teamnamen en "uitgesloten namen" (echte personen) worden meegestuurd? | `deploymentSku` default `GlobalStandard`; model `gpt-5-mini`; geen `store`-vlag; delen van de open quiz staat standaard aan; geen mediaverwijzingen of foto's in de prompt; geen waarschuwing in de assistent-UI. | `infra/assistant.bicep`, `server/QuizAssistant.cs`, `server/AssistantDraft.cs`, `client/src/Assistant.tsx`, `verwerkers-en-doorgifte.md` P4 | P0 |
| Q14 | **YouTube, Google Cast, Spotify en willekeurige mediahosts.** Moet de privacyverklaring deze noemen (nu alleen "YouTube of een audiolink")? Is een YouTube-embed na een expliciete klik een doorgifte of een zelfstandige derde partij? Is toestemming nodig vóór het laden van het `iframe_api`-script of de Cast-SDK? Wie is verantwoordelijk voor links die een quizmaster instelt? | YouTube laadt pas na een expliciete actie (`fragmentEnabled` standaard `false`); Cast-SDK pas na druk op de cast-knop; afbeeldingen met `referrerPolicy="no-referrer"`; media-URL's moeten HTTPS zijn (geen loopback of userinfo). Wat YouTube precies opslaat of leest: **onbekend**. | `client/src/MusicFragment.tsx`, `client/src/App.tsx` (media), `client/src/cast/`, `server/Quiz.cs` (`ValidateMedia`), `verwerkers-en-doorgifte.md` P8–P11 | P1 |
| Q15 | **E-mailprovider na ACS.** ACS Email wordt volgens `docs/mail-transport.md` per 2028-09-30 stopgezet. Welke eisen (DPA, regio, bewaring van verzonden mail) gelden voor de opvolger? | Het mail-transport is een adapter (`acs` / `log` / `noop`). Bewaring van verzonden mail bij de verwerker: **onbekend**. | `server/MailTransport.cs`, `docs/mail-transport.md`, `verwerkers-en-doorgifte.md` P3 | P2 |

### 2.5 Cookies, lokale opslag en ePrivacy

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q16 | **Geen toestemmingsbanner nodig?** Bevestig dat het inlogcookie, de spelers-/host-/schermsleutels en de voorkeuren (taal, thema, schermovergangen, "assistent automatisch toepassen", geen feedbackvraag meer) onder de uitzondering voor functionele/strikt noodzakelijke opslag vallen (Tw art. 11.7a). Moet de publieke opslaglijst volledig zijn (AF-06)? | Geen analytics, advertentie of externe lettertypen. Alleen `FriendsQuiz.LocalHost` (HttpOnly, Secure, SameSite=Strict, sessiecookie) en browseropslag. | `server/Program.cs` (cookie), `verwerkingsregister.md` V13 | P1 |

### 2.6 Bewaartermijnen, rechten en incidenten

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q17 | **Zijn de termijnen proportioneel?** 90 dagen na afronden en 7 dagen zonder activiteit (sessies), 90 dagen (pilotfeedback), 14 dagen (onbevestigde nieuws- of accountaanvraag), 7 dagen (bevestigingslinks), 2 jaar (accountinteresse zonder activiteit), 35 dagen (gebruikstellers), 200 dagen (North Star). Welke onderbouwing hoort erbij (nu staat die nergens)? | Constanten: `GameStore.Serialize`, `PilotFeedbackRules.RetentionDays`, `ContactRules.PendingRetention`/`IdleRetention`, `AssistantUsage.Retention`, `NorthStarRules.RetentionDays`. Opruimtaak elke 6 uur. | `server/GameStore.cs`, `server/PilotFeedbackRules.cs`, `server/ContactConsent.cs`, `server/AssistantUsage.cs`, `server/NorthStarRules.cs` | P1 |
| Q18 | **Auditrijen.** Welke bewaartermijn is toegestaan voor auditrijen (quizmasternaam, actie, actor, tijd), en moet de quizmasternaam worden gepseudonimiseerd na verwijdering (AF-05)? | Auditrijen (`a_…`) worden nergens verwijderd; de console toont de laatste 50. | `server/HostAccountStore.cs` (`Audit`, `Delete`), `rechten-en-verwijderroute.md` G05 | P1 |
| Q19 | **Rechtenafhandeling.** Is de route "speler via quizmaster, quizmaster/aanmelder via de beheerder of maillink" voldoende, en welke identiteitscontrole is proportioneel? Geldt de reactietermijn van één maand (art. 12 lid 3) ook voor verzoeken die de quizmaster moet uitvoeren? Gelden verwijderverzoeken ook voor back-ups (er zijn geen back-ups of soft-delete)? | Zie de rechtenmatrix en scenario's A–E; geen zelfbediening voor spelers (G02) of quizmasters (G04). | `rechten-en-verwijderroute.md`, `infra/main.bicep` | P1 |
| Q20 | **Incidenten.** Zijn de beoordelingscriteria en de bericht-sjablonen voor de AP-melding (art. 33) en de betrokkenen (art. 34) bruikbaar voor één beheerder? Hoe bereik je spelers zonder contactgegevens (via de quizmaster)? Welke afspraken met quizmasters zijn nodig als hun spelers geraakt worden? | Geen contactadres, geen e-mail van spelers; wel beheertools om te beperken (account intrekken, aanvragen sluiten, sleutels roteren, assistent uitzetten). | `incidentprocedure.md`, `server/HostEndpoints.cs`, `server/AssistantBudget.cs` | P1 |

### 2.7 Voorwaarden, aansprakelijkheid en e-mail

| ID | Vraag | Feiten uit de code | Bron in de code | Prio |
|---|---|---|---|---|
| Q21 | **Aansprakelijkheid, toepasselijk recht en bevoegde rechter.** De tekst zegt dat "de juiste formulering … bij de juridische controle wordt toegevoegd". Is een uitsluiting of beperking voor deze gratis dienst in ontwikkeling houdbaar, ook tegenover consumenten? Welke disclaimer hoort bij de AI-assistent ("kan fouten bevatten") en bij het 18+-spel? | Tekst: "kunnen geen ononderbroken beschikbaarheid of bewaarde gegevens garanderen". Geen back-up of soft-delete. | `client/src/legalContent.ts` ("Beschikbaarheid en aansprakelijkheid") | P0 |
| Q22 | **Voorwaarden voor quizmasters en spelers.** Is een verwijzing in de voet van de pagina's voldoende of moeten quizmasters (bij aanvraag) en spelers (bij meedoen) de voorwaarden expliciet accepteren? Welke verplichtingen horen bij quizmasters (rechten op foto's, muziek, links; meldingen en verwijdering van inhoud; intrekken van een account)? | Er zijn alleen links naar de pagina's (`LegalLinks`); geen acceptatievinkje gevonden in de join- of aanvraagflow. De owner kan een account intrekken; er is geen beroepsprocedure. | `client/src/LegalLinks.tsx`, `client/src/App.tsx` (regel 99), `server/HostAccountStore.cs` (`Revoke`) | P1 |
| Q23 | **E-mailmarketing.** Er is alleen een opt-in voor nieuws (dubbele opt-in). Klopt het dat er geen e-mailmarketing buiten die opt-in bestaat? De toestemmingstekst zegt "nieuws, tips **en aanbiedingen**", de privacytekst alleen "nieuws" (AF-13). Is de ontvangstmail naar een niet-geverifieerd adres voor accountinteresse (alleen verwijderlink) toelaatbaar (Tw art. 11.7)? | De code kent geen functie om nieuws of vrije mail te versturen; alleen sjablonen voor bevestiging, ontvangst, accountbevestiging, goedkeuring en uitnodiging. Account- en uitnodigingsmails bevatten geen afmeld- of verwijderlink. | `server/InvitationEmail.cs`, `server/ContactMailer.cs`, `server/ContactConsent.cs` (`ConsentVersion` `2026-12-28`), `client/src/ContactSignup.tsx` (regel 48) | P1 |
| Q24 | **Taal.** De pagina's zijn drietalig (NL/EN/ES). Welke taalversie is bindend, en moet de AP-vermelding in EN/ES ("je gegevensbeschermingsautoriteit") landspecifiek blijven? | NL noemt de Autoriteit Persoonsgegevens; EN/ES zeggen "your/tu data protection authority". | `client/src/legalContent.ts` | P2 |

## 3. Afwijkingen gevonden

> Hier staan de plekken waar de publieke tekst of de claim van de app **niet** (volledig) overeenkomt met wat de code doet, of waar de tekst iets belangrijks weglaat. **Type:** **T** = tekst zegt iets anders dan de code · **B** = bevinding: ontbreekt in de tekst. De publieke tekst is niet aangepast; de owner kiest per punt tussen een tekst- of een codewijziging. **Ernst** is een inschatting, geen juridisch oordeel.

| ID | Type | Publieke tekst | Wat de code doet | Bron in de code | Ernst | Richting (owner beslist) |
|---|---|---|---|---|---|---|
| AF-01 | T | "Bij een anonieme sessie wordt niet bewaard wie wat stemde: die koppeling wordt na de puntentelling weggegooid." | `Votes`/`TypedAnswers` worden bij `reveal` gewist als `Quiz.Anonymous != false` en bij `finish` altijd. Maar bij een "alleenstaande stem" blijft `LonePick.VoterId` in het resultaat staan tot de volgende vraag (bij de laatste vraag tot de kamer verloopt; het gaat niet naar clients, alleen een `Mine`-vlag). Per-speler-aggregaten (punten) blijven. Een niet-anonieme quiz bewaart benoemde stemmen tot 90 dagen. | `server/Game.cs` (`"reveal"`, `"finish"`, `FindLonePick`, `ForViewer`, `ClearQuestion`) | Midden | Code: `VoterId` wissen bij onthulling of `finish`; of tekst: "tijdelijk" en "alleen de eigen stem is voor jezelf zichtbaar" preciseren. Zie R06. |
| AF-02 | T | "Niet-bevestigde aanvragen voor een account: verwijderd na 14 dagen." | De opruimtaak zet de aanvraag op `declined` en wist e-mail, verificatiehash en wachtwoord-hash, maar de rij (naam, weergavenaam, motivatie, taal) en een auditrij `request-expired` blijven tot een beheerder het account verwijdert. Een handmatig afgewezen aanvraag laat de wachtwoord-hash staan. Bevestigde aanvragen en aanvragen zonder e-mailadres worden niet geveegd. | `server/HostAccountEmail.cs` (`PruneVerifications`), `server/HostAccountStore.cs` (`Decide`, `Delete`) | Midden | Code: rij ook verwijderen of pseudonimiseren; of tekst: "e-mailadres en wachtwoord worden gewist; naam en motivatie blijven tot verwijdering". Zie R08, G05. |
| AF-03 | B | "Muziekfragmenten … worden afgespeeld vanaf YouTube of een audiolink. Die partij kan dan je apparaat zien." | Afbeeldingen, audio en video kunnen van willekeurige HTTPS-hosts komen; YouTube via `youtube-nocookie.com` en het script `https://www.youtube.com/iframe_api`; Spotify alleen als externe link; Google Cast-SDK op `gstatic.com` na druk op de cast-knop. Elk van deze partijen ziet het IP-adres van het apparaat. | `server/Quiz.cs` (`ValidateMedia`), `client/src/MusicFragment.tsx`, `client/src/App.tsx`, `client/src/HostDashboard.tsx`, `client/src/cast/` | Midden | Tekst uitbreiden (afbeeldingen/video van externe hosts, Cast) of host-allowlist/mediaproxy. Zie R10, P8–P11. |
| AF-04 | B | "De foto wordt in je browser verkleind … zonder camera-metadata" (profielfoto) | Voor profielfoto's dwingt de server het af (maat, JPEG-markers, WebP-opbouw). Voor **herinneringsfoto's** gebeurt het strippen van metadata **alleen in de browser**; de server controleert JPEG-begin/-einde en grootte. | `server/Quiz.cs` (`Avatar`, `ValidateMedia`), `client/src/photoCompression.ts` (`memoryProfile`), `client/src/MemoryPhoto.tsx` | Laag–midden | Server-side hercodering of markercontrole; tekst blijft juist voor profielfoto's. Zie R02. |
| AF-05 | T | Accountgegevens "verdwijnen bij het verwijderen van het account". | Auditrijen (`a_…`: quizmasternaam, actie, actor, tijd) blijven bestaan, zonder bewaartermijn, ook na "gegevens verwijderen". | `server/HostAccountStore.cs` (`Audit`, `Delete`) | Midden | Bewaartermijn instellen en/of pseudonimiseren bij verwijderen; tekst aanvullen. Zie G05, Q18. |
| AF-06 | T | Opslaglijst in "Cookies en lokale opslag" en "inlogcookie … 12 uur geldig". | In de lijst ontbreken o.a. `roundmates:quickstart:dismissed` (localStorage) en `roundmates:awake` (sessionStorage); sleutels `friendsquiz:screen:{code}`, `friendsquiz:{rol}:{code}` en `friendsquiz:display:{code}` staan er niet bij naam in (de tekst noemt "sessiesleutels … per kamer"). "12 uur" is de levensduur van het authenticatieticket; het cookie is een sessiecookie (`SignInAsync` zonder eigenschappen). Data Protection-sleutels zijn niet expliciet persistent geconfigureerd: een herstart kan sessies ongeldig maken (niet geverifieerd). | `client/src/App.tsx`, `client/src/api.ts`, `client/src/HostQuickstart.tsx`, `client/src/TvSetup.tsx`, `server/Program.cs` | Laag | Lijst volledig maken of verwijzen naar "voorkeuren en sleutels"; ticket-/cookiegeldigheid verduidelijken. Zie V13, Q16. |
| AF-07 | T | "… en eventueel contactgegevens die je zelf invult" (aanvraag quizmasteraccount). | Het huidige aanvraagformulier vraagt een **verplicht e-mailadres**; het oude veld `Contact` wordt niet meer gevraagd en bij goedkeuren/afwijzen gewist. | `server/HostAccountStore.cs` (`Request`, `Decide`), `client/src/` (aanvraagformulier) | Laag | Tekst bijwerken: e-mailadres is verplicht; "contactgegevens" schrappen. |
| AF-08 | T | "In welke Azure-regio dit wordt verwerkt hangt van de ingestelde implementatie af." | De Bicep zet `deploymentSku` standaard op `GlobalStandard` (verwerking in een willekeurige Azure-regio). Teamnamen en "uitgesloten namen" (echte personen) gaan mee als de quiz wordt gedeeld. De werkelijk gedeployde SKU/regio is **te controleren door owner**. | `infra/assistant.bicep`, `server/AssistantDraft.cs` (`Outline`), `server/QuizAssistant.cs` | Midden | Besluit `DataZoneStandard`/vaste regio; tekst concreet maken. Zie Q13, P4, R05. |
| AF-09 | B | "Een e-mailadres verwijder je zelf met de link in elke mail … Voor gegevens uit een quiz … de quizmaster … of via de contactpagina." | De contactpagina heeft geen adres of formulier voor rechtenverzoeken. Spelers kunnen alleen via de quizmaster; pilotfeedback is niet per persoon te vinden. | `client/src/legalContent.ts`, `rechten-en-verwijderroute.md` G01, G02, G06, G10 | Midden | Contactadres of formulier toevoegen (owner: bewust nog niet), tot dan de route expliciet benoemen. |
| AF-10 | B | (Niet in de tekst.) | Bij het aanvragen geeft `409 "Deze quizmasternaam is al in gebruik."` aan dat een naam bestaat (enumeratie van quizmasternamen). Bij inloggen geeft een account zonder echt wachtwoord (onbekend, uitgenodigd, aangevraagd, afgewezen, ingetrokken) altijd het generieke 401; alleen een aanvraag van vóór de wijziging die nog een eigen wachtwoordhash heeft, toont de aanvraagstatus na een correct wachtwoord. Er is een stand-in-hash tegen timingverschillen en een afkoelperiode per account na vijf fouten. | `server/HostAccountStore.cs` (`Request`, `Authenticate`), `server/HostLogin.cs` | Laag | Besluit van de owner; zie R07. |
| AF-11 | T | Assistent: "Voer geen gegevens van spelers in." | In de assistent-UI staat geen overeenkomstige waarschuwing; het vakje "Deel de geopende quiz met Assistmate" staat standaard **aan**. | `client/src/Assistant.tsx` (`share`, `forceShare`) | Midden | Waarschuwing naast het vakje en/of standaard uit; zie R05. |
| AF-12 | T | Contactpagina: "gebruik de link onderaan elke mail van Roundmates"; privacy: "Elke mail bevat links om te bevestigen, af te melden of al je gegevens te verwijderen." | Alleen de mails aan nieuws- en accountinteresse-adressen (bevestiging, ontvangst) bevatten die links. De accountbevestiging, de goedkeuringsmail en de uitnodigingsmail voor quizmasters bevatten **geen** afmeld- of verwijderlink; een quizmaster kan zijn account niet zelf verwijderen (G04). | `server/InvitationEmail.cs` (`CreateConfirmation`, `CreateReceipt` vs. `CreateAccountConfirmation`, `CreateAccountApproval`, `CreateContent`) | Laag–midden | Tekst: "de nieuws- en interessemails"; en quizmasters een verwijderroute geven. |
| AF-13 | B | Privacy: "Nieuws en accountinteresse per e-mail" (alleen "nieuws"). | De toestemmingstekst bij aanmelding en op de bevestigingspagina zegt: "nieuws, tips **en aanbiedingen**". De ontvangstmail gaat naar een **niet-geverifieerd** adres. De beheerder ziet het e-mailadres van quizmasters in `GET /accounts` (de publieke tekst zegt niet wie dat ziet). | `client/src/ContactSignup.tsx` (regel 48), `client/src/ContactLink.tsx` (regel 62), `server/InvitationEmail.cs` (`SendReceipt`), `server/HostEndpoints.cs` (`/accounts`) | Laag–midden | Toestemmingsomschrijving en privacytekst op elkaar afstemmen; zie Q23, R15. |

## 4. Claim-bewijsmatrix publieke pagina's

Legenda **Oordeel:** ✅ bevestigd in de code · 🟡 deels/afhankelijk van nuance (zie AF) · ❌ afwijking (zie AF) · ❓ onbekend of niet uit de code te bewijzen · ⚖️ juridische formulering of voornemen, geen code-claim.

### 4.1 Privacyverklaring (`/privacy/`)

| Ref | Claim (NL; EN/ES gelijkluidend) | Bewijs in de code | Oordeel |
|---|---|---|---|
| CP01 | De beheerder is verantwoordelijk; naam volgt. | Geen naam in de repository (Q01). | ❓ / ⚖️ |
| CP02 | Quizmaster bepaalt zelf welke vragen en foto's in een quiz staan. | `server/Quiz.cs`, `server/HostEndpoints.cs` (eigen quizzen) | ✅ |
| CP03 | Voor meedoen is geen account nodig; naam 1–24 tekens, avatar, optionele foto/selfie. | `server/Quiz.cs` (`PlayerName`, `Avatar`), `server/Program.cs` (`/api/rooms/{code}/join`), `client/src/ProfilePhoto.tsx` | ✅ |
| CP04 | Foto verkleind tot ≤ 128 px in de browser, zonder camera-metadata, alleen bij de sessie bewaard. | `client/src/photoCompression.ts`; server dwingt ≤ 128×128, ≤ 3072 tekens en markers af (`server/Quiz.cs`); opgeslagen in het spelerslid van de kamer (`server/Game.cs`) | ✅ (profielfoto); AF-04 voor herinneringsfoto's |
| CP05 | Antwoorden, stemmen, punten, team en joker worden verwerkt. | `server/Game.cs` | ✅ |
| CP06 | Anonieme sessie: koppeling stem↔speler na de puntentelling weggegooid. | `server/Game.cs` (`"reveal"`, `"finish"`, `FindLonePick`) | 🟡 AF-01 |
| CP07 | Sessiesleutel in de lokale opslag van de browser zodat je na herladen terugkomt. | `client/src/api.ts`, `client/src/App.tsx` (`friendsquiz:player:{code}`) | ✅ (zie AF-06 voor volledigheid) |
| CP08 | Herinneringsfoto's: spelers en schermen zien de foto zodra de vraag opent. | `server/Game.cs` (`View`), `client/src/MemoryPhoto.tsx` | ✅ |
| CP09 | Quizmasterdata: naam, weergavenaam, reden, "eventueel contactgegevens". | `server/HostAccountStore.cs` (`Request`) | 🟡 AF-07 |
| CP10 | E-mailadres, verificatie en mailstatus; van het wachtwoord alleen een hash. | `server/HostLogin.cs` (`PasswordHasher`), `server/HostAccountEmail.cs` | ✅ |
| CP11 | Quizzen, sjablonen, uitslagen en feedback verdwijnen bij het verwijderen van het account. | `server/HostAccountStore.cs` (`Delete`), `DeleteOwned` in `GameStore`, `QuizStore`, `FeedbackStore`, `SupportChat` | 🟡 AF-05 (auditrijen blijven) |
| CP12 | Quizmasters worden handmatig goedgekeurd. | `server/HostAccountStore.cs` (`Decide`, `MaxOpenRequests`) | ✅ |
| CP13 | Pilotfeedback: vrijwillig en anoniem; rol, taal, antwoorden, vrije tekst; geen kamercode, naam, e-mail, IP of browsergegevens; 90 dagen. | `server/PilotFeedback.cs`, `server/PilotFeedbackRules.cs` (`RetentionDays = 90`) | ✅ |
| CP14 | "Een rij kan dus niet aan een avond of persoon worden gekoppeld." | Partitie = UTC-dag, willekeurige GUID; geen kamercode. Bij weinig antwoorden per dag is koppeling op tijd mogelijk. | 🟡 (kleine pilot) |
| CP15 | Nieuws/accountinteresse is optioneel en staat los van de quiz en quizmaster. | `server/ContactConsent.cs` (verzoek bevat geen kamer of quiz), `client/src/ContactSignup.tsx` | ✅ |
| CP16 | Dubbele aanmelding; elke mail bevat links om te bevestigen, af te melden of te verwijderen. | `server/ContactConsent.cs`, `server/InvitationEmail.cs` (`CreateConfirmation`, `CreateReceipt`) | 🟡 AF-12 |
| CP17 | Bevestigd nieuws blijft tot afmelden/verwijderen; alleen-accountadres vervalt na 2 jaar zonder activiteit. | `server/ContactConsent.cs` (`IdleRetention` = 730 dagen), `server/ContactStore.cs` (`PurgeStale`) | ✅ |
| CP18 | Assistent: bericht + (indien aangevinkt) open quiz zonder mediaadressen naar Azure OpenAI. | `server/QuizAssistant.cs`, `server/AssistantDraft.cs` (`Outline`: geen mediaverwijzingen, geen herinneringsfoto's) | ✅ |
| CP19 | Gesprek blijft in het tabblad en wordt niet door de server gelogd; wel tokenaantallen per account. | `client/src/Assistant.tsx` (`sessionStorage`), `server/AssistantUsage.cs`, `server/AssistantBudget.cs` | ✅ |
| CP20 | "Voer geen gegevens van spelers in." | Geen waarschuwing in de assistent-UI; delen staat standaard aan. | 🟡 AF-11 |
| CP21 | Azure-regio van Azure OpenAI hangt van de implementatie af. | `infra/assistant.bicep` (`GlobalStandard`); echte regio onbekend. | 🟡 AF-08 / ❓ |
| CP22 | Hulp van beheerders: de beheerder ziet één quiz en het gesprek, nooit spelers, avonden of resultaten. | `server/QuizSupport.cs`, `server/AssistantAdminTools.cs`; beheerroutes bieden geen spelers-/sessiedata | ✅ |
| CP23 | Verwerkers: Azure App Service, Table Storage, ACS Email, Azure OpenAI. | `infra/main.bicep`, `infra/invitation-email.bicep`, `infra/assistant.bicep`, `server/Program.cs` | ✅ (regio's ❓) |
| CP24 | Muziekfragmenten via YouTube of audiolink; die partij kan je apparaat zien. | `client/src/MusicFragment.tsx`, `server/Quiz.cs` | 🟡 AF-03 |
| CP25 | Geen Google Analytics, advertentiepixels of andere trackers; geen externe lettertypen. | Geen analytics- of lettertype-URL's gevonden in `client/`; wel externe media, YouTube-script en Cast-SDK op verzoek (AF-03). | ✅ (met AF-03) |
| CP26 | Alleen noodzakelijke opslag; inlogcookie: HTTPS, niet leesbaar voor scripts, 12 uur. | `server/Program.cs` (Secure, HttpOnly, SameSite=Strict; ticket 12 uur) | 🟡 AF-06 |
| CP27 | Lokale opslag- en tabbladopslaglijst. | `client/src/*` (V13 geeft de volledige lijst) | 🟡 AF-06 |
| CP28 | Bewaartermijnen: sessies 90 dagen / 7 dagen; feedback 90 dagen; niet-bevestigde accountaanvragen verwijderd na 14 dagen; bevestigingslinks 7 dagen. | `server/GameStore.cs`, `server/PilotFeedbackRules.cs`, `server/HostAccountEmail.cs`, `server/ContactConsent.cs` | ✅ / 🟡 AF-02 (aanvraag) |
| CP29 | Rechten: inzage, correctie, verwijdering, bezwaar, klacht bij de AP; e-mailadres zelf verwijderen via maillink; quizdata via quizmaster of contactpagina. | `rechten-en-verwijderroute.md` (matrix en gaten); `server/ContactEndpoints.cs` (`/delete`) | 🟡 AF-09, AF-12 |
| CP30 | Kinderen en 18+: borrelspel alleen voor volwassenen; toestemming van ouder "nog juridisch te beoordelen". | `client/src/borrelContent.ts`; geen leeftijdscontrole in de code | ⚖️ Q10, Q11 |
| CP31 | Grondslagen volgen na de juridische controle. | Voorstellen in het register (V01–V13). | ⚖️ Q05 |

### 4.2 Spelregels en voorwaarden (`/voorwaarden/`)

| Ref | Claim | Bewijs in de code | Oordeel |
|---|---|---|---|
| CV01 | Wees aardig; geen kwetsende, discriminerende of onwettige inhoud; geen gevoelige persoonsgegevens delen; niet verstoren. | Gedragsregel; geen technische controle (alleen limieten en validatie). `server/Quiz.cs` (`QuizRules`) | ⚖️ |
| CV02 | Spelers doen vrijwillig mee; foto optioneel; alleen foto's waarvan je weet dat je ze mag gebruiken. | `client/src/ProfilePhoto.tsx`, join-notitie in `client/src/App.tsx` | ✅ |
| CV03 | Toegang met een code of QR-code; deel de code niet buiten de groep. | `server/Program.cs` (`/api/rooms/{code}/join`); `README.md` (Privacy: roomcodes geven alleen toegang tot meedoen) | ✅ |
| CV04 | Quizaccount wordt handmatig goedgekeurd en kan worden ingetrokken. | `server/HostAccountStore.cs` (`Decide`, `Revoke`) | ✅ |
| CV05 | Quizmaster is verantwoordelijk voor vragen, foto's en links; herinneringsfoto's alleen met toestemming van de afgebeelden. | Geen technische controle; tekst in `client/src/MemoryPhoto.tsx` (regel 33) | ⚖️ (AF-04 voor metadata) |
| CV06 | De quizmaster modereert voorgestelde open antwoorden vóór ze getoond worden. | `server/Game.cs` (`Suggestions`: alleen de host ziet ze in `ReviewingAnswers`; `Options = [.. Suggestions]` bij openen van het stemmen) | ✅ |
| CV07 | De quizmaster beslist of een avond anoniem is en kan een sessie verwijderen. | `server/Quiz.cs` (`Anonymous`), `server/HostEndpoints.cs` (`DELETE /sessions/{code}`) | ✅ (zie AF-01 voor wat "anoniem" betekent) |
| CV08 | Borrelspel (18+): alleen volwassenen; alcohol nooit verplicht; geen drinkstraffen. | `client/src/borrelContent.ts`, `README.md` (Borrelavond); er is geen verwerking van deelname of drankgebruik. Leeftijd wordt niet gecontroleerd. | 🟡 Q11 |
| CV09 | Assistent-voorstellen kunnen fouten bevatten; de assistent slaat niets zelf op en publiceert niets. | `client/src/Assistant.tsx` (regels 177–185: wijzigingen worden pas na zelf opslaan bewaard; "automatisch toepassen" werkt alleen in de editor) | ✅ |
| CV10 | Dienst in ontwikkeling; geen garantie op beschikbaarheid of bewaarde gegevens; exporteer wat je wilt bewaren. | Geen back-up/soft-delete (`infra/main.bicep`); export via `client/src/HostDashboard.tsx` (JSON/Excel/CSV) en `/sessions/{code}/csv` | ✅ |
| CV11 | Aansprakelijkheid en toepasselijk recht volgen na de juridische controle. | — | ⚖️ Q21 |
| CV12 | Wijzigingen: datum bovenaan toont de laatste wijziging. | `legalVersion` en `legalChrome.updated` in `client/src/legalContent.ts` | ✅ |

### 4.3 Contact en verzoeken (`/contact/`)

| Ref | Claim | Bewijs in de code | Oordeel |
|---|---|---|---|
| CC01 | E-mailadres verwijderen of afmelden via de link onderaan elke mail. | `server/ContactEndpoints.cs` (`/unsubscribe`, `/delete`), `server/InvitationEmail.cs` | 🟡 AF-12 |
| CC02 | Gegevens uit een quiz: vraag de quizmaster de sessie te verwijderen. | `server/HostEndpoints.cs` (`DELETE /sessions/{code}`), `server/Game.cs` (`"remove"`) | ✅ (G03: buiten de lobby alleen `Removed = true`) |
| CC03 | Quizmasters verwijderen zelf sessies en quizzen in hun dashboard. | `server/HostEndpoints.cs` (`DELETE /sessions/{code}`, `DELETE /quizzes/{id}`); het account zelf kan een quizmaster niet verwijderen (G04) | ✅ |
| CC04 | Quizmasteraccount aanvragen via het formulier op de inlogpagina; handmatig beoordeeld. | `server/HostEndpoints.cs` (`/account/request`), `server/HostAccountStore.cs` | ✅ |
| CC05 | Quizmasters kunnen feedback sturen en hulp vragen in hun bibliotheek. | `server/FeedbackStore.cs`, `server/QuizSupport.cs`, `server/SupportChat.cs` | ✅ |
| CC06 | Algemeen privacy-contactadres "in voorbereiding". | Bewust nog niet ingevuld (Q03). | ✅ (waar) / ⚖️ |

## 5. Claims op andere plekken in de app

Deze teksten staan buiten de drie juridische pagina's maar bevatten claims over gegevens. Ze zijn niet aangepast.

| Plek | Claim (samengevat) | Bewijs / oordeel |
|---|---|---|
| `client/src/ContactSignup.tsx` (regels ~42, 48, 66) | E-mailadres apart van naam, kamer en quiz; "nieuws, tips en aanbiedingen"; onbevestigde aanmelding vervalt na 14 dagen; accountadres 2 jaar; bevestigde aanmelding blijft. | `server/ContactConsent.cs` (verzoek bevat alleen e-mail, taal, bron, accountinteresse, marketing); termijnen ✅. "aanbiedingen": AF-13. |
| `client/src/ContactLink.tsx` (regels ~54–81) | "We bewaren je e-mailadres niet meer" na verwijderen; bevestigingslink zeven dagen. | `server/ContactStore.cs` (`Erase`), `ConfirmationValidity` ✅. Na afmelden blijft een hash-"grafsteen" (V09). |
| `client/src/App.tsx` (join-notitie, regels ~208–232) | Naam en score zichtbaar voor iedereen; foto optioneel, klein, zonder metadata, met de sessie verwijderd; sessies 90/7 dagen. | ✅ (met AF-01 voor stemmen). |
| `client/src/PilotFeedback.tsx` (regels ~145, 152) | Anoniem; alles na 90 dagen; geen analytics of advertentietrackers. | ✅ (V07, CP25). |
| `client/src/promoContent.ts` (regel ~189) | FAQ met bewaartermijnen incl. 14 dagen; "quizfoto's blijven in de opgeslagen quiz totdat die wordt verwijderd". | ✅ (V04: geen termijn voor opgeslagen quizzen; zie R02). |
| `client/src/MemoryPhoto.tsx` (regel 33) | Foto verkleind en met de quiz opgeslagen; spelers zien hem bij de vraag; deel alleen foto's met toestemming. | ✅ (AF-04: metadata alleen client-side). |
| `client/src/borrelContent.ts` (regels 135, 165, 193) | "18+ is een afspraak binnen de groep: Roundmates controleert geen leeftijd." | ✅ (geen leeftijdscontrole in de code). |
| `client/src/occasionContent.ts` (regel ~299) | Geen app of account nodig. | ✅ voor spelers; niet voor quizmasters. |
| `client/src/Facilitation.tsx` (regel ~146) | Er wordt niets over deelname of drankgebruik opgeslagen. | ✅ in dit bestand (geen netwerkaanroepen gevonden); `sessionStorage` bewaart alleen de afvinklijst per kamer (V13). |
| `client/src/DemoRound.tsx`, `MiniGameLab.tsx`, `PracticeSandbox.tsx`, `QuizPreview.tsx` | "Niets opgeslagen of verstuurd" in oefen-/demomodus. | ❓ Niet afzonderlijk bewezen. `DemoRound`, `PracticeSandbox` en `QuizPreview` importeren alleen types uit `./api`; `MiniGameLab` roept `hostApi.auth()` aan. |
| `client/src/AdminConsole.tsx` (regel ~750), `AdminPilotFeedback.tsx` (regel ~95) | Kamers ≤ 90 dagen; pilotfeedback 90 dagen. | ✅ |
| `README.md` (Privacy) | "Hosts can delete complete sessions and participant data"; anonieme sessies "discard that attribution after scoring". | ✅ / AF-01. |

### Taalverschillen NL / EN / ES

- Dezelfde cijfers en structuur in alle drie de talen (1–24 tekens, 128 px, 90 / 7 / 14 / 7 dagen, 12 uur, 2 jaar).
- NL noemt "Autoriteit Persoonsgegevens"; EN en ES zeggen "your/tu data protection authority" (Q24).
- ES gebruikt "anfitrión" voor quizmaster en mengt in de voorwaarden registers ("Sed amables" naast "Usa"); geen inhoudelijk effect, wel een redactiepunt.
- De concept-melding bovenaan (`legalChrome.draft`) is in alle talen aanwezig: de tekst is nog niet juridisch beoordeeld.
- Voor een juridische beoordeling is de NL-tekst de bron; EN/ES zijn parallelle versies (welke bindend is: Q24).

## 6. Onderhoud

Werk dit document bij als `legalContent.ts` of de code verandert (zie `README.md` §5 "Synchroon houden"). Een opgelost AF-punt krijgt de status "opgelost in commit …" in plaats van te worden verwijderd, zodat de jurist de geschiedenis ziet.
