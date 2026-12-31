# Builder review (area A): creating and preparing a quiz

Reviewer: builder. Real local dev stack (worktree rv-builder, port offset 4100), accounts `rvnew` (empty library) and `rvret` (returning host with 3 quizzes: a published 11-question quiz that uses every question type, a draft and a second published quiz). Screenshots: `files\ux-review\builder\*.png` (all viewed). Viewports: 1440x900, 1280x720, 768x1024, 390x844.

**Verdict:** nothing here blocks play (no P0). The builder is functionally solid and the validation/preview tools are strong. The risks for tomorrow are silent destructive actions, a quickstart button that may start the wrong quiz, an unclear "is it saved / is it live" story on published quizzes, and a very long editor and library on phones. Counts: P0 0, P1 7, P2 15.

## What works well (keep)
- Publish click focuses the first invalid field (`aria-invalid`) with specific messages ("Geef de quiz een titel.", "Geef ronde 1 een naam.").
- Quiz cards show a clear Concept/Gepubliceerd badge and a "Voorbereiding x van 4" progress bar; published cards say "Gepubliceerd en klaar om te spelen." (strong "ready" signal).
- Draft cards grey out "Spelen" and say why ("Controleer je quiz en publiceer om te kunnen spelen.").
- Sticky publish bar with status dot + reason text; `beforeunload` + `confirm()` guards against leaving with unsaved work.
- "Avondklare packs" (vibe, tempo, ± minutes, question count) are exactly the right unit for a host; the 4-step quickstart (quiz → tv → link → start) is a good mental model.
- Spreadsheet import is a clear 2-step card ("1 Download het sjabloon / 2 Upload je bestand") with a "you see a check first" promise.
- Wrong-login message is clear; `autocomplete` attrs set; NL/EN/ES switch; cream/crimson look is coherent. No horizontal overflow on landing/login/dashboard at 1440/1280/768/390.

- **"Proefrun van je quiz"** (`QuizPreview`, button "Voorbeeld bekijken"): simulated TV + phone with fake players, "niets wordt opgeslagen", step jump list, Esc closes and focus returns to the opener. Best tool in the builder; keep it exactly as is (see B-09 about finding it).
- Assistmate: bottom-sheet on phone, focus lands in the textbox, Esc closes, quota ("Nog 30 van 30 vragen vandaag") and "Een AI kan fouten maken" disclaimers, draft is opened as a **concept** (never auto-published).
- Spreadsheet import error is specific and tells how to fix it ("Ik vind geen kolom “Vraag” in dit bestand. Gebruik het CSV-sjabloon van Roundmates.").
- Minigame lab (`/?host=minigames`): clear intro, per-level descriptions, "niets wordt opgeslagen", QR for phone testing; looks good on phone.
- Changing question type warns before dropping answers/media (`confirm`), and the editor keeps typed text if a save fails (nothing is thrown away on an error).

## Findings

### B-01 [P1] Delete question / delete round happen instantly: no confirm, no undo
- Where: Editor, every question toolbar ("Verwijder vraag") and every round toolbar ("Verwijder ronde"); all viewports, worst on phone 390x844.
- What is wrong: One tap removes the item. Verified with Playwright: no dialog fired; deleting a round removed 3 questions at once (11 → 8 questions, 2 → 1 rounds). The red button sits directly next to the ↑/↓ reorder arrows, and on a phone the toolbar wraps so "Verwijder vraag" lands right next to "↓" (see `13-q0-element-phone.png`, `13-editor-round-phone.png`). There is no undo, and no autosave either. The only escape is "Sluiten" + the discard prompt, which throws away all other edits too. Contrast: changing the question type and deleting a whole quiz already use `confirm()`.
- Why it matters tomorrow: a mis-tap while reordering the night before wipes a prepared round, and the host will not notice until the quiz is running.
- Evidence: `12-after-deleting-round-laptop.png`, `13-q0-element-phone.png`, console: "delete round: dialog? false rounds 2 -> 1 questions now 8".
- Proposed fix: in `HostDashboard.tsx` (~line 1190 and ~1220) wrap both handlers in `window.confirm(...)`: round: `Ronde ${ri+1} met ${n} vragen verwijderen?`; question: only ask when `question.text.trim()` is non-empty: `Vraag ${qi+1} verwijderen?` (EN/ES via `tr`). Optional later: a 10-second "Ongedaan maken" flash.
- Effort: S      Regression risk: low (check `tests/builder-flow.spec.ts` / `builder-helpers.ts` for helpers that click delete and need `page.on('dialog')`)      Safe before tomorrow evening: yes

