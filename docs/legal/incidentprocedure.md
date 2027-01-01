# Incidentprocedure (datalekken en beveiligingsincidenten)

> **Status: concept — niet getoetst door een jurist.** Gecontroleerd tegen de code op commit `db8dd2c`. Een draaiboek voor een **eenpersoonsorganisatie**: de owner is tegelijk ontdekker, incidentleider, beslisser en uitvoerder. Wettelijke kaders (AVG art. 4 lid 12, 33, 34) zijn samengevat, niet uitgelegd; de **beslisregels zijn een VOORSTEL** voor de jurist. Het privacy-contactadres bestaat nog niet (publiek "in voorbereiding"); in de sjablonen staat daarom `[contactadres — nog in voorbereiding]`. Zie ook [`verwerkingsregister.md`](verwerkingsregister.md), [`risico-en-dpia-light.md`](risico-en-dpia-light.md) en [`rechten-en-verwijderroute.md`](rechten-en-verwijderroute.md).

## 1. Wat is een incident?

Een **persoonsgegevensinbreuk** is elke inbreuk op de beveiliging die per ongeluk of onrechtmatig leidt tot vernietiging, verlies, wijziging, ongeoorloofde verstrekking van of toegang tot persoonsgegevens (AVG art. 4 lid 12). Dat is dus **niet alleen een hack**. Voorbeelden voor Roundmates: een geëxporteerde e-mail-CSV op een gedeelde schijf, een quizmaster die een scoreboard- of schermlink publiek deelt, een fout waardoor een speler andermans kamer ziet, een gestolen beheerdersaccount, een verkeerd verstuurde mail, een Azure-storing met permanent verlies van Table Storage-gegevens (er is geen back-up of soft-delete, zie G07).

Heeft iets een **beveiligingsincident** zonder persoonsgegevens (bijv. kosten door misbruik van Assistmate), dan volg je dezelfde stappen 2–4; de meldingsplicht vervalt.

## 2. Rollen (één persoon, meerdere petten)

| Rol | Wie | Taak |
|---|---|---|
| Ontdekker / ontvanger van meldingen | Owner | Noteert **tijdstip van kennisname** (start van de 72 uur, zie §6) |
| Incidentleider en beslisser | Owner | Beoordeelt, beslist over melding aan AP en betrokkenen |
| Technisch herstel | Owner | Beheersmaatregelen (§5), herstel, bewijs veiligstellen |
| Communicatie | Owner | AP-melding, bericht aan betrokkenen/quizmasters (§8) |
| Jurist / FG (VOORSTEL: extern, ad hoc) | **Nog te benoemen** | Tweede paar ogen bij twijfel over melden |
| Back-up-persoon | **Nog te benoemen** | Met een noodinstructie bij ziekte/vakantie van de owner (zonder deze persoon is de 72-uurstermijn kwetsbaar) |
| Microsoft (verwerker) | Azure-support | Meldt zelf inbreuken in de eigen dienst aan de klant (AVG art. 33 lid 2); de owner moet die mails ontvangen en lezen (**te controleren door owner**: security contact in Azure) |

## 3. Detecteren — waar kijk je?

