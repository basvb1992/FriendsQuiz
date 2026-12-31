# Back-up van de tabeldata (issue #41)

Alle toestand van Roundmates staat in Azure Table Storage (opslagaccount `fqwq4mfwbe5mj2e`, Standard LRS). Dit document beschrijft de nachtelijke export naar een privé blob-container, hoe je die inschakelt en wat hij wel en niet dekt. Terugzetten staat in [restore.md](restore.md).

**Status (2026-12-31):** de back-up staat **aan** in productie. De Bicep (`infra/backup.bicep`) is toegepast (container, zacht verwijderen, versiebeheer, lifecycle-regel, `CanNotDelete`-slot, rol voor de web-app-identiteit), `FRIENDSQUIZ_BACKUP_ENABLED=true` is gezet, de eerste export is gedraaid en een herstel-oefening naar een tijdelijk opslagaccount is geslaagd (13 tabellen, 50 rijen, SHA-256, grootte en aantallen kloppen). Zonder die schakelaar verandert er niets aan de app, de opslag of de kosten.

## 1. Wat wordt er geback-upt

Elke tabel waarvan de naam begint met `FriendsQuiz` (tabellen van iets anders in hetzelfde account blijven buiten beschouwing):

| Tabel | Inhoud (globaal) |
| --- | --- |
| `FriendsQuizGames` | kamers/sessies: spelstatus, spelers, scores, spelgeschiedenis |
| `FriendsQuizQuizzes`, `FriendsQuizQuizShares` | de quizbibliotheek en het delen van quizzen |
| `FriendsQuizHosts` | quizmasteraccounts, o.a. e-mailadres, hashes van wachtwoorden en uitnodigingscodes |
| `FriendsQuizSettings` | sitebrede instellingen en markeringen (aankondiging, mailstatus) |
| `FriendsQuizContacts`, `FriendsQuizFeedback`, `FriendsQuizPilotFeedback` | contactaanmeldingen met e-mailadres en feedback |
| `FriendsQuizSupport`, `FriendsQuizSupportChat` | supportvragen en het gesprek erover |
| `FriendsQuizAssistantUsage`, `FriendsQuizAssistantBudget` | gebruik en maandbudget van Assistmate (alleen getallen) |
| `FriendsQuizNorthStar` | de North Star-meting |

Per tabel gaan **alle rijen en alle kolommen** mee, met `PartitionKey`, `RowKey`, `Timestamp` en ETag. De typen blijven behouden (tekst, getal, Int64, kommagetal, datum/tijd, Guid, binair, ja/nee).

**De export bevat persoonsgegevens** (e-mailadressen van quizmasters en contacten, namen van spelers) en **hashes van tokens en wachtwoorden**. Behandel elke kopie als gevoelig: nooit in de repository, nooit als GitHub-artifact, nooit in een log of ticket.

## 2. Waar en in welk formaat

Container `backups` in hetzelfde opslagaccount (privé, geen anonieme toegang, geen shared key):

```
backups/
  2026/12/31/FriendsQuizGames-20261231T021500Z.jsonl.gz
  2026/12/31/FriendsQuizHosts-20261231T021500Z.jsonl.gz
  ...
  2026/12/31/manifest-20261231T021500Z.json      <- laatst geschreven
  locks/backup.lock                              <- leeg blob voor de lease
```

De datum in het pad en het run-id in de naam zijn UTC.

- **Bestand per tabel:** JSON-regels (één rij per regel), gzip. Waarden hebben OData-typeaanduidingen (`@odata.type`) waar JSON het type niet zelf draagt. De uitvoer is zuiver ASCII; tekens buiten ASCII staan als `\u`-escape. Een lege tabel geeft een geldig, leeg gzip-bestand.
- **Manifest:** tabelnaam, bestandsnaam, aantal rijen, grootte en SHA-256 per bestand, de totalen en het run-id. Het manifest wordt pas geschreven als **alle** tabellen gelukt zijn. Een run zonder manifest is dus nooit een back-up.
- Een mislukte run ruimt de bestanden op die hij schreef.

## 3. Wanneer en hoe vaak