### B-02 [P1] Quickstart "Eerste quiz starten" starts the alphabetically first published quiz, not the one you just prepared
- Where: Dashboard → quickstart step 4 "Start de avond" → "Eerste quiz starten" (`HostDashboard.tsx:704`, `quizzes.find(item => !item.quiz.draft)`); the library list is sorted A–Z (Borrelquiz, Familiequiz, Nieuwjaarsquiz).
- What is wrong: With `rvret` the big crimson primary button would start "Borrelquiz vrijdag", not "Nieuwjaarsquiz 2027". The button never names the quiz and the label says "Eerste", which reads as "my first evening", not "first in the list". The room does show the quiz title in the lobby, but only after a room has been created.
- Why it matters tomorrow: a host with a few quizzes taps the most prominent button on the dashboard and gets the wrong quiz (wrong room, wasted minutes, embarrassing in front of 20 friends).
- Evidence: `08-dash-ret-laptop.png`, `20-room-start-laptop.png` (room for Nieuwjaarsquiz started from its own card works); code line above.
- Proposed fix: (a) pick the most recently edited published quiz (`updatedUtc` desc) and (b) show its name: label `Start “{title}”` (truncate to 28 chars) and `aria-describedby` to the same. If more than one published quiz exists, relabel to `Start je laatst bewerkte quiz`. Also consider sorting the library by `updatedUtc` desc (B-14).
- Effort: S      Regression risk: low (e2e tests click "Eerste quiz starten"; check `tests/hosting.spec.ts` and `tests/library.spec.ts` for the exact name)      Safe before tomorrow evening: yes

### B-03 [P1] Published quiz: contradictory status and a "Publiceren" button that really means "save"
- Where: Editor of a published quiz, sticky bottom bar; all viewports.
- What is wrong: A published, unchanged quiz shows the green dot "Gepubliceerd" **and** the green text "Klaar om te publiceren.", plus buttons "Sluiten", "Terugzetten naar concept" and "Publiceren". After an edit the dot becomes "Niet opgeslagen" while the primary button is still "Publiceren". So: is it live? Did my change save? "Terugzetten naar concept" reads like "undo my edits" but actually unpublishes the quiz (the draft card then greys out "Spelen"). On phone the three buttons wrap into two rows (see `13-editor-round-phone.png`).
- Why it matters tomorrow: the host's last check before the evening is "is this ready to run?" and the bar gives mixed signals. Someone may press "Terugzetten naar concept" thinking it reverts a bad edit and take the quiz offline.
- Evidence: `11-editor-filled-top-laptop.png`, `16-editor-bottom-laptop.png`, `13-editor-round-phone.png`.
- Proposed fix: for `!quiz.draft` only: when clean show reason `Alles bewaard. Klaar om te spelen.`; when dirty show primary `Wijzigingen opslaan` (same handler) and reason `Je wijzigingen zijn nog niet opgeslagen.`; rename the secondary to `Offline halen (terug naar concept)` and keep a `confirm('De quiz is daarna niet meer speelbaar tot je hem opnieuw publiceert. Doorgaan?')`. Drafts keep "Concept opslaan" + "Publiceren" unchanged (tests target those names).
- Effort: S      Regression risk: med (tests click "Publiceren" on published quizzes, e.g. `tests/builder-flow.spec.ts`, `tests/library.spec.ts`; update them)      Safe before tomorrow evening: yes (copy-only variant: change labels and reason strings only)

