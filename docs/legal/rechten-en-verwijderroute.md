# Rechten van betrokkenen en verwijderroute

> **Status: concept — niet getoetst door een jurist.** Gecontroleerd tegen de code op commit `db8dd2c`. Dit document beschrijft wat **technisch nu mogelijk is** en wat **handmatig** moet, met expliciet gemarkeerde **gaten (G-nummers)**. Er is bewust **nog geen privacy-contactadres** (staat als "in voorbereiding" op de publieke contactpagina); de route "via een e-mailadres" bestaat dus nog niet. Zie ook [`verwerkingsregister.md`](verwerkingsregister.md) en [`vragen-voor-jurist.md`](vragen-voor-jurist.md).

## 1. Wie kan wat? (overzicht)

Roundmates kent vijf soorten betrokkenen. Hun route verschilt omdat spelers **geen account** hebben en de beheerder spelers/avonden bewust **niet** kan zien.

| Betrokkene | Wat is er van hen opgeslagen | Wie kan er in de app bij |
|---|---|---|
| **Speler** (geen account) | Naam, avatar/foto, stemmen/punten in een kamer (V02/V03) | De quizmaster van die avond (eigenaar van de kamer); **niet** de beheerder |
| **Quizmaster / aanvrager** | Account, e-mail, quizzen, sessies, feedback, supportchat (V01, V04–V06) | De quizmaster zelf (eigen quizzen/sessies); de beheerder (accountlijst incl. e-mailadres, status, motivatie) |
| **Aanmelder nieuws/accountinteresse** | E-mailadres + toestemming (V09) | De aanmelder via de links in elke mail; de beheerder (contactenlijst/export) |
| **Pilotfeedback-gever** | Anonieme rij (V07) | Alleen de beheerder; niet aan een persoon te koppelen |
| **Derde in quizinhoud** | Naam in vraag/teamnaam, foto in quiz (V04) | De quizmaster; (door Assistmate gezien als de quiz gedeeld wordt) |

## 2. Rechtenmatrix

Legenda: ✅ technisch ondersteund · 🟡 gedeeltelijk of handmatig · ❌ niet ondersteund (gat). "Bron" verwijst naar de code.

| Recht (AVG) | Speler | Quizmaster/aanvrager | Nieuws-/accountadres | Pilotfeedback / derden | Bron in de code |
|---|---|---|---|---|---|
| **Inzage** (art. 15) | ❌ Geen zelfbediening; de speler ziet in de sessie alleen de eigen weergave. De quizmaster kan de ranglijst als CSV exporteren (alleen positie, naam, score). Een beheerder heeft **geen** zicht op spelers (bewust) | 🟡 Eigen quizzen/sessies zichtbaar in het dashboard (`GET /api/host/quizzes`, `GET /api/host/sessions`). Accountgegevens (e-mail, weergavenaam, status, motivatie) staan in de beheerdersweergave `GET /api/host/accounts`; of de quizmaster zelf alle velden ziet is niet apart geverifieerd | 🟡 Geen zelfbediening; de beheerder ziet adres, taal, toestemmingsversie en tijdstippen (`GET /api/host/admin/contacts`, export) | ❌ Anonieme rij; niet te vinden per persoon (G06) | `server/Program.cs` (`GET /api/rooms/{code}`), `server/HostEndpoints.cs` (`/sessions/{code}/csv`, `/accounts`, `/admin/contacts`, `/admin/contacts/export`) |
| **Rectificatie** (art. 16) | 🟡 De quizmaster kan een speler hernoemen (`control` → `rename`, in de meeste fases); eigen team wijzigen kan de speler zelf (`POST /api/rooms/{code}/team`) | 🟡 Weergavenaam: `PUT /api/host/account/profile`; quizinhoud: bewerken. Een e-mailadres wijzigen heeft **geen** eindpunt (G04) | 🟡 Afmelden en opnieuw aanmelden | — | `server/Game.cs` (`"rename"`), `server/HostEndpoints.cs` (`/account/profile`) |
| **Verwijdering** (art. 17) | 🟡 Alleen via de quizmaster: sessie verwijderen (`DELETE /api/host/sessions/{code}`) of speler verwijderen (`control` → `remove`: in de **lobby** wordt de speler echt gewist; daarna alleen gemarkeerd als `Removed` en blijft het record tot de kamer verloopt — G03). Zelf kan een speler niets verwijderen (G02) | ✅ Beheerder: twee stappen (§3 scenario A). Zelf kan een quizmaster alleen eigen quizzen en sessies verwijderen; **geen zelfbediening voor het account** (G04) | ✅ Zelf via de verwijderlink in elke mail; beheerder: `POST /api/host/admin/contacts/delete` | 🟡 Pilotfeedback: beheerder kan één antwoord wissen (`POST /api/host/admin/pilot-feedback/delete`); derden: via de quizmaster (foto/naam uit de quiz) | `server/HostEndpoints.cs`, `server/HostAccountStore.cs` (`Revoke`, `Delete`), `server/ContactEndpoints.cs` (`/delete`), `server/PilotFeedback.cs` |
| **Beperking** (art. 18) | 🟡 Geen functie; de quizmaster kan een kamer verwijderen | 🟡 Intrekken van het account (`DELETE /accounts/{name}`) blokkeert inloggen en wist wachtwoord-hash; quizzen blijven bestaan | 🟡 Afmelden (blijft als "grafsteen"-hash staan zodat er niet opnieuw gemaild wordt) | — | `server/HostAccountStore.cs` (`Revoke`), `server/ContactStore.cs` |
| **Bezwaar** (art. 21) | 🟡 Handmatig via de quizmaster | 🟡 Handmatig via de beheerder | ✅ Afmelden | — | — |
| **Dataportabiliteit** (art. 20) | ❌ Niet beschikbaar (geen account; gegevens bestaan alleen in de sessie) | ✅ Quiz als sjabloon (JSON), Excel of CSV downloaden; sessie-CSV (ranglijst) | — (adres is zelf opgegeven) | — | `client/src/HostDashboard.tsx` (`downloadTemplate`, `exportQuiz`), `server/HostEndpoints.cs` (`/sessions/{code}/csv`) |
| **Toestemming intrekken** (art. 7 lid 3) | 🟡 Foto: via de quizmaster (sessie of speler verwijderen) | — | ✅ Afmelden/verwijderen via de maillink | — | `server/ContactEndpoints.cs` |
| **Klacht bij de AP** | Genoemd in de privacyverklaring | idem | idem | idem | `client/src/legalContent.ts` |

