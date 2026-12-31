# Area E: visual design system, accessibility, i18n, cross-cutting quality

Reviewer: sub-agent E. Worktree `C:\Users\basbreda\fq-wt\rv-design` (port offset 4500). Nothing tracked was edited and nothing was committed. Throwaway scripts live in `tests\_review\` (untracked).
Evidence folder: `C:\Users\basbreda\.copilot\session-state\f79dce34-42f7-43ca-9d0c-f75488d80b0e\files\ux-review\design\` (paths below are relative to it).

**What I ran:**
- A full 8-question evening on host phone 390x844, player phone 390x844 and TV 1920x1080, with a screenshot, structure dump and axe per state. NL light, NL dark and ES light. 0 page errors.
- 13 public paths in light and dark at 390 and 1280, with axe.
- Probes: reduced motion, forced colours, keyboard walk, zoom 200% and 400%, text scale 200%, WebKit, language stickiness, join errors.
- Static audits of CSS (21 files) and of all 3,293 `tr()` calls.
- I looked at about 30 screenshots myself.

**Counts:** P0: 0, P1: 2, P2: 19 (21 findings).

**Environment note (not a product bug):** the worktree's `node_modules` is a junction to another checkout, and stock Vite answers 403 for every `@fontsource` font. Screenshots from any reviewer who did not run Vite with an `server.fs.allow` config (mine: `tests\_review\vite.review.config.ts`) show fallback fonts, not Roundmates' real typography. Production serves the fonts normally.

---

## What works well (keep)

- **Visual identity is strong and consistent.** Plum TV, cream phones, magenta primary, heavy display type, clear hierarchy. Host, player and TV clearly belong together in all 24 states (`walk-nl-light\*`).
- **Very clean accessibility baseline.**
  - Axe finds only 2 distinct rules across about 75 screen states, NL light, NL dark and ES (`agg-*.txt`).
  - No unnamed controls, no heading-level skips, one `h1` per screen, landmarks present.
  - Public pages: only 1 moderate rule (`region`) and 1 decorative contrast hit.
- **One consistent focus ring.** `:where(button,a,input,select,textarea,summary):focus-visible` draws a 3px `--cp-you` outline everywhere I tabbed. The tab order is logical (`probes-out.txt`).
- **The host menu is a proper modal `<dialog>`.** Tab stays inside, Escape closes it, focus returns to "Meer opties" (`probes\host-menu-open.png`).
- **Reduced motion is honoured** in the lobby and q1 sample: 0 running animations with `reduce`, 1 with `no-preference`.
- **Zoom is robust.** No horizontal overflow at 200% (640px) or 400% (320px) browser zoom on host or player (`probes\zoom*.png`).
- **WebKit parity.** Player, host and TV render the same in WebKit, light and dark, 0 errors (`probes\webkit-*.png`).
- **Dark mode is coherent and intentionally scoped.** Host and TV follow the device. Participant and join pages stay cream unless the player chooses dark. Existing specs already cover canvas and contrast.
- **i18n discipline is excellent.**
  - 3,293 inline `tr(nl,en,es)` calls, none with an empty language.
  - No missing keys, no real untranslated leftovers. The 55 "Dutch in ES" hits are Spanish "de".
  - Placeholders are consistent (the 4 mismatches are legitimate word-order differences).
  - The ES expansion (about 15-25% longer) did not break any layout in the ES walk.
- **Live regions exist** for the lobby (`role=status` "6 spelers in de lobby…"), vote counts and server join errors (`role=alert`).
- **The room-gone state is a real designed page** (`EmptyArt id="error-404"`, "Deze kamer is niet meer beschikbaar…") and not a blank error.
- **Forced-colors is usable.** The player screen is still operable (`probes\forced-player-q1.png`). Only polish is missing (D-09).

---

## Findings

### D-01 [P1] Host cockpit at large text: the primary "Stemmen sluiten" text overflows its pill and is invisible
**Where:** `client\src\room.css:48-53` (`.cockpit`, `.cockpit-row`, `.cockpit-row > .button, .cockpit-slot {flex:1 1 0; min-width:0}`); the host phone bar on every host state.
**What is wrong:**
- With Android "Font size: largest" or iOS Larger Text (about 200% root size), the fixed bottom bar changes.
  - The two 3rem icon buttons (pause, ⋯) become 96px circles.
  - The primary pill is squeezed to about 190px, which is narrower than its wrapped label.
  - The white label overflows the red pill onto the cream background. The overflowing letters are white on cream, so they are invisible: "Stemmen sluiten" renders as "temmer / sluiten".
  - The bar takes 181px of 844px (21% of the viewport) and covers the question.
- Basis 0 plus `min-width:0` means the flex items can never wrap.
**Why it matters tomorrow:** the host is likely the oldest or the most-tipsy person with the biggest phone font setting, and "Stemmen sluiten" is the most-pressed host button of the night. If the label is unreadable they hesitate at the key moment.
**Evidence:** `probes\text200-390-host.png`; `probes\zoom400-320-host.png` (320px layout is fine, so it is text-scale specific, not width); `probes-out.txt` (cockpit metrics).
**Proposed fix:** make the icon buttons `flex:0 0 auto` with `width/height:3rem` capped (`min(3rem, 56px)`). Give the primary `flex:1 1 9rem` plus `flex-wrap:wrap` on `.cockpit-row`, so at large text it drops to its own full-width line. Keep `overflow-wrap:anywhere` on the label and add `padding-inline:.75rem`. At 100% text nothing changes, because the wrap only triggers when it does not fit.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-02 [P1] TV finale with tied winners is badly composed: floating "en nog 2", a second "en nog 2 anderen", a bare cream slab, bottom 40% empty
**Where:** `client\src\Moments.tsx:130-139` (`podium-more` "en nog N", "gedeeld"), `client\src\App.tsx:1223` and `:1264` ("en nog N anderen"), TV podium CSS in `moments.css`.
**What is wrong:** with ties (very likely with 8 questions and 10-25 friends; my walk produced a 4-way tie), the climax screen looks unfinished.
- Winner avatars and names sit in a loose row. Wide names ("Wolfeschlegelsteinhausen") butt against "Sebastián de Groot".
- "en nog 2" floats alone at the top right of the avatar row.
- Below it is one full-width cream block with a lone "1 / 11 pt / GEDEELD" and square bottom corners that do not look like a podium.
- Then another "en nog 2 anderen" appears under the leaderboard. Two different "2"s with near-identical wording are ambiguous: is it 2 more winners or 2 more players?
- About 40% of the 1080px height is empty plum.
**Why it matters tomorrow:** the final podium is the shot everyone photographs, on the biggest screen in the room. A tie is the most likely outcome of a short quiz.
**Evidence:** `walk-nl-light\24-finale-tv.png` (TV), `walk-nl-light\24-finale-host.png` (host phone shows the same lone "1 / 11 pt / GEDEELD" slab).
**Proposed fix:** (a) Quick, S: label the two overflows differently ("+2 mede-winnaars" vs "en nog 2 spelers") and centre the podium vertically (`align-content:center; min-height:100vh`). (b) Better, M: when `people.length > 1`, render one podium step with the tied avatars inside the block (names under each, `text-wrap:balance`), and a "Gedeeld 1e · 11 pt" caption. Test with 1, 2, 4 and 8 tied winners and a 24-character name.
`Effort: M   Regression risk: med   Safe before tomorrow evening: no (the label/centring tweak in (a) is yes)`

### D-03 [P2] Language bar overflows off-screen to the left at large text, on every phone screen
**Where:** `client\src\language-selector.css` (`.shell > .language-selector {justify-content:flex-end}`, `.language-option {min-width:3.8rem; min-height:2.75rem}`).
**What is wrong:** at 200% text the three options no longer fit in 390px. With `flex-end` and no wrap the overflow goes to negative x, so the NL button is clipped and unreachable (no scrolling to negative x). It happens on host and player.
**Why it matters tomorrow:** a Spanish-speaking or EN friend with large text who selected another language cannot switch back to NL, and everyone with large text sees a broken bar on every screen. (The bar's space cost is already known in #34.)
**Evidence:** `probes\text200-390-host.png` and `probes\text200-390-player.png` (NL button cut off).
**Proposed fix:** `.language-options {flex-wrap:wrap}` (or `justify-content: safe flex-end`), and drop `min-width:3.8rem` in favour of `padding-inline`.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-04 [P2] Long names break mid-word with an orphan letter; TV chips misalign when a name wraps; podium names nearly collide
**Where:** answer buttons (`.answer`) for person-answers on phone and TV; TV lobby player chips; podium row (`moments.css`).
**What is wrong:** a 24-character name ("Wolfeschlegelsteinhausen", or a realistic "Sebastiaan van der Heijden") wraps as "Wolfeschlegelsteinhause / n" on answer buttons. On TV lobby chips the avatar sits above the name instead of beside it once the text wraps. On the podium, long neighbours touch.
**Why it matters tomorrow:** Dutch double names ("Anne-Marie van den Berg", "Jan-Willem") are normal among 10-25 friends, and the answer buttons show names on every "who is…" question.
**Evidence:** `walk-nl-light\03-q1-open-player.png`, `03-q1-open-tv.png`, `01-lobby-tv.png`, `24-finale-tv.png`.
**Proposed fix:** on name text use `overflow-wrap:anywhere; hyphens:auto; text-wrap:balance`. On chips use `align-items:center` and `min-width:0` on the name so it ellipsizes at 2 lines. Cap name font in the podium with `clamp()`.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-05 [P2] TV round-intro, leaderboard and result screens use 40-70% of the height; content hugs the top-left
**Where:** TV layouts for round intro, leaderboard, result (`presentation.css` and friends).
**What is wrong:** big empty plum areas below a compact block. It looks like a phone layout scaled up, not a TV composition. Leaderboard rows are small relative to a 1080p screen viewed from 3m.
**Why it matters tomorrow:** the TV is the shared focal point. Content in the upper-left third reads as "unfinished" and is hard to see from the sofa.
**Evidence:** `walk-nl-light\02-round-intro-tv.png`, `07-q1-leaderboard-tv.png`, `23-q8-leaderboard-tv.png`, `24-finale-tv.png`.
**Proposed fix:** vertically centre the TV content (`min-height:100vh; display:grid; align-content:center`), and scale type with `vh`/`vw` clamp. No structural change needed.
`Effort: M   Regression risk: med   Safe before tomorrow evening: no`

### D-06 [P2] Sub-14px text remains in many places that matter (new locations beyond #34), and there is no type-scale token
**Where:** 64 `font-size` declarations below 14px across 21 CSS files (`static-css.txt`). New locations from my walk:
- TV lobby music panel and key hints (55 of 365 characters under 14px).
- Result and leaderboard microcopy: `.you-tag`, `.rank-move`, `.tie-note` "gedeeld 1e", `.seat small` (about 11% of characters on those screens).
- The "Bèta" sticker (13px), `.occ-phone-kind` (13px), `/borrel/` "Voorbeeldvraag" (13px).
- `.connection` at 13px (`styles.css` about line 115).
**What is wrong:** there is no `--fs-*` scale, so each file picks its own `.72rem`, `.78rem`, `.8rem`, `.82rem`… Off-scale values drift.
**Why it matters tomorrow:** "+2 omhoog" and "gedeeld 1e" are exactly what players squint at in a dim room. On the TV, 12-13px text is unreadable from the sofa.
**Evidence:** `static-css.txt`; `agg-nl-light.txt` (smallText per state); `walk-nl-light\07-q1-leaderboard-player.png`, `01-lobby-tv.png`.
**Proposed fix:** add `--fs-xs:.875rem` as the floor and replace the sub-.875rem declarations on game screens; for TV use `clamp(1rem, 1.4vh, 1.25rem)` minimum. Leave decorative mini-phone art (`presentation.css`) alone.
`Effort: M   Regression risk: med   Safe before tomorrow evening: no (the game-screen microcopy subset is yes: S, low)`

### D-07 [P2] `aria-label` on a bare `<span class="faces">` (axe serious, 15 result screens, 18 nodes)
**Where:** `client\src\Moments.tsx:58`; CSS `moments.css:32`.
**What is wrong:** `aria-label` is prohibited on a span with no role (axe `aria-prohibited-attr`, serious). Screen readers ignore it, so the face row on every result and leaderboard screen is silent.
**Why it matters tomorrow:** it is the only axe "serious" hit that repeats across the game; one attribute fixes all of them.
**Evidence:** `agg-nl-light.txt`, `agg-nl-dark.txt`, `agg-es-light.txt`.
**Proposed fix:** add `role="img"` to the span.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-08 [P2] Label-in-name mismatch on TV sound/transition buttons and host answer-review buttons (axe serious)
**Where:** `client\src\App.tsx:745-749` (`SoundButton`: `aria-label="Geluidseffecten"` but visible text "Geluidseffecten: aan"), the same for `TransitionButton` at `:752-756`; `App.tsx:912-925` (review buttons visible "Bewerken"/"Verwijderen", `aria-label="Bewerk antwoord X"`).
**What is wrong:** the accessible name omits the state ("aan/uit") that the visible text shows, so a voice user saying "click Geluidseffecten aan" fails (WCAG 2.5.3 Label in Name). The review buttons fail the same rule: the visible word "Bewerken" is not contained in the name "Bewerk antwoord X". `aria-pressed` already carries the on/off state for screen readers.
**Why it matters tomorrow:** low risk for most, but it is a quick fix for the voice-control and switch users.
**Evidence:** `agg-nl-light.txt` (`label-content-name-mismatch`); `walk-nl-light\01-lobby-tv.png`; `13-q4-review-host.png`.
**Proposed fix:** drop the `aria-label` on the two toggle buttons (visible text then is the name). For the review buttons, start the label with the visible word ("Bewerken: {name}"), which satisfies 2.5.3 and keeps the context.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-09 [P2] Game CSS has no `forced-colors` rules: timer bar disappears, vote dots lose fill, selected answer only marked by text
**Where:** `forced-colors` rules exist in only 5 CSS files (admin, admin-insights, editor, noticebar, pilot-feedback). Missing for player/host/TV game screens (`room.css`, `moments.css`, `styles.css` `.answer`, timer bar).
**What is wrong:** with Windows High Contrast / forced colours, the timer bar vanishes, vote dots become unfilled rings, chips lose their background, and the selected answer is distinguished only by the "✓ Jouw keuze" text. It remains operable, but tells less than the normal view.
**Why it matters tomorrow:** niche for a friends' evening, but it also benefits anyone with high-contrast/"increase contrast" settings. No effect on normal users.
**Evidence:** `probes\forced-player-q1.png`, `probes\forced-host-q1.png`.
**Proposed fix:** one `@media (forced-colors:active)` block: timer bar `background:Highlight`, vote dots `border:2px solid CanvasText; forced-color-adjust:none` fill with `Highlight`, selected answer `outline:3px solid Highlight`, chips `border:1px solid CanvasText`.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-10 [P2] Native `window.confirm()` guards five host-critical actions
**Where:** `client\src\App.tsx:410` ("Nog niet iedereen heeft een antwoord ingestuurd. Inzenden nu sluiten?"), `:413` (skip bonus finale), `:705` (remove player), `:716` ("Dit spel vroegtijdig beëindigen?"), `:925` (remove answer). More in `HostDashboard.tsx` (6).
**What is wrong:**
- The dialog is unthemed, shows the page origin in some browsers, and its OK/Cancel buttons are in the browser language, not the app's NL/EN/ES.
- Chrome adds a "prevent this page from creating additional dialogs" checkbox after repeat dialogs. If the host ticks it, `confirm` returns false forever, so "close submissions" and "end game" silently do nothing until a reload.
**Why it matters tomorrow:** low probability, but it is the failure mode with the worst recovery (a host who cannot end or advance, mid-party, with no feedback).
**Evidence:** code references above. This is a code-level finding: I did not capture the native dialog in a screenshot, and the suppression behaviour is documented Chrome behaviour that I did not reproduce.
**Proposed fix:** replace with the existing modal `<dialog>` pattern (host menu), with labelled "Annuleren / Ja, sluit inzenden" buttons. If not before tomorrow: at least treat `confirm() === false` after a user click as "dialogs suppressed" and show an inline confirm instead.
`Effort: M   Regression risk: med   Safe before tomorrow evening: no`

### D-11 [P2] Join form: browser-language validation bubble, no inline/`aria-invalid` error, focus stays on `<body>` after server errors
**Where:** join form in `client\src\App.tsx` (code and name fields).
**What is wrong:**
- Empty submit shows only the native bubble, in the *browser's* language (an English or German phone shows "Please fill out this field" in a Dutch page), with no `aria-invalid`/`aria-describedby`.
- Server errors ("Kamer niet gevonden.", "Die naam is al bezet. Kies een bijnaam.") do appear as `role=alert`, but focus stays on `BODY`, so keyboard users must tab from the top back to the field.
**Why it matters tomorrow:** the join form is the first screen all 10-25 players use, and the duplicate-name error is likely when two friends have the same first name. The message is good; the recovery path is just slightly clumsy.
**Evidence:** `probes2\join-empty-submit.png`, `probes2\join-wrong-code.png`, `probes2\join-duplicate-name.png`, `probes-out.txt`.
**Proposed fix:** set `aria-invalid` and `aria-describedby` to the existing alert id, and focus the offending input on error. For the empty case use `setCustomValidity` with `tr()` text (or `noValidate` plus the same inline pattern).
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-12 [P2] Terminology drifts within and across languages
**Where:** across `client\src` (counts from `static-i18n.txt` and `terms.mjs`).
**What is wrong:**
- **NL:** speler 125 vs deelnemer 28 (the host menu says "Nieuwe deelnemers blokkeren" right next to "spelers"). Opslaan 16 vs Bewaren 6. "Deelnemersgids" vs "Uitleg voor deelnemers". Verwijder 51 vs "Gesprek wissen".
- **EN:** player 150 vs participant 9; quizmaster 153 vs host 53 used for the same role, sometimes in one screen.
- **ES:** participante 119 vs jugador 29; "anfitrión" is used consistently, but "concurso / partida / velada / juego" are mixed, and "tele / televisor / TV / pantalla" are mixed.
**Why it matters tomorrow:** players and the host see slightly different words for "the person on the phone" and "the person who runs it". That makes the instructions ("scan this with your phone") feel less precise, but it does not block play.
**Evidence:** `static-i18n.txt`; `host-menu-open.png` ("Nieuwe deelnemers blokkeren").
**Proposed fix:** pick a glossary and sweep only game-time strings first:
- NL: speler, spelleider/host (one of them), Opslaan.
- EN: player, host.
- ES: participante (or jugador), anfitrión, concurso, tele.
Keep marketing pages for later.
`Effort: M   Regression risk: low   Safe before tomorrow evening: no (the 3-4 host-menu strings are yes)`

### D-13 [P2] i18n leftovers: EN ordinal "tied for 1", hard-coded "Privacy", "YouTube Terms", "Google Privacy", "STOP"
**Where:**
- `client\src\Moments.tsx:38`: EN `tied for ${entry.rank}` reads "tied for 1". It should be "tied 1st" / "joint 1st". NL "gedeeld 1e" and ES "empate en el puesto 1" are fine.
- `occasion.tsx:156` JSX text "Privacy". In ES and NL pages this link is English. ES should be "Privacidad", NL "Privacy" is fine.
- `MusicFragment.tsx:248-249` "YouTube Terms" and "Google Privacy" appear untranslated for NL and ES hosts (link text).
- `MiniGameExample.tsx:25` "STOP" (fine in NL/EN, "PARAR" or "STOP" is a call).
- `promoStage.tsx:163` "Noor" (a proper name, fine).
**What is wrong:** small leftovers that are visible on first-impression pages. There are no missing catalogue keys, since there are no catalogues; everything uses `tr()`.
**Why it matters tomorrow:** an ES friend sees one English link on a Spanish page; a tied winner on an EN phone sees "tied for 1".
**Evidence:** `static-i18n.txt` (hard-coded section and placeholders).
**Proposed fix:** wrap in `tr()`; use ordinals via a tiny helper (`1st/2nd/3rd`).
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-14 [P2] The stored language overrides the URL's language: a Dutch URL renders Spanish
**Where:** `client\src\language.ts` (`friendsquiz:language` in localStorage).
**What is wrong:** after visiting `/es/`, then `/`, `/ontdek/`, `/borrel/` and `/privacy/` all render Spanish on the same device. `/vriendenavond/` stays NL, and `/en/` sets EN. The rule is not consistent between routes.
**Why it matters tomorrow:** it is by design for a persistent preference, but a shared device (the family iPad, a TV browser used by two people) shows the wrong language for a link the sender wrote in Dutch.
**Evidence:** `probes2-out.txt` (language stickiness table).
**Proposed fix:** if the URL path carries a language (`/es/`, `/en/`, `/vriendenavond/`), let it win and update the stored value; use the stored value only on language-neutral routes (`/`, join).
`Effort: S   Regression risk: med   Safe before tomorrow evening: no`

### D-15 [P2] Unknown URLs return HTTP 200 with the app shell (no 404 page); offline is a blank browser error
**Where:** `server\StaticEntries.cs` (`MapFallbacks` serve `index.html` with 200); no service worker.
**What is wrong:**
- A mistyped path (`/vriendenvond/`) lands on the join form or the promo home with no hint that the URL was wrong. It is soft-404 behaviour (and bad for SEO).
- Reloading while the phone's Wi-Fi is dropped shows the browser's dino page (`ERR_INTERNET_DISCONNECTED`). The FAQ already says offline is not supported.
- The designed "kamer niet meer beschikbaar" page is good, but only exists for room-gone.
**Why it matters tomorrow:** the Wi-Fi at a party is the most likely infrastructure failure, and there is no friendly "geen verbinding, probeer opnieuw" page. A loaded page keeps working until reload, which is an acceptable behaviour.
**Evidence:** `public\404-*.png` (dev shows the promo home for `/no-such-page/`); `public-summary.txt`.
**Proposed fix:** not before tomorrow. Later: return 404 for non-app paths with the designed `error-404` illustration, and add a tiny offline fallback page (service worker with a static shell).
`Effort: M   Regression risk: med   Safe before tomorrow evening: no`

### D-16 [P2] No skip link on the game shells (player, host, TV); only promo pages have one
**Where:** `client\src\App.tsx` main shell (about line 96).
**What is wrong:** keyboard and switch users must tab through the logo, room code and 3 language buttons (and on host, the banner) on every screen before reaching the question. Landmarks (`main`, `header`) are present, so screen-reader users can jump, but keyboard-only users cannot.
**Why it matters tomorrow:** small audience, but it is a one-line addition and also helps the host using a laptop keyboard.
**Evidence:** `probes-out.txt` (keyboard walk, "skip link: none on the player screen").
**Proposed fix:** the same visually-hidden-until-focused "Naar hoofdinhoud" link that promo pages use, targeting `main`.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-17 [P2] Lobby-music volume slider is the browser-default blue, off-brand
**Where:** `client\src\LobbyMusic.tsx:137`, `client\src\lobby-music.css:4` (no `accent-color`). Other checkboxes use `accent-color:var(--cp-accent)`.
**What is wrong:** a bright default-blue slider in a magenta/plum UI. It is visible on the finale and lobby screens.
**Why it matters tomorrow:** small polish issue, but visible on the host's final screen.
**Evidence:** `walk-nl-light\24-finale-host.png` (blue slider under "Muziekvolume · 25%").
**Proposed fix:** `.lobby-music input[type=range]{accent-color:var(--cp-accent)}`.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-18 [P2] Promo-page axe nits: `region` on `.promo-tools` (8 pages), 6.4px decorative text with serious contrast fail on /borrel/
**Where:** `.promo-tools` on home, /en/, /es/, /ontdek/, /vriendenavond/, /borrel/, /game-night/, /noche-de-amigos/; `.promo-phone-note` (6.4px, #8a818c on #fbf3e4) in the decorative mini-phone on /borrel/ (dark, 1280 only).
**What is wrong:** the tools strip content sits outside any landmark (axe `region`, moderate). The mini-phone's tiny note is part of a decorative mock-up, but axe (and zoom users) still read it as text.
**Why it matters tomorrow:** neither affects the game. It is the public-page score only.
**Evidence:** `public-summary.txt`, `public.json`, `public\borrel-dark-d1280.png`.
**Proposed fix:** wrap `.promo-tools` in `<aside aria-label>` or `<nav aria-label>`; put `aria-hidden="true"` on the decorative mini-phone.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

### D-19 [P2] Duplicated `.admin-*` rules and many magic numbers across CSS
**Where:** `client\src\styles.css` (about lines 210-225) duplicate `client\src\admin.css`; one-off values (`.72rem`, `.78rem`, `3.8rem`, mini-phone `.48rem`) rather than tokens.
**What is wrong:** maintenance risk, not a user-visible defect. A change to admin styles must be made twice, and the cascade order decides which wins.
**Why it matters tomorrow:** it does not. It only matters for the post-event clean-up.
**Evidence:** `static-css.txt`.
**Proposed fix:** delete the duplicates from `styles.css` after diffing; introduce spacing and type tokens when D-06 is done.
`Effort: M   Regression risk: med   Safe before tomorrow evening: no`

### D-20 [P2] The finale screen is a ~2,600px scroll; the feedback ask sits above "plan another evening"
**Where:** host and player finale (`App.tsx` finale stack, `EveningOverview`, `PilotFeedback`, `LobbyMusic`).
**What is wrong:** after the podium come overview cards, 8 highlights, a collapsed share card, a "Feedback · 60 seconden" card, a "Nog een avond plannen?" card, a "Speel wachtmuziek" card (waiting music after the game ends?) and "Alle antwoorden terugkijken". The thing the party wants (share, plan another, replay) is below a survey.
**Why it matters tomorrow:** product judgement call, not a defect. At the end of a party, a feedback request above everything else adds friction.
**Evidence:** `walk-nl-light\24-finale-host.png`.
**Proposed fix:** order: podium, highlights, share/plan-again, then feedback; hide the waiting-music card in the finale.
`Effort: S   Regression risk: low   Safe before tomorrow evening: no (product decision)`

### D-21 [P2] Reduced-motion coverage is patchy in CSS (unverified for TV finale)
**Where:** `cast-receiver.css`, `borrel.css`, `lobby-music.css`, `scoreboard.css` contain animations or transitions but no `prefers-reduced-motion` rule (static audit).
**What is wrong:** my runtime probe showed 0 running animations under `reduce` for lobby and q1, so the main flow is fine. The TV finale (confetti, podium) and cast receiver were not sampled.
**Why it matters tomorrow:** vestibular-sensitive guests are rare; the TV has its own "Schermovergangen" toggle which already mitigates it.
**Evidence:** `static-css.txt`; `probes-out.txt`.
**Proposed fix:** add one global `@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}` and verify the TV finale.
`Effort: S   Regression risk: low   Safe before tomorrow evening: yes`

---

## Overlaps with known issues (not re-reported)
- #33 (answers and minigame button below the fold at 320x568): untouched.
- #34 (language bar eats space, 12-13px text, no global aria-live, focus lost after voting): I confirm that `document.activeElement` stays `body` on round intro, leaderboard and ranking-result transitions. The single polite live region proposed in #34 covers all of them; D-03 and D-06 add only the new locations.

## Quick wins (all S, low risk, safe before tomorrow)
1. D-07: add `role="img"` to `span.faces` (`Moments.tsx:58`). Clears the main axe-serious rule on 15 screens.
2. D-08: drop `aria-label` on the TV sound and transition buttons; prefix the review button labels with the visible word.
3. D-01 and D-03: the CSS wrap fixes for the host cockpit and the language bar at large text.
4. D-04: `overflow-wrap:anywhere; text-wrap:balance` on name text, `align-items:center` on TV chips.
5. D-13: EN "tied 1st" ordinal and `tr()` around "Privacy", "YouTube Terms", "Google Privacy".
6. D-17: `accent-color` on the volume slider.
7. D-11: `aria-invalid`, `aria-describedby` and focus on the join field after an error.
8. D-16: "Naar hoofdinhoud" skip link on game shells.
9. D-09: one `forced-colors` block for timer bar, vote dots and selected answer.
10. D-18: `aria-hidden` on the decorative mini-phone and a landmark on `.promo-tools`.

## Not covered / limits
- The EN walk was not run (ES covers text expansion; NL and ES walked, 0 page errors).
- Plural handling and date/number formats were not audited beyond placeholders (`Nog ${0} ${1} nodig` takes the noun as a parameter, so it is OK).
- TV finale motion under `reduce`, host library and builder screens, loading skeletons and toasts only partly checked.
- Forced-colors was checked via Playwright emulation, not on Windows High Contrast hardware.
- WebKit was checked on the player, host and TV for structure and a visual spot-check, not the whole walk.
- Real devices (iOS Safari font scaling, Android "largest" font) were not available; D-01 and D-03 use `:root{font-size:200%}` as a proxy.