### B-04 [P1] The editor opens with a wall of settings; the first question is ~1,700px down, 15,500px for a normal quiz
- Where: Editor, new quiz and existing quiz, all viewports. Empty quiz = ~5,550px tall at 1440x900; the 11-question `rvret` quiz = 15,502px; each question card is 630–1,220px tall.
- What is wrong: Before any round or question the host must scroll past title, theme, language, Spelregels (7 checkboxes including "Borrelspel (18+)"), Weergave en onthulling (2 selects + 3 presets + two live previews), Hulp van beheerders, Creatieve bonusfinale, Wachtmuziek, Teams, Geheime finale. Nothing says which of these are needed ("ready to run" requires only title + round + question). On a phone this is many screens of scrolling to reach "Ronde 1".
- Why it matters tomorrow: hosts preparing tonight on a phone get lost, and optional options (e.g. 18+ mode, creative finale) can be toggled by accident.
- Evidence: `06-editor-new-laptop-full.png`, `11-editor-filled-top-laptop.png`, `14-appearance-laptop.png`; measurement above.
- Proposed fix: smallest safe step: add a sticky/jump row under the title "Ga naar: Instellingen · Rondes · Vragen · Voorbeeld" (anchor links). Better: wrap Spelregels, Weergave, Hulp, Bonusfinale, Wachtmuziek, Teams and Geheime finale in one `<details className="editor-block"><summary>Meer instellingen (optioneel)</summary>` and keep title/language/theme + rounds visible. Keep `data-field` names so validation focus still works (validation must `open` the details when an invalid field is inside).
- Effort: S (jump row) / M (collapse)      Regression risk: low / med      Safe before tomorrow evening: yes for jump links, no for collapsing

### B-05 [P1] Returning host: the quiz library is buried under the quickstart and accordions
- Where: Dashboard (`/?host=dashboard`) for a host with ≥1 quiz. At 1440x900 and 1280x720 no quiz card is visible on the first screen; on phone the first card starts ~1,100px down.
- What is wrong: Order is header + 4 buttons → Mijn profiel → the 4-step "Je eerste avond in vier stappen" card (step 1 already ✓) → three closed accordions (Kies een quizsjabloon / Quizsjabloon importeren / Quiz invullen in Excel of CSV) → finally the quiz cards. A returning host wants "my quiz → Bewerken / Spelen".
- Why it matters tomorrow: on the evening the host opens the dashboard on a phone/laptop in a hurry and has to scroll past setup material for the one quiz they need.
- Evidence: `08-dash-ret-laptop.png`, `08-dash-ret-small.png`, `08-dash-ret-phone-full.png`.
- Proposed fix: in `HostDashboard.tsx` render `<HostQuickstart>` collapsed (a `<details>` with the progress as summary: "Quickstart · 1 van 4") when `quizzes.length > 0`, or move the quiz grid directly under the header buttons. At minimum put the three import/template accordions under one `<details>` "Nieuwe quiz maken".
- Effort: S–M      Regression risk: med (many e2e tests look for quickstart buttons)      Safe before tomorrow evening: no (do after the evening)

### B-06 [P1] Session expiry or save failure: the banner does not tell how to recover, and there is no autosave or local backup
- Where: Editor → "Concept opslaan" after the session cookie is gone (cookie lifetime is 12 h, `Program.cs:71`); also a general save failure.
- What is wrong: A red banner "Meld je aan als quizmaster." appears as a fixed overlay at the top of the viewport, while the page behind it still says "Aangemeld als rvret" and the editor stays open with status "Niet opgeslagen". There is no login form, link or explanation ("open een nieuw tabblad, meld je aan en kom terug"; reloading loses everything). There is no autosave and no localStorage draft, so a reload, browser crash or a phone sleeping the tab loses the whole unsaved build.
- Why it matters tomorrow: a host who keeps a builder tab open over several hours may lose a long build; the banner is on-screen only until the next scroll/ack.
- Evidence: `22-expired-save-laptop.png`.
- Proposed fix: (1) copy-only now: map the 401 on save to `Je sessie is verlopen. Open Roundmates in een nieuw tabblad, meld je aan en kom hier terug om op te slaan. Laad deze pagina niet opnieuw.` (2) later: write the editor state to `localStorage` on every change (keyed by quiz id, cleared on save) and offer "Niet-opgeslagen concept herstellen" on the next open.
- Effort: S (copy) / M (backup)      Regression risk: low / low      Safe before tomorrow evening: yes for the copy, no for the backup