| Signaal | Waar | Bron in de code |
|---|---|---|
| Mails mislukken, vertraagd of vastgelopen (mogelijk misbruik of storing) | Admin-console → *Overzicht* → *Mailstatus* (alleen aantallen en redencodes, geen adressen; "vertraagd" na 10 min, "vast" na 30 min, "recente fout" 24 uur) | `server/MailHealth.cs`, `GET /api/host/admin/mail-health`; de uptime-workflow meldt vastgelopen mail via `GET /health/mail` (branch p/privacy, nog niet live) |
| Onverwachte piek in sessies, spelers, aanvragen of accounts | *Overzicht* → *North Star: echte quizavonden* (dagtellers) | `server/NorthStar.cs`, `server/NorthStarRules.cs`, `GET /api/host/admin/north-star` |
| Plotselinge stroom accountaanvragen | *Aanvragen* (maximaal 50 openstaand; `MaxOpenRequests`), teller op *Overzicht* | `server/HostAccountStore.cs`, `GET /api/host/accounts` |
| Onverwachte accountacties | *Activiteit* (auditlog: uitgenodigd, goedgekeurd, afgewezen, ingetrokken, verwijderd, wachtwoordherstel, aanvraag verlopen) | `HostAccountStore.Audit`, `GET /api/host/accounts/audit` |
| Onverwachte wijziging van instellingen, noodknoppen, aankondiging of onderhoud | *Activiteit* → *Wijzigingen in instellingen* (wie, wat, oud → nieuw, wanneer; nooit de tekst van een aankondiging, geen geheimen of persoonsgegevens) | `server/SiteSettingsStore.cs` (`Audit`), `GET /api/host/admin/settings/audit` |
| Misbruik of kostenpiek van Assistmate | *Assistmate* (verbruik per account) en *Maandbudget* (waarschuwing bij 50 % en 80 %, stop bij 100 %; aantal geweigerde aanroepen) | `server/AssistantUsage.cs` (`AssistantMonitor`), `server/AssistantBudget.cs`, `GET /api/host/admin/assistant` |
| Melding van een quizmaster, speler of derde | Er is **nog geen privacy-adres** (G01); meldingen kunnen binnenkomen via de feedback-/hulpfunctie in de bibliotheek, het aanvraagformulier of de quizmaster | `docs/legal/rechten-en-verwijderroute.md` G01 |
| Azure-meldingen: Activity log, Entra-aanmeldlogs, Cost Management, Service Health, Defender | Azure-portaal — **de repo configureert geen diagnostics, App Insights of Log Analytics**; hoeveel logs er bestaan en hoelang is **onbekend** | `infra/*.bicep` (geen diagnostics), `ROADMAP.md` (alerting nog gepland) |
| GitHub-meldingen (Dependabot, secret scanning, workflow-fouten) | GitHub-account van de owner (**te controleren door owner** of ingeschakeld) | `.github/workflows/deploy.yml` |
| Serverlogs | Alleen tellingen en redencodes, geen adressen, links of codes | `server/MailTransport.cs` (`LogMailTransport`), `AssistantBudget` (logt waarschuwingen) |

**Beperkingen:** er is geen automatische alarmering, geen centrale logverzameling en geen toegangslog per kamer. Een stille inbreuk (bijv. uitlezen van Table Storage met een gestolen Azure-account) is vooral zichtbaar in de **Azure-portal** (Activity log / Entra-aanmeldingen), niet in de app.

## 4. Eerste uren — triage (checklist)

