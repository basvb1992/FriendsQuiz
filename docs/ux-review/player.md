# Review C: the player experience on a phone

Reviewer: sub-agent C. Date of review: 2026-12-31 (evening is 2027-01-01).
Branch/worktree: `C:\Users\basbreda\fq-wt\rv-player` (no tracked files edited, nothing committed; throwaway specs in `tests\_review\`).
Method: real local stack (API + Azurite + Vite dev server, port offset 4300), 9 simulated phones walking a full evening
(lobby, intro, poll "who", poll, trivia, open text, ranking, herd, clock minigame, banana minigame, audio, board, finale),
viewports 320x568, 360x800, 375x667, 390x844, 430x932, 844x390, light + dark, NL/EN/ES. Join flow, offline/slow network, reload,
second tab, late join, name taken, huge/invalid photos, expired non-voter and closed-while-typing were run as separate specs.
Every visual claim below comes from a screenshot I actually viewed. Screenshots and contact sheets:
`C:\Users\basbreda\.copilot\session-state\f79dce34-42f7-43ca-9d0c-f75488d80b0e\files\ux-review\player\` (`sheets\` = side-by-side sheets,
`*-notes.json` and `states-metrics.json` = measured numbers). "A/B/C" sheets = the viewports; `FULL` = full page.

**Verdict:** nothing blocks play, nothing leaks an answer, and the phone UI is warm and legible (dark mode included). **No P0.**
The real risks for tomorrow are layout (small phones must scroll to find the answers; the reveal is buried under the answer list)
and feedback (slow-network taps look dead; a trivia reveal does not say who was right). Most fixes are small and CSS/JSX-order only.

Counts: **P0: 0 · P1: 6 · P2: 15**

---

## What works well (keep)

- **Join is excellent.** QR link puts the cursor in the name field (autofocus), the code is prefilled, all fields are 16px (no iOS zoom), the sticky
  "Meedoen" bar stays visible at all 6 viewports and with the keyboard open (J1/J2/J3 shots). Errors are plain Dutch: "Kamer niet gevonden.",
  "Die naam is al bezet. Kies een bijnaam.", "Gebruik een naam van 1 tot 24 tekens.". No horizontal overflow anywhere (`overflowX` = 0 in every state).
- **Photos:** a 1 MB JPEG/PNG is accepted in ~0.4-0.5 s; a 26 MB photo is refused in ~5 s with "Kies een foto van maximaal 15 MB."; txt/HEIC mime gets "Kies een JPEG-, PNG- of WebP-foto.".
- **Reload and second tab are safe:** reload mid-question keeps my vote (`myVote` comes from the server); a second tab in the same browser shows the same voted state (R2, R3).
- **Late join is handled kindly:** "Je kunt vanaf de volgende vraag stemmen." (J10).
- **No answer leak:** the trivia payload before reveal has no correct-answer field (`result: null`).
- **Offline is recoverable:** tapping an answer offline shows "Geen verbinding. Probeer het opnieuw zodra je weer online bent." and does NOT mark the vote; ~2 s after coming back the phone caught up to "Stemmen gesloten" (O1, O3).
- **Minigames:** the clock STOP and banana TIK buttons are huge, one-tap, and have clear done/result states (28-33 shots).
- **Open/herd typing with the keyboard up:** input and submit stay on screen (R5, J3).
- **Dark mode** is legible and attractive everywhere I checked (sheets `dark-1`, `dark-2`); the burgundy/navy brand holds up.
- **Finale** is delightful: "Jouw avond" card (Plek / Punten / Met de groep / Eigenwijs), podium, own row highlighted "JIJ", delta arrows, highlights.
- **Scoreboard rows** with the own row ringed and tagged "Jij" are easy to find; long names wrap but never overflow.
- **Non-voter after expiry** gets a clear "Stemmen gesloten. Wacht op de uitslag." and, at reveal, sees "Jouw score: 0 (+0)" and the board (E1-E4). Nobody is stuck.

---

## Findings

### P1-1 [P1] Answers are below the fold on small phones (#33 confirmed)
- **Where:** `Round()` in `client\src\App.tsx` (~999-1106); `client\src\room.css` `.timer-bar`, `.scoring-chips`, `.vote-progress`; `client\src\styles.css` `.panel`.
- **What is wrong:** before the first answer button the phone shows round meta, timer bar, question, 2-4 scoring chips, the "Hoe werkt de puntentelling?" disclosure, the vote-progress dots, and a 3-line joker sentence with a 20px checkbox. Measured (`states-metrics.json`, `firstAnswer`):
  at **320x568 zero** answer buttons are visible on the "who" and poll questions (first answer y≈600 and y≈569 on a 568 viewport); trivia first answer y=658. At **375x667** only half a button shows on poll (y≈547) and trivia starts at y=636 (effectively hidden). 390x844 and up are fine (y≈529).
  Same story for other primary actions: ranking submit y≈954 on a 568 viewport, herd submit y≈764, clock briefing "Start mijn spel" y≈794 (all below the fold at 320 / 375). Landscape 844x390: header + language bar + question fill the screen, no answers (`land-1` sheet).
- **Why it matters tomorrow:** the first thing a player must do (tap an answer) is not visible without scrolling on every older/smaller iPhone (SE, mini, 8). A non-technical friend will think "nothing to tap" and lose the 60-90 s timer.
- **Evidence:** `sheets\02-q1-open-A.png`, `07-q2-poll-open-A.png`, `10-q3-trivia-open-A.png`, `18-q5-ranking-A.png`, `26-q7-clock-briefing-A.png`, `land-1.png`; `states-metrics.json`.
- **Proposed fix (minimal):**
  1. Keep the joker above the answers (it must be chosen BEFORE the first tap, which is final) but shorten the visible label to one line ("Joker inzetten (×2)") and move the long explanation into the existing "Hoe werkt de puntentelling?" disclosure (the text is already there, App.tsx ~1050-1057).
  2. Render `.vote-progress` and the closed/paused notices after `AnswerChoices` for `player` (JSX reorder only; the "Je koos X ✓" notice stays above).
  3. Make `.scoring-chips` a single-line scroll strip on `max-width:430px` (`flex-wrap:nowrap; overflow-x:auto`) or hide them for players once `answersOpen` (they are repeated on the TV).
  Expected: first answer ≈ y 350-420 at 568 high. Re-run `tests\_review\states.spec.ts` and compare `firstAnswer.inView`.
  Also give the ranking / herd / clock primary buttons the existing sticky pattern (`.join-actions`, `room.css:96-98`, `position:sticky; bottom:0`) so they are always reachable.
- **Judgement of #33's proposal:** agreed; the sticky bar pattern already exists for join, and reordering is safe. Do not move the joker below the answers.
- **Effort:** S-M (1-2 h). **Regression risk:** low-medium (layout of TV view shares `Round()`; keep changes behind `player`). **Safe before tomorrow:** yes, if tested at 320x568 and 390x844.

### P1-2 [P1] The reveal is buried under the answer list
- **Where:** `Round()` (App.tsx ~1099-1101): `AnswerChoices` (interactive, stays on screen after voting) is rendered before `<Results>`; `Results` ~1163-1231.
- **What is wrong:** at reveal the player still sees all answer tiles, and "De uitslag", the bars, "Scorebord" and "Jouw score: X (+Y)" are below them. Nothing scrolls to them. Full-page heights at reveal with only 9 players are 2.4-2.6k px (q1-result 2627 at 320, 2572 at 390; q4-result 2508). A non-voter (who has no tiles) sees the reveal at the top (E3), a voter does not: the people who played see the least.
- **Why it matters tomorrow:** the reveal is the payoff of every question. A phone-only moment of "did I score?" goes unanswered unless the player scrolls ~600 px.
- **Evidence:** `sheets\05-q1-result-A.png`, `12-q3-result-A.png`, `tall-05-q1-result-FULL__reg390.png`, `edges-1.png` (non-voter vs voter).
- **Proposed fix:** in `Round()`, render `<Results>` above `AnswerChoices` when `game.result` exists, and for non-trivia questions do not render the interactive tiles at all at reveal (Results already lists each answer with its votes). Lift the "Jouw score: X (+Y)" notice (App.tsx:1221) to the first line of Results.
- **Effort:** S. **Regression risk:** low-medium (Results is shared with TV; condition on `player`). **Safe before tomorrow:** yes.

### P1-3 [P1] Trivia reveal never says who was right or wrong
- **Where:** `AnswerChoices.tsx` (picked tile = burgundy "✓ Jouw keuze"), `Results` (App.tsx:1183 "Juist antwoord: Parijs").
- **What is wrong:** on reveal my tile is still burgundy with a ✓ whether I was right or wrong (three phones picked Parijs / Rome / Madrid and all show the same burgundy "✓ Jouw keuze"). The only correct-answer information is a small grey line "Juist antwoord: Parijs" far below, and the only personal result is "Jouw score: 1 (+0)" at the bottom. The ✓ ("registered") collides with "correct".
- **Why it matters tomorrow:** trivia is the question type where friends most want an instant "Goed!"/"Helaas". Anyone who picked wrong sees a check mark.
- **Evidence:** `sheets\12-q3-result-A.png` (se320 / and360 / cls375 / reg390 side by side).
- **Proposed fix:** at reveal, apply `is-correct` (green fill/✓ "Juist") to the correct tile and `is-wrong` to my wrong pick; add a one-line verdict above the tiles ("Goed! +1" / "Helaas, het was Parijs"). Colours from existing tokens; add a text label, not only colour. Needs `result.winners` (already used at line 1183).
- **Effort:** S-M. **Regression risk:** low. **Safe before tomorrow:** yes (trivia only, behind `game.result`).

### P1-4 [P1] No visible "sending…" after tapping an answer on a slow network
- **Where:** `AnswerChoices.tsx` (disabled while `busy`), `client\src\styles.css:108-110` (`.answer:disabled { opacity: 1 }`), `submitVote` in App.tsx.
- **What is wrong:** with `/vote` delayed 3 s, at 250 ms nothing changes on screen: the tiles are `disabled` but look identical, and the joker checkbox stays. "Je koos X ✓" only appears after the response (R1 shots). On a congested living-room Wi-Fi with 20 phones, players will tap again, tap another tile, or think the phone is frozen.
- **Why it matters tomorrow:** "did my answer register?" is the single most important feedback on this screen.
- **Evidence:** `R1-vote-pending-250ms__*.png` vs `R1-vote-after-3s__*.png`, `resilience-notes.json`.
- **Proposed fix:** keep a local `pendingId` in `AnswerChoices` (set on click, cleared when `chosenId` arrives or on error); style the tapped tile as selected immediately (burgundy fill + "…" in place of "Jouw keuze"), and add `aria-busy` to the grid. No change to server semantics.
- **Effort:** S. **Regression risk:** low. **Safe before tomorrow:** yes.

### P1-5 [P1] Lobby: the only action ("Ik ben klaar") is below the fold on every phone
- **Where:** `Lobby` in App.tsx (~950-997); reuse `.join-actions` sticky pattern (`room.css:96-98`).
- **What is wrong:** the lobby is a long roster ("Verzamel de groep / Je zit aan tafel."); the ready button sits after the roster. Measured at 9 players: button y 1084-1350 against a document of 1362-1695 px, i.e. not visible even at 390x844. With 20 players it is 2 screens away. The header text says "0 van 9 klaar gemeld" but the control that changes that number is out of sight.
- **Why it matters tomorrow:** the host waits on "klaar"; the first-glance question for a player ("what do I do now?") has no visible answer.
- **Evidence:** `sheets\00-lobby-A.png`, `00-lobby-ready-A.png`, `states-metrics.json` (`00-lobby`).
- **Proposed fix:** put the ready/"Toch nog niet klaar" button in a sticky bottom bar (same CSS as `.join-actions`), and add one line above the roster: "Tik op Ik ben klaar als je zit." Keep the roster scrolling beneath.
- **Effort:** S. **Regression risk:** low. **Safe before tomorrow:** yes.

### P1-6 [P1] Phones will lock between questions; "keep screen awake" is opt-in and buried
- **Where:** `useKeepScreenAwake` in `App.tsx:288`, `310`; menu button ~725-734 (inside the `...` sheet); `sessionStorage` flag `awakeKey`.
- **What is wrong:** the quiz is TV-centric: players look up between questions while the host talks, so the OS screen timeout (30 s-2 min) will lock phones many times. Wake lock is off unless the player opens `...` and taps "Houd scherm actief"; nothing in the lobby or join flow mentions it. When a locked phone is woken, the page re-reads on focus (reload and offline recovery work, R2/O3), but the player starts each question seconds late or on a lock screen.
- **Why it matters tomorrow:** 10-25 phones, a multi-hour evening: every player will hit this. **Caveat:** I tested reload/offline/online, not a real phone sleep; this comes from reading the code plus those results.
- **Evidence:** `App.tsx` 288-312, 725-734; no mention in lobby shots (`00-lobby-A.png`).
- **Proposed fix:** make the lobby ready tap also enable wake lock (it is a user gesture, which the API needs): in the ready handler call `wakeLock.toggle()` when `!wakeLock.enabled`; add a small line "We houden je scherm aan tijdens het spel" (NL/EN/ES). Keep the toggle in `...` for turning it off.
- **Effort:** S. **Regression risk:** low-medium (battery, unsupported browsers fail silently via `wakeLock.error`). **Safe before tomorrow:** yes.

---

### P2-1 [P2] Offline indicator stays green for ~25-30 s
- **Where:** `.connection` dot in the header; `useGame` (SignalR timeouts).
- **What is wrong:** offline for ~25 s the dot is still `connection live` (green); it turns a hollow orange ring only at ~30 s. The timer keeps counting locally. (Tapping an answer offline does give a clear error, which is why this is P2.)
- **Evidence:** `O2-offline-45s__*.png`, `R4-offline-2s`, `R4-offline-6s`, `offline-notes.json`.
- **Fix:** also listen to `window` `offline`/`online` events (instant) and flip the dot + show a one-line "Geen verbinding…" notice immediately.
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes.

### P2-2 [P2] Language bar eats ~60 px on every screen (#34 verified) and is not in the menu
- **Where:** `<LanguageSelector />` in `Shell` (App.tsx:106), `language-selector.css:13`.
- **What is wrong:** "Taal NL EN ES" sits under the header on every player screen, pushing content down (contributes to P1-1). The player `...` menu (App.tsx ~718-737) has theme, scoreboard, guide, wake lock, sound, transitions, effects, but no language, so simply removing the bar would strand people.
- **Judgement of #34:** the observation is correct (bar height ≈ 60 px, 12-13 px small text, ≈ no live region on state changes). Fix 1 (hide bar for players after joining) is safe only if language is added to the menu.
- **Fix:** hide it once `participant`/`player` is joined (keep on join page), and add `<LanguageSelector />` to the player `sheet-list`. Cheaper stop-gap: put it inline in the header row on `max-width:430px`.
- **Effort:** S. **Risk:** low-medium. **Safe before tomorrow:** yes with the menu entry; otherwise leave for after.

### P2-3 [P2] Votes are final on first tap; the warning is hidden in a collapsed disclosure
- **Where:** `scoring-help` (App.tsx ~1040-1057), `AnswerChoices.tsx`.
- **What is wrong:** "Je eerste stem staat vast." is only inside the collapsed "Hoe werkt de puntentelling?". There is no confirm and no undo, tiles are full-width and long lists scroll (P1-1). A mis-tap while scrolling a 5-6 option list is permanent.
- **Fix:** show a one-line caption directly above the tiles: "Je eerste keuze staat vast." (muted, 14 px). Optionally a 5 s "Ongedaan maken" toast on the notice line (server change needed, so skip for tomorrow).
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes (caption only).

### P2-4 [P2] Ranking question: arrows only, nothing confirms what was sent, order lost on reload
- **Where:** `Ranking` in App.tsx (~1140-1161); submit button line ~1159.
- **What is wrong:** reorder uses ↑/↓ buttons only (no drag; fine, but 4+ items need many taps; I did not measure the arrow target size, so check it is >= 44 px). After submit the list disappears and the player sees only "Je volgorde is ingestuurd." with no echo of their order. A reordered-but-unsent order is local state and does not survive a reload (my edge run on this was cut short, so this is from code + the R2 reload test).
- **Evidence:** `sheets\18-q5-ranking-A.png`, `19-q5-ranking-moved-A.png`, `20-q5-ranking-sent-A.png`.
- **Fix:** after submit show the numbered list read-only under the notice ("Jouw volgorde: 1 Trein, 2 Fietsen…") and keep the submit button sticky (see P1-1).
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes.

### P2-5 [P2] Open-text answer: no echo after sending, silent 50-char limit, draft vanishes when host closes
- **Where:** `OpenAnswers` (App.tsx ~859-948; input maxLength 50, submit button ~890).
- **What is wrong:** after "Antwoord insturen" the input is replaced by "Je antwoord is ingestuurd." with no echo of what was sent and no edit. `maxLength=50` truncates silently, no counter. If the host moves on while a player is still typing, the text field just disappears into "De quizmaster controleert de antwoorden." (E5/R6) with no "your draft wasn't sent" note. A typed draft is not kept across reload.
- **Evidence:** `sheets\14-q4-submitted-A.png`, `13b-q4-typing-long-A.png`, `15-q4-waiting-review-A.png`, `E5-open-closed-while-typing__reg390.png`.
- **Fix:** echo the sent text ("Je antwoord: …" like herd already does at App.tsx ~1066-1067); show "n/50" under the field; when phase leaves CollectingAnswers with an unsent draft, show "Te laat: je antwoord is niet verstuurd."
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes (echo + counter only).

### P2-6 [P2] "Jouw keuze" badge squeezes the answer name; long names break mid-word
- **Where:** `AnswerChoices.tsx` (`.answer-picked`), lobby roster and scoreboard rows.
- **What is wrong:** on my picked tile the badge competes with the name for the row ("Wolfeschlegelsteinhause/n"). At `max430` the lobby's two-column roster lets the "Jij" tag spill and names break. Cosmetic but visible with the 24-char names friends will actually try.
- **Evidence:** `sheets\00-lobby-A.png`, `03-q1-voted-A.png`, `tall-03-q1-voted-FULL__se320.png`.
- **Fix:** let the badge wrap to its own line under the name (`flex-wrap:wrap`) and add `overflow-wrap:anywhere; hyphens:auto` on `.answer-name`.
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes.

### P2-7 [P2] Paused state says nothing about why or what happens next
- **Where:** notice in Round (App.tsx ~1069 "De vraag is gepauzeerd."), `MusicFragment`.
- **What is wrong:** when the host pauses (or an audio question waits for the fragment to be played), the phone shows only "De vraag is gepauzeerd." and the vote dots. No "de quizmaster start zo weer". The audio question page tells the player to "Luister naar het fragment op de tv of bij de quizmaster." and also shows "gepauzeerd", which is contradictory if the fragment hasn't started yet. The phone feels dead.
- **Evidence:** `sheets\08-q2-paused-A.png`, `35-q9-audio-A.png`, `misc-1.png`.
- **Fix:** change copy to "Pauze. De quizmaster gaat zo verder." (and for audio: "Wacht tot het fragment begint.").
- **Effort:** S (copy, NL/EN/ES). **Risk:** low. **Safe before tomorrow:** yes.

### P2-8 [P2] Join page lead text is wrong for non-majority quizzes
- **Where:** `StartForm` (App.tsx ~177, `.lead`).
- **What is wrong:** every join page says "Kies wie het beste bij de vraag past. Stem je met de grootste groep mee, dan scoor je." even when the quiz is trivia / ranking / herd / open questions, where this is not how you score. A friend who reads it will misplay the first question.
- **Evidence:** `J1-link-FULL__cls375.png`, `join-photo.png`.
- **Fix:** replace by neutral copy: "Beantwoord elke vraag op je telefoon. De quizmaster legt de regels per vraag uit." (NL/EN/ES). The per-question scoring chips already explain the rest.
- **Effort:** S (copy). **Risk:** low. **Safe before tomorrow:** yes.

### P2-9 [P2] Minigame briefing is jargon and the primary button is below the fold
- **Where:** `MiniGameRound.tsx`, `minigame.css`.
- **What is wrong:** chips like "Tot 6 punten", "Niveau: Standaard", "Ronde ×2" and a cryptic "Poging afronden" do not tell a non-technical friend what to do. "Start mijn spel" is at y≈794 (hidden at 320 and 375, see P1-1).
- **Evidence:** `sheets\26-q7-clock-briefing-A.png`, `27-q7-clock-ready-A.png`.
- **Fix:** one plain sentence at the top ("Tik op STOP zo dicht mogelijk bij 10,0 seconden" – adapt to the game), hide the chips for players, sticky start button.
- **Effort:** S-M. **Risk:** low. **Safe before tomorrow:** copy and sticky: yes; hiding chips: optional.

### P2-10 [P2] Small text: 12-13 px labels and a 20 px joker checkbox
- **Where:** several (`states-metrics.json` → `tiny`).
- **What is wrong:** 12 px "Jij", "gedeeld 2e", 13 px room code, "2 plaatsen omhoog", finale labels "Plek / Punten / Met de groep / Eigenwijs". Joker checkbox is 20x20 (the label is clickable, which helps, but it looks small). Fields and buttons are fine (>= 16 px).
- **Fix:** raise these to 14 px minimum (`font-size:.875rem`), keep the room code monospace at 14; make `.check input` 24 px.
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes.

### P2-11 [P2] Players default to light mode; the "Weergave" select is noise on the join page
- **Where:** `StartForm` (App.tsx), `ThemeSelector`, key `roundmates:color-mode`.
- **What is wrong:** participants always open in light unless they pick dark (the select sits between "Je naam" and the avatar picker). Dark mode itself is very good; in a dim living room 25 bright-cream phones are harsh. The extra control also delays the first-glance path (code → name → Meedoen).
- **Fix:** follow `prefers-color-scheme` when no stored choice exists, and move the select into the `...` menu (it is already there).
- **Effort:** S. **Risk:** low-medium (screenshot tests may assume light). **Safe before tomorrow:** the `prefers-color-scheme` default is the one part to hold back unless tests are re-baselined.

### P2-12 [P2] Photo preview is under the sticky "Meedoen" bar
- **Where:** `ProfilePhoto.tsx` (preview 64 px after the buttons, ~35-37), `.join-actions`.
- **What is wrong:** at 375x667 "Foto toevoegen / Selfie maken" already sit just above the sticky bar; the preview that confirms the photo is rendered after them, so it is under the bar until the player scrolls. After picking a photo the only visible confirmation is the avatar grid fading (J9-photo-normal). I did not scroll-capture this, so treat as likely rather than verified.
- **Evidence:** `join-photo.png`, `J9-photo-normal__cls375.png`.
- **Fix:** render the preview (and "Foto verwijderen") above the two buttons, or scroll it into view after processing.
- **Effort:** S. **Risk:** low. **Safe before tomorrow:** yes.

### P2-13 [P2] Re-joining after losing browser storage is blocked by "Die naam is al bezet"
- **Where:** join + `rejoinButton` (App.tsx ~470-482), server name check (case-insensitive).
- **What is wrong:** the player token lives in `localStorage` (`friendsquiz:player:<CODE>`). If a friend opens the QR link in an in-app browser and then hands off to Safari, switches browsers, or cleans tabs, the new context has no token; typing their own name again is refused as taken, so they must join as "Anna2" and leave a ghost "Anna" on the board. I verified the name-taken message (J5) but did not run a fresh-context rejoin end-to-end (E11 was not reached).
- **Fix:** copy only for tomorrow: change the error to "Die naam is al bezet. Ben jij dit? Vraag de quizmaster je terug te zetten, of kies een bijnaam." Real rejoin by name+code is a later feature.
- **Effort:** S (copy). **Risk:** low. **Safe before tomorrow:** yes.

### P2-14 [P2] Finale is very long and ends in marketing before the player's own end action
- **Where:** `FinalStandings`/finale page (App.tsx ~1244-1271), email capture, feedback card.
- **What is wrong:** 390 px full page ≈ 5100 px: stat card, podium, board, highlights, then e-mail capture ("Bewaar je e-mailadres", checkboxes), "Help ons Roundmates beter te maken", "Wil je zelf een avond organiseren?", "Alle antwoorden terugkijken". The good moment (score, podium) is great; after it the screen asks a tipsy friend for their e-mail and feedback. Not a blocker; it may feel pushy and bury "Alle antwoorden terugkijken".
- **Evidence:** `tall-38-finale-FULL__reg390.png`, `38-finale-A.png`.
- **Fix:** move "Alle antwoorden terugkijken" up under the board; collapse e-mail and feedback behind a single "Bewaar de avond" disclosure.
- **Effort:** S-M. **Risk:** low. **Safe before tomorrow:** optional; fine to skip.

### P2-15 [P2] Landing at `/` for a typed URL is host-first
- **Where:** `/` landing (promotion page), compact layout at 320 and 390.
- **What is wrong:** at 390 the primary red button is "Organiseer een avond"; "Ik doe mee" is secondary, and the "Heb je al een kamercode?" field is below the fold; at 320 the code field is not visible. Players arriving via QR/link are unaffected; a friend who types the site name gets the host funnel.
- **Evidence:** seen in an early probe at 320 and 390; I did not keep those screenshots, so this is lowest confidence (see J4/J7 for the code-entry path that players actually use).
- **Fix:** none needed tomorrow if the host shows the QR; optional: a top-of-page "Heb je een code? Ik doe mee" field on mobile.
- **Effort:** M. **Risk:** low. **Safe before tomorrow:** no, leave it.

---

## Observations that are not findings (but good to know)

- Native validation bubble for a short room code is shown in the browser language (English on a Dutch page): minor, J7.
- `maxLength` for names is 24; very long names wrap in the lobby/board but never overflow.
- No `touch`, `devicemotion` or `vibrate` handlers exist (minigames are click-based), so device-motion variants and haptics are N/A. The selfie control is a plain `<input capture>`, so there is no in-app "camera permission denied" path to test.

## Quick wins (all safe before tomorrow, ~half a day total)

1. P1-4 pending style on tapped tile (S).
2. P1-5 sticky "Ik ben klaar" bar in the lobby (S, reuse `.join-actions`).
3. P1-1 step 1+2: shorten joker label, move `.vote-progress` below the answers (S).
4. P1-2 render `Results` above `AnswerChoices`, hide tiles at reveal for non-trivia (S).
5. P1-3 trivia correct/wrong tile + verdict line (S-M).
6. P1-6 ready tap enables wake lock (S).
7. Copy fixes: P2-7 (paused), P2-8 (join lead), P2-13 (name taken), P2-3 (final-vote caption) (all S).
8. P2-6, P2-10: CSS only (name wrap, 14 px minimum text, 24 px checkbox).

## Not covered / limits

- No real iOS Safari/Android Chrome: no real keyboard, notch/safe-area, pull-to-refresh, in-app-browser hand-off, VoiceOver/TalkBack, or phone sleep/lock. Keyboard-open was simulated by shrinking the viewport (~340 px).
- Dev (unminified) Vite build: no production bundle size or load-time numbers. Throttling was Playwright offline + a delayed `/vote`, not a real 3G profile.
- Not completed: ranking draft after reload, ranking in landscape, rejoin from a fresh browser (edge spec cut short); `E7-E11` were not captured. Those claims are code-reading only and flagged above.
- Device-motion and "camera permission denied" are N/A (see above). Audio playback on the phone is by design host-side.