### B-07 [P1] No "forgot password" path on the login screen
- Where: Home → "Inloggen" → login form (`HostDashboard.tsx` ~571–660). A grep for "vergeten"/"forgot"/"wachtwoord kwijt" in `client/src` finds nothing.
- What is wrong: A host who cannot remember the password on the evening sees only "Onjuiste quizmasternaam of wachtwoord." and the unrelated signup rule hint. No link to support/contact/reset.
- Why it matters tomorrow: last-minute lock-out, no self-service route, and the host cannot start the quiz.
- Evidence: `04-login-wrong-laptop.png`, `02-login-laptop.png`.
- Proposed fix: under the password field add a `<small>` (NL): `Wachtwoord kwijt? Stuur een bericht via de Uitleg-pagina of vraag de beheerder om een nieuwe uitnodiging.` linking to the existing contact/help page. Tell the admin the reset-invite flow exists (`HostInvite.Reset` in `HostAccountStore.cs`).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-08 [P2] Appearance live preview shows the literal text "null · 1/1"
- Where: Editor → Weergave en onthulling → "Live stijlvoorbeeld" (TV and phone previews), all viewports. `StylePreview.tsx:34` builds a one-round quiz with `name: ''`; `previewState.ts:295` turns it into `roundName: null`, which is printed.
- What is wrong: top-left of the preview card reads `null · 1/1` instead of a round label.
- Why it matters tomorrow: looks like a bug in the feature the host uses to judge the look of the TV.
- Evidence: `16-style-live-laptop.png`, measurement: `.style-live` crop.
- Proposed fix: `StylePreview.tsx:34` set `name: tr('Ronde 1', 'Round 1', 'Ronda 1')`.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-09 [P2] Three similarly named preview buttons; the best one ("Voorbeeld bekijken") sits at the very bottom of a 15,000px page
- Where: Editor bottom row: `Ronde toevoegen | Voorbeeld | Voorbeeld bekijken`, plus "Bekijk deze vraag" in every question header.
- What is wrong: "Voorbeeld" only toggles a static text summary, "Voorbeeld bekijken" opens the real proefrun dialog, "Bekijk deze vraag" opens the proefrun at that question. The names do not tell these apart; the full proefrun is only reachable after scrolling to the end (y≈14,750px for 11 questions) and is not in the sticky bar. Nothing says "test your quiz before tonight".
- Why it matters tomorrow: hosts will skip the one tool that tells them the quiz really works on TV and phone.
- Evidence: `16-editor-bottom-laptop.png`, `15-preview-step2-laptop.png`, button positions from DOM.
- Proposed fix: rename `Voorbeeld` → `Samenvatting` (or drop it), `Voorbeeld bekijken` → `Proefrun starten`; add a secondary button `Proefrun` to the sticky bar ("Test je quiz"). Keep `.preview-badge`/dialog as is.
- Effort: S      Regression risk: med (tests use the names `Voorbeeld bekijken`)      Safe before tomorrow evening: yes if tests are updated

### B-10 [P2] Phone: sticky publish bar is tall and the Assistmate button covers fields
- Where: Editor at 390x844 and 768x1024. The bar is ~145–230px (two rows of buttons) of 844px, and the round FAB (48x48) sits on top of the right edge of text fields, helper text and the bar (see `13-editor-round-phone.png`, `13-editor-q0-phone.png`).
- What is wrong/why: less than 70% of the screen is for content, text under the FAB is unreadable.
- Proposed fix: ≤640px: one-row bar (status dot + short text on the left, `Opslaan` and a `⋯` menu holding Sluiten/Terugzetten); hide the FAB (or move it to `bottom: calc(var(--bar) + 12px)`) while `#quiz-editor` is open.
- Evidence: see above. Effort: M      Regression risk: med      Safe before tomorrow evening: no

