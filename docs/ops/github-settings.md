# GitHub repository settings and deploy identity

The settings live in GitHub and Azure, not in the repository. This page records the intended state so it can be re-applied and re-checked (read-only checks use `gh api repos/basvb1992/FriendsQuiz/...`).

## Repository settings

| Setting | Intended state | Why |
|---|---|---|
| Branch protection on `main` | Force-push and deletion blocked. **No** required pull request, review or status check. | The flow is push to `main` → Verify → manual Deploy. A required PR or check would block that flow for a one-person project; the protection only guards the history, for example against a leaked token. |
| Dependabot security updates | On, next to the version updates in `.github/dependabot.yml` (npm, NuGet, GitHub Actions; weekly, grouped, label `supply-chain`, commit prefix `deps`). | Known-vulnerable dependencies get a pull request on their own. |
| Private vulnerability reporting | On. | `SECURITY.md` and `/.well-known/security.txt` point reporters to the "Report a vulnerability" form. |
| Fork pull request approval (Actions) | `all_external_contributors` | A fork's workflow does not run, with the repository's resources, before the owner approves it. |
| Actions allowed | Optional: only GitHub-owned actions plus `azure/login` and `azure/webapps-deploy`. `sha_pinning_required` can be switched on because every `uses:` is pinned to a commit SHA. | A hijacked tag cannot change what runs. |
| Environment `production` | Deployments restricted to the `main` branch. **No required reviewer, on purpose.** | The owner starts Deploy by hand (`workflow_dispatch`), so a reviewer would only be the same person. The branch restriction, the OIDC subject below and the blocked force-push are the guards. |

## Deploy identity (OIDC)

- The Deploy workflow signs in with `azure/login` and a GitHub OIDC token (`id-token: write` is granted to the deploy job only). There is no client secret and no publish profile.
- Use a **dedicated** Microsoft Entra app registration for the deployment, with one federated credential: issuer `https://token.actions.githubusercontent.com`, audience `api://AzureADTokenExchange` and subject `repo:basvb1992/FriendsQuiz:environment:production`. Do not add branch or pull request subjects, so only a job that runs in the `production` environment can get a token. If the repository uses immutable or customised subjects, read the prefix with `gh api repos/basvb1992/FriendsQuiz/actions/oidc/customization/sub` and append `:environment:production`.
- Role: **Website Contributor** on the Roundmates web app only, not on the resource group or the subscription. Infrastructure RBAC stays part of the one-time bootstrap in the README.
- The identity's IDs sit in the `production` environment secrets (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`).

## Supply chain in Verify

- `npm audit --omit=dev --audit-level=high` fails the build on a high or critical advisory in a production npm package.
- `dotnet list server package --vulnerable --include-transitive` fails the build when it prints "has the following vulnerable packages".
- `package.json` has `overrides` for `uuid` and `@opentelemetry/instrumentation-http`, transitive dependencies of the Azurite test emulator. Remove an override once Azurite ships fixed versions.
- Every `uses:` in `.github/workflows` is pinned to a commit SHA with the version as a comment; Dependabot proposes the updates.

## Renewals

- `client/public/.well-known/security.txt` expires on 2027-12-31. Move `Expires` forward at least a month before.
