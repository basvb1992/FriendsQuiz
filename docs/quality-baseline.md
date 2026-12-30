# Kwaliteitsbaseline publieke pagina's (R17)

Meetpunt van de publieke pagina's `/`, `/borrel/`, `/privacy/`, `/voorwaarden/`, `/contact/` en `/?demo=1`, plus de vangrails die ervoor zorgen dat het niet slechter wordt. Gemeten op 30 december 2026, lokale lab-run. Dit zijn labwaarden; Core Web Vitals-doelen volgen pas na echte metingen op echte devices (owner-taak).

## Vangrails

| Check | Waar | Wat het afdwingt |
|---|---|---|
| Toegankelijkheid | `tests/a11y-public.spec.ts` (axe-core, shard `rest`) | Nul serieuze/kritieke axe-bevindingen op alle zes publieke pagina's in NL licht en donker; `/`, `/borrel/`, `/privacy/` ook in EN en ES (licht en donker). Plus een toetsenbordcheck (zichtbare focus) met `prefers-reduced-motion`. |
| Bundelbudget | `node tests/support/bundle-budget.mjs` (na `npm run build`; stap in de CI-job `validate`) | Gzip-grootte van alles wat de HTML vooraf laadt (entry-script, modulepreloads, stylesheets), per pagina. Lazy chunks tellen niet mee. |
| Labmetingen | `node tests/support/lab-metrics.mjs` (na `npm run build`) | Alleen rapportage, geen gate: FCP, LCP, CLS, laadtijd. |

## Bundel (gzip, vooraf geladen)

| Pagina | JS | CSS | Budget JS / CSS |
|---|---|---|---|
| `/` | 349,9 KiB (9 bestanden) | 39,1 KiB | 365 / 41 |
| `/borrel/` | 105,5 KiB | 10,6 KiB | 111 / 11,2 |
| `/privacy/`, `/voorwaarden/`, `/contact/` | 88,1 KiB | 8,9 KiB | 93 / 9,4 |

De budgetten staan circa 4-6% boven de gemeten waarde. Wie ze verhoogt, doet dat bewust in dezelfde wijziging en werkt deze tabel bij. De homepage is zwaar omdat de hele app (`App` chunk, circa 230 KiB gzip) vooraf geladen wordt; lazy laden of prerender is een vervolgstap (buiten R17).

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

- 200%-zoom en reflow zijn niet geautomatiseerd.
- Homepage-bundel verkleinen en echte Core Web Vitals meten.