### B-11 [P2] Phone question toolbar wraps into two rows and the drag handle is useless on touch
- Where: Each question header at 390x844: `Bekijk deze vraag ↑` / `↓ Verwijder vraag` (see `13-q0-element-phone.png`); round toolbar similar.
- Why/fix: five controls compete with the question number and type chip. Make the header a single row: icon buttons ↑ ↓ plus a `⋯` menu (Bekijk deze vraag, Verwijder vraag) at ≤640px, hide `.drag-handle` on touch (`@media (pointer: coarse)`). Together with B-01 this removes the most error-prone tap.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### B-12 [P2] Start paths overlap and have ambiguous names; the template chooser is a 6,700–8,300px list
- Where: Dashboard empty and returning states; "Kies een quizsjabloon" (63 list items, 35 buttons; 6,755px tall at 1440, 8,270px at 390), "Quizsjabloon importeren" (JSON) vs "Quiz invullen in Excel of CSV", "Hoe wil je beginnen?" cards, "Nieuwe quiz", "Voorbeeld met 50 vragen" (also a header button).
- What is wrong: for a first-time host there are 8+ routes to "start", with two different "import" accordions (JSON file vs spreadsheet) that look equivalent. Opening the chooser lists all topics at once (Alle onderwerpen) with the best content, the five "Avondklare packs" (with ± minutes, tempo, vibe tags), only as the first section.
- Evidence: `09-templates-open-laptop.png`, `09-packs-laptop.png`, `09-templates-open-phone.png`, `10-spreadsheet-open-laptop.png`.
- Proposed fix: default the topic filter to "Avondklare packs" (show "Alle sjablonen tonen" link); rename `Quizsjabloon importeren` → `Roundmates-bestand (.json) importeren`; remove the "Voorbeeld met 50 vragen" duplicate from the header on the returning state.
- Effort: S      Regression risk: low–med      Safe before tomorrow evening: yes for the rename, no for the default filter

### B-13 [P2] No sign of how long preparing takes, or what "ready" requires
- Where: Dashboard quickstart and editor header.
- What is wrong: packs say "± 10 min" for the game, but nowhere does it say "klaar in ± 5 minuten" for preparing, and the 4-step progress bar ("Quizdetails / Rondes / Vragen / Gepubliceerd") is only shown after opening a quiz. The quickstart says nothing about a 10-minute path (pack → proefrun → publish).
- Proposed fix: add to the quickstart sub-line: `Met een pack ben je in ±5 minuten klaar: kies een pack, bekijk de proefrun, publiceer.` and show the same 4-step progress card in the sticky bar tooltip.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes (copy)

### B-14 [P2] Library order is alphabetical and "Sluiten" / saves lose scroll position
- Where: Dashboard quiz grid (Borrelquiz, Familiequiz, Nieuwjaarsquiz); after "Sluiten" the page jumps to the bottom of the library.
- Fix: sort by `updatedUtc` desc, drafts first; after `openEditor(null)` scroll the card that was just edited into view (`scrollIntoView({block:'center'})`).
- Evidence: `08-dash-ret-laptop-full.png`, `07-after-close-laptop.png`. Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-15 [P2] Tiny controls and type in the editor
- Where: Editor; measurement (`problems()`): 22 inputs smaller than 40px (checkboxes 24x24, "Bonusfinale inschakelen" checkbox 13x13), 14 text nodes under 13px (`small` 12.8px, `.preset-device-label` 9.6px, `.answer-name` 9.3px; "Pannenkoek" breaks mid-word as "Pannenk/oek" in the style preview chip, `14-appearance-laptop.png`).
- Fix: `#quiz-editor input[type=checkbox] { width: 24px; height: 24px }` incl. the bonusfinale one, wrap labels so the whole row is the hit area (≥44px), raise helper text to 14px. The 9–10px text is a decorative mini-preview and can stay.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-16 [P2] Layout nits at the top of the editor
- Where: Editor top grid at 1440x900: the "Quiztitel" input is ~70px tall and pushed down by ~40px of label gap (label and input not aligned with "Quiztaal voor tv en scorebord"), and "Thema" sits alone on the next row (`11-editor-filled-top-laptop.png`); minigame block: "Minigame kiezen" label regular weight vs "Moeilijkheidsgraad" bold (`12-q10-laptop.png`); on phone the summary text "Weergave en onthulling van deze vraag" wraps with the ▸ on its own line (`13-q0-element-phone.png`).
- Fix: `.editor-grid { align-items: start }` and the same label style; make the `summary` `display: flex; gap: .5rem`.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-17 [P2] Ranking answers textarea shows only 3 of the 3–6 lines
- Where: Question type "Zet op volgorde": "Juiste volgorde (3 tot 6 antwoorden, één per regel)" has `rows={3}`, the fourth answer is cut off (`12-q4-laptop.png` shows "Maan / M…").
- Fix: `rows={currentMode === 'ranking' ? 6 : 3}` in the "Antwoorden aanpassen" textarea.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-18 [P2] Jargon and mixed-language leftovers in the Dutch builder
- Where: Quickstart eyebrow "Quickstart" (English; also next to a heading whose descenders touch the first step box, `crop-quickstart-heading.png`); "Eigenwijs-uitlichting", "Ronde multiplier", "(+2)" in the publish reason ("Geef de quiz een titel. (+2)"); "Check de tv of cast", "Open /tv", "Chromecast-koppeling" with no explanation; login button "Aanmelden" vs nav "Inloggen" vs account "Afmelden" (Aanmelden can be read as "register"); native file input says "Choose File / No file chosen" (browser locale, not app copy).
- Fix: `Quickstart` → `Aan de slag`; `(+2)` → `Nog 2 dingen te doen`; `Ronde multiplier` → `Puntenvermenigvuldiger`; give the h2 `margin-bottom: .75rem`; pick one login label (`Inloggen`) for both nav and button.
- Effort: S      Regression risk: low–med (tests may find the button "Aanmelden")      Safe before tomorrow evening: yes for the first four, no for the login label

