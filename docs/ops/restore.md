# Herstellen van de tabeldata (issue #41)

Dit is het draaiboek om Roundmates terug te zetten uit de back-ups die in [backup.md](backup.md) beschreven staan. Het hulpmiddel is `tools/restore-tables` (een kleine .NET-console die dezelfde Table- en Blob-SDK gebruikt als de app; er is dus geen extra npm-pakket nodig).

## 1. Doelen

| | Doel | Toelichting |
| --- | --- | --- |
| **RPO** (hoeveel data mag verloren gaan) | **24 uur** | er is elke nacht om 03:15 een back-up. Valt één nacht uit, dan is het tot ongeveer 48 uur; de Systeemtab meldt *te laat* na 26 uur en *verouderd* na 50 uur |
| **RTO** (hoe snel weer online) | **4 uur** | inclusief aanmaken van het account, herstellen, de app omzetten en controleren. De tabellen zijn klein: het herstel zelf duurt naar verwachting minuten. De eerste oefening (§5) bevestigt of past dit |

Wat niet is geback-upt: de code en infrastructuur (die staan in de repository), de Entra-app-registraties, app-instellingen en geheimen (staan in Azure; zie de README), en de e-mail- en DNS-instellingen.

## 2. Hoe het hulpmiddel werkt

Het hulpmiddel wordt gestart vanuit de repository, op een machine waar je met `az login` bent aangemeld:

```powershell
dotnet run --project tools/restore-tables -- --source <bron> [opties]
```

Let op: zet geen `--nologo` of andere `dotnet`-opties achter `--project`; alles na `--` gaat naar het hulpmiddel.

| Optie | Betekenis |
| --- | --- |
| `--source <bron>` | **Verplicht.** Een map met een uitgepakte back-up, de blob-URL `https://<account>.blob.core.windows.net`, of een connection string (alleen voor Azurite) |
| `--container <naam>` | container bij een URL of connection string; standaard `backups` |
| `--manifest <pad>` | pad van een manifest (`jjjj/MM/dd/manifest-<run>.json`) of `latest` (standaard: het nieuwste) |
| `--target <doel>` | table-endpoint `https://<account>.table.core.windows.net` of een connection string; standaard `UseDevelopmentStorage=true` (Azurite) |
| `--table <naam>` | herstel alleen deze tabel; mag vaker (moet met `FriendsQuiz` beginnen) |
| `--dry-run` | alles controleren, niets schrijven |
| `--force` | ook herstellen in een tabel die al rijen heeft |
| `--yes` | verplicht om naar een `https`-doel te schrijven |
| `--list` | toon de manifesten in de bron (tijd, aantal tabellen en rijen) en stop |

Wat het hulpmiddel doet, in deze volgorde:

1. **Verifiëren:** leest het manifest en controleert van **elk** bestand de SHA-256, de grootte, het aantal regels en het aantal rijen. Is er iets beschadigd, gewijzigd, weggelaten of toegevoegd, dan stopt het **voordat er iets geschreven is**.
2. **Doel controleren:** een doeltabel moet **leeg** zijn (ontbreekt hij, dan wordt hij aangemaakt). Een tabel met rijen wordt geweigerd tenzij `--force`; bij `--force` worden rijen met dezelfde sleutel vervangen en rijen die er alleen in het doel staan blijven staan. Dit geldt ook bij `--dry-run`, zodat een droogloop dezelfde fout laat zien als het echte herstel.
3. **Schrijven:** per partitie in batches van maximaal 100 rijen (upsert-vervang). Typen blijven behouden (Int64, kommagetal, datum/tijd, Guid, binair, tekst met bijzondere tekens).
4. **Nacontrole:** telt per tabel het aantal rijen in het doel.

De uitvoer bevat alleen tabelnamen en aantallen, nooit rijen. Afsluitcodes: `0` gelukt, `1` mislukt (verificatie, doel niet leeg, toegang, afgebroken), `2` verkeerd gebruik.