1. **Noteer het tijdstip van kennisname** (datum, klok, hoe ontdekt). Dit is het begin van de termijn van 72 uur (§6). Begin direct het incidentregister (§7).
2. **Stabiliseer, maar vernietig geen bewijs.** Pas beheersmaatregelen uit §5 toe die de blootstelling stoppen. Verwijder niet reflexmatig gegevens die je nodig hebt om te weten *wat* er gebeurd is (de auditlog en de Azure-logs).
3. **Leg vast:** wat gebeurde er, sinds wanneer, welk systeem (app, Table Storage, e-mail, Azure OpenAI, DNS, GitHub, beheerdersaccount, lokale kopie), is het nog gaande?
4. **Bepaal de reikwijdte** met het register: welke activiteit(en) (V01–V13), welke gegevenscategorieën, ruwweg hoeveel personen, welke kwetsbare groepen (**spelers kunnen minderjarig zijn**, V02/R03; foto's, V02/V04).
5. **Beoordeel het risico** (§6) en neem de **melddecisie**; leg de onderbouwing vast, ook als je *niet* meldt (art. 33 lid 5).
6. **Herstel en leer** (§9).

## 5. Beheersmaatregelen — wat kan de owner nu doen?

Alle API-paden staan onder `/api/host/`. De paden onder `/admin/` en het beheer van accounts zijn alleen voor beheerders (Entra, `access.RequireAdministrator`); **kamer-acties (sleutels roteren, scoreboard-link, sessie verwijderen) zijn alleen voor de quizmaster die de kamer bezit** (`RequireRoomOwner`) — de beheerder kan die niet voor een ander uitvoeren. Gebruik de admin-console; de paden staan ter controle. Een **beheerder is een Entra-account dat op de toegangslijst staat** (`FRIENDSQUIZ_HOST_OBJECT_IDS`).

| Situatie | Maatregel | Effect | Bron in de code |
|---|---|---|---|
| Quizmasteraccount verdacht of gecompromitteerd | *Quizmasters* → **Herstel** (`POST /accounts/{name}/reset`, alleen vanuit `active`) | Wachtwoord-hash en security stamp worden gewist; bestaande inlogsessies zijn direct ongeldig (de stamp wordt bij elk verzoek gecontroleerd); account wordt `pending` met een nieuwe uitnodiging (7 dagen) | `HostAccountStore.Issue`, `HostAccountStore.Resolve` |
| Idem, en toegang moet **stoppen** | **Intrekken** (`DELETE /accounts/{name}`) | Als hierboven, status `revoked`; mailvelden gewist; beheerhulp en supportstatus opgeruimd; quizzen en sessies **blijven** bestaan tot "gegevens verwijderen" | `HostAccountStore.Revoke` |
| Misbruik van het aanvraagformulier | *Aanvragen* → **Aanvragen sluiten** (`PUT /api/host/access`, `RequestsOpen=false`) | Nieuwe aanvragen worden geweigerd (bestaande rijen blijven) | `server/HostEndpoints.cs`, `server/AccessSettings.cs` |
| Misbruik of storing die de hele dienst raakt, maar lopende avonden moeten doorgaan | *Instellingen* → *Functies en noodknoppen*: **nieuwe kamers**, **meedoen**, **minigames** of **contactformulier** pauzeren (`PUT /admin/settings/features`); desnoods de limieten per endpoint verlagen (*Limieten*) | Werkt binnen enkele seconden, geen release nodig; wie al speelt speelt door en bezoekers krijgen een vriendelijke melding in hun taal. Elke wijziging staat in de auditlog | `server/SiteGate.cs`, `server/SiteSettingsStore.cs`, `client/src/AdminSettings.tsx` |
| Onderhoud of een incident waarover bezoekers iets moeten weten | *Aankondiging*: korte tekst (NL/EN/ES, alleen tekst) voor quizmasters, spelers of iedereen; **Onderhoudsmodus** weigert nieuwe kamers en nieuwe accountaanvragen met een vriendelijke melding. **Alles stoppen** zet beide direct uit | Lopende avonden en de beheerder-aanmelding blijven werken; de TV en het scoreboard tonen de melding nooit | `server/SiteNotice.cs`, `server/SiteNoticeEndpoints.cs`, `server/SiteGate.cs` (`RequireNewRooms`, `RequireAccessRequests`), `client/src/AdminNotice.tsx` |
| Host- of schermsleutel van een kamer gelekt | `POST /sessions/{code}/access` — **alleen door de quizmaster die de kamer bezit**; de beheerder kan dit niet voor een ander | Nieuwe host- en schermsleutel; gekoppelde schermen worden losgekoppeld; scoreboard-link ingetrokken. **Spelerssleutels worden niet vernieuwd** | `server/HostEndpoints.cs` (`/sessions/{code}/access`, `RequireRoomOwner`) |
| Scoreboard-link gelekt | `DELETE /sessions/{code}/scoreboard-token` — alleen door de eigenaar van de kamer | Link werkt niet meer | `server/ScoreboardToken.cs` |
| Kamer moet weg (lek binnen één avond) | `DELETE /sessions/{code}` — alleen door de eigenaar; voor een andere quizmaster kan de beheerder alleen het account intrekken en daarna `DELETE /accounts/{name}/data` (verwijdert al zijn kamers) | Sessie en spelers direct gewist; geen herstel | `GameStore.Delete`, `HostAccountStore.Delete` |
| Assistmate wordt misbruikt of geeft inhoud prijs | *Assistmate* → **Assistmate uitzetten** (`PUT /admin/assistant/budget`, `Paused=true`) | Werkt direct, geen nieuwe release nodig; quizzen en avonden werken door | `server/AssistantBudget.cs` (`AssistantBudget.Update`), `client/src/AdminConsole.tsx` (`AssistantBudgetPanel`) |
| Mailmisbruik of foutieve mails | App-instelling `FRIENDSQUIZ_MAIL_TRANSPORT=noop` + herstart | De server stuurt **niets meer** — maar `noop` meldt succes: wachtende mails worden als "verzonden" gemarkeerd en **gaan verloren**; alleen tijdelijk en bewust gebruiken. Terugzetten naar `acs` herstelt de dienst | `server/MailTransport.cs`, `docs/mail-transport.md` |
| Beheerdersaccount (Entra) gecompromitteerd | Wijzig/herstel het Entra-account, trek sessies in, verwijder het object-ID uit `FRIENDSQUIZ_HOST_OBJECT_IDS` (app-instelling) | Beheerder kan geen e-mailadressen meer inzien of accounts verwijderen. Dit zit **buiten** de app (Entra-portal) | `server/HostAccess.cs` |
| E-mailexport (CSV) kwijt of gedeeld | Wissen/terughalen van de kopie; beoordeel als datalek (alleen adressen, taal, toestemming) | Het systeem houdt niet bij waar exports staan (G08) | `GET /admin/contacts/export` |
| Onrechtmatige inhoud (foto, tekst) in een quiz | Account intrekken (hierboven) en daarna `DELETE /accounts/{name}/data` | Alle quizzen, sessies, feedback en chats van die quizmaster verdwijnen (auditrij blijft) | `HostAccountStore.Delete` |
| Alles moet stil (laatste redmiddel) | App Service stoppen in de Azure-portal | De hele dienst is offline; gegevens blijven staan. Buiten de app; **bewust, niet automatisch** | Azure |

**Geheimen:** Storage (geen shared key), Azure OpenAI en ACS Email werken met managed identity/`disableLocalAuth` (`infra/*.bicep`) en de deploy gebruikt OIDC (`azure/login@v2`): daar is in de repo geen sleutel voor nodig. Er is **één app-instelling met een geheim**: het **Entra client secret** voor App Service Authentication (`FRIENDSQUIZ_ENTRA_CLIENT_SECRET`, `infra/main.bicep`; de waarde is hier niet gelezen). Bij een vermoeden van lekken: nieuw client secret aanmaken in Entra, de app-instelling vervangen en het oude secret intrekken. Overige risico's zitten bij de accounts van de owner: **Entra/Azure, GitHub, de DNS-registrar (GoDaddy)**, en bij de tokens/links die gebruikers zelf hebben. Voor die accounts is MFA een **aanbeveling (te controleren door owner)**.

## 6. Beoordelen en beslissen — 72 uur

**Regels (AVG art. 33 en 34, samengevat):**
- De verwerkingsverantwoordelijke meldt een inbreuk **zonder onredelijke vertraging en, waar mogelijk, uiterlijk 72 uur nadat hij er kennis van heeft genomen** bij de Autoriteit Persoonsgegevens (AP), **tenzij het onwaarschijnlijk is dat de inbreuk een risico inhoudt** voor de rechten en vrijheden van personen. Is niet alle informatie al bekend, dan mag de melding **gefaseerd** (art. 33 lid 4).
- Is het risico **waarschijnlijk hoog**, dan worden ook de **betrokkenen** zonder onredelijke vertraging geïnformeerd (art. 34). Uitzonderingen: de gegevens waren onbegrijpelijk gemaakt (versleuteld), achteraf is het hoge risico weggenomen, of het kost onevenredig veel inspanning (dan een **openbare mededeling**).
- **Elke** inbreuk wordt gedocumenteerd, ook als niet gemeld wordt (art. 33 lid 5).
- Een verwerker (zoals Microsoft) meldt een inbreuk aan de verwerkingsverantwoordelijke zonder onredelijke vertraging (art. 33 lid 2); de 72 uur lopen vanaf kennisname van de verantwoordelijke.

**Beslisboom (VOORSTEL):**

```
Start: er is een (vermoeden van) incident          → noteer tijdstip van kennisname
 |
 v
1. Zijn er persoonsgegevens betrokken?
    nee  → beveiligingsincident zonder datalek: beheersen, vastleggen, leren (§9). Einde.
    ja   → ga door
 v
2. Is er sprake van vernietiging, verlies, wijziging, ongeoorloofde
   verstrekking of toegang (ook intern/per ongeluk)?
    nee (alleen kwetsbaarheid, geen misbruik) → herstel, vastleggen, geen melding. Einde.
    ja   → het is een datalek; documenteer in het register (altijd)
 v
3. Is het onwaarschijnlijk dat dit een risico voor personen inhoudt?
   (bijv. alleen versleutelde/onbegrijpelijke gegevens, of één eigen testaccount,
    of gegevens zijn aantoonbaar niet door derden geraadpleegd)
    ja   → geen melding aan de AP; onderbouwing in het register. Einde.
    nee  → MELD aan de AP, uiterlijk 72 uur na kennisname (gefaseerd mag)
 v
4. Is het risico waarschijnlijk HOOG? (zie matrix hieronder)
    nee  → alleen AP-melding; informeer betrokkenen niet verplicht (wel overwegen)
    ja   → ook betrokkenen informeren (§8), tenzij uitzondering art. 34 lid 3
 v
5. Twijfel? → neem contact op met de jurist/FG (nog te benoemen) en meld liever te vroeg dan te laat.
```

**Risicomatrix (VOORSTEL, geschikt voor het register):**

| Gegevens | Voorbeeld | Basisrisico | Verhoogd bij |
|---|---|---|---|
| Alleen spelersnaam/avatar van een kamer | Scoreboard- of schermlink gelekt | **Laag** | Hele kamer meekijkbaar na afloop; foto's zichtbaar |
| Spelersfoto's (selfie), mogelijk **minderjarigen** | Sessie of backup uitgelezen | **Midden–hoog** | Minderjarigen, grote aantallen, openbare verspreiding |
| Herinneringsfoto's van derden in een quiz | Quiz openbaar gemaakt | **Midden** | Gevoelige context (borrel/18+) |
| E-mailadressen (aanvragers, nieuws) | CSV-export gelekt; verkeerde mail | **Midden** | Combinatie met naam/motivatie; bulk; phishingrisico |
| Wachtwoord-hashes van quizmasters | Table Storage uitgelezen | **Midden–hoog** | Zwak wachtwoord, hergebruik elders; hash is PBKDF2 (ASP.NET `PasswordHasher`) |
| Quizinhoud met echte namen (Assistmate) | Prompt/respons gelekt bij Azure OpenAI | **Laag–midden** | Namen van spelers/derden; 18+ inhoud |
| Audit-/accountrijen (naam, weergavenaam, tijden) | Rijen uitgelezen | **Laag–midden** | Met e-mailadres gecombineerd |
| Pilotfeedback (anoniem, vrije tekst) | Antwoorden gelekt | **Laag** | Persoonsgegevens in de vrije tekst |
| Permanent verlies van alle gegevens | Storing zonder back-up | **Midden** (beschikbaarheid/integriteit) | Quizmasters verliezen hun bibliotheek; er is geen herstel (G07) |

Bij de **beoordeling** tellen: aard van de inbreuk (vertrouwelijkheid/integriteit/beschikbaarheid), categorieën en aantallen, identificeerbaarheid, ernst van de gevolgen, **kwetsbare personen (kinderen)**, en maatregelen die de schade beperken. Dit is een inschatting per geval; de jurist bepaalt de definitieve drempels.

## 7. Incidentregister (sjabloon, **buiten git** bijhouden)

| Veld | Inhoud |
|---|---|
| ID en titel | `INC-JJJJ-NNN` — korte omschrijving |
| Tijdstip van kennisname / ontdekking / begin / einde | Datum + tijd (UTC en lokaal); **de 72 uur lopen vanaf kennisname** |
| Hoe ontdekt, door wie | Bron uit §3 |
| Aard | Vertrouwelijkheid / integriteit / beschikbaarheid; oorzaak (extern, menselijke fout, storing) |
| Betrokken activiteit(en) | V01–V13 uit het verwerkingsregister |
| Categorieën persoonsgegevens en betrokkenen | Inclusief mogelijke minderjarigen |
| Aantal betrokkenen en records (schatting) | — |
| Mogelijke gevolgen | Voor de betrokkenen |
| Genomen maatregelen | §5-acties met tijdstip |
| Risicobeoordeling en melddecisie | Onderbouwing, ook bij niet melden |
| Melding AP | Wel/niet; datum/tijd; referentie; fasering |
| Informeren betrokkenen | Wel/niet; kanaal; datum; onderbouwing van uitzondering |
| Verwerkers geïnformeerd/betrokken | Bijv. Microsoft support-ticket |
| Evaluatie en vervolgacties | Aanpassing code/proces/documentatie (§9) |

Bewaar het register, de bewijsstukken (schermafdrukken, exports van de Azure Activity log) en de gevoerde communicatie **veilig buiten de repository** (ze bevatten persoonsgegevens).

## 8. Sjablonen

### 8.1 Melding aan de Autoriteit Persoonsgegevens (art. 33 lid 3)

Gebruik het officiële **meldloket datalekken van de AP** (autoriteitpersoonsgegevens.nl; **URL en formulier controleren door owner**). Bereid de antwoorden voor met onderstaand sjabloon.

| Onderdeel | Invullen |
|---|---|
| Verwerkingsverantwoordelijke | [naam en rechtsvorm — **nog te bepalen**, zie `vragen-voor-jurist.md`], Roundmates (https://roundmates.net) |
| Contactpunt | [naam owner], [contactadres — nog in voorbereiding], [telefoon] |
| Moment van kennisname en van de inbreuk | [datum/tijd], [datum/tijd, of "onbekend"] |
| Aard van de inbreuk | [omschrijving: wat is er gebeurd en hoe] |
| Categorieën en (ongeveer) aantal betrokkenen | [spelers / quizmasters / aanmelders / derden], ca. [aantal]; **mogelijk minderjarigen: ja/nee** |
| Categorieën en (ongeveer) aantal gegevensrecords | [namen, avatars, foto's, e-mailadressen, wachtwoord-hashes, quizinhoud, …], ca. [aantal] |
| Waarschijnlijke gevolgen | [bijv. phishing, identificatie op foto's, reputatieschade] |
| Genomen of voorgestelde maatregelen | [uit §5: intrekken, tokens roteren, assistent uit, …] |
| Informeren betrokkenen | [ja/nee, wanneer, hoe; reden bij nee] |
| Grensoverschrijdend | [ja/nee; Azure OpenAI/regio — zie `verwerkers-en-doorgifte.md`] |
| Gefaseerde melding | [wat volgt nog, uiterlijk wanneer] |

### 8.2 Bericht aan betrokkenen (art. 34 lid 2) — Nederlands

Gebruik duidelijke en eenvoudige taal. De site is drietalig: maak ook een Engelse en Spaanse versie met dezelfde structuur.

> **Onderwerp: Melding over de beveiliging van je gegevens bij Roundmates**
>
> Wat is er gebeurd? [Korte, feitelijke omschrijving, zonder jargon, met datum.]
>
> Welke gegevens zijn betrokken? [Bijv. je naam en avatar in een quizkamer / je e-mailadres.] Deze gegevens zijn **niet** betrokken: [bijv. wachtwoorden in leesbare vorm / betaalgegevens — alleen invullen als dat vaststaat].
>
> Wat zijn mogelijke gevolgen voor jou? [Bijv. ontvang je misschien valse mails die lijken op onze mails.]
>
> Wat hebben wij gedaan? [Maatregelen uit §5.]
>
> Wat kun je zelf doen? [Bijv. wees alert op verdachte mails; wijzig je wachtwoord als je dat ook elders gebruikt.]
>
> Vragen of verzoeken? Neem contact op via [contactadres — nog in voorbereiding]. Je kunt ook een klacht indienen bij de Autoriteit Persoonsgegevens.

**Kanalen — beperkt:** spelers hebben **geen** e-mailadres in het systeem en de app heeft **geen functie om alle spelers of quizmasters te berichten**: de mailtransporten verzenden uitsluitend vaste sjablonen (uitnodiging, bevestiging, ontvangstmail). Realistische routes: (1) een **openbare mededeling** op de site (art. 34 lid 3 sub c; de tekst van de publieke pagina's wijzig je alleen na akkoord van de owner en met een nieuwe `legalVersion`), (2) quizmasters rechtstreeks mailen vanuit het eigen postvak (adressen staan in `GET /accounts`; blind kopie, geen lijst delen), (3) via quizmasters die hun spelers kennen. Neem dit mee in de jurist-vraag over de bereikbaarheid van spelers (`vragen-voor-jurist.md`).

### 8.3 Bericht aan quizmasters bij een inbreuk die hun spelers raakt

> Beste [naam], op [datum] hebben we een beveiligingsincident vastgesteld bij Roundmates. [Feitelijke omschrijving.] Het betreft mogelijk gegevens van spelers van je quizavonden: [categorieën]. Wij hebben [maatregelen] genomen. Wij vragen je: [concrete handeling, bijv. de scoreboard-link niet meer te gebruiken en spelers op de hoogte te brengen]. Contact: [contactadres — nog in voorbereiding].

## 9. Na het incident

1. **Evalueer** binnen twee weken: oorzaak, detectietijd, wat werkte, wat ontbrak. Leg de lessen vast in het register.
2. **Pas aan**: code (bijv. tokens, bewaartermijnen), instellingen, deze documenten (`risico-en-dpia-light.md`, `verwerkingsregister.md`), en — alleen na akkoord van de owner — de publieke tekst (`legalVersion` verhogen in `client/src/legalContent.ts`).
3. **Controleer** of betrokkenen en AP volledig zijn geïnformeerd en of een vervolgmelding nodig is.
4. **Bewaar** het register en bewijs; geen persoonsgegevens in issues of pull-requests (repo is op GitHub).

## 10. Bekende beperkingen en voorbereidingen (VOORSTEL: vóór livegang buiten de pilot)

| Beperking nu | Gevolg | Voorgestelde voorbereiding |
|---|---|---|
| Geen privacy-contactadres | Meldingen van derden komen niet binnen (G01) | Owner kiest adres; daarna publieke tekst bijwerken (jurist) |
| Geen back-up/soft-delete; herstelproef nog open (`ROADMAP.md`) | Verlies is definitief | Herstelstrategie en proef (ROADMAP-item); besluit vastleggen |
| Platformlogs en bewaartermijnen onbekend; geen diagnostics of alerting in de repo | Detectie en onderzoek zijn beperkt | Owner controleert Activity log, Entra-aanmeldlogs en Service Health; stelt Azure-budget- en kostenwaarschuwing en een security contact in |
| Geen CSP (roadmap B5 open) | XSS-risico bij inhoud van derden | Zie R12 in `risico-en-dpia-light.md` |
| Eén operator, geen back-up-persoon | 72-uurstermijn en toegang kwetsbaar | Tweede persoon met noodinstructie; wachtwoordmanager/MFA op Entra, Azure, GitHub, GoDaddy |
| Geen broadcast naar spelers/quizmasters | Betrokkenen zijn moeilijk te bereiken (§8.2) | Besluit over kanalen; evt. mededelingsbanner (code, na akkoord) |
| Verwerkersovereenkomsten niet bevestigd | Onzekerheid over Microsofts rol en meldtermijn | Zie `verwerkers-en-doorgifte.md` (checklist owner) |
| Draaiboek niet geoefend | Fouten onder druk | Een tafeloefening per kwartaal of per grote wijziging (bijv. "scoreboard-link gelekt" en "CSV-export kwijt") |

## 11. Onderhoud van dit document

Controleer bij elke wijziging aan beheerfuncties, tokens, bewaartermijnen of verwerkers of de tabellen in §3 en §5 nog kloppen (de bronverwijzingen zijn bedoeld om dat snel te doen). Zie [README.md](README.md) voor de synchronisatieregels.
