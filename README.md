# Friends Quiz

A mobile-first party game where friends decide the winning answer. The public home introduces the Glitter & Glamour New Year's Eve experience; prepare quizzes in the host library, invite players by QR code, and open the synchronized TV screen.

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

- **Authoring:** the host library supports up to 12 rounds and 60 questions per quiz, drafts, publishing, previews, duplication, themes, and drag-and-drop or keyboard-accessible move buttons. Quiz owners can share a quiz with another active quizmaster for co-editing; edits use version checks so an older editor cannot silently overwrite newer work. Editing a template does not change a session already created from it.
- **Question types:** use player names or a custom majority poll, mark a correct trivia answer, collect moderated open answers, or ask players to arrange 3–6 items. A ranking scores only when the entire order is correct. Optional trivia speed scoring adds one point for a correct answer submitted in the first half of the voting time, before multipliers. Pausing does not count against that time.
- **Media and templates:** attach a direct HTTPS image or audio link and an accessible description. Use files you have permission to share. Devices load media from the URL directly; audio starts only when someone presses play. Download reusable quiz templates as JSON and import them into another library as drafts. These files contain authored questions and answers, not accounts, sessions, or votes. The editor warns before discarding unsaved changes.
- **Play:** the host controls round introductions, voting, pause/resume, reveals, intermediate leaderboards, and the final podium. Players choose a name and avatar on first join. A room-specific credential saved in that browser profile restores their player identity when they reopen the room link, including after closing and reopening the browser. It is not an account and does not transfer to another device or browser; clearing site data or using private browsing loses it. Players can opt in to **Keep screen awake** where the browser supports Screen Wake Lock. It is released when the page is hidden and reacquired when possible on return; device settings may still turn the display off. Late joiners start with the next question. The eligible voters and answer options are frozen when voting opens. The first accepted vote stands. In majority questions, tied top options all score and there is no winner if nobody votes. In trivia, players score only for the host-selected correct answer, which remains hidden until reveal. For open-answer questions, players each submit one short suggestion. The host privately reviews and removes inappropriate suggestions or adds options before opening a majority vote; at least two distinct options are required. The configured time applies separately to submission and voting. Unanimity adds one point before applying the question and round multipliers; finale doubling does not stack with the question's double-points setting.
- **Feedback:** signed-in quizmasters can submit ideas and issues and track their status. The configured administrator can triage submissions into the backlog; feedback is removed when its quizmaster account and data are deleted.
- **Privacy:** room codes only allow joining. Scoped credentials distinguish the host, player, and read-only TV screen. Before reveal, only turnout and a player's own vote are returned; open-answer suggestions are visible only to the host during review and to everyone after the host opens voting. Suggestions carry no author name, but participants should avoid entering personal information and hosts must moderate before publishing. Anonymous sessions expose no individual vote attribution and discard that attribution after scoring. CSV contains final rankings, not votes. Hosts can delete complete sessions and participant data. Finished sessions expire after 90 days; abandoned sessions expire after seven inactive days.
- **Storage and realtime:** the server stores versioned game snapshots, saved quizzes, quiz-share relationships, and feedback in separate Azure Tables. ETags protect score updates and quiz co-editing from stale writes. Segmented compressed payloads stay within Azure Table property limits. The clock comes from the stored server deadline; no in-memory timer is required to close voting after a restart. SignalR `GameChanged` notifications contain no votes or credentials; clients refresh their authorized snapshot, and TV highlight slides follow server timestamps.
- **API:** `/api/host` manages owned and shared quizzes, collaboration, feedback, and game history. `/api/rooms/{code}` reads role-specific state; `/join`, `/suggestion`, `/vote` and `/control` are actions under that path. Room API authorization uses `X-FriendsQuiz-Room`. `/live` authorizes its `Subscribe(code, token)` method before joining a room group. Host mutations also require same-origin request headers and, for prepared quizzes, a signed-in owner; feedback triage and account management are administrator-only.

## Invite a quizmaster

The configured Microsoft administrator can use **Quizmasters beheren** in the quiz library to create an account name and a one-time invitation code. Share the code and account name privately. It expires after seven days; **Nieuwe code** replaces an unused code. The recipient opens the quiz library, selects **Uitnodigingscode gebruiken**, and chooses a password of at least 12 characters. They then sign in using **Aanmelden met quizmasteraccount** and their account name and password. These accounts use a separate app password, not Microsoft sign-in.

Each invited quizmaster owns a separate library and can manage only their own quizzes and sessions, except for quizzes explicitly shared with them by another active quizmaster. Shared editors can update and play the quiz but cannot share or delete its source. Only the configured administrator can create, reset, revoke, or delete quizmaster accounts. **Wachtwoord herstellen** immediately invalidates the account's existing password and sign-ins and creates a new single-use code; the recipient redeems it to set a new password. Revocation blocks library and host-room access without deleting data. After revocation, **Account en gegevens verwijderen** permanently removes the account, its invitations, library, rooms, quiz shares, feedback, and participant data. The name can then be reused for a separate account. The administrator can view the latest 50 account-management actions; records keep the actor ID, account name, action, and timestamp, not passwords or codes.

Keep invitation codes and passwords private. Invitation codes are shown once and only their hashes are stored; password hashes use ASP.NET Core Identity's password hasher. Local sign-in cookies last 12 hours and can be invalidated by an app restart.

## Set up the TV

1. In the host room, select **Tv-code maken**.
2. On the TV browser, open Friends Quiz and select **Dit is een tv-scherm** (or open `/?tv=1` directly).
3. Enter the room code and the private eight-character TV code. A TV code expires after five minutes, works once, and grants only read access. Making a fresh code cancels the previous unused code.

You can still use **Open tv-scherm** or **Kopieer tv-link**, or mirror a computer's browser tab to the TV. Select **Volledig scherm** on supported browsers. Share only the player QR code or room code with players, not the TV link or TV code. The optional **Hoog contrast** quiz theme applies to the host room, players, and presentation. **Geluidseffecten** turns on short cues for voting and reveals on that device only.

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

3. In the sign-in app registration, set the Web redirect URI to the Bicep `appUrl` output followed by `/.auth/login/aad/callback`. Enable **ID tokens** under **Authentication → Implicit grant and hybrid flows** for the App Service's `code id_token` request. Do not enable implicit access tokens.

   Do not commit the sign-in secret. It is an App Service setting, not a workflow credential. Rotate it before it expires. App Service Authentication must remain enabled in production; the app relies on its validated identity headers, then checks the tenant and allowlisted host object ID.

### GitHub deployment

1. Create a **separate** Microsoft Entra deployment identity with a [GitHub OIDC federated credential](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect). Run `gh api repos/<owner>/<repository>/actions/oidc/customization/sub --jq .sub_claim_prefix` and append `:environment:production` to the returned prefix. Repositories with immutable subjects include the owner and repository IDs; legacy repositories use `repo:<owner>/<repository>`. Set the audience to `api://AzureADTokenExchange`. Grant **Website Contributor** on the Friends Quiz App Service only. Infrastructure RBAC remains part of the one-time bootstrap.
2. In GitHub, create a `production` environment, restrict deployments to `main`, and configure an approval if available. Add environment secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` for the deployment identity. Set environment variables `AZURE_WEBAPP_NAME` to the provisioned web app name and `AZURE_WEBAPP_URL` to the Bicep `appUrl` output.
3. On `main`, run **Actions → Deploy Friends Quiz → Run workflow**. The workflow verifies the app, deploys over OIDC without a publish profile, and checks the deployed health endpoint and UI. Open `/?host=dashboard` to sign in and use the quiz library. The regular join page remains anonymous.