### B-19 [P2] Login/signup: rule text on the wrong form, long signup wall of text
- Where: Login form shows the account-creation rule ("Gebruikersnaam: 3 tot 32 letters…") at 12.8px under the login field; signup details has a long paragraph + 4-step box and then repeats "Na het versturen gebeurt er nog meer: bekijk eerst de vier stappen."
- Fix: remove the rule hint from the login form (keep on signup); cut the repeated sentence.
- Evidence: `02-login-laptop.png`, `03-signup-open-laptop.png`. Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-20 [P2] Spreadsheet import: result appears below the card without a scroll or focus move
- Where: "Quiz invullen in Excel of CSV" → upload a bad file: the red error ("Ik vind geen kolom “Vraag” ...") lands below the two-column card, at y≈860 at 1440x900, partly under the Assistmate button, and the file field still says "No file chosen".
- Fix: after the result call `resultRef.current?.scrollIntoView({block: 'center'})` and `focus()` the alert (`role="alert"` + `tabIndex={-1}`); show the chosen file name.
- Evidence: `18-spreadsheet-bad-laptop.png`. Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-21 [P2] Quickstart "Avond-checklist" ticks are not remembered
- Where: `HostQuickstart.tsx:106`, uncontrolled `<input type="checkbox" />`; ticking items and reloading resets them. The list is also the print version, so persisting is cheap.
- Fix: store the ticked item indexes in `localStorage` under `roundmates:checklist` (same try/catch pattern as line 8–12) and render `checked`/`onChange`.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### B-22 [P2] Phone dashboard header: four equal-weight stacked buttons fill a whole screen
- Where: Dashboard at 390x844: Minigames uitproberen, Nieuwe quiz, Voorbeeld met 50 vragen, Afmelden all full width with the same size; "Afmelden" looks as important as "Nieuwe quiz".
- Fix: ≤640px: show `Nieuwe quiz` (primary) and a `⋯` menu with the rest, or a 2x2 grid with `Afmelden` as a text link.
- Evidence: `08-dash-ret-phone.png`. Effort: S      Regression risk: low      Safe before tomorrow evening: yes

## Quick wins (S effort, low risk)
1. B-01 `confirm()` on Verwijder vraag / Verwijder ronde.
2. B-02 start the most recently edited published quiz and name it on the button.
3. B-03 copy-only: published-quiz bar labels (`Wijzigingen opslaan`, `Alles bewaard. Klaar om te spelen.`, confirm on "Terugzetten naar concept").
4. B-06 expired-session message copy with the recovery steps.
5. B-07 "Wachtwoord kwijt?" hint under the login form.
6. B-08 `StylePreview.tsx` round name (fixes "null · 1/1").
7. B-17 `rows=6` for ranking, B-16 `align-items`, B-15 checkbox size, B-18 copy fixes, B-19 remove the signup hint from login, B-21 persist the checklist.

## Not covered / limits
- Real audio/YouTube playback and a real Chromecast/TV session (mock server only); the room itself after "Spelen" beyond the start guide step 1 (other reviewers); keyboard-only walkthrough and axe were not run in depth (only Esc/focus behaviour of Assistmate and the preview dialog, which behave well); dark mode of the builder; Spanish/English builder copy was not read in full (only seen on switches). The card "⋯" menu check timed out in my exploratory spec (probably my test, not verified manually).
