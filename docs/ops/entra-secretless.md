# Admin-login zonder client secret (#45)

De admin-login draait op App Service Easy Auth met de Entra-app-registratie `Roundmates - Production host` (client-id `3c4231c0-5bcd-4d2b-a6c8-c5de4f1b4a6e`). Easy Auth gebruikt nu een client secret uit de app-setting `FRIENDSQUIZ_ENTRA_CLIENT_SECRET`. Dat geheim **verloopt op 2027-06-22**. Daarna werkt alleen de admin-login niet meer; spelers, quizmasteraccounts en de publieke site merken niets.

Er zijn twee manieren. Kies er één en doe het **vóór 2027-06-01**.

> **Stand 2027-01-01:** optie B is in productie ingesteld. Het oude geheim blijft staan tot de eigenaar de admin-login heeft bevestigd; daarna het geheim in Entra en de app-setting verwijderen.

## Optie A: het geheim vernieuwen (5 minuten, geen nieuwe onderdelen)

```powershell
$app = '3c4231c0-5bcd-4d2b-a6c8-c5de4f1b4a6e'
$secret = az ad app credential reset --id $app --append --display-name "Roundmates Easy Auth 2027" --years 1 --query password -o tsv
az webapp config appsettings set -g rg-friendsquiz-prod -n friendsquiz-basvb1992 --settings "FRIENDSQUIZ_ENTRA_CLIENT_SECRET=$secret" | Out-Null
# Werkt inloggen op https://roundmates.net/?host=dashboard? Verwijder dan het oude geheim:
az ad app credential list --id $app --query "[].{id:keyId,name:displayName,end:endDateTime}" -o table
az ad app credential delete --id $app --key-id <oude key id>
```

`--append` laat het oude geheim geldig, dus er is geen downtime. Het wijzigen van de app-setting herstart de app. Zet de volgende vernieuwing in je agenda.

## Optie B: helemaal geen geheim (federated identity credential)

Easy Auth kan zich bij Entra bekendmaken met een managed identity in plaats van een geheim ([Microsoft Learn: use a managed identity instead of a secret](https://learn.microsoft.com/azure/app-service/configure-authentication-provider-aad#use-a-managed-identity-instead-of-a-secret)). Er verloopt dan niets en er staat geen geheim in de app-settings. Microsoft documenteert dit voor workforce-tenants, en dat is wat deze app gebruikt.

Dit kan niet headless worden getest (er is een echte admin-login voor nodig). Doe het dus met jou aan het toetsenbord en laat het geheim staan tot het bewezen werkt.

1. **Maak een user-assigned managed identity** en wijs die toe aan de web-app. Wijs hem **alleen** aan deze web-app toe: elke andere resource met deze identiteit kan zich als de app-registratie voordoen. De system-assigned identiteit voor de opslag blijft zoals hij is.

   ```powershell
   az identity create -g rg-friendsquiz-prod -n id-roundmates-auth -l westeurope
   $uami = az identity show -g rg-friendsquiz-prod -n id-roundmates-auth -o json | ConvertFrom-Json
   az webapp identity assign -g rg-friendsquiz-prod -n friendsquiz-basvb1992 --identities $uami.id
   ```

2. **Voeg een federated credential toe** aan de app-registratie die die identiteit vertrouwt:

   ```powershell
   $tenant = 'fb6506fb-bd96-47de-813c-ed5e97108542'
   $body = @{
     name = 'roundmates-easyauth-uami'
     issuer = "https://login.microsoftonline.com/$tenant/v2.0"
     subject = $uami.principalId
     audiences = @('api://AzureADTokenExchange')
   } | ConvertTo-Json
   $file = New-TemporaryFile; Set-Content $file $body
   az ad app federated-credential create --id 3c4231c0-5bcd-4d2b-a6c8-c5de4f1b4a6e --parameters "@$file"
   ```

3. **Wijs Easy Auth ernaar.** Zet de client-id van de identiteit (niet die van de app-registratie) in `OVERRIDE_USE_MI_FIC_ASSERTION_CLIENTID` en verwijs `clientSecretSettingName` naar die setting:

   ```powershell
   az webapp config appsettings set -g rg-friendsquiz-prod -n friendsquiz-basvb1992 `
     --settings "OVERRIDE_USE_MI_FIC_ASSERTION_CLIENTID=$($uami.clientId)" | Out-Null
   $url = 'https://management.azure.com/subscriptions/d5449141-5934-4c9b-b567-384be1e768bd/resourceGroups/rg-friendsquiz-prod/providers/Microsoft.Web/sites/friendsquiz-basvb1992/config/authsettingsV2?api-version=2022-09-01'
   $auth = az rest --method get --url $url -o json | ConvertFrom-Json
   $auth.properties.identityProviders.azureActiveDirectory.registration.clientSecretSettingName = 'OVERRIDE_USE_MI_FIC_ASSERTION_CLIENTID'
   $file = New-TemporaryFile; Set-Content $file ($auth | ConvertTo-Json -Depth 20)
   az rest --method put --url $url --body "@$file" | Out-Null
   ```

4. **Test:** open een privévenster, ga naar `https://roundmates.net/?host=dashboard`, log in als administrator en open het tabblad Beheer. Controleer ook dat `https://roundmates.net/.auth/me` je claims toont.

5. **Pas als dat werkt:** verwijder het oude geheim en de oude app-setting.

   ```powershell
   az ad app credential delete --id 3c4231c0-5bcd-4d2b-a6c8-c5de4f1b4a6e --key-id <key id van het geheim>
   az webapp config appsettings delete -g rg-friendsquiz-prod -n friendsquiz-basvb1992 --setting-names FRIENDSQUIZ_ENTRA_CLIENT_SECRET
   ```

### Terugdraaien

Mislukt inloggen na stap 3, zet dan het geheim terug. Het oude geheim blijft geldig tot stap 5 en de app-setting `FRIENDSQUIZ_ENTRA_CLIENT_SECRET` is niet aangeraakt, dus dit werkt direct:

```powershell
$auth.properties.identityProviders.azureActiveDirectory.registration.clientSecretSettingName = 'FRIENDSQUIZ_ENTRA_CLIENT_SECRET'
$file = New-TemporaryFile; Set-Content $file ($auth | ConvertTo-Json -Depth 20)
az rest --method put --url $url --body "@$file" | Out-Null
```

## Let op

- Rol `infra/main.bicep` **niet** uit op productie om dit te doen: het vervangt alle app-settings (zie `docs/ops/architecture.md`).
- Beide opties werken nu. Optie B haalt de jaarlijkse vernieuwing weg; optie A is het eenvoudigst en heeft geen extra onderdelen.
- Dit verandert alleen hoe de app zich bij Entra bekendmaakt. Wie als administrator mag inloggen blijft door de applicatie bepaald.