`Timestamp` en ETag uit de back-up worden niet teruggezet; de tabelservice zet ze zelf (zie [backup.md](backup.md#8-bekende-beperkingen)).

## 3. Stap voor stap: herstellen naar een nieuw opslagaccount

Gebruik dit na verlies of beschadiging van het huidige account, of om te herstellen zonder het bestaande account aan te raken. Je zet de app daarna om naar het nieuwe account (§4). Heb je alleen een enkele tabel of een paar rijen nodig, ga dan naar §6.

Vooraf: de back-up in het oude account moet nog bereikbaar zijn. Is het account verwijderd, dan is het in sommige gevallen binnen enkele dagen terug te halen (portal, *Recover deleted storage account*); lukt dat niet, dan is er geen back-up meer. Dat is de beperking van een kopie in hetzelfde account (zie backup.md).

1. **Beslis welke back-up** en bekijk wat er is:

   ```powershell
   dotnet run --project tools/restore-tables -- --source https://fqwq4mfwbe5mj2e.blob.core.windows.net --list
   ```

   Kies het manifest vlak vóór het incident (`--manifest 2026/12/30/manifest-20261230T021500Z.json`) of laat `latest` staan.

2. **Maak het nieuwe account** (dezelfde instellingen als `infra/main.bicep`: Standard LRS, TLS 1.2, geen anonieme toegang, **geen shared key**):

   ```powershell
   $group = 'rg-friendsquiz-prod'; $new = 'fqrestore<unieke-suffix>'   # 3-24 kleine letters of cijfers
   $location = az group show -n $group --query location -o tsv
   az storage account create -g $group -n $new -l $location --sku Standard_LRS --kind StorageV2 `
     --min-tls-version TLS1_2 --allow-blob-public-access false --allow-shared-key-access false
   $newId = az storage account show -g $group -n $new --query id -o tsv
   ```

3. **Geef jezelf tijdelijk de data-rollen** (het duurt een paar minuten voor ze gelden):

   ```powershell
   $me = az ad signed-in-user show --query id -o tsv
   az role assignment create --assignee-object-id $me --assignee-principal-type User --role 'Storage Table Data Contributor' --scope $newId
   $oldId = az storage account show -g $group -n fqwq4mfwbe5mj2e --query id -o tsv
   az role assignment create --assignee-object-id $me --assignee-principal-type User --role 'Storage Blob Data Reader' --scope "$oldId/blobServices/default/containers/backups"
   ```

4. **Droogloop:** controleert de back-up en het doel en schrijft niets.

   ```powershell
   dotnet run --project tools/restore-tables -- --source https://fqwq4mfwbe5mj2e.blob.core.windows.net --manifest latest --target "https://$new.table.core.windows.net" --dry-run
   ```

   Verwacht: per tabel het aantal rijen en tot slot `Dry-run klaar: <n> rijen in 13 tabellen zouden worden hersteld.` Een fout over een hash of een aantal betekent dat dat bestand niet te vertrouwen is: kies een ander manifest.

5. **Herstel:**

   ```powershell
   dotnet run --project tools/restore-tables -- --source https://fqwq4mfwbe5mj2e.blob.core.windows.net --manifest latest --target "https://$new.table.core.windows.net" --yes
   ```

   Is het oude account niet meer bereikbaar maar heb je een kopie van de container, download die dan eerst (`az storage blob download-batch --account-name <account> -s backups -d .\backup-kopie --auth-mode login`) en gebruik `--source .\backup-kopie`. Bewaar zo'n map niet in de repository en verwijder hem na afloop: hij bevat persoonsgegevens.

6. **Herstel gedeeltelijk mislukt?** Het hulpmiddel is herhaalbaar. Wis de al deels gevulde tabellen (`az storage table delete --account-name $new -n <tabel> --auth-mode login`) en draai opnieuw, of draai met `--table <naam> --force` voor de tabellen die ontbreken.

## 4. De app naar het nieuwe account omzetten

1. Geef de **managed identity van de web-app** `Storage Table Data Contributor` op het nieuwe account (`az webapp identity show -g $group -n friendsquiz-basvb1992 --query principalId -o tsv`, dan `az role assignment create ... --scope $newId`).
2. Voor de back-ups van het nieuwe account: voer `infra/backup.bicep` uit met `storageAccountName=$new` (maakt de container, de bescherming en de rol), zie [backup.md §5a](backup.md#5a-opslag-bescherming-en-rol-met-bicep-aanbevolen). Wil je de back-ups van het oude account blijven lezen, zet dan `FRIENDSQUIZ_BACKUP_BLOB_ENDPOINT` apart; anders volgt het endpoint de tabelinstelling.
3. Zet de app-instelling om (de app herstart; zet geen andere instellingen terug naar standaardwaarden):

   ```powershell
   az webapp config appsettings set -g rg-friendsquiz-prod -n friendsquiz-basvb1992 --settings FRIENDSQUIZ_TABLE_ENDPOINT=https://$new.table.core.windows.net
   ```

4. Controleer zoals onder "Controleren dat een herstel klopt" in §5. Terugdraaien is dezelfde opdracht met het oude endpoint.

De app maakt ontbrekende tabellen zelf aan bij het opstarten; een herstel hoeft ze dus niet vooraf te maken.

## 5. Kwartaaloefening

Een back-up die niet is hersteld, is een aanname. Doe dit **elk kwartaal** en na elke grote wijziging aan tabellen of de export. Een oefening raakt productie niet: je herstelt naar Azurite of naar een wegwerpaccount.

**Voorbereiding:** de back-up draait en de Systeemtab toont *ok*.

1. **Kies de back-up:** `--list` zoals in §3 stap 1. Noteer de tijd en het aantal rijen per tabel uit het manifest.
2. **Herstel naar een leeg doel**, kies één van de twee:
   - **Azurite lokaal** (geen kosten, geen Azure-rechten voor het doel): start Azurite (`npx azurite-table --silent --inMemoryPersistence --skipApiVersionCheck`) en draai zonder `--target`:

     ```powershell
     dotnet run --project tools/restore-tables -- --source https://fqwq4mfwbe5mj2e.blob.core.windows.net --manifest latest
     ```

   - **Wegwerpaccount in Azure:** als in §3 stap 2 t/m 5, en verwijder het account na afloop (`az storage account delete -g $group -n $new --yes`).
3. **Controleer** (zie hieronder).
4. **Tijd meten** en noteer de uitkomst: totale tijd (RTO), de leeftijd van de back-up (RPO), afwijkingen en wat in dit draaiboek niet klopte. Pas dit document aan.
5. **Opruimen:** verwijder het wegwerpaccount, de tijdelijke roltoewijzingen en elke gedownloade map. Houd de oefening in het logboek van het team bij (datum, wie, back-up, duur, uitkomst, zonder gegevens).

**Controleren dat een herstel klopt:**

- **Aantallen:** het hulpmiddel verifieert de bestanden met het manifest en telt na het schrijven de rijen in het doel; het meldt per tabel de aantallen. Stem die af op de aantallen die je in stap 1 uit het manifest noteerde. Een tweede, onafhankelijke telling kan met de Storage browser in de portal.
- **Aanmelden:** log in als beheerder in een app die op het herstelde account wijst (voor een oefening: lokaal met `FRIENDSQUIZ_STORAGE_CONNECTION=UseDevelopmentStorage=true` en `FRIENDSQUIZ_HOST_KEY`; zie de README). Een quizmaster die vóór de back-up bestond, moet kunnen inloggen of een wachtwoord-herstelmail kunnen aanvragen.
- **Een kamer:** open een bestaande kamer of de spelgeschiedenis van een quizmaster en controleer dat vragen, spelers en scores aanwezig zijn.
- **Systeemtab:** toont de tabellen zonder fouten en, als de back-up aanstaat, de volgende run.

## 6. Een enkele tabel of enkele rijen herstellen

Per ongeluk gewist of overschreven? Herstel niet in de productietabel, maar in een wegwerpaccount of Azurite (§5), haal de rijen daar op en zet alleen die terug:

- Heel de tabel terugzetten in een **lege** tabel: `--table FriendsQuizContacts`.
- In een tabel die nog rijen heeft: `--table <naam> --force`. Rijen met dezelfde sleutel worden **overschreven door de versie uit de back-up** en nieuwere gegevens in die rijen gaan verloren; rijen die er alleen in het doel staan, blijven. Maak eerst een `--dry-run` en neem een verse export (`POST /api/host/admin/backup/run`) zodat je terug kunt.

## 7. Als de tool zelf niet werkt

De bestanden zijn gewone gzip-JSON-regels en het manifest is JSON. Met `az storage blob download-batch` en een willekeurige JSON-lezer kun je de rijen handmatig inzien en terugzetten. Houd daarbij rekening met de typeaanduidingen (`Int64`, `Double`, `DateTime`, `Guid`, `Binary` in `@odata.type`) en verwijder `Timestamp` en `odata.etag`. Meld het probleem en herstel het hulpmiddel; de engine-controle (`dotnet run --project tests/engine`) test het herstel in elke CI-run.
