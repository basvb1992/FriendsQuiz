# Security headers and Content-Security-Policy

The server sets the security headers of every response and a Content-Security-Policy (CSP) on every HTML page.
`server/SecurityHeaders.cs` is the one place that defines them; the middleware is the first one in `Program.cs`, so
redirects and error pages carry the headers too. Azure's front end adds `Strict-Transport-Security`; the app does not.

## What is sent

| Header | Value | Why |
| --- | --- | --- |
| `X-Content-Type-Options` | `nosniff` | A script or stylesheet is only run when the server says it is one. All responses. |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Other sites see our origin, never the room code in `/?room=CODE`. |
| `Permissions-Policy` | `camera=(self)`, the rest off | Players take a selfie. Microphone, location, payment, USB, sensors, ... are not used and are off for every frame. Fullscreen, autoplay and encrypted-media are not listed, because the YouTube frames get them from their own `allow` attribute. |
| `Cross-Origin-Opener-Policy` | `same-origin` | Entra sign-in is a full-page redirect to `/.auth/login/aad` (no popup), the app never calls `window.open`, and the builder preview frames are same-origin. |
| `X-Frame-Options` | `DENY` (`SAMEORIGIN` for the preview frame) | `frame-ancestors` for browsers that do not know it, and it stays in report-only mode. |
| `Server` | removed | `ConfigureKestrel(AddServerHeader = false)`. |
| `Content-Security-Policy` | see below | Blocks injected scripts, frames and requests. HTML pages and API responses. |

## The policy

Every page gets `default-src 'self'`, `base-uri 'self'`, `object-src 'none'`, `form-action 'self'`, `font-src 'self'`,
`manifest-src 'self'`, `style-src 'self'` and `upgrade-insecure-requests`. What differs per page:

| Page | Selected by | Scripts | Images, media | Connections | Frames |
| --- | --- | --- | --- | --- | --- |
| Public pages (home, `/en/`, `/es/`, occasion and legal pages) | an indexable path | `'self'` | `'self'`, `data:` | `'self'` | none, framed by none |
| App shell (host console, TV, player, builder, practice, admin, minigames) | a `noindex` path (`SearchIndexing.NoIndex`) | `'self'`, YouTube IFrame API, Cast sender | `'self'`, `data:`, `blob:`, `https:` | `'self'` | `'self'` and `youtube-nocookie.com`, framed by none |
| Builder preview (`/?preview=frame`) | the query | as the app shell | as the app shell | `'self'` | as the app shell, **framed by `'self'`** |
| Cast receiver (`/cast-receiver/`) | the path | `'self'`, Cast receiver framework, YouTube IFrame API | as the app shell | `'self'`, `ws://localhost:8008` | `youtube-nocookie.com`, framed by none, no `upgrade-insecure-requests` |
| API (`/api`, `/live`, `/health`) | the path | | | | `default-src 'none'; frame-ancestors 'none'` |
| Static assets | not HTML | no CSP, only the first four headers | | | |

Choices worth knowing:

- **No hashes, no nonces, no `'unsafe-inline'` for scripts.** The pages are static files, the same for every visitor.
  Their theme script is `client/public/theme-init.js` (and `client/public/cast-receiver/*` for the receiver) instead of an
  inline script. JSON-LD (`type="application/ld+json"`) is data and is not executed. Add a new inline script and the
  browser blocks it; make it a file in `client/public` instead.
- **`'unsafe-inline'` only for style attributes** (`style-src-attr`). The prerendered pages carry `style=""` attributes and an
  attribute cannot run script. Style elements and stylesheets from other origins stay blocked.
- **`https:` for images and media in the app shell.** Quiz hosts paste pictures, audio and video from any public https
  address into their questions (the server checks the address is https and public). That is the product, so the origin
  cannot be listed. Scripts, frames and connections stay on an allow list; this is the one broad entry.
