# Verwerkers, ontvangers en doorgifte buiten de EER

> **Status: concept — niet getoetst door een jurist.** Gecontroleerd tegen de code op commit `db8dd2c`. Dit document zegt **wat de code en de Bicep-sjablonen aantonen**. Wat alleen in het Azure-portaal, bij een leverancier of in een contract te zien is, staat als **te controleren door owner** (er zijn bewust geen `az`-opdrachten uitgevoerd en geen geheimen gelezen). De juridische beoordeling (wie is verwerker, welke doorgiftegrond) is aan de jurist: zie [`vragen-voor-jurist.md`](vragen-voor-jurist.md).

## 1. Overzicht in één blik

```
Speler / quizmaster / scherm (browser)
   │  HTTPS                                  ┌──────────────────────────────┐
   ├────────────────────────────────────────►│ Azure App Service (Linux B1) │── Table Storage (sessies, accounts,
   │  SignalR /live (zelfde app, geen         │  één instantie, ASP.NET Core │   quizzen, feedback, contacten, tellers)
   │  Azure SignalR Service)                  └───────┬───────────┬──────────┘
   │                                                  │           │ managed identity
   │                                                  │           ├── Azure OpenAI (alleen Assistmate)
   │                                                  │           └── ACS Email (verzenden van mail)
   │ (alleen na expliciete actie / bij gebruik)
   ├── YouTube (nocookie-iframe + iframe_api-script)   ← muziekfragmenten en video
   ├── Google gstatic (Cast-SDK)                        ← alleen bij casten
   ├── Spotify (alleen een link naar open.spotify.com)  ← lobbymuziek
   └── willekeurige HTTPS-host (afbeelding/audio/video) ← door de quizmaster gekozen mediaverwijzing

Beheerder ──► Microsoft Entra (App Service Authentication) ──► App Service
Domein: GoDaddy (registrar) → Azure DNS-zone → App Service (managed certificaat)
Code/deploy: GitHub (Actions, OIDC) — geen persoonsgegevens van spelers of quizmasters
```

Bron: `server/Program.cs` (`AddSignalR`, `MapHub<GameHub>("/live")`; geen Azure SignalR Service, geen Application Insights, geen Sentry — gezocht in `server/`, `infra/`, `*.csproj`), `infra/*.bicep`, `README.md` (sectie *Custom domain*), `.github/workflows/deploy.yml`.

## 2. Verwerkerstabel

Legenda DPA-status: **te controleren door owner** = in de repository niet aantoonbaar; de owner moet nagaan of de standaard-verwerkersvoorwaarden (bijvoorbeeld Microsoft Products and Services DPA) van toepassing zijn op zijn abonnement/tenant en dat vastleggen.

