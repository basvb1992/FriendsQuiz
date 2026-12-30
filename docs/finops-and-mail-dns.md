# Kosten, budgetmeldingen en mail-DNS (R08, R25)

Status 2026-12-30. Dit document beschrijft wat er in Azure staat, hoe je het opnieuw uitrolt en wat bewust handmatig blijft.

## 1. Maandbudget met meldingen

`infra/budget.bicep` maakt het budget `roundmates-monthly-cost-eur` op resourcegroup `rg-friendsquiz-prod` (alleen Roundmates; de andere resourcegroups in het abonnement vallen erbuiten).

| Onderdeel | Waarde |
| --- | --- |
| Bedrag | EUR 100 per maand (maandelijks, vanaf 2026-12-01) |
| Actuele kosten | meldingen bij 50, 65, 80 en 90 procent (EUR 50, 65, 80, 90) |
| Voorspelling | melding als de voorspelling boven 100 procent komt |
| Ontvanger | `basvanbredaa@gmail.com`, Nederlandstalige mail |

Een budget meldt alleen. Azure kan geen harde factuurgrens afdwingen. Wat het verbruik wel begrenst:

- Assistmate: euro-grootboek met maandcap van EUR 12 en harde stop (zie hieronder).
- Het modelaccount heeft een vaste capaciteit (`capacity` in `infra/assistant.bicep`, 100 duizend tokens per minuut).
- App Service draait op een vast plan (B1); er is geen autoscaling.

Opnieuw uitrollen of aanpassen (de startdatum moet de eerste van een maand zijn):

```powershell
az deployment group create -g rg-friendsquiz-prod -n roundmates-budget --template-file infra/budget.bicep `
  --parameters startDate=2026-12-01 monthlyBudget=100 --parameters contactEmails='["basvanbredaa@gmail.com"]'
```

Op PowerShell werkt een array via het commandoregelargument soms niet; zet de parameters dan in een parameterbestand (`--parameters "@budget-params.json"`).

Controleren:

```powershell
az rest --method get --url "https://management.azure.com/subscriptions/<sub>/resourceGroups/rg-friendsquiz-prod/providers/Microsoft.Consumption/budgets/roundmates-monthly-cost-eur?api-version=2023-05-01"
```

### Basislijn

Gemeten op 2026-12-30 voor de resourcegroup (Cost Management, werkelijke kosten, december nog niet afgesloten; kostendata loopt tot enkele dagen achter): App Service ca. EUR 2,12, Foundry-modellen (Assistmate en brand-art) ca. EUR 0,08, DNS, bandbreedte, e-mail en opslag samen ca. EUR 0,04. Samen ca. EUR 2,24. Neem na een volledige maand een nieuwe basislijn en stel het budget bij als het structureel veel lager of hoger uitkomt.

## 2. Assistmate-budget (R25)

De standaardwaarden zijn op 2026-12-30 door de eigenaar bevestigd:

- cap EUR 12 per UTC-maand (`FRIENDSQUIZ_ASSISTANT_MONTHLY_BUDGET`, in de beheerconsole te overschrijven);
- prijzen EUR 0,25 en EUR 2,00 per miljoen invoer- en uitvoertokens (`FRIENDSQUIZ_ASSISTANT_PRICE_INPUT` en `_OUTPUT`);
- weigering met HTTP 503 en code `budget`, `paused` of `ledger`; bij een fout in het grootboek wordt geweigerd (fail-closed).

In productie zijn deze instellingen niet apart gezet, dus de standaardwaarden gelden. De beheerconsole toont het maandverbruik.

## 3. Mail: SPF, DKIM en DMARC (R08)

Verzonden mail gebruikt de door Azure beheerde afzenderdomein-keten van Azure Communication Services (`FRIENDSQUIZ_EMAIL_SENDER`, een adres op `azurecomm.net`). De DNS-records daarvan beheert Microsoft; `node scripts/check-mail-dns.mjs azurecomm.net` toont voor het hoofddomein SPF met `-all` en DMARC met `p=reject`. ACS meldt op 2026-12-30 voor dit domein `SPF`, `DKIM`, `DKIM2`, `DMARC` en `Domain` allemaal als `Verified` (te zien via `emailServices/<naam>/domains/AzureManagedDomain`, `properties.verificationStates`).

Het publieke domein `roundmates.net` verstuurt geen mail. Het is daarom afgeschermd tegen misbruik als afzender (spoofing). In de Azure DNS-zone (`rg-friendsquiz-prod`) staan sinds 2026-12-30:

| Naam | Type | Waarde |
| --- | --- | --- |
| `@` | TXT | `v=spf1 -all` |
| `_dmarc` | TXT | `v=DMARC1; p=reject; adkim=s; aspf=s` |

Terugdraaien (of aanpassen):

```powershell
az network dns record-set txt remove-record -g rg-friendsquiz-prod -z roundmates.net -n '@' -v 'v=spf1 -all'
az network dns record-set txt remove-record -g rg-friendsquiz-prod -z roundmates.net -n '_dmarc' -v 'v=DMARC1; p=reject; adkim=s; aspf=s'
```

**Pas deze records aan zodra `roundmates.net` zelf gaat verzenden of ontvangen:** een contactadres met eigen mailbox, een eigen verzenddomein bij ACS, of een andere provider na de uitfasering van ACS Email (zie `docs/mail-transport.md`). Voeg dan het SPF-mechanisme en de DKIM-records van die provider toe, en laat DMARC pas op `reject` staan als de mail van die provider slaagt voor SPF of DKIM met uitlijning. Er is geen `rua`-adres, dus er komen geen DMARC-rapporten binnen.

Controle van de huidige stand (alleen lezen):

```powershell
node scripts/check-mail-dns.mjs roundmates.net
```

Het script meldt SPF, DMARC en MX en eindigt met exitcode 1 als SPF of DMARC ontbreekt of te zwak is. Een nieuw verzenddomein controleer je met `node scripts/check-mail-dns.mjs <domein>`.

### Echte mailboxtest (handmatig)

Dit kan geen test in de repository vervangen. Doe het bij elke wijziging van afzender of provider:

1. Laat in de drie talen (NL, EN, ES) een uitnodiging en een aanvraagbevestiging versturen naar echte mailboxen bij Gmail, Outlook en iCloud.
2. Controleer dat de mail in de inbox komt en niet in spam, en dat de koppen `spf=pass`, `dkim=pass` en `dmarc=pass` tonen (in Gmail: Toon origineel).
3. Controleer de links, de taal en de afzendernaam in de weergave.
4. Kijk daarna in de beheerkaart voor mailgezondheid of de outbox leeg is en er geen mislukte verzendingen staan.

## 4. Wat nog bij de eigenaar ligt

- Per 2028-09-30 verdwijnt ACS Email: kies een provider (`docs/mail-transport.md`).
- Echte mailboxtest in NL, EN en ES (hierboven).
- Een eventueel contactadres op `roundmates.net`: daarna SPF/DMARC aanpassen.
- Alerting op de mail-outbox (achterstand) vraagt Application Insights of een externe monitor; die zijn niet ingericht.