- Een achtergrondtaak in de app start elke nacht om **03:15 Europe/Amsterdam** (instelbaar) en haalt een gemiste run later op de dag in (bij een herstart, een storing of een app die op dat moment uit stond).
- Er draait **nooit meer dan één export tegelijk**: de run neemt een lease van 60 s op `locks/backup.lock` en verlengt die elke 20 s. Een tweede instantie, of een beheerder die tegelijk op "nu" drukt, krijgt "bezig" en doet niets. Een geplande run slaat over als er minder dan 30 minuten geleden al een back-up is gemaakt.
- Een run duurt maximaal 45 minuten. De rijen worden per pagina gelezen en direct gecomprimeerd weggeschreven; er is geen volledige tabel in het geheugen.
- **Bewaartermijn:** 35 dagen. Daarna wordt de run (eerst het manifest, dan de bestanden) opgeruimd. De **nieuwste 3 manifesten blijven altijd staan**, hoe oud ook, zodat een back-up die stilvalt de container niet leegmaakt. Runs zonder manifest ouder dan een dag worden opgeruimd. Alles wat niet de vorm van een back-upbestand heeft (ook de lock) blijft ongemoeid.

## 4. Versleuteling en toegang

- **Versleuteling:** in rust met door Microsoft beheerde sleutels (standaard van Azure Storage, AES-256), onderweg TLS 1.2 (`minimumTlsVersion` staat in `infra/main.bicep`). Er is geen eigen sleutel en geen aparte versleuteling van de bestanden.
- **Wie kan lezen:** alleen Entra-identiteiten met een data-rol op het account of de container (`Storage Blob Data Reader/Contributor/Owner`). Shared key en SAS met accountsleutel zijn uit (`allowSharedKeyAccess: false`), anonieme toegang is uit. Eigenaar of Inzender op het abonnement geeft zelf **geen** leesrecht op de data, maar kan zich zo'n rol wel toekennen; controleer de roltoewijzingen daarom af en toe (`az role assignment list --scope <container>`).
- **De app** (managed identity) heeft `Storage Blob Data Contributor` op de container nodig: lezen, schrijven, een lease nemen en oude runs opruimen. Dat betekent dat een gecompromitteerde app ook back-ups kan wissen. Daar staat tegenover: zacht verwijderen, versiebeheer en het slot op het account (§5).
- De app **logt nooit rijen, bestandsnamen of uitzonderingstekst**: alleen aantallen, tabelnamen, duur en een vast woord als oorzaak (`denied`, `container-missing`, `unreachable`, `timeout`, `lease-lost`, `other`).

## 5. Inschakelen

Er zijn twee stappen: de opslag en de rol klaarzetten (eenmalig, door de eigenaar of zijn assistent) en daarna de app-instelling.

### 5a. Opslag, bescherming en rol met Bicep (aanbevolen)

`infra/backup.bicep` maakt, idempotent:

- blob-container `backups` (privé);
- zacht verwijderen van blobs en containers, 14 dagen;
- versiebeheer van blobs;
- een lifecycle-regel die back-upblobs, hun versies en snapshots na **45 dagen** verwijdert (de app ruimt zelf na 35 dagen op; de regel is het vangnet);
- een `CanNotDelete`-slot op het opslagaccount;
- de rol `Storage Blob Data Contributor` voor de managed identity van de web-app, **beperkt tot de container**.

Eerst kijken wat er zou veranderen, dan toepassen:

```powershell
az deployment group what-if -g rg-friendsquiz-prod --template-file infra/backup.bicep --parameters appName=friendsquiz-basvb1992 storageAccountName=fqwq4mfwbe5mj2e
az deployment group create  -g rg-friendsquiz-prod -n roundmates-backup --template-file infra/backup.bicep --parameters appName=friendsquiz-basvb1992 storageAccountName=fqwq4mfwbe5mj2e
```

`infra/main.bicep` roept dezelfde module aan (voor een nieuwe omgeving). **Gebruik voor de bestaande productieomgeving `backup.bicep` en niet `main.bicep`:** `main.bicep` vervangt de hele verzameling app-instellingen (zie de README) en zou met de hand gezette instellingen zoals `FRIENDSQUIZ_PUBLIC_ORIGIN` en de mailinstellingen weghalen. Wie `main.bicep` toch uitrolt, zet `FRIENDSQUIZ_BACKUP_ENABLED=true` in de omgeving, dan neemt `main.bicepparam` de schakelaar mee.