| # | Partij / dienst | Rol (VOORSTEL, jurist beoordeelt) | Welke gegevens | Regio / locatie volgens de repo | DPA-status | Bron in de code |
|---|---|---|---|---|---|---|
| P1 | **Microsoft Azure App Service** (Linux, SKU B1, één instantie) | Verwerker (hosting) | Alle verkeer: namen, avatars, foto's, stemmen, quizinhoud, inlog, e-mailadressen in verzoeken; IP-adressen kunnen in platform-/proxylogs van Azure staan (niet uit de repo te bevestigen) | `location = resourceGroup().location`: de **werkelijke regio staat niet in de repo** (README noemt `westeurope` alleen als voorbeeld; resourcegroep `rg-friendsquiz-prod`). **Te controleren door owner** | te controleren door owner | `infra/main.bicep` (regels 8, 57–69: `httpsOnly`, `ftpsState: Disabled`, managed identity), `README.md` |
| P2 | **Azure Table Storage** (Storage-account, Standard_LRS, TLS 1.2, geen shared key, geen publieke blobs) | Verwerker (opslag) | Alle persistente data: kamers/spelers/foto's, accounts (wachtwoord-hash, e-mail), quizzen, feedback, contactlijst, pilotfeedback, tellers, auditlog | Zelfde `location` als P1; **LRS = drie kopieën binnen één datacenter, geen geo-replicatie**. Geen soft-delete/back-up ingesteld. **Regio te controleren door owner** | te controleren door owner | `infra/main.bicep` (regels 28–37), `server/Program.cs` (tabelclient met `ManagedIdentityCredential`) |
| P3 | **Azure Communication Services — Email** | Verwerker (verzending van bevestigings-, goedkeurings- en nieuwsmails) | Ontvangeradres, onderwerp, mailtekst met bevestig-/afmeld-/verwijderlinks | `dataLocation = 'Europe'` (parameter, standaard); resources zelf `location: 'global'`; `userEngagementTracking: Disabled`; Azure-beheerd domein; `disableLocalAuth: true`. **ACS Email wordt per 2028-09-30 stopgezet** (opvolger, DPA en dataresidentie zijn nog owner-besluiten). Bewaring van verzonden mail bij de leverancier is onbekend | te controleren door owner | `infra/invitation-email.bicep` (regels 7, 17–41), `docs/mail-transport.md`, `server/AcsMailTransport.cs`, `server/MailTransport.cs` (`FRIENDSQUIZ_MAIL_TRANSPORT` = `acs` \| `log` \| `noop`) |
| P4 | **Azure OpenAI** (Assistmate; model `gpt-5-mini` 2025-08-07 standaard) | Verwerker (AI-verwerking, alleen als een ingelogde quizmaster de assistent gebruikt) | Bericht en gespreksgeschiedenis; indien aangevinkt (standaard aan) de open quiz als tekst: titel, teamnamen, uitgesloten namen, vragen/antwoorden, mediabeschrijvingen — **geen mediaverwijzingen, geen foto's, geen spelersgegevens**; voor beheerders ook uitkomsten van beheertools (quizmasternaam, status, aanvraagtekst, nooit e-mailadressen) | `deploymentSku` standaard **`GlobalStandard`**: verwerking kan **in elke Azure-regio** plaatsvinden (`DataZoneStandard` houdt verwerking binnen de EU-datazone, tegen meerprijs). Account-/deploymentregio en de feitelijk gekozen SKU zijn **te controleren door owner**. `publicNetworkAccess: Enabled`, `disableLocalAuth: true` (alleen managed identity). Microsoft-abuse-monitoring/bewaring van prompts: niet uit de repo af te leiden | te controleren door owner | `infra/assistant.bicep` (regels 6, 13–18, 35–52), `server/QuizAssistant.cs` (token via `ManagedIdentityCredential`, scope `cognitiveservices.azure.com`), `server/AssistantDraft.cs` (`Outline`) |
| P5 | **Microsoft Entra ID** (App Service Authentication, enkele tenant) | Verwerker/ontvanger voor de inlog van **beheerders** (de owner) | Entra-identiteit van de beheerder (object-ID, weergavenaam) | Tenant-locatie: te controleren door owner. Quizmasters en spelers gebruiken Entra **niet**. App Service Authentication gebruikt een **client secret** als app-instelling (`FRIENDSQUIZ_ENTRA_CLIENT_SECRET`; waarde niet gelezen) | te controleren door owner | `server/HostAccess.cs` (`GetAdministrator`, allowlist `FRIENDSQUIZ_HOST_OBJECT_IDS`), `server/Program.cs` (productie vereist `FRIENDSQUIZ_ENTRA_TENANT`), `infra/main.bicep` (`hostEntraClientSecret`) |
| P6 | **GoDaddy** (registrar) en **Azure DNS-zone** | Registrar / DNS-hosting; geen inhoud van gebruikers | Domeinnaam `roundmates.net` en DNS-records; bij DNS-queries zien resolvers/DNS-hosts IP-adressen van opvragers (standaardgedrag van DNS) | Azure DNS: wereldwijd (global service); GoDaddy: buiten de repo | n.v.t. voor gebruikersdata; registrant-gegevens van de owner staan bij GoDaddy (WHOIS) — **owner checkt of privacy-afscherming aan staat** | `README.md` (regels 85, 561, 576), `server/CanonicalHost.cs` |
| P7 | **GitHub** (repository en Actions) | Verwerker/leverancier voor broncode en CI/CD; **geen persoonsgegevens van spelers of quizmasters** | Broncode; deploy via OIDC met repository-secrets/variabelen (waarden niet gelezen); issues/PR's bevatten geen spelersdata | n.v.t. | n.v.t. (alleen als issues persoonsgegevens bevatten — beleid: niet doen) | `.github/workflows/deploy.yml` (`azure/login@v2`, `id-token: write`), `.github/workflows/verify.yml` |
| P8 | **YouTube / Google** — `youtube-nocookie.com`-iframe en script `https://www.youtube.com/iframe_api` | Zelfstandige derde partij waarvan het apparaat van de gebruiker content ophaalt (geen verwerker; de owner verwerkt geen gegevens daar). **Jurist: is dit een doorgifte door de owner of een eigen verwerking van Google?** | IP-adres, user-agent, referrer (`strict-origin-when-cross-origin`), cookies/opslag die YouTube zelf plaatst. Een speler/scherm laadt dit alleen na een **expliciete actie** (`fragmentEnabled` begint `false`; knop "YouTube-speler laden") | Google: wereldwijd, VS-doorgifte mogelijk | n.v.t. (geen DPA mogelijk; Google is eigen verwerkingsverantwoordelijke) | `client/src/MusicFragment.tsx` (regels 70–80), `client/src/musicFragments.ts` (regel 65: `iframe_api`), `client/src/App.tsx` (regels 267, 408–409, 1087–1111) |
| P9 | **Google Cast SDK** (`gstatic.com`) | Zelfstandige derde partij; alleen bij casten naar een Chromecast/Google TV | Sender: `https://www.gstatic.com/cv/js/sender/v1/cast_sender.js` na druk op de cast-knop; receiver: `…/caf_receiver/v3/cast_receiver_framework.js` op de receiverpagina. Over het Cast-kanaal gaat alleen een eenmalige koppelcode; de host-sleutel wordt nooit naar de Chromecast gestuurd. IP/user-agent gaan naar Google bij het laden van de scripts. Feature is optioneel: alleen actief als `Cast:ApplicationId` is geconfigureerd | Google: wereldwijd | n.v.t. | `client/src/cast/sender.ts` (regel 3), `client/src/cast/receiver.ts` (regel 6), `client/cast-receiver/index.html` (regel 71), `server/CastConfig.cs`, `docs/chromecast.md` (sectie *Privacy and safety properties*) |
| P10 | **Spotify** | Alleen een externe link (`target=_blank`) naar `open.spotify.com/playlist/…`; er wordt geen Spotify-script of -embed geladen | Pas bij het klikken op de link ziet Spotify de gebruiker | n.v.t. | n.v.t. | `client/src/LobbyMusic.tsx` (regels 9–14), `client/src/HostDashboard.tsx` (regels 147–148: Spotify-muziekfragmenten worden afgekeurd) |
| P11 | **Willekeurige mediahosts** (afbeelding/audio/video via HTTPS-link die een quizmaster instelt) | Door de quizmaster gekozen derde partijen; de owner heeft geen contract met hen | Het apparaat van speler/scherm haalt de bron rechtstreeks op: IP-adres en user-agent zijn zichtbaar voor die host (afbeeldingen met `referrerPolicy="no-referrer"`). Validatie: alleen HTTPS, DNS-hostnaam, geen loopback/userinfo, ≤ 512 tekens | Onbekend (per host) | n.v.t. | `server/Quiz.cs` (`ValidateMedia`), `client/src/App.tsx` (media-rendering) |

