# Verwerkingsregister (AVG art. 30-stijl)

> **Status: concept — niet getoetst door een jurist.** Gecontroleerd tegen de code op commit `db8dd2c`. Rechtsgronden zijn **VOORSTEL** voor de jurist; niets hier is een definitieve juridische kwalificatie. Wat niet uit de repository te bewijzen is, staat als **te controleren door owner** of **onbekend**. Afwijkingen tussen code en publieke tekst staan in [`vragen-voor-jurist.md`](vragen-voor-jurist.md) (AF-nummers).

## 0. Algemeen

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Verwerkingsverantwoordelijke | **Onbekend / nog te bepalen.** De publieke tekst noemt alleen "de beheerder" en zegt dat de naam wordt toegevoegd. Natuurlijk persoon of onderneming (eenmanszaak/KvK) is een open vraag. | `client/src/legalContent.ts` (sectie "Wie is verantwoordelijk"); `vragen-voor-jurist.md` |
| Contactadres privacy | **Bewust nog niet ingevuld** ("in voorbereiding"); staat niet in de code. | `client/src/legalContent.ts` (sectie "Hulp en meldingen") |
| Functionaris gegevensbescherming | Niet aangesteld; geen aanwijzing in de repository. Of een FG verplicht is, is een vraag voor de jurist. | n.v.t. |
| Opslag | Eén Azure Storage-account (Table Storage). Tabellen: `FriendsQuizGames`, `Quizzes`, `QuizShares`, `Feedback`, `Hosts`, `Settings`, `AssistantUsage`, `Contacts`, `Support`, `SupportChat`, `AssistantBudget`, `NorthStar`, `PilotFeedback`. | `server/Program.cs` (tabelregistratie), `infra/main.bicep` |
| Regio | Niet bewezen in de repo: `infra/` gebruikt `resourceGroup().location`; README noemt `westeurope` alleen als voorbeeld. **Te controleren door owner.** | `infra/main.bicep`, `README.md` (bootstrap) |
| Rollen | *Beheerder* = Entra-account(s) in een objectID-allowlist; *quizmaster* = account met wachtwoord; *speler* = geen account, alleen naam + avatar. | `server/HostAccess.cs` (`GetAdministrator`), `server/HostAccountStore.cs` |

**Leeswijzer.** Per activiteit staan doel, betrokkenen, categorieën, bron, ontvangers/verwerkers, bewaartermijn, beveiliging, rechtsgrond (VOORSTEL) en minderjarigen. Bewaartermijnen komen uit constanten in de code; de opruimtaak draait elke 6 uur (`GameRetention` in `server/GameStore.cs`: `PurgeExpired`, `assistantUsage.Prune`, `contacts.PurgeStale`, `accounts.PruneVerifications`, plus de North Star- en pilotfeedbackopruiming).

**Gemeenschappelijke maatregelen** (gelden voor alle activiteiten tenzij anders vermeld):

- Transport: alleen HTTPS (App Service `httpsOnly`), TLS 1.2 voor het opslagaccount, FTPS uit. Bron: `infra/main.bicep`.
- Opslag: geen shared-key-toegang (`allowSharedKeyAccess false`), geen publieke blobtoegang; de app gebruikt een managed identity met de rol *Table Data Contributor*. Bron: `infra/main.bicep`.
- Alle niet-GET-verzoeken van de host en alle contactverzoeken eisen de header `X-FriendsQuiz-Request: 1` (CSRF-bescherming). Bron: `server/HostEndpoints.cs` (`RequireSameOriginRequest`), `server/ContactEndpoints.cs`.
- Rate limiting per IP-adres per minuut, in het geheugen (het IP wordt door de app niet opgeslagen). Bron: `server/Program.cs` (`options.AddPolicy(...)`, `Limit`).
- Serverlogs van de app bevatten alleen aantallen en redencodes, geen namen, e-mailadressen of kamercodes. Bron: `logger.Log*`-aanroepen in `server/*.cs` (o.a. `GameRetention`, `QuizAssistant`, `AssistantBudget`).
- Spelers-, host- en schermsleutels worden alleen als SHA-256-hash opgeslagen. Bron: `server/Game.cs` (`Tokens.Hash`).

---

