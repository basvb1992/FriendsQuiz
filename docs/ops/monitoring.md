# Monitoring en alerting (#44)

Status 2026-12-31. Roundmates draait op één App Service-instance. Zonder alerting merk je een storing pas als een speler het meldt. Dit document beschrijft wat er bewaakt wordt, hoe je het uitrolt en wat je bij een melding doet.

## Wat er bewaakt wordt

Twee onafhankelijke lagen, zodat een storing in de ene laag de andere niet verbergt.

### 1. Azure Monitor (`infra/monitoring.bicep`)

Een actiegroep `roundmates-alerts` (mail naar de eigenaar) en zes metric alerts op `rg-friendsquiz-prod`. Elke regel evalueert elke 5 minuten over een venster van 15 minuten, zodat de herstart van een gewone deploy (1 tot 2 minuten) geen melding geeft.

| Alert | Bron | Conditie (15 min) | Ernst |
| --- | --- | --- | --- |
| `roundmates-health-check` | App Service `HealthCheckStatus` | gemiddelde onder 70 procent | 0 (kritiek) |
| `roundmates-http-5xx` | App Service `Http5xx` | 20 of meer in totaal | 1 |
| `roundmates-storage-availability` | Storage `Availability` | gemiddelde onder 99 procent | 1 |
| `roundmates-slow-responses` | App Service `HttpResponseTime` | gemiddelde boven 5 seconden | 2 |
| `roundmates-plan-cpu` | Plan `CpuPercentage` | gemiddelde boven 90 procent | 2 |
| `roundmates-plan-memory` | Plan `MemoryPercentage` | gemiddelde boven 90 procent | 2 |

Alerts herstellen zichzelf (`autoMitigate`); je krijgt dan ook een "opgelost"-mail.

Uitrollen of aanpassen (het e-mailadres staat niet in de repository):

```powershell
# parameterbestand met appName en contactEmails (PowerShell geeft arrays als los argument niet goed door)
az deployment group create -g rg-friendsquiz-prod -n monitoring --template-file infra/monitoring.bicep --parameters "@monitoring.parameters.json"
```

```json
{
  "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#",
  "contentVersion": "1.0.0.0",
  "parameters": {
    "appName": { "value": "friendsquiz-basvb1992" },
    "contactEmails": { "value": ["<jouw-adres>"] }
  }
}
```

Controleren: `az monitor metrics alert list -g rg-friendsquiz-prod -o table`. De ontvanger staat op status `Enabled` (`az monitor action-group show -g rg-friendsquiz-prod -n roundmates-alerts`). De testmelding van de CLI (`test-notifications create`) weigert dit adres met "no valid receivers"; de eerste echte alert is dus ook de eerste echte bezorgtest.

### 2. Externe uptime-check (`.github/workflows/uptime.yml`)

Een GitHub Actions-workflow die elke 15 minuten `/health/ready`, `/api/site` en `/` op `https://roundmates.net` aanroept (3 pogingen per pad), de levensduur van het TLS-certificaat controleert (fout bij minder dan 14 dagen) en de mailwachtrij via `/health/mail` (zie hieronder). Een mislukte run stuurt GitHub-mail naar de repo-eigenaar. Dit werkt buiten Azure: ook als Azure Monitor of de hele App Service-omgeving stuk is, merk je het. Kosten: nul (publieke repository). GitHub kan geplande runs enkele minuten vertragen; behandel de check dus als vangnet, niet als SLA.

### 3. Vastgelopen mail (`GET /health/mail`, issue #8)

Een anonieme check die alleen `200` (in orde) of `503` antwoordt: een lege body, geen aantallen, adressen of reden. Het antwoord wordt 1 minuut hergebruikt (`Cache-Control: no-store` naar de bezoeker), zodat bezoekers geen opslagverkeer kunnen opjagen. Hij werkt ook als de site achter het slot zit.

`503` betekent één van:

- mail die al 30 minuten of langer aan de beurt is, terwijl er in die 30 minuten niets is geaccepteerd (worker staat stil, mail niet ingesteld terwijl er mail wacht, of verzenden hangt);
- een mislukte verzending in de laatste 24 uur zonder geslaagde verzending erna, terwijl een accountmail definitief is mislukt of een wachtende mail al twee keer is geprobeerd. Een ongeldig adres telt niet;
- de wachtrij kon niet uit de opslag worden gelezen.

Een uitgeput uurbudget, één mislukte poging of mail die minder dan 30 minuten wacht geven dus geen melding; de Mailstatus-kaart in de admin-console is bewust gevoeliger. Een opgegeven contactmail laat geen spoor na en telt alleen zolang er nog een andere wachtende mail met twee pogingen is.

Sinds r44 staat dit endpoint in productie; de workflow keurt alleen `200` goed. Let op: een release van vóór dit endpoint antwoordt `200` met de startpagina en slaagt dus ook.

Bij een melding: open de admin-console (Overzicht, kaart Mailstatus) voor de laatste foutreden en de wachtrij, controleer de mailinstellingen (`FRIENDSQUIZ_EMAIL_*`) en de applicatielogs. Definitief mislukte goedkeuringsmails kun je in de console opnieuw versturen.

## Wat je bij een melding doet

1. `https://roundmates.net/health/ready` en de admin-console (Systeem) bekijken: opslag, backup en gebruikerscijfers.
2. App Service: `az webapp log tail -g rg-friendsquiz-prod -n friendsquiz-basvb1992`, en in het Azure-portaal **Diagnose and solve problems**.
3. 5xx na een deploy: vorige release opnieuw uitrollen (`deploy.yml`, eerdere SHA).
4. Storage-alert: Azure Service Health voor West-Europa controleren (Table Storage).
5. Plan CPU/geheugen: kijk of er een grote sessie loopt; schalen kan met `az appservice plan update -g rg-friendsquiz-prod -n friendsquiz-basvb1992-plan --sku B2` (korte herstart; rooms worden uit opslag hersteld).

## Bewust niet gedaan

- **Application Insights/Log Analytics.** Een beschikbaarheidstest kost ongeveer EUR 8 tot 26 per maand en loganalyse kost per GB; bij een totaalbudget van ca. EUR 2 per maand weegt dat niet op tegen de externe check hierboven. Overweeg het zodra er een tweede instance of een echte SLA komt.
- **Alert op het Entra-clientgeheim.** Het verloopt op 2027-06-22 en is niet via Azure Monitor te bewaken; zie `docs/ops/architecture.md` en #45.
