# Juridische documentatie Roundmates (concept)

> **Status: concept — niet getoetst door een jurist.** Gecontroleerd tegen de code op commit `db8dd2c`. Deze map is **interne documentatie** voor de owner en voor een privacyjurist of DPO. Ze is **geen** publieke tekst en wijzigt de publieke pagina's (`/privacy/`, `/voorwaarden/`, `/contact/`) niet. Voor GitHub-issue #6 (R06: privacyverklaring, voorwaarden en contact).

## 1. Doel

1. **Feitelijk**: beschrijven wat Roundmates met persoonsgegevens doet, afgeleid uit de code en de infrastructuur (niet uit aannames), met bronverwijzingen zodat elke bewering te controleren is.
2. **Beoordelaar-vriendelijk**: een jurist kan in één dag zien wat er verwerkt wordt, waar het naartoe gaat, wat nog niet klopt en welke vragen open staan.
3. **Werkbaar**: een eenpersoonsorganisatie kan er een verwijderverzoek en een incident mee afhandelen.

Wat deze map **niet** doet: juridische conclusies trekken, een contactadres bedenken, de verantwoordelijke benoemen of publieke tekst herschrijven. Waar het bewijs ontbreekt staat **onbekend** of **te controleren door owner**; juridische keuzes staan als **VOORSTEL** of als vraag.

## 2. Inhoud en leesvolgorde

| # | Document | Inhoud | Lezer |
|---|---|---|---|
| 1 | [`verwerkingsregister.md`](verwerkingsregister.md) | Register in de stijl van AVG art. 30: V01–V13 (accounts, spelers, stemmen, quizinhoud, hulp, feedback, Assistmate, contactlijst, e-mail, aggregaten, logs, browseropslag) met doel, gegevens, bron, ontvangers, bewaartermijn, beveiliging, voorgestelde grondslag en minderjarigen | Jurist, owner |
| 2 | [`verwerkers-en-doorgifte.md`](verwerkers-en-doorgifte.md) | P1–P11: Azure App Service, Table Storage, ACS Email, Azure OpenAI, Entra ID, DNS/registrar, GitHub, YouTube, Google Cast, Spotify, mediahosts; regio's, doorgifte buiten de EER, DPA-status | Jurist, owner |
| 3 | [`risico-en-dpia-light.md`](risico-en-dpia-light.md) | DPIA-screening en risicoregister R01–R16 met bestaande maatregelen en aanbevelingen | Jurist/DPO |
| 4 | [`rechten-en-verwijderroute.md`](rechten-en-verwijderroute.md) | Rechtenmatrix (art. 15–21), stappenplan voor verwijdering door een beheerder, reactietermijnen, gaten G01–G11 | Owner, jurist |
| 5 | [`incidentprocedure.md`](incidentprocedure.md) | Draaiboek bij datalekken: detecteren, beoordelen, 72-uursbeslissing, beheersmaatregelen, sjablonen | Owner |
| 6 | [`vragen-voor-jurist.md`](vragen-voor-jurist.md) | Open vragen Q01–Q24, afwijkingen tussen publieke tekst en code AF-01–AF-13, claim-bewijsmatrix van de drie publieke pagina's (NL/EN/ES) | Jurist (startpunt) |

**Aanbevolen volgorde voor de jurist:** `vragen-voor-jurist.md` (§2 en §3) → `verwerkingsregister.md` → `verwerkers-en-doorgifte.md` → `risico-en-dpia-light.md` → de rest.

### Legenda

- **VOORSTEL** — een voorgestelde rechtsgrond of maatregel, door de jurist te bevestigen of te corrigeren.
- **te controleren door owner** — feit dat niet uit de repository blijkt (bijv. werkelijke Azure-regio, DPA-status, platformlogs).
- **onbekend** — niet vast te stellen met de beschikbare bronnen.
- Nummers: **V** verwerkingsactiviteit · **P** verwerker · **R** risico · **G** gat in de rechtenroute · **Q** vraag aan de jurist · **AF** afwijking tussen publieke tekst en code.
- Kolom/sectie **Bron in de code** verwijst naar bestanden in deze repository (paden vanaf de root). Regelnummers zijn indicatief en verschuiven bij wijzigingen; zoek op de genoemde naam.

## 3. Korte systeembeschrijving