## V01 Quizmaster-account: aanvraag, e-mailbevestiging, beoordeling, inloggen

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Toegang tot de quizbibliotheek en live spelen alleen voor handmatig goedgekeurde quizmasters; bevestigen van het e-mailadres; informeren over goedkeuring. | `server/HostAccountStore.cs` (`Request`, `Decide`), `server/HostAccountEmail.cs` |
| Betrokkenen | Aanvragers en quizmasters (volwassenen beoogd; leeftijd wordt **niet** gecontroleerd). | n.v.t. |
| Gegevens | Quizmasternaam (3–32 tekens `a–z 0–9 - _`), weergavenaam (1–60), **wachtwoord-hash** (ASP.NET `PasswordHasher`; wachtwoord 12–256 tekens; platte tekst niet opgeslagen), motivatie (10–300 tekens, vrije tekst), **e-mailadres (verplicht)**, taal (nl/en/es), status, tijdstippen, mailstatus, security stamp, interne eigenaarssleutel `host:<guid>`. Verificatierij (`v_…`: hash van token + vervaldatum). Auditrij (`a_…`: quizmasternaam, actie, actor, tijd). Legacy-veld `Contact` wordt niet meer gevraagd en bij goedkeuren/afwijzen gewist. | `server/HostAccountStore.cs` (`Request`, `Decide`, `Audit`, `Normalize`, `DisplayName`, `Note`) |
| Bron | De aanvrager zelf (formulier op de loginpagina); beheerder (statusbesluit). | `server/HostEndpoints.cs` (`/account/request`) |
| Ontvangers / verwerkers | Beheerder (admin-console); Azure Table Storage; e-mailverzending via ACS Email (nu), zie V10; de Assistmate-beheertools tonen quizmasternaam, weergavenaam, status, datums, `hasEmail`/`emailConfirmed` en het aanvraagbericht van openstaande aanvragen, **nooit het e-mailadres**. | `server/AssistantAdminTools.cs`, `server/InvitationEmail.cs` |
| Bewaartermijn | Bevestigingslink 7 dagen (`VerificationLifetime`); verificatierij wordt 7 dagen na vervallen verwijderd (`PruneVerifications`). Onbevestigde aanvraag ouder dan 14 dagen: status wordt `declined`, `Email`, `VerificationHash` en `PasswordHash` worden gewist, **maar de rij (naam, weergavenaam, motivatie, taal) en een auditrij blijven** tot de beheerder het account verwijdert (AF-02). Handmatig afgewezen aanvraag: e-mail en mailvelden gewist, **wachtwoord-hash blijft** tot "gegevens verwijderen". Actief account: tot verwijdering. Intrekken (alleen vanuit actief): wachtwoord-hash, security stamp en uitnodigingsversie weg; rij blijft tot "gegevens verwijderen". **Auditrijen worden nergens verwijderd** (geen bewaartermijn; AF-05). **Branch p/privacy (nog niet live):** een onbevestigde aanvraag ouder dan 14 dagen wordt met haar verificatierijen verwijderd; handmatig afwijzen wist ook de wachtwoord-hash; bij verwijderen wordt de naam in de auditrijen `#aanvraag-id`. | `server/HostAccountEmail.cs` (`PruneVerifications`, `VerificationLifetime`), `server/HostAccountStore.cs` (`Decide`, `Revoke`, `Delete`) |
| Beveiliging | Wachtwoordhash; stand-in-hash (per proces willekeurig wachtwoord) bij onbekende naam of account zonder wachtwoord (tijdsgelijkheid); per account een teller van mislukte inlogpogingen (`FailedLogins`, `LastFailedLoginUtc`, `LockedUntilUtc`: aantal en tijdstippen, geen IP-adres) met afkoelperiode van 1 tot 15 minuten, zichtbaar voor de beheerder; lijst met veelgebruikte wachtwoorden bij het kiezen van een wachtwoord; limieten `hostrequest` (4/min/IP) en `hostauth` (12/min/IP); maximaal 50 open aanvragen; sessiecookie `FriendsQuiz.LocalHost` (HttpOnly, SameSite=Strict, Secure, ticket 12 uur); handmatige goedkeuring; intrekken maakt inloggen onmogelijk. | `server/Program.cs` (cookie, limiters), `server/HostAccountStore.cs` (`Authenticate`, `MaxOpenRequests`), `server/HostLogin.cs`, `server/PasswordRules.cs` |
| Rechtsgrond (**VOORSTEL**) | Maatregelen op verzoek van de betrokkene / uitvoering van de gebruiksovereenkomst (art. 6 lid 1 b); beveiliging/audit: gerechtvaardigd belang (art. 6 lid 1 f). | — |
| Minderjarigen | Niet beoogd; geen leeftijdspoort. | `server/HostAccountStore.cs` |
| Opmerkingen | Gebruikersnaam-enumeratie via `409 "Deze quizmasternaam is al in gebruik."`; bij login volgt de aanvraagstatus pas bij een correct wachtwoord (zie risico R07). | `server/HostAccountStore.cs` (`Request`, `Authenticate`) |

