# Kwaliteitsbaseline publieke pagina's (R17)

Meetpunt van de publieke pagina's `/`, `/borrel/`, `/privacy/`, `/voorwaarden/`, `/contact/` en `/?demo=1`, plus de vangrails die ervoor zorgen dat het niet slechter wordt. Gemeten op 30 december 2026, lokale lab-run. Dit zijn labwaarden; Core Web Vitals-doelen volgen pas na echte metingen op echte devices (owner-taak).

## Vangrails

| Check | Waar | Wat het afdwingt |
|---|---|---|
| Toegankelijkheid | `tests/a11y-public.spec.ts` (axe-core, shard `rest`) | Nul serieuze/kritieke axe-bevindingen op alle zes publieke pagina's in NL licht en donker; `/`, `/borrel/`, `/privacy/` ook in EN en ES (licht en donker). Plus een toetsenbordcheck (zichtbare focus) met `prefers-reduced-motion`. |
| Zoom en reflow | `tests/zoom-public.spec.ts` (shard `rest`) | WCAG 1.4.4/1.4.10 op `/`, `/en/`, `/es/`, `/borrel/`, `/privacy/`, `/voorwaarden/`, `/contact/` en `/?demo=1`, bij 200% zoom (viewport 640x360, gelijk aan 1280x720 op 200%) en bij 320 CSS px breed: geen horizontaal scrollen of afgekapte inhoud, hoofdknop en navigatie zichtbaar binnen de breedte, zichtbare en in beeld blijvende toetsenbordfocus. Geen defecten gevonden. Echte-device controle blijft een owner-taak. |
| Bundelbudget | `node tests/support/bundle-budget.mjs` (na `npm run build`; stap in de CI-job `validate`) | Gzip-grootte van alles wat de HTML vooraf laadt (entry-script, modulepreloads, stylesheets), per pagina. Lazy chunks tellen niet mee. |
| Labmetingen | `node tests/support/lab-metrics.mjs` (na `npm run build`) | Alleen rapportage, geen gate: FCP, LCP, CLS, laadtijd. |

## Bundel (gzip, vooraf geladen)

| Pagina | JS | CSS | Budget JS / CSS |
|---|---|---|---|
| `/`, `/en/`, `/es/` (prerender, `home.html` en `en/`, `es/`) | 122,6 KiB (5 bestanden) | 9,4 KiB | 128 / 9,9 |
| app-shell `index.html` (alle andere routes) | 365,7 KiB (13 bestanden) | 41,3 KiB | 380 / 43 |
| `/borrel/` | 105,9 KiB | 10,6 KiB | 111 / 11,2 |
| `/vriendenavond/`, `/en/game-night/`, `/es/noche-de-amigos/` (gelegenheidspagina's, prerender) | 99,3 KiB (4 bestanden) | 10,2 KiB | 100 / 10,6 |
| `/privacy/`, `/voorwaarden/`, `/contact/` | 88,4 KiB | 8,9 KiB | 93 / 9,4 |

Voor R12 (prerender) was `/` de app-shell: 349,9 KiB JS en 39,1 KiB CSS. De publieke homepage (`/`, `/en/`, `/es/`) laadt nu 122,6 KiB JS en 9,4 KiB CSS: circa 65% minder JS en 76% minder CSS, omdat zij alleen de promotiepagina laadt en niet de hele app. De prerendered HTML is circa 18 KiB gzip groter (74 KiB ongecomprimeerd), de hero, kernteksten en links staan er zonder JS al in (`node tests/support/prerender-check.mjs`, ook een CI-stap). De app-shell groeide met 3,6 KiB JS en 0,2 KiB CSS door de taalroute-logica; het budget bleef 365 / 41. Een gebruiker die via `/?room=...`, `/?join=1` of `/?demo=1` binnenkomt krijgt `index.html` (de app) en dus de oude bundel; de server kiest in `SearchIndexing.cs` per verzoek tussen `home.html` en `index.html`.

De budgetten staan circa 4-6% boven de gemeten waarde. Wie ze verhoogt, doet dat bewust in dezelfde wijziging en werkt deze tabel bij. Het budget van de gelegenheidspagina's ging van 99 naar 100 KiB JS: ze laden de gedeelde `api` chunk, die door de instellingen en de meldingen (aankondiging en onderhoud) iets groeide; de banner zelf is een lazy chunk en telt niet mee. De app-shell is zwaar omdat de hele app (`App` chunk, circa 230 KiB gzip) vooraf geladen wordt; verder lazy laden is een vervolgstap.

## Labmetingen

Chromium, mobiel (412x823), netwerk 150 ms latency / 1,6 Mbit/s, CPU 4x vertraagd, mediaan van 3 runs, statische `client/dist` zonder API en zonder compressie (transfergrootte is dus onge-gzipt).

| Pagina | FCP | LCP | CLS | Load |
|---|---|---|---|---|
| `/` | 7,5 s | 7,5 s | 0,000 | 6,9 s |
| `/borrel/` | 3,5 s | 2,9 s | 0,000 | 2,4 s |
| `/privacy/` | 2,5 s | 2,5 s | 0,000 | 2,1 s |
| `/voorwaarden/` | 2,4 s | 2,4 s | 0,000 | 2,1 s |
| `/contact/` | 2,2 s | 2,2 s | 0,012 | 2,1 s |

De homepage (circa 1,4 MiB ongecomprimeerd) is de duidelijke performance-schuld. De lokale fonts worden in deze meting via de worktree niet altijd geladen, dus lees dit als ordegrootte.

## Gevonden en opgelost

- `label-content-name-mismatch` op de taalknoppen (zichtbare tekst `NL`/`EN`/`ES`, toegankelijke naam `Nederlands`/`English`/`Español`): de code is nu gegenereerde CSS-inhoud, de naam blijft de taalnaam. Visueel ongewijzigd.
- Contrast op de telefoonmock van `/borrel/` bleek alleen een tussenstand van de instapanimatie; de test wacht nu op eindige animaties.

## Nog open

- De app-shell verder verkleinen en echte Core Web Vitals meten.