## 3. Verwijderroute voor een beheerder (stap voor stap)

Voorwaarde: de beheerder is ingelogd via Entra (`access.RequireAdministrator`). Alle eindpunten hieronder staan onder `/api/host/` en zijn alleen voor beheerders. Gebruik de **admin-console** (tabs *Quizmasters*, *Contacten*, *Feedback*); de API-paden staan erbij ter controle.

**Stap 0 — Ontvangst en identiteit.** Noteer datum en kanaal in het verzoekenlog (§5). Stel vast dat de aanvrager is wie hij zegt (bijv. door een antwoord vanaf het geregistreerde adres of via een inlog/bevestigingslink). Vraag geen extra gegevens die je niet al hebt.

### Scenario A — Quizmaster-account (of aanvrager) volledig verwijderen

De console toont de status van het account (`requested`, `active`, `revoked`, `declined`). De route hangt af van de status (`HostAccountStore.Delete` weigert anders met 409):

| Status | Actie 1 | Actie 2 |
|---|---|---|
| `requested` | Afwijzen: `POST /accounts/{name}/decline` (wist e-mail en mailvelden; **wachtwoord-hash blijft** tot stap 2) | Gegevens verwijderen: `DELETE /accounts/{name}/data` |
| `active` | Intrekken: `DELETE /accounts/{name}` (wist wachtwoord-hash, beveiligingsstempel en uitnodigingsversie; wist mailvelden; ruimt beheerhulp en supportstatus op) | `DELETE /accounts/{name}/data` |
| `revoked` of `declined` | — | `DELETE /accounts/{name}/data` |

`DELETE /accounts/{name}/data` verwijdert in één transactie: alle kamers/sessies van de eigenaar (`games.DeleteOwned`), quizzen en gedeelde toegang (`quizzes.DeleteOwned`), supportquizzen en -chat (`support`/`chats.DeleteOwned`), feedback (`feedback.DeleteOwned`), uitnodigingsrijen (`i_…`), verificatierijen (`v_…`) en tot slot de accountrij, plus een auditrij "deleted". Spelers in lopende kamers worden via SignalR (`GameChanged`) geïnformeerd.