### V01a Uitnodigingen en toegangscodes (beheerder)

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | De beheerder nodigt een quizmaster uit of zet een nieuwe toegangscode klaar (`invite`, `reset`). | `server/HostEndpoints.cs` (`/accounts/{name}/invite`, `/accounts/{name}/reset`), `server/HostAccountStore.cs` |
| Gegevens | Uitnodigingsrij (`i_…`) met hash van de code en vervaldatum; het adres van de ontvanger wordt **niet** opgeslagen. | `server/HostAccountStore.cs` |
| Bewaartermijn | Code 7 dagen geldig; rij verdwijnt bij accountverwijdering (`Delete` wist `i_`-rijen van het account). | `server/HostAccountStore.cs` (`Redeem`, `Delete`) |
| Rechtsgrond (**VOORSTEL**) | Art. 6 lid 1 b. | — |

---

## V02 Spelers in een kamer (live quiz)

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Meespelen: naam, avatar en team zichtbaar op tv en telefoons; speler herkennen bij herverbinden. | `server/Game.cs` (`Member`), `server/Program.cs` (`/api/rooms/{code}/join`) |
| Betrokkenen | Spelers (geen account; kunnen kinderen zijn); de quizmaster staat ook als lid (`IsHost`) in de kamer. | `server/Game.cs` |
| Gegevens | Naam (1–24 tekens, NFKC-genormaliseerd), avatar (voorinstelling óf **eigen foto** als data-URL JPEG/WebP ≤ 128×128 px en ≤ 3072 base64-tekens, zonder EXIF/XMP/commentaar; ICC-profiel toegestaan), team, spelerssleutel (alleen hash), status "verwijderd". Aanwezigheid (verbindings-ID ↔ speler-ID) staat alleen in het werkgeheugen. Emoji-reacties worden live doorgestuurd en **niet** opgeslagen. | `server/Quiz.cs` (`PlayerName`, `Avatar`, `PlainWebp`), `server/RoomPresence.cs`, `server/ReactionEndpoints.cs` |
| Bron | De speler zelf (naam, avatar, optionele foto via bestandskiezer of selfiecamera); de quizmaster (team, verwijderen). | `client/src/ProfilePhoto.tsx` (`capture="user"`), `client/src/photoCompression.ts` |
| Ontvangers / verwerkers | Alle deelnemers in dezelfde kamer en het tv-scherm (naam/avatar/foto zichtbaar voor iedereen); quizmaster; Azure (hosting/opslag); eventueel Google Cast-ontvanger (zie `verwerkers-en-doorgifte.md`). | `server/Game.cs` (`View`), `client/src/cast/` |
| Bewaartermijn | Met de kamer: **90 dagen na afronding** (`FinishedUtc` + 90 dagen) of **7 dagen na de laatste activiteit** bij een onafgeronde kamer (elke schrijfactie verlengt dat). De quizmaster kan de kamer eerder verwijderen. Verwijderen in de lobby wist de speler echt; later wordt alleen `Removed = true` gezet. | `server/GameStore.cs` (`Serialize`, `Delete`), `server/Game.cs` (`"remove"`) |
| Beveiliging | Foto-validatie op de server (maten, markers, eenvoudige WebP-opbouw); verkleinen en metadata strippen in de browser via canvas-herencodering; `Cache-Control: no-store` op scoreboard-endpoints; kamer-eigenaarcontrole; `noindex` op app-routes. | `server/Quiz.cs`, `client/src/photoCompression.ts`, `server/ScoreboardEndpoints.cs`, `server/SearchIndexing.cs` |
| Rechtsgrond (**VOORSTEL**) | Naam/avatar/team: gerechtvaardigd belang of uitvoering van de dienst (art. 6 lid 1 f/b); **foto: toestemming** (art. 6 lid 1 a), vrijwillig en optioneel. Of toestemming van minderjarigen geldig is, is een open vraag. | — |
| Minderjarigen | **Ja, mogelijk.** Geen leeftijdscontrole; het borrelspel "18+" is een afspraak binnen de groep ("Roundmates controleert geen leeftijd"). | `client/src/borrelContent.ts` (tekst "Scan de code"), `client/src/App.tsx` (join-tekst) |

---

