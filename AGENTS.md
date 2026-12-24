# Friends Quiz repository conventions

- `client/` is the Dutch-first React/Vite/Tailwind UI; `server/` is the ASP.NET Core API and SignalR hub; `infra/` and `.github/workflows/` describe cloud delivery.
- Server state decides timers, eligibility, round progression, votes, and scoring. Keep reveal and scoring atomic and room-scoped. Never broadcast credentials, tallies before reveal, or individual anonymous votes.
- Use `QuizRules` for input validation, `GameStore.Change` for atomic room transitions, and owner checks for quiz templates and history. Preserve the same-origin boundary and keep App Service authentication headers out of development login logic.
- Do not add credentials or user data to this public repository. Use Azurite for local work, managed identity for production storage, and OIDC for GitHub deployments.
- Build and test with `npm run build`, `dotnet build server`, and `npm test`. Target new state transitions and privacy boundaries in the existing Playwright suite.