Let op:

- Het slot blokkeert ook het verwijderen van de container via Azure Resource Manager (kindresources erven het slot). Verwijderen van tabellen of blobs via de data-API (de app, de herstel-tool) blijft werken. Haal het slot bewust weg (`az lock delete`) voordat je het account of de container wilt opruimen.
- Het beheerbeleid (`managementPolicies/default`) wordt door de template vervangen. Op 2026-12-31 had het account nog geen lifecycle-beleid, geen zacht verwijderen van blobs, geen versiebeheer en geen slot; controleer dat met `az storage account management-policy show` voordat je toepast.
- Heeft iemand de rol al met de hand toegekend, dan geeft de template `RoleAssignmentExists`. Verwijder de handmatige toewijzing of sla de template over en gebruik 5b.

### 5b. Hetzelfde met de Azure CLI

```powershell
$group = 'rg-friendsquiz-prod'; $app = 'friendsquiz-basvb1992'; $account = 'fqwq4mfwbe5mj2e'
$accountId = az storage account show -g $group -n $account --query id -o tsv
$principal = az webapp identity show -g $group -n $app --query principalId -o tsv

az storage account blob-service-properties update -g $group --account-name $account `
  --enable-delete-retention true --delete-retention-days 14 `
  --enable-container-delete-retention true --container-delete-retention-days 14 --enable-versioning true
az storage container create --account-name $account -n backups --auth-mode login --public-access off
az role assignment create --assignee-object-id $principal --assignee-principal-type ServicePrincipal `
  --role 'Storage Blob Data Contributor' --scope "$accountId/blobServices/default/containers/backups"
