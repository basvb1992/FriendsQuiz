# Platformarchitectuur, beperkingen en ops-keuzes (#46, #45)

Status 2026-12-31. Beschrijft hoe Roundmates in Azure draait, wat bewust zo is en welke beperkingen je moet kennen voordat je iets verandert.

## Overzicht

| Onderdeel | Keuze |
| --- | --- |
| Hosting | App Service (Linux, B1, 1 instance, `DOTNETCORE\|10.0`) `friendsquiz-basvb1992`, regio West-Europa |
| Opslag | Table Storage `fq…` (Standard_LRS), toegang alleen met de managed identity van de app (shared key uit) |
| Realtime | SignalR in-process (`/live`), WebSockets aan |
| Admin-login | App Service Authentication (Entra, enkelvoudige tenant), toegestaan via object-ID-lijst |
| Quizmaster-login | eigen accounts in Table Storage, PBKDF2, cookie `HttpOnly; Secure; SameSite=Strict` |
| Mail | Azure Communication Services Email (beheerd domein) |
| AI | Azure OpenAI, alleen managed identity (`disableLocalAuth`) |
| DNS | Azure DNS-zone `roundmates.net` (registrar GoDaddy), SPF `-all`, DMARC `reject`, CAA |
| Certificaat | App Service Managed Certificate (DigiCert/GeoTrust), automatisch verlengd |

## Platforminstellingen (afgesproken)

- **HTTPS-only, TLS 1.2 minimaal** (ook voor SCM), FTPS uit, remote debugging uit, basic-auth publiceren uit voor SCM en FTP. Deploys lopen via OIDC (`deploy.yml`).
- **HTTP/2 aan** (`http20Enabled` in `infra/main.bicep`, 2026-12-31). Gecontroleerd: Chromium meldt `h2` voor de pagina, `/live/negotiate` antwoordt 200 en de productieverifier (SignalR-flows) slaagt. WebSockets blijven via HTTP/1.1-upgrade lopen.
- **CAA-records** op `roundmates.net`: `0 issue "digicert.com"` en `0 issuewild ";"`. Een managed certificate wordt door DigiCert uitgegeven; een CAA-record zonder `digicert.com` laat de verlenging stilletjes mislukken. Het huidige certificaat is geldig tot 2027-06-30. De uptime-workflow faalt als er minder dan 14 dagen resteren. Terugdraaien: `az network dns record-set caa remove-record` of de hele set verwijderen. Voeg nooit een andere CA toe zonder te weten welke CA het certificaat uitgeeft.
- **Health check** `/health` (instance herstart bij aanhoudend falen); `/health/ready` controleert ook opslag.
- **Beveiligingsheaders**: zie `docs/security-headers.md` (#40).
- **Back-ups**: zie `docs/ops/backup.md` en `docs/ops/restore.md` (#41).
- **Monitoring**: zie `docs/ops/monitoring.md` (#44).

## Bekende beperkingen

1. **Eén instance, geen slots.** Roomstatus staat in Azure Table Storage; alleen aanwezigheid (`RoomPresence`) staat in het geheugen. Een deploy of herstart verbreekt live-verbindingen (clients maken vanzelf opnieuw verbinding) maar wist geen spel. Plan deploys buiten een lopende quizavond.
2. **Geen scale-out.** Meer dan één instance werkt niet zonder een backplane (Azure SignalR Service of Redis) en gedeelde roomstatus. Verticaal schalen (B2/B3) kan wel. Pas bouwen als de belasting het vraagt.
3. **SCM-site (Kudu)** heeft geen IP-beperking maar is alleen bereikbaar met Entra-identiteit (basic auth staat uit). Een allow-list op het thuisadres van de eigenaar zou de aanvalsvlakte verder verkleinen maar kan de eigenaar buitensluiten bij een wisselend IP; bewust niet gedaan.
4. **Single-region, LRS.** Een regiostoring betekent downtime tot Azure herstelt. Het herstel van gegevens loopt via de back-ups (35 dagen).
5. **Geen Key Vault.** Het Entra-clientgeheim staat als app-setting (zie hieronder).

## Entra-clientgeheim (#45)

`FRIENDSQUIZ_ENTRA_CLIENT_SECRET` is een gewone app-setting op de App Service (de Bicep-parameter `hostEntraClientSecret`). Het geheim in de app-registratie `Roundmates - Production host` **verloopt op 2027-06-22**; daarna werkt de admin-login niet meer (spelers en quizmasters merken niets, alleen `/admin`).

Alternatief zonder geheim: een door de gebruiker toegewezen managed identity als federated identity credential (workforce-configuratie). Stappen en terugdraaien staan in [entra-secretless.md](entra-secretless.md) (issue #45). Tot die omschakeling: **vernieuw het geheim vóór 2027-06-01** met
`az ad app credential reset --id 3c4231c0-5bcd-4d2b-a6c8-c5de4f1b4a6e --append --display-name "Roundmates App Service authentication" --years 1` en zet de nieuwe waarde in de app-setting (en in de lokale parameterbestanden voor `main.bicep`, zodat de volgende infra-deploy het niet terugzet).
