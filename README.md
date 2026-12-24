# Friends Quiz

A mobile-first party game where friends decide the winning answer. Prepare a quiz in the host library, invite players by QR code, and open the synchronized TV screen.

## Play locally

Install the .NET 10 SDK and Node.js 22.12+ (or Node.js 24+), then run `npm ci` in the repository root.

1. In one terminal, run `npm run storage`. Azurite keeps local quizzes and games in the ignored `.azurite` directory.
2. In a PowerShell terminal, start the API:

   ```powershell
   $env:ASPNETCORE_ENVIRONMENT = 'Development'
   $env:FRIENDSQUIZ_HOST_KEY = Read-Host -MaskInput 'Choose a private quizmaster key (at least 16 characters)'
   dotnet run --project server --no-launch-profile -- --urls http://127.0.0.1:5075
   ```

3. In a third terminal, run `npm run dev`. Open `http://localhost:5173/?host=dashboard` and sign in with that key.
4. Choose **Nieuwe quiz** or load the example with 50 Dutch questions. Add and reorder rounds and questions, save a draft or preview it, then choose **Publiceren → Spelen**. In the lobby, choose **Open tv-scherm** and have players join.

To try separate phones on a trusted local network, run `npm run dev -- --host 0.0.0.0` and open the host view at the computer's LAN IP instead of `localhost`. The QR code uses the host page's address. Do not expose the development preview publicly. Use separate browser profiles if testing multiple players on one computer.

## How it works

- **Authoring:** the host library supports up to 12 rounds and 60 questions per quiz, drafts, publishing, previews, duplication, themes, and drag-and-drop or keyboard-accessible move buttons. Editing a template does not change a session already created from it.
- **Play:** the host controls round introductions, voting, pause/resume, reveals, intermediate leaderboards, and the final podium. Players select an avatar and reconnect in the same browser without an account. Late joiners start with the next question. The eligible voters and answer options are frozen when each question opens. The first accepted vote stands; there is no winner if nobody votes. All winning ties score. Unanimity adds one point before applying the question and round multipliers; finale doubling does not stack with the question's double-points setting.
- **Privacy:** room codes only allow joining. Scoped credentials distinguish the host, player, and read-only TV screen. Before reveal, only turnout and a player's own vote are returned. Anonymous sessions expose no individual vote attribution and discard that attribution after scoring. CSV contains final rankings, not votes. Hosts can delete complete sessions and participant data. Finished sessions expire after 90 days; abandoned sessions expire after seven inactive days.
- **Storage and realtime:** the server stores one versioned snapshot per session and one record per saved quiz in Azure Tables. An ETag makes reveal and score updates atomic. Segmented compressed payloads stay within Azure Table property limits. The clock comes from the stored server deadline; no in-memory timer is required to close voting after a restart. SignalR `GameChanged` notifications contain no votes or credentials; clients refresh their authorized snapshot, and TV highlight slides follow server timestamps.
- **API:** `/api/host` manages owned quizzes and history. `/api/rooms/{code}` reads role-specific state; `/join`, `/vote` and `/control` are actions under that path. Room API authorization uses `X-FriendsQuiz-Room`. `/live` authorizes its `Subscribe(code, token)` method before joining a room group. Host mutations also require same-origin request headers and, for prepared quizzes, a signed-in owner.

Live deployment deliberately uses one App Service instance. Add an appropriate SignalR scale-out service and retest before enabling multiple instances. English is available via the language switch; authored quiz text is not automatically translated.

## Verify and publish a package

```powershell
npm run build
dotnet build server
npx playwright install chromium
npm test
dotnet publish server -c Release -o .artifacts\publish
az bicep build --file infra\main.bicep --stdout
```

Playwright starts its own emulator, server, and browser preview on separate ports, and never uses your Azure subscription. The publish package includes the compiled frontend in `wwwroot`, so the API and UI share one origin.

## Deploy to Azure from GitHub

The template provisions a Linux App Service **Basic B1** plan and a Standard LRS storage account. It uses App Service Authentication for the quizmaster and the app's managed identity for Azure Tables. Azure charges for the App Service plan while it exists. Confirm your subscription, region, and budget before provisioning.

### One-time Azure bootstrap

1. In the subscription's Microsoft Entra tenant, register a **single-tenant web app** for quizmaster sign-in and create a client secret for App Service Authentication. Where necessary, invite the intended host into the tenant as a guest and use that tenant's **user object ID**, not the email address. No Microsoft Graph permissions are needed by Friends Quiz.
2. Sign in to Azure CLI and target the intended subscription explicitly. Use an account that can provision the resource group and grant Azure RBAC roles.

   ```powershell
   $subscription = '<subscription-id>'
   $group = '<resource-group>'
   az group create --subscription $subscription --name $group --location westeurope
   $env:FRIENDSQUIZ_AZURE_APP = '<globally-unique-app-name>'
   $env:FRIENDSQUIZ_ENTRA_CLIENT_ID = '<quizmaster-app-client-id>'
   $env:FRIENDSQUIZ_HOST_OBJECT_IDS = '<host-object-id>[,<another-host-object-id>]'
   $env:FRIENDSQUIZ_ENTRA_CLIENT_SECRET = Read-Host -MaskInput 'Quizmaster app client secret'
   az deployment group create --subscription $subscription --resource-group $group --parameters infra\main.bicepparam
   Remove-Item Env:\FRIENDSQUIZ_ENTRA_CLIENT_SECRET
   ```

3. In the sign-in app registration, set the Web redirect URI to the Bicep `appUrl` output followed by `/.auth/login/aad/callback`.

   Do not commit the sign-in secret. It is an App Service setting, not a workflow credential. Rotate it before it expires. App Service Authentication must remain enabled in production; the app relies on its validated identity headers, then checks the tenant and allowlisted host object ID.

### GitHub deployment

1. Create a **separate** Microsoft Entra deployment identity with a [GitHub OIDC federated credential](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect). Run `gh api repos/<owner>/<repository>/actions/oidc/customization/sub --jq .sub_claim_prefix` and append `:environment:production` to the returned prefix. Repositories with immutable subjects include the owner and repository IDs; legacy repositories use `repo:<owner>/<repository>`. Set the audience to `api://AzureADTokenExchange`. Grant **Website Contributor** on the Friends Quiz App Service only. Infrastructure RBAC remains part of the one-time bootstrap.
2. In GitHub, create a `production` environment, restrict deployments to `main`, and configure an approval if available. Add environment secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` for the deployment identity. Set environment variables `AZURE_WEBAPP_NAME` to the provisioned web app name and `AZURE_WEBAPP_URL` to the Bicep `appUrl` output.
3. On `main`, run **Actions → Deploy Friends Quiz → Run workflow**. The workflow verifies the app, deploys over OIDC without a publish profile, and checks the deployed health endpoint and UI. Open `/?host=dashboard` to sign in and use the quiz library. The regular join page remains anonymous.