az lock create --name "protect-$account" --lock-type CanNotDelete -g $group --resource-name $account --resource-type Microsoft.Storage/storageAccounts
```

De lifecycle-regel (`backups/20`, verwijderen na 45 dagen, ook versies en snapshots) staat in `infra/backup.bicep`; met de CLI is dat `az storage account management-policy create` met dezelfde regel als JSON. Het aanmaken van de container en de rol vraagt de rechten van de beheerder, niet die van de app: de app maakt de container in productie niet zelf aan.

### 5c. App-instellingen

Zet de schakelaar met `az webapp config appsettings set` (voegt toe, vervangt niets; de app herstart):

```powershell
az webapp config appsettings set -g rg-friendsquiz-prod -n friendsquiz-basvb1992 --settings FRIENDSQUIZ_BACKUP_ENABLED=true
```

| Instelling | Standaard | Betekenis |
| --- | --- | --- |
| `FRIENDSQUIZ_BACKUP_ENABLED` | uit | `true` of `1` zet de export aan; alles anders laat hem uit |
| `FRIENDSQUIZ_BACKUP_TIME` | `03:15` | lokale tijd van de nachtelijke run (`3`, `03` en `03:15` zijn goed) |
| `FRIENDSQUIZ_BACKUP_TIMEZONE` | `Europe/Amsterdam` | tijdzone voor de tijd; onbekend of onleesbaar valt terug op UTC |
| `FRIENDSQUIZ_BACKUP_RETENTION_DAYS` | `35` | bewaartermijn in dagen (1 tot 3650); houd hem onder de 45 dagen van de lifecycle-regel |
| `FRIENDSQUIZ_BACKUP_CONTAINER` | `backups` | naam van de container; pas dan ook `containerName` in de template aan |
| `FRIENDSQUIZ_BACKUP_BLOB_ENDPOINT` | afgeleid | blob-endpoint; standaard `FRIENDSQUIZ_TABLE_ENDPOINT` met `.table.` vervangen door `.blob.` |

Een ongeldige waarde valt terug op de standaard. Alleen `FRIENDSQUIZ_BACKUP_ENABLED=true` zonder af te leiden blob-endpoint laat de app bij het opstarten falen, met een duidelijke melding. Lokaal (Azurite) gebruikt de app `FRIENDSQUIZ_STORAGE_CONNECTION` en maakt de container zelf aan.

Uitzetten: verwijder de instelling (`az webapp config appsettings delete ... --setting-names FRIENDSQUIZ_BACKUP_ENABLED`) of zet hem op `false`. Bestaande back-ups blijven staan tot de lifecycle-regel ze opruimt.

## 6. Controleren dat het werkt

- **Systeemtab van de beheerconsole** (en `GET /api/host/admin/system`): als de back-up aanstaat verschijnt de regel **Back-up** en in de JSON het blok `backup` met de tijd van de laatste poging en het laatste succes, het aantal rijen per tabel, de bewaartermijn en bij een fout het vaste foutwoord. Toestanden: *ok*, *nog nooit gelukt* (waarschuwing), *te laat* (waarschuwing, laatste succes meer dan 26 uur geleden), *verouderd* (probleem, meer dan 50 uur) en *mislukt* (probleem). Een mislukte run telt dus mee in de algemene systeemstatus.
- **Nu draaien:** `POST /api/host/admin/backup/run` (alleen beheerder, met de gebruikelijke `X-FriendsQuiz-Request: 1`-header). Antwoord `202`; `404 backup-off` als de back-up uit staat; `409 running` als er al een run bezig is. De status verschijnt in de Systeemtab.
- **In de container kijken:** `az storage blob list --account-name fqwq4mfwbe5mj2e -c backups --auth-mode login --query "[].{naam:name,bytes:properties.contentLength}" -o table` (vraagt `Storage Blob Data Reader`).
- **De hele keten:** voer de [kwartaaloefening](restore.md#5-kwartaaloefening) uit; alleen een herstel bewijst dat een back-up bruikbaar is.

## 7. Kosten

De export is gzip-JSON en de tabellen zijn klein. Bij een paar MB per nacht en 35 bewaarde dagen blijft de opslag naar verwachting ruim onder een euro per maand (LRS, Hot); controleer dat in de eerste maand in Azure Cost Management. Versiebeheer en zacht verwijderen voegen daar weinig aan toe omdat bestanden eenmalig worden geschreven. Het budget in [finops-and-mail-dns.md](../finops-and-mail-dns.md) meldt een afwijking.

## 8. Bekende beperkingen

- **Geen momentopname.** De tabellen worden na elkaar gelezen, terwijl de app doorgaat. Rijen die tijdens de run veranderen, kunnen per tabel op een iets ander moment staan. Een kamer die precies tijdens de run wordt aangemaakt, kan in de ene tabel wel en in de andere nog niet voorkomen. Voor deze app is dat acceptabel (RPO 24 uur); Table Storage kent geen consistente momentopname.
- **`Timestamp` en ETag worden niet teruggezet.** Ze staan in de export, maar de tabelservice zet bij het terugschrijven eigen waarden. De app leest ze niet.
- **Het manifest is niet ondertekend.** De SHA-256 ontdekt beschadiging en het aanpassen van één bestand. Iemand die zowel een bestand als het manifest kan overschrijven, valt niet op. Daarom zijn zacht verwijderen, versiebeheer en een strenge roltoewijzing belangrijk.
- **Geen WORM/onveranderlijke opslag.** De app-identiteit kan back-ups verwijderen (zie §4); herstel daarvan loopt via zacht verwijderen (14 dagen) en versies.
- **Hetzelfde account en dezelfde regio (LRS).** Verlies van het hele account of de regio verliest de tabellen én de back-ups. Een kopie naar een tweede account of regio is een vervolgstap.
- **Het vangnet van 45 dagen** verwijdert ook de laatste back-ups als de export langer dan 45 dagen stilstaat. De Systeemtab meldt *verouderd* na 50 uur; reageer daarop.
- **Alleen `FriendsQuiz*`-tabellen** gaan mee. Een nieuwe tabel van de app wordt vanzelf meegenomen zolang de naam met `FriendsQuiz` begint.
- **Een tabel met een onbekend kolomtype** laat de run mislukken in plaats van gegevens stilletjes weg te laten (de status meldt `other`).
- **Eén run tegelijk, maximaal 45 minuten.** Een veel grotere dataset vraagt een andere aanpak, bijvoorbeeld per tabel parallel.