- **`connect-src 'self'`.** The app only calls its own API and SignalR (`/live`): a WebSocket on the same host, which
  `'self'` covers in current browsers. An older browser that does not apply `'self'` to `ws:`/`wss:` falls back to
  server-sent events or long polling on the same origin, which also works.
- **Third-party scripts are limited to a path**, not a host: `www.gstatic.com` and `www.youtube.com` serve far more than
  the libraries the app loads.
- **The Cast receiver is the one route with an exception**: Google's receiver framework
  (`https://www.gstatic.com/cast/sdk/libs/`) and the Chromecast's own message bus (`ws://localhost:8008`). The global policy
  is not loosened for it. **The receiver's policy is always report-only** (`Content-Security-Policy-Report-Only`): it only
  runs on a Chromecast, where Google's framework cannot be tried out in CI. It can be enforced (remove the `Surface.Receiver`
  clause in `SecurityHeaders.Apply`) once the receiver has been run on real hardware without a violation in the console.

## Report-only: the safety valve

Set the app setting `FRIENDSQUIZ_CSP_REPORT_ONLY` to `1` (or `true`) and restart the site: the same policy is then sent
as `Content-Security-Policy-Report-Only`. Browsers log what the policy would have blocked and block nothing. The server
logs a warning at start-up. Remove the setting to enforce again. The other headers are not affected.

```powershell
az webapp config appsettings set -g <resource-group> -n <app-name> --settings FRIENDSQUIZ_CSP_REPORT_ONLY=1
az webapp config appsettings delete -g <resource-group> -n <app-name> --setting-names FRIENDSQUIZ_CSP_REPORT_ONLY
```

## Reading a violation

Open the browser console (F12). A blocked request reads like

```
Loading the image 'https://pictures.example.com/pizza.png' violates the following Content Security Policy directive:
"img-src 'self' data: blob:". The action has been blocked.
```

The directive says which list in `SecurityHeaders.Policy` needs the origin (`img-src`, `script-src`, `frame-src`,
`connect-src`, ...). The same event is available to scripts as `securitypolicyviolation`. For a page that is not
yours to open (a Chromecast), switch to report-only and read the console of the host that cast.

## Adding a third-party origin

1. Decide if the page really needs it. Prefer serving the file from `'self'`.
2. Add the narrowest source (a path, not a host) to the directive of the surfaces that need it in
   `server/SecurityHeaders.cs`, with a comment saying what loads it and why.
3. Mirror it in `tests/engine/SecurityHeadersChecks.cs` and `tests/security-headers.spec.ts`.
4. Stub the origin in `stubThirdParties` of `tests/csp-guard.spec.ts` if a flow now loads it, and let that suite prove
   the flow runs without a violation.

## Tests

- `dotnet run --project tests/engine`: the policy of every surface, the headers on redirects and error pages, and the
  report-only switch, in-process (`tests/engine/SecurityHeadersChecks.cs`).
- `tests/security-headers.spec.ts`: the headers on `/`, a static asset, an API route and `/cast-receiver/`, no `Server`
  header, report-only, and no inline script, style element or event-handler attribute in any built page.
- `tests/csp-guard.spec.ts`: walks home, a language switch, the join page, a selfie, the practice round, the host console, the TV,
  the scoreboard, a question with a picture and YouTube, the builder with its preview, the minigame lab, the admin login and the
  Cast receiver. Any `securitypolicyviolation` event, CSP console message or CSP-blocked request fails the test.

The rest of the Playwright suite runs against Vite's dev server, which sends no policy. These two specs start the
server on the built client instead (`tests/support/built-app.ts`: `vite build` into `.artifacts`, then the real server
with `ASPNETCORE_WEBROOT` pointing at it), so they see exactly what production serves.

Not covered locally: real Google SDKs (they are replaced by stubs, so a new gstatic path in a future SDK version shows
up only on a real device or in production), real Entra sign-in, and a real Chromecast.