## V03 Stemmen, antwoorden, punten en uitslag

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Spelverloop: stemmen, punten, ranglijst, hoogtepunten, mini-games, CSV-export voor de quizmaster. | `server/Game.cs`, `server/HostEndpoints.cs` (`/sessions/{code}/csv`) |
| Betrokkenen | Spelers; quizmaster. | n.v.t. |
| Gegevens | Stem (speler → antwoord), getypte antwoorden, rangschikkingen, snelle stemmen, jokergebruik, scores, streaks, beste streak, slechtste rang, aantal groepsstemmen, "alleenstaande stem"-teller (`LoneCalls`), mini-game-pogingen, voorgestelde open antwoorden, ranglijst en hoogtepunten. Bij **niet-anonieme** quizzen blijft `History` met `NamedVote` (naam + antwoord) bewaard. | `server/Game.cs` (`Votes`, `TypedAnswers`, `Scores`, `History`, `PlayedQuestion`, `NamedVote`, `LoneCalls`) |
| Anonimiteit (feitelijk) | Bij het onthullen van een vraag worden `Votes` en `TypedAnswers` gewist als `Quiz.Anonymous != false` (standaard anoniem); bij `finish` altijd. **Maar:** per-speler-aggregaten blijven, en bij een "alleenstaande stem" wordt het speler-ID (`LonePick.VoterId`) in het resultaat bewaard tot de volgende vraag; bij de laatste vraag blijft dat staan tot de kamer verloopt. Het gaat niet naar clients (alleen een `Mine`-vlag). Zie AF-01. **Branch p/privacy (nog niet live):** `VoterId` wordt gewist bij de eerstvolgende stap na de onthulling. | `server/Game.cs` (`"reveal"`, `"finish"`, `FindLonePick`, `ForViewer`, `ClearQuestion`) |
| Bron | Spelers (stemmen, antwoorden); quizmaster (besturing). | `server/Program.cs` (`/vote`, `/minigame`, `/suggestion`) |
| Ontvangers | Deelnemers zien wat de view toont (namen bij antwoorden alleen als de quiz niet anoniem is); quizmaster: CSV met positie, naam, score na de finale (met bescherming tegen formule-injectie). | `server/Game.cs` (`View`), `server/HostEndpoints.cs` |
| Bewaartermijn | Gelijk aan de kamer: 90 dagen na afronding / 7 dagen zonder activiteit. | `server/GameStore.cs` (`Serialize`) |
| Beveiliging | Zie V02; stemmen alleen met geldige sleutel. | `server/Game.cs` (`Authorize`) |
| Rechtsgrond (**VOORSTEL**) | Art. 6 lid 1 b/f (spelfunctie). | — |
| Minderjarigen | Ja, mogelijk (zie V02). | — |

---