**Niet gebruikt (gezocht in `client/`, `server/`, `infra/`):** Google Analytics/Tag Manager, Plausible, Matomo, advertentie- of conversiepixels, `sendBeacon`, externe lettertypen, Application Insights, Log Analytics, Azure SignalR Service, Sentry, betaalprovider, CDN, e-mailmarketingdienst van derden.

## 3. Doorgifte buiten de EER — open punten

De repository bewijst **niet** in welke regio’s de diensten draaien. Daarom hieronder wat bekend is en wat de owner moet nagaan.

| Vraag | Wat de code/infra zegt | Actie |
|---|---|---|
| In welke Azure-regio staan App Service en Table Storage? | `resourceGroup().location`; voorbeeld `westeurope`; echte waarde niet in de repo | **Owner:** in het portaal bevestigen en hier noteren (datum + regio) |
| Waar worden Azure OpenAI-prompts verwerkt? | `GlobalStandard` is de Bicep-standaard (willekeurige Azure-regio, ook buiten de EU). De publieke tekst zegt "hangt af van de ingestelde implementatie" | **Owner:** feitelijke SKU/regio noteren; overweeg `DataZoneStandard` (EU-datazone) of een vaste regio; **jurist:** is `GlobalStandard` verenigbaar met de belofte in de privacyverklaring? |
| Wordt de inhoud van prompts bewaard door Microsoft (abuse monitoring)? | Niet uit de code af te leiden; geen `store`-vlag in de aanroep, gesprek wordt niet server-side bewaard | **Owner:** Microsoft-voorwaarden voor Azure OpenAI nalezen en eventueel *modified abuse monitoring* aanvragen |
| Waar worden ACS Email-gegevens opgeslagen? | `dataLocation = 'Europe'` | **Owner:** bevestigen in het portaal; **plan:** opvolger voor 2028-09-30 (`docs/mail-transport.md`) |
| Is de standaard-DPA van Microsoft van toepassing? | Niet in de repo | **Owner:** bevestigen (tenant/abonnement, klanttype) en het document + datum opslaan buiten de repo |
| YouTube/Google en Cast: is er sprake van "doorgifte"? | Het apparaat van de gebruiker maakt de verbinding na een expliciete actie; de owner stuurt zelf geen persoonsgegevens naar Google | **Jurist:** beoordelen en de tekst in de privacyverklaring afstemmen (nu alleen "YouTube of een audiolink"; Cast en willekeurige hosts staan er niet in — AF-03) |
| Beheerder-/Entra-gegevens | Alleen de owner zelf; tenant-locatie onbekend | **Owner:** vastleggen |