| Onderdeel | Feit | Bron in de code |
|---|---|---|
| Doel | Quiz voor een eigen groep op tv en telefoon; spelers doen mee zonder account | `README.md` |
| Rollen | *Speler* (geen account: naam, avatar, optionele foto) · *quizmaster* (account met wachtwoord, handmatig goedgekeurd) · *beheerder* (Entra-account in een objectID-allowlist) | `server/HostAccess.cs`, `server/HostAccountStore.cs`, `server/Game.cs` |
| Hosting | Eén Azure App Service (Linux, ASP.NET Core) met de React-client; HTTPS verplicht | `infra/main.bicep` |
| Opslag | Azure Table Storage (één account, managed identity, geen shared key) | `infra/main.bicep`, `server/Program.cs` |
| E-mail | Azure Communication Services Email via een transport-adapter (`acs` / `log` / `noop`) | `server/MailTransport.cs`, `infra/invitation-email.bicep` |
| AI | Azure OpenAI (`gpt-5-mini`) voor Assistmate, alleen voor ingelogde quizmasters | `server/QuizAssistant.cs`, `infra/assistant.bicep` |
| Retentie | Opruimtaak elke 6 uur: sessies 90 dagen na afronden of 7 dagen zonder activiteit; pilotfeedback 90 dagen; contactlijst 14 dagen/2 jaar; gebruikstellers 35 dagen; North Star 200 dagen | `server/GameStore.cs` (`GameRetention`) |
| Tracking | Geen analytics, advertenties of externe lettertypen in de client | `client/` (zie `verwerkingsregister.md` V13) |

## 4. Review-checklist en status

Alle punten staan op **Open**. Werk de kolom *Status* bij zodra er een besluit is en noteer datum en beslisser in de kolom *Besluit*.

| # | Controle of besluit | Document | Wie | Status | Besluit |
|---|---|---|---|---|---|
| 1 | Verwerkingsverantwoordelijke vaststellen (natuurlijk persoon, eenmanszaak of rechtspersoon) en publiceren (Q01) | `vragen-voor-jurist.md` | Owner + jurist | Open | — |
| 2 | Privacy-contactadres en rechtenroute (Q03). De owner heeft het adres bewust nog niet ingevuld; **niet bedenken** | `vragen-voor-jurist.md`, `rechten-en-verwijderroute.md` | Owner | Open (bewust uitgesteld) | — |
| 3 | Rol van de quizmaster en huishoudelijke uitzondering (Q02) | `vragen-voor-jurist.md` | Jurist | Open | — |
| 4 | Rechtsgronden per activiteit V01–V13 bevestigen (Q05) | `verwerkingsregister.md` | Jurist | Open | — |
| 5 | Foto's: toestemming, intrekken, derden in quizinhoud (Q06, Q07) | `verwerkingsregister.md`, `risico-en-dpia-light.md` | Jurist | Open | — |
| 6 | Minderjarigen en leeftijdsgrens; 18+ borrelcontext (Q10, Q11) | `risico-en-dpia-light.md` | Jurist | Open | — |
| 7 | Azure-regio's en verwerkersovereenkomsten controleren (Q12; checklist in `verwerkers-en-doorgifte.md` §4) | `verwerkers-en-doorgifte.md` | Owner | Open | — |
| 8 | Azure OpenAI: `GlobalStandard` of EU-datazone; bewaring door Microsoft; waarschuwing in de UI (Q13, AF-08, AF-11) | `verwerkers-en-doorgifte.md` P4 | Owner + jurist | Open | — |
| 9 | Derde partijen: YouTube, Cast, mediahosts noemen in de tekst? (Q14, AF-03) | `verwerkers-en-doorgifte.md` P8–P11 | Jurist | Open | — |
| 10 | Opvolger van ACS Email (stopgezet per 2028-09-30) (Q15) | `verwerkers-en-doorgifte.md` P3 | Owner | Open | — |
| 11 | Cookies en lokale opslag: geen banner nodig? lijst volledig? (Q16, AF-06) | `verwerkingsregister.md` V13 | Jurist | Open | — |
| 12 | Bewaartermijnen onderbouwen; auditrijen een termijn geven (Q17, Q18, AF-02, AF-05) | `verwerkingsregister.md` | Owner + jurist | Open | — |
| 13 | Afwijkingen AF-01–AF-13: per punt kiezen tussen tekst- of codewijziging (AF-01, AF-02, AF-04, AF-05, AF-11 opgelost en live sinds r44; AF-03, AF-06, AF-07, AF-08, AF-12, AF-13 tekst aangepast 2027-01-01, door owner te valideren) | `vragen-voor-jurist.md` §3 | Owner | Open | — |
| 14 | Rechtenroute en gaten G01–G11 beoordelen; reactietermijn bevestigen (Q19) | `rechten-en-verwijderroute.md` | Owner + jurist | Open | — |
| 15 | Incidentprocedure doorlopen als droogtest; sjablonen beoordelen (Q20) | `incidentprocedure.md` | Owner + jurist | Open | — |
| 16 | DPIA-screening en FG-vraag bevestigen (Q04) | `risico-en-dpia-light.md` | Jurist/DPO | Open | — |
| 17 | Aansprakelijkheid, toepasselijk recht, acceptatie van voorwaarden (Q21, Q22) | `vragen-voor-jurist.md` | Jurist | Open | — |
| 18 | E-mailmarketing: toestemmingstekst en privacytekst gelijktrekken (Q23, AF-13) | `vragen-voor-jurist.md` | Owner + jurist | Open | — |
| 19 | Publieke teksten bijwerken na de besluiten; `legalVersion` ophogen (door de owner) | `client/src/legalContent.ts` | Owner | Open | — |
| 20 | Na akkoord van de jurist: de *concept*-status uit deze documenten en uit de publieke pagina's halen | alle | Owner | Open | — |