**Wat blijft staan (gat G05):** de auditrijen (`a_…`: quizmasternaam, actie, actor, tijd) worden **nergens** verwijderd, ook niet na "gegevens verwijderen". Een afgewezen/verlopen aanvraag blijft als rij bestaan tot deze stap is uitgevoerd (AF-02).

**Branch p/privacy (nog niet live):** deze stap (en het verlopen van een onbevestigde aanvraag) vervangt de naam in de auditrijen door `#aanvraag-id`, afwijzen wist ook de wachtwoord-hash en een onbevestigde aanvraag verdwijnt na 14 dagen vanzelf, ook als die al was afgewezen.

Controle achteraf: `GET /accounts` toont het account niet meer; `GET /accounts/audit` toont de regel "deleted".

### Scenario B — E-mailadres van nieuws of accountinteresse

1. Zelfbediening: de aanmelder gebruikt de **verwijderlink** in de mail (`POST /api/contacts/delete` met token). Dit wist het adres en de toestemmingen (`ContactStore.Erase`).
2. Via de beheerder: console → *Contacten* → verwijderen op e-mailadres (`POST /api/host/admin/contacts/delete`; 404 als het adres niet op de lijst staat).
3. **Controleer exports:** heeft de beheerder eerder een CSV geëxporteerd (`GET /admin/contacts/export?audience=marketing|accounts`), dan staat het adres ook daar. Verwijder het adres uit die kopie of vernietig de kopie (G08). Het systeem houdt geen bestand bij; de owner moet zijn eigen downloads kennen.
4. Zoek ook of dezelfde persoon een **quizmasteraccount of aanvraag** heeft (scenario A): het e-mailadres staat in `GET /accounts`.

### Scenario C — Speler (naam, foto, antwoorden)

De beheerder **kan een speler niet opzoeken** (bewust: geen zicht op spelers/avonden/resultaten) en spelers hebben geen e-mailadres in het systeem.

1. Vraag de aanvrager bij welke quizmaster/avond hij speelde; zonder kamercode of quizmaster is een sessie niet te vinden.
2. Laat de **quizmaster** de sessie verwijderen (`DELETE /api/host/sessions/{code}`) of de speler verwijderen/hernoemen (`control`).
3. Is de quizmaster niet bereikbaar of niet bekend: de gegevens verdwijnen vanzelf: **90 dagen na afronden** of **7 dagen na de laatste activiteit** (`GameStore.Serialize`, `GameRetention`). Dit is de enige route zonder quizmaster (G10).
4. Als noodroute bestaat alleen directe toegang tot Table Storage via het Azure-portaal met de rechten van de owner. Dit is **handmatig en risicovol** en hoort in het incidentlog (zie `incidentprocedure.md`). Er is geen app-functie voor.

### Scenario D — Anonieme pilotfeedback

Niet aan een persoon te koppelen (geen kamercode, naam, e-mail of IP). Heeft iemand zelf persoonsgegevens in een vrije tekst gezet: console → *Feedback* → antwoord bekijken en `POST /api/host/admin/pilot-feedback/delete`. Anders verdwijnt de rij na 90 dagen (`PilotFeedbackRules.RetentionDays`).

### Scenario E — Derde in quizinhoud (naam of foto)

1. Quizmaster vragen de naam/foto uit de quiz te verwijderen (quiz bewerken of `DELETE /api/host/quizzes/{id}`).
2. Is de quiz met beheerders gedeeld (hulp), dan ziet de beheerder één quiz + notitie (`GET` support); verwijderen is dan nog steeds een actie van de quizmaster.
3. Als de quizmaster niet reageert en de inhoud onrechtmatig is: account intrekken (`DELETE /accounts/{name}`) stopt gebruik, daarna scenario A.

## 4. Reactietermijn (VOORSTEL)

| Onderdeel | Voorstel | Grondslag |
|---|---|---|
| Ontvangstbevestiging | binnen 3 werkdagen | intern streven |
| Afhandeling | zo snel mogelijk, **uiterlijk 1 maand** na ontvangst | AVG art. 12 lid 3 |
| Verlenging | met maximaal 2 maanden bij complexe of veel verzoeken; betrokkene binnen 1 maand informeren met reden | AVG art. 12 lid 3 |
| Kosten | geen (tenzij kennelijk ongegrond of buitensporig; jurist) | AVG art. 12 lid 5 |
| Weigering | onderbouwd; wijs op klachtrecht bij de AP | AVG art. 12 lid 4 |

## 5. Verzoekenlog (sjabloon, buiten de repository bijhouden)