## 4. Checklist voor de owner (verwerkerscontrole)

| # | Controle | Status |
|---|---|---|
| 1 | Azure-regio's van App Service, Storage, Azure OpenAI en ACS Email vastleggen (datum, portaalscherm) | Open |
| 2 | Bevestigen dat de Microsoft-verwerkersvoorwaarden (DPA) gelden voor het abonnement; bewijs bewaren buiten de repo | Open |
| 3 | Besluit `GlobalStandard` vs `DataZoneStandard` voor Azure OpenAI; publieke tekst daarop afstemmen (na jurist) | Open |
| 4 | Platformlogging van de App Service (toegangslogs, bewaartermijn) nagaan; zie `verwerkingsregister.md` V12 | Open |
| 5 | Back-up/soft-delete en herstel van Table Storage: bewust besluit + eventueel documenteren in het register | Open |
| 6 | Opvolger voor ACS Email (stop 2028-09-30) kiezen en dan dit document en V10 bijwerken | Open |
| 7 | GoDaddy: WHOIS-privacy/registrantgegevens nakijken | Open |
| 8 | Bij elke nieuwe externe dienst of nieuw extern script: eerst dit document en `verwerkingsregister.md` bijwerken, dan pas livegang | Doorlopend |

## 5. Bijhouden

- Nieuwe `https://`-URL in `client/` (script, iframe, font, API) of een nieuwe Azure-resource in `infra/`: voeg een rij toe in §2 en pas de publieke tekst na jurist-akkoord aan (`legalVersion` in `client/src/legalContent.ts` ophogen).
- Controle-zoekopdracht (zie ook [`README.md`](README.md)): `rg -n "https://" client/src client/*.html client/cast-receiver` en `rg -n "resource .* '" infra/*.bicep`.