## 5. Synchroon houden

De documenten zijn alleen waardevol als ze kloppen met de code. Werk ze bij **in dezelfde wijziging** als de code, en noteer de commit waartegen je hebt gecontroleerd bovenaan het bijgewerkte document.

| Wijziging | Werk bij |
|---|---|
| Nieuw of gewijzigd persoonsgegeven (veld in een tabel, formulier of endpoint) | `verwerkingsregister.md` (V-sectie), `rechten-en-verwijderroute.md` (matrix), `risico-en-dpia-light.md` indien het risico verandert |
| Nieuwe of gewijzigde bewaartermijn of opruimtaak | `verwerkingsregister.md`, `rechten-en-verwijderroute.md` §4, `vragen-voor-jurist.md` (claim-matrix) |
| Nieuwe verwerker, externe host, script of regio-/SKU-wijziging | `verwerkers-en-doorgifte.md`, `verwerkingsregister.md` (ontvangers), `vragen-voor-jurist.md` (AF-03, Q12–Q15) |
| Nieuwe browseropslag (`localStorage`, `sessionStorage`, cookie) | `verwerkingsregister.md` V13, `vragen-voor-jurist.md` AF-06 |
| Nieuwe beheeractie of beheertool | `rechten-en-verwijderroute.md`, `incidentprocedure.md` §3 en §5 |
| Wijziging in `client/src/legalContent.ts` | claim-matrix in `vragen-voor-jurist.md` §4; verhoog `legalVersion` en `legalChrome.updated` (publieke tekst: alleen de owner) |
| Besluit van de owner of jurist | Status in §4 van dit bestand; markeer de bijbehorende AF/Q/G/R als opgelost met de commit |

**Hulpmiddelen om feiten opnieuw te controleren** (vanaf de repository-root):

| Wat | Zoekopdracht (ripgrep-patroon) | Waar |
|---|---|---|
| Bewaartermijnen | `FromDays\|AddDays\(\|RetentionDays\|Retention` | `server/*.cs` |
| Browseropslag | `localStorage\|sessionStorage\|document.cookie` | `client/src` |
| Externe hosts en scripts | `https://` | `client/src`, `client/*.html` |
| Tabellen en registraties | `GetTableClient\|TableClient\|AddSingleton` | `server/Program.cs` |
| Endpoints (rechtenroute) | `MapGet\|MapPost\|MapPut\|MapDelete` | `server/*.cs` |
| Infra-instellingen | `location\|sku\|dataLocation\|allowSharedKeyAccess\|minimumTlsVersion` | `infra/*.bicep` |
| Wat naar Azure OpenAI gaat | `Outline\|systemPrompt\|messages` | `server/QuizAssistant.cs`, `server/AssistantDraft.cs` |

## 6. Afspraken

- Deze map bevat **geen persoonsgegevens, geheimen of sleutels**. Het verzoekenlog (`rechten-en-verwijderroute.md` §5) en het incidentregister (`incidentprocedure.md` §7) horen **buiten git**.
- Geen az-opdrachten of secretwaarden nodig om deze documenten te lezen of bij te werken; wat alleen in het Azure-portaal te zien is, staat als **te controleren door owner**.
- De documenten zijn in het Nederlands; de publieke pagina's bestaan in NL, EN en ES.
- Referentie in commits: `Refs #6`.