Houd dit log **niet** in git; het bevat persoonsgegevens. Voorbeeld van kolommen:

| Datum ontvangst | Kanaal | Soort recht | Betrokkene (categorie, zo min mogelijk gegevens) | Identiteit vastgesteld (ja/nee, hoe) | Uitgevoerde stappen (scenario A–E) | Datum afhandeling | Mededeling aan betrokkene | Opmerkingen (uitzondering/weigering) |
|---|---|---|---|---|---|---|---|---|

## 6. Gaten (gat = wat het systeem nu niet of onvolledig doet)

| # | Gat | Gevolg | Voorstel | Bron in de code |
|---|---|---|---|---|
| G01 | Er is **geen privacy-contactadres** (bewust nog niet ingevuld). Verzoeken kunnen nu alleen via de quizmaster, het aanvraagformulier of de maillinks | Een speler/derde kan de verantwoordelijke niet rechtstreeks bereiken (AVG art. 12–15 vereisen een werkbare route) | Owner besluit adres + kanaal; daarna publieke tekst bijwerken (na jurist) | `client/src/legalContent.ts` (contactpagina) |
| G02 | Geen zelfbediening voor spelers: geen "verlaat en wis mijn gegevens", geen foto/naam zelf wissen | Rechten van spelers hangen af van de quizmaster | Knop in de speler-view, of beleid "vraag de quizmaster" expliciet in de tekst | `server/Program.cs` (spelersroutes: `join`, `vote`, `team`, `ready`, `minigame`, `suggestion`) |
| G03 | Speler verwijderen buiten de lobby zet alleen `Removed = true`; naam/avatar/foto en score blijven in de kamer (en in de eindranglijst) tot die verloopt | "Verwijderd" betekent niet "gewist" | Naam/foto wissen bij `remove`, of de eindranglijst pseudonimiseren | `server/Game.cs` (`"remove"`, regels 553–557; `Removed` in ranglijst regel ~803) |
| G04 | Quizmaster kan het account niet zelf verwijderen en geen e-mailadres wijzigen | Eigen beheer vraagt tussenkomst van de beheerder | Verwijderverzoek-knop of procedure in de tekst; e-mailwijziging via nieuw account/herverificatie | `server/HostEndpoints.cs` (`/account/profile` kent alleen `DisplayName`) |
| G05 | Auditrijen blijven onbeperkt bestaan; manuele afwijzing laat wachtwoord-hash staan tot stap 2; afgewezen/verlopen aanvraag blijft als rij staan (AF-02, AF-05) | Persoonsgegevens (quizmasternaam/weergavenaam) blijven na "verwijderd" | Bewaartermijn auditrijen + pseudonimiseren bij verwijderen. Pseudonimiseren, hash wissen en verlopen rijen verwijderen: opgelost in code (branch p/privacy, nog niet live); termijn open | `server/HostAccountStore.cs` |
| G06 | Pilotfeedback en spelers zijn niet te herleiden per persoon | Inzage/verwijdering per persoon onmogelijk; AVG art. 11 (niet-identificeerbaar) kan hier gelden — jurist | Opnemen in de tekst; niets extra bijhouden | `server/PilotFeedback.cs` |
| G07 | Geen back-up/soft-delete: verwijderd is definitief | Positief voor art. 17; negatief voor herstel na fout | Besluit documenteren | `infra/main.bicep` |
| G08 | Admin-CSV-exports (e-mailadressen) zijn kopieën buiten het systeem | Een verwijderverzoek werkt niet door in die bestanden | Beleid: exports na gebruik wissen, bijhouden waar ze zijn | `server/HostEndpoints.cs` (`/admin/contacts/export`) |
| G09 | Platformlogs (App Service/Azure) en hun bewaartermijn zijn niet bekend | Onzeker of IP-adressen langer bewaard worden dan de publieke tekst suggereert | Owner controleert instellingen (`verwerkers-en-doorgifte.md`) | `infra/main.bicep` (geen diagnostics) |
| G10 | Geen beheerders-zoekfunctie voor spelers | Verzoeken van spelers zonder bekende quizmaster zijn alleen af te handelen door wachten op de bewaartermijn | Acceptabel als "niet-identificeerbaar" (art. 11) mits jurist akkoord | `server/Game.cs` |
| G11 | Geen vaste procedure voor identiteitsverificatie en geen verzoekenlog in de repo | Inconsistente afhandeling | §0 en §5 hierboven gebruiken | — |