## V04 Quizinhoud (bibliotheek, herinneringsfoto's, mediaverwijzingen)

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Quizzen opstellen, opslaan en hergebruiken; hulp van de beheerder op verzoek. | `server/QuizStore.cs`, `server/Quiz.cs` |
| Betrokkenen | Quizmasters; **derden die in vrije tekst of foto's voorkomen** (spelersnamen in vragen, "uitgesloten namen", teamnamen). | `server/Quiz.cs` (`ExcludedNames`, teams) |
| Gegevens | Titel, instellingen, rondes, vragen, antwoorden, juiste antwoorden, uitgesloten namen, teamnamen, mediabeschrijvingen (≤ 180 tekens), **mediaverwijzingen** (YouTube-link, HTTPS-link naar afbeelding/audio/video), **herinneringsfoto's** (JPEG, ≤ 24 576 bytes, max 6 per quiz). Het strippen van metadata bij herinneringsfoto's gebeurt **alleen in de browser**; de server controleert alleen JPEG-begin/-einde en grootte (AF-04). **Branch p/privacy (nog niet live):** de server haalt EXIF/XMP en andere metadata bij het opslaan weg. | `server/Quiz.cs` (`ValidateMedia`; max. 6 herinneringsfoto's), `client/src/MemoryPhoto.tsx`, `client/src/photoCompression.ts` (`memoryProfile`) |
| Bron | Quizmaster. | `server/HostEndpoints.cs` (`/quizzes`) |
| Ontvangers / verwerkers | Quizmaster; spelers zien herinneringsfoto's bij de vraag; **beheerder** als de quizmaster hulp aanzet (één gedeelde quiz + notitie ≤ 200 tekens); Azure Table Storage; **Azure OpenAI** als de quizmaster Assistmate de open quiz laat meelezen (V08); apparaten van spelers contacteren externe mediahosts bij het laden van links (AF-03). | `server/QuizStore.cs` (`MaxHelpNote`, shares), `server/QuizSupport.cs`, `client/src/App.tsx` |
| Bewaartermijn | Tot de quizmaster de quiz verwijdert of het account wordt verwijderd (dan ook gedeelde-quizrijen en supportstatus/-chat). Spelkopieën volgen V02. | `server/QuizStore.cs` (`Delete`, `DeleteOwned`), `server/HostAccountStore.cs` (`Delete`) |
| Beveiliging | Eigenaarscontrole per quiz; limieten op lengtes en aantallen; HTTPS-eis voor media; `referrerPolicy="no-referrer"` voor afbeeldingen. | `server/Quiz.cs`, `client/src/App.tsx` |
| Rechtsgrond (**VOORSTEL**) | Quizmaster: art. 6 lid 1 b. Derden in de inhoud: gerechtvaardigd belang van de quizmaster / huishoudelijke uitzondering voor privéavonden — **open vraag**. Foto's van derden: toestemming van de personen op de foto is de verantwoordelijkheid van de quizmaster (waarschuwing in de UI en voorwaarden). | `client/src/MemoryPhoto.tsx`, `client/src/legalContent.ts` |
| Minderjarigen | Mogelijk (foto's/namen van derden zijn niet gecontroleerd). | — |

---

## V05 Hulp van de beheerder en supportchat

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Een quizmaster vraagt hulp bij één quiz; chat met de beheerder. | `server/QuizSupport.cs`, `server/SupportChat.cs`, `server/SupportChatRules.cs` |
| Gegevens | Supportstatus per quiz, notitie (≤ 200 tekens), chatberichten (≤ 1000 tekens; ≤ 200 berichten en 260 rijen per gesprek), auteur-weergavenaam, tijdstippen, gelezen-markeringen. | `server/QuizStore.cs` (`MaxHelpNote`), `server/SupportChatRules.cs` (`MaxText`, `MaxMessages`, `MaxRows`) |
| Ontvangers | De beheerder ziet **één gedeelde quiz** en de chat, nooit spelers, avonden of resultaten. | `server/AssistantAdminTools.cs`, `README.md` (admin-console) |
| Bewaartermijn | Tot de quizmaster de support stopt, de quiz verwijdert of het account wordt verwijderd (`DeleteOwned`). Intrekken van een account wist de supportstatus (`ClearOwned`). | `server/SupportChat.cs` (`DeleteOwned`), `server/HostAccountStore.cs` (`Revoke`) |
| Rechtsgrond (**VOORSTEL**) | Art. 6 lid 1 b. | — |
| Minderjarigen | Niet beoogd. | — |

## V06 Feedback van quizmasters

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Idee, bug of overig melden bij de beheerder; opvolging in de backlog. | `server/FeedbackStore.cs` |
| Gegevens | Eigenaar (quizmasteraccount), categorie, titel (4–100), details (10–1500 tekens, vrije tekst), status, tijd. | `server/FeedbackStore.cs` (`Create`) |
| Bewaartermijn | Geen automatische termijn; verwijderd bij accountverwijdering (`DeleteOwned`). | `server/FeedbackStore.cs` |
| Rechtsgrond (**VOORSTEL**) | Art. 6 lid 1 b/f. | — |
| Minderjarigen | Niet beoogd. | — |

## V07 Pilot-feedback na afloop (spelers én quizmasters)

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Productverbetering na een pilotavond; vrijwillig. | `server/PilotFeedback.cs`, `client/src/PilotFeedback.tsx` |
| Gegevens | Rol, taal, beoordeling, "opnieuw spelen", verbeterpunt, problemen, vrije tekst (≤ 300 tekens; alleen getrimd, dus kan persoonsgegevens bevatten), bron. **Geen** kamercode, naam, e-mail, IP of sleutel. Rij: partitie = UTC-dag, willekeurige GUID. Vereist een geldige kamersleutel en fase GameFinished/Highlights; max 3/uur per host en 60/uur per kamer voor spelers (in het geheugen). | `server/PilotFeedback.cs`, `server/PilotFeedbackRules.cs` |
| Ontvangers | Beheerder (lezen; één antwoord verwijderen). | `server/HostEndpoints.cs` (`/admin/pilot-feedback`, `/admin/pilot-feedback/delete`) |
| Bewaartermijn | **90 dagen** (`RetentionDays = 90`), opruimtaak elke 6 uur. | `server/PilotFeedbackRules.cs`, `server/PilotFeedback.cs` (`PilotFeedbackRetention`) |
| Opmerking | Doordat het antwoord anoniem is, kan het niet aan een persoon worden gekoppeld (inzage/verwijdering op verzoek is alleen via inhoudelijk zoeken mogelijk). | — |
| Rechtsgrond (**VOORSTEL**) | Toestemming/vrijwillige deelname (art. 6 lid 1 a) of gerechtvaardigd belang (f); mogelijk valt het grotendeels buiten de AVG omdat de gegevens niet identificeerbaar zijn — **vraag aan de jurist**. | — |
| Minderjarigen | Mogelijk (spelers). | — |

## V08 Assistmate (AI-hulp, Azure OpenAI)

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Quizmasters helpen bij het opstellen van een quiz; beheerders krijgen extra beheertools. | `server/QuizAssistant.cs`, `server/AssistantAdminTools.cs` |
| Wat naar Azure OpenAI gaat | Systeemprompt met ingebouwde kennisbank; het bericht van de quizmaster (≤ 4000 tekens); gespreksgeschiedenis (≤ 20 berichten, ≤ 24 000 tekens); als het vakje "Deel de geopende quiz met Assistmate" aanstaat (**standaard aan**, `useState(true)`; een beoordelingsverzoek zet het weer aan) de **open quiz als tekstoverzicht** (≤ 40 000 tekens): titel, instellingen, **teamnamen**, bonusfinale, rondes, vragen, antwoorden, juiste antwoorden, **uitgesloten namen**; bij media alleen soort, beschrijving en starttijd — **geen mediaverwijzingen en geen herinneringsfoto's**. Voor beheerders (server-side bepaald) ook de uitkomst van beheertools: quizmasternaam, weergavenaam, status, datums, booleans over e-mail, aanvraagbericht van openstaande aanvragen, supportquizzen met notitie. | `server/QuizAssistant.cs`, `server/AssistantDraft.cs` (`Outline`), `server/AssistantAdminTools.cs` |
| Wat de app opslaat | Alleen aantallen: tokens/verzoeken per dag per account en totaal (tabel `AssistantUsage`), maandbudget in euro's en kill-switch (`AssistantBudget`). **Het gesprek wordt niet server-side bewaard**; het staat alleen in `sessionStorage` van het tabblad. Er is geen `store`-vlag gezet in de aanroep. | `server/AssistantUsage.cs`, `server/AssistantBudget.cs`, `client/src/Assistant.tsx` |
| Regio / verwerker | Eindpunt en deployment uit `FRIENDSQUIZ_ASSISTANT_ENDPOINT`/`_DEPLOYMENT`; authenticatie via managed identity (geen sleutel). Het Bicep-sjabloon zet `deploymentSku` standaard op **GlobalStandard** (verwerking in een willekeurige Azure-regio); de werkelijk gedeployde SKU en regio zijn **te controleren door owner**. Bewaring door Microsoft (abuse monitoring) is niet uit de repo af te leiden: **te controleren door owner** (Microsoft-voorwaarden). | `infra/assistant.bicep`, `server/QuizAssistant.cs` |
| Bewaartermijn | Gebruikstellers 35 dagen (`AssistantUsage.Retention`, opruimtaak 6-uurlijks). | `server/AssistantUsage.cs`, `server/GameStore.cs` (`GameRetention`) |
| Beveiliging | Dagelijkse limieten per account (30 verzoeken/400 000 tokens) en globaal (500/4 000 000) — dit zijn de standaardwaarden, de beheerder kan ze aanpassen onder *Instellingen* → *Assistmate*; maandbudget met harde stop en kill-switch; alleen ingelogde quizmasters; rate limit `assistant` (12/min/IP, aanpasbaar onder *Limieten*). | `server/AssistantLimits.cs`, `server/AssistantBudget.cs`, `server/SiteSettings.cs`, `server/Program.cs` |
| Rechtsgrond (**VOORSTEL**) | Uitvoering van de dienst op initiatief van de quizmaster (art. 6 lid 1 b); de quizmaster kan het meesturen van de quiz uitzetten. De publieke tekst vraagt om geen spelersgegevens in te voeren; in de assistent-UI (`Assistant.tsx`) is geen overeenkomstige waarschuwing gevonden, terwijl het vakje standaard aanstaat (AF-11). Branch p/privacy (nog niet live) voegt de waarschuwing onder het vakje toe. | `client/src/Assistant.tsx` (`share`, `forceShare`) |
| Minderjarigen | Niet beoogd, maar namen van derden in quizinhoud kunnen worden meegestuurd. | — |

## V09 Contactlijst: nieuws en interesse in een account

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Optioneel e-mailadres achterlaten voor nieuws (dubbele opt-in) of interesse in een account. | `server/ContactConsent.cs`, `server/ContactStore.cs`, `server/ContactEndpoints.cs` |
| Gegevens | E-mailadres (kleine letters), taal, doel (nieuws/account), bron, toestemmingsversie (`2026-12-28`), tijdstippen, bevestigingspogingen, mailstatus. Rij op hash; een wijzerrij op e-mailhash; na afmelden zonder accountinteresse wordt het adres gewist en blijft een hash-"grafsteen". Het adres wordt apart van naam, kamer en quiz bewaard. | `server/ContactConsent.cs` (`ContactRules`), `server/ContactStore.cs` |
| Bron | De betrokkene (formulier op de website of na afloop van een quiz); **een adres voor accountinteresse wordt niet geverifieerd**. | `client/src/ContactSignup.tsx`, `client/src/useContactSignup.ts` |
| Ontvangers / verwerkers | Beheerder (admin-console; export van adressen als CSV via `/admin/contacts/export`); verzendtransport (V10). | `server/HostEndpoints.cs` |
| Bewaartermijn | Onbevestigde nieuwsaanmelding: **14 dagen** (`PendingRetention`); bevestigingslink 7 dagen; bevestigd nieuws: tot afmelden/verwijderen; adres alleen voor accountinteresse of afgemeld: **2 jaar zonder activiteit** (`IdleRetention` = 730 dagen); opruimen 6-uurlijks. | `server/ContactConsent.cs` (`ContactRules`), `server/ContactStore.cs` (`PurgeStale`) |
| Beveiliging | Dubbele opt-in; honeypotveld; antwoord verraadt niet of een adres bekend is; limiet 20/min/IP en standaard max. 6 e-mails/uur (`FRIENDSQUIZ_CONTACT_HOURLY_MAIL`, 1–1000); elke mail bevat bevestig-, afmeld- en verwijderlinks; verwijderen wist adres en toestemmingen (`EraseByEmail`). | `server/ContactEndpoints.cs`, `server/ContactConsent.cs` (`MailBudget`), `server/ContactMailer.cs` |
| Rechtsgrond (**VOORSTEL**) | Toestemming (art. 6 lid 1 a; ePrivacy/Telecommunicatiewet voor nieuwsbrieven). Geen e-mailmarketing zonder bevestigde aanmelding. | — |
| Minderjarigen | Niet beoogd, geen leeftijdscontrole. | — |

## V10 E-mailverzending en mailgezondheid

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Bevestigings-, goedkeurings- en nieuwsmails versturen. | `server/MailTransport.cs`, `server/AcsMailTransport.cs`, `server/InvitationEmail.cs`, `server/ContactMailer.cs` |
| Gegevens | Ontvangeradres, onderwerp, tekst met bevestig-/afmeldlinks, mailstatusvelden op het account of de contactrij. Transport `FRIENDSQUIZ_MAIL_TRANSPORT` = `acs` \| `log` \| `noop`; het log-transport schrijft alleen onderwerp en domein van de ontvanger. Mailgezondheid in de admin-console toont alleen **aantallen** per status. | `server/MailTransport.cs`, `server/MailHealth.cs`, `server/MailHealthLog.cs` |
| Verwerker | Azure Communication Services Email (`dataLocation` = `Europe`, `userEngagementTracking` uit; Azure-beheerd domein). ACS Email wordt volgens `docs/mail-transport.md` per **2028-09-30** stopgezet; keuze van een opvolger, verwerkersovereenkomst en dataresidentie zijn nog owner-besluiten. | `infra/invitation-email.bicep`, `docs/mail-transport.md` |
| Bewaartermijn | Mailstatus volgt de bronrij (V01/V09); bewaring van verzonden mail bij de verwerker is **onbekend (te controleren door owner)**. | — |
| Rechtsgrond (**VOORSTEL**) | Volgt V01/V09. | — |

## V11 Beheeraggregaten, auditlog en beheerderstoegang

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Doel | Productinzicht (North Star), overzicht voor de beheerder, traceerbaarheid van beheeracties. | `server/NorthStar.cs`, `server/NorthStarRules.cs`, `server/AdminOverview.cs`, `server/HostAccountStore.cs` (`Audit`) |
| Gegevens | **North Star**: alleen dagtellers (aangemaakt, deelgenomen, onthuld, finale, avond, repetitie + histogram van spelersaantallen); geen kamercode, speler, host, IP of sleutel. **Overzicht**: aantallen en lijsten van accounts, quizzen en sessies uit bestaande data (spelersnamen en quizinhoud zie je daar nooit). **Auditlog**: quizmasternaam, actie, actor (Entra-objectID van de beheerder of `applicant`/`system`), tijd; de console toont de laatste 50. **Beheerderstoegang**: Entra-objectID-allowlist `FRIENDSQUIZ_HOST_OBJECT_IDS`; weergavenaam uit de Entra-claim `name`. | `server/NorthStar.cs`, `server/HostAccess.cs`, `client/src/AdminConsole.tsx` |
| Bewaartermijn | North Star: **200 dagen** (`RetentionDays`), 6-uurlijks opgeruimd. Overzicht: volgt brondata. **Auditrijen: geen termijn, ook niet na accountverwijdering** (AF-05). Branch p/privacy (nog niet live) vervangt de quizmasternaam bij verwijderen door `#aanvraag-id`. | `server/NorthStarRules.cs`, `server/HostAccountStore.cs` |
| Rechtsgrond (**VOORSTEL**) | Gerechtvaardigd belang (beveiliging, verantwoording, productverbetering; art. 6 lid 1 f). | — |
| Minderjarigen | Nee (geaggregeerd / alleen quizmasters). | — |

## V12 Technische logs, platformlogs, back-ups en rate limiting

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| App-logs | Alleen aantallen/redencodes (hoeveel kamers zijn opgeruimd, tokentellingen, foutredenen); geen namen, e-mailadressen of kamercodes. | `server/GameStore.cs` (`GameRetention`), `server/QuizAssistant.cs` |
| IP-adres | Sleutel van in-memory rate limiters (`Connection.RemoteIpAddress`); niet door de app opgeslagen. Er is geen eigen `ForwardedHeaders`-code, maar `infra/main.bicep` zet `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`, waardoor het framework de `X-Forwarded-For`-header van de App Service-proxy toepast; het admin-systeemoverzicht toont deze instelling. | `server/Program.cs` (`Limit`) |
| Platformlogs | Er is **geen** Application Insights, Log Analytics of diagnostische instelling in `infra/`. Wat App Service/Azure zelf loggen (toegangslogs, IP) en hoe lang is **te controleren door owner**. | `infra/*.bicep` |
| Back-ups | Geen soft-delete of back-up in de Bicep; herstel na verwijdering is dus niet ingericht (relevant voor "verwijderd is verwijderd"). De roadmap noemt een volledige Table-restore als open werk. | `infra/main.bicep`, `ROADMAP.md` |
| Rechtsgrond (**VOORSTEL**) | Gerechtvaardigd belang (beveiliging/stabiliteit; art. 6 lid 1 f). | — |

## V13 Lokale opslag, cookies en tokens in de browser

| Onderdeel | Inhoud | Bron in de code |
|---|---|---|
| Cookie (quizmaster) | `FriendsQuiz.LocalHost`: HttpOnly, SameSite=Strict, Secure, ticket 12 uur; `SignInAsync` zonder expliciete eigenschappen, dus een sessiecookie. Strikt noodzakelijk voor inloggen. Data Protection-sleutels zijn niet expliciet persistent geconfigureerd: een herstart kan sessies ongeldig maken. | `server/Program.cs`, `server/HostEndpoints.cs` (`/account/login`) |
| `localStorage` | `friendsquiz:language`, `roundmates:color-mode`, `friendsquiz:player:{code}` (spelerssleutel), `friendsquiz:host:{code}` en `friendsquiz:display:{code}` (sleutels op het apparaat van de quizmaster), `friendsquiz:pilot-feedback:{code}:{rol}`, `roundmates:assistant-auto-apply`, `roundmates:screen-transitions`, `roundmates:quickstart:dismissed`. | `client/src/language.ts`, `ThemeSelector.tsx`, `App.tsx`, `api.ts`, `PilotFeedback.tsx`, `Assistant.tsx`, `useRoomEffects.ts`, `HostQuickstart.tsx` |
| `sessionStorage` | `roundmates.assistant.v1` (assistentgesprek), `friendsquiz:{rol}:{code}` en `friendsquiz:screen:{code}` (sleutel uit de URL-hash resp. schermsleutel), `roundmates:awake`, `roundmates:checklist:{code}`, `roundmates:startguide:{code}`, `friendsquiz:duck:{code}`. | `client/src/App.tsx`, `api.ts`, `Assistant.tsx`, `TvSetup.tsx`, `ScoreboardPage.tsx`, `Facilitation.tsx`, `startGuideState.ts`, `DuckEasterEgg.tsx` |
| Tokens | Spelers-, host- en schermsleutels (32 willekeurige bytes) staan in de browser; de server bewaart alleen de hash. Scoreboard-link standaard 12 uur (max. 72, +2 uur na afronden). De spelerssleutel blijft op het apparaat tot een 401 of weggaan. De publieke tekst noemt niet alle bovenstaande sleutels en vermeldt "12 uur" voor een sessiecookie (AF-06). | `server/Game.cs` (`Tokens`), `server/ScoreboardToken.cs`, `client/src/App.tsx` |
| Trackers | Geen analytics-, advertentie- of trackingscripts of externe lettertypen gevonden in `client/`. Zie wel de derde partijen in `verwerkers-en-doorgifte.md` (YouTube, Google Cast, mediahosts). | `client/` (zoekopdracht naar externe URL's) |
| Rechtsgrond / ePrivacy (**VOORSTEL**) | Strikt noodzakelijk of functioneel (Telecommunicatiewet art. 11.7a, uitzondering voor functionele opslag); taal-, thema- en transitiekeuze zijn voorkeuren op verzoek van de gebruiker. **Vraag aan de jurist**: bevestigen dat er geen toestemmingsbanner nodig is. | — |
| Minderjarigen | Ja (spelers). | — |
