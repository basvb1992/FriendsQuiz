# Area B: running the quiz as quizmaster (host console)

Reviewer: sub-agent B. Worktree `C:\Users\basbreda\fq-wt\rv-host`, port offset 4200, local dev stack only (never production).
Screenshots: `C:\Users\basbreda\.copilot\session-state\f79dce34-42f7-43ca-9d0c-f75488d80b0e\files\ux-review\host\` (names below are relative to that folder).

**What I did.** One complete scripted evening (6 players, 8 questions in 2 rounds: poll, 2x trivia/poll variants, open question with answer review and voting round, ranking, herd, clock minigame, banana minigame, last scoreboard, finale, highlights, end state) at 4 viewports: 1440x900, 1280x720, 390x844 and 844x390 (45 screenshots each, `walk-<viewport>-NN-*.png`), plus the TV view at 1440 and 1280 (`tv-*`). Extra scenarios at 390x844: start guide, menu and player management, join lock plus late joiner, host reload mid-question, offline and back online, Stop spel, host who also plays (`hostplays-*`), bonus finale scoring with 8 players (`bonus-*`). I also read `App.tsx` (the live host console is `Room` plus the `.cockpit` bottom bar; `HostDashboard.tsx` is only the quiz library), `LobbyMusic.tsx`, `BonusFinale.tsx`, `MenuSheet.tsx`, `useGame.ts`.
**Overall verdict.** The host flow is in good shape for tomorrow: one big primary button in a fixed spot walks the host through every phase, nothing leaks answers, no horizontal overflow and no tap target below 44px at any viewport. I found **no P0**. The risks are mostly "the host cannot see why we are waiting", "two equal buttons side by side with no undo", a very long menu with Stop spel at the bottom, and a wachtmuziek card that is repeated in every phase.

## What works well (keep)

- **One primary action, always in the same place.** The cockpit bar (fixed bottom, 48px high, 390x844: top y=784) carries a single labelled primary per phase: Start quiz, Open de vraag, Stemmen/Antwoorden sluiten, Onthul de uitslag, Toon scorebord, Volgende vraag, Naar de finale, Toon hoogtepunten. Verb-first, short, consistent. Pause (❚❚) and Meer opties (⋯) are icon buttons on either side with aria labels.
- **Double-tap guard**: `settle()` freezes the cockpit for 400ms after a tap, so a nervous double tap advances one step, not two.
- **Reveal and scoring flow is a clean one-tap chain** (stemmen sluiten, uitslag, scorebord, volgende vraag) with good chips ("Meeste stemmen wint", "Stemmen zichtbaar na de uitslag"), scoring explanations, ties shown as "gedeeld 1e", round x2, herd normalisation (Rood = rood). TV callouts ("Winnaar: Anna", "Eigenwijs!") are good.
- **No spoilers on the host screen or TV** while a question is open: trivia options show in authored order with the correct answer unmarked, votes are hidden until the reveal, ranking is shuffled server side.
- **"N van M stemmen binnen" + dots** is clear feedback for "how far are we". Timer expiry auto-advances to "Onthul de uitslag"; nobody voting and a single vote both behave sensibly.
- **Reload mid-question restores the exact question in ~1s** (957ms measured). **Offline banner** ("Geen verbinding. Probeer het opnieuw zodra je weer online bent.") and **automatic recovery** back to the same phase without any host action.
- **Join lock** works and the blocked player gets a clear message ("De quizmaster heeft nieuwe deelnemers tijdelijk geblokkeerd. Vraag om de kamer te openen."), and the host sees "Nieuwe deelnemers geblokkeerd" in the lobby subtitle.
- **Destructive actions are confirmed**: kick (`Verwijder X uit de kamer?`), Stop spel (`Dit spel vroegtijdig beëindigen?`), delete answer, closing the open-question collection when not everyone has submitted, skipping the bonus finale, bonus points (`Bevestig N punten voor X? Dit kan niet worden gewijzigd.`).
- **Primary is disabled with an explanation** when it cannot work: "Nog N spelers nodig" (under 2 players), "Bevestig voor iedere speler punten, ook nul." (bonus).
- **Answer review step for open questions** has good copy ("Controleer de antwoorden…", "4 antwoorden klaar · minimaal 2 nodig").
- Layout is robust: no horizontal overflow, all tap targets >= 44px, cockpit stays a single 48px row at 844x390.
- SupportChat copy (in the library) is clear and explains permissions.

---

## Findings

### H1 [P1] Equal-weight secondary button next to the primary, with no confirm and no undo (Paused, minigame briefing)
- Where: host console, phase Paused (`Stemmen sluiten`), minigame/banana briefing (`Start minigame` vs `Spel sluiten`), Highlights (`Volgend hoogtepunt` vs `Naar het podium`); worst at 390 wide. Code: `secondary` in `App.tsx` ~398-400, `.cockpit-row` in `room.css` 50-52.
- What is wrong: in these phases the cockpit splits 50/50 into two same-size buttons. Primary and secondary look nearly alike (secondary is a white button with the same outline and height), sit 10px apart and both labels wrap to two lines at 390 ("Start minigame", "Spel sluiten"). "Spel sluiten" / "Stemmen sluiten" close the round immediately: no confirm, and #34 says there is no undo. In the briefing the host presses "Start minigame" every time, so a mis-tap on "Spel sluiten" ends the minigame before anyone played (0 points for all).
- Why it matters tomorrow: a slightly drunk host with a thumb on the wrong half ends a minigame or a vote nobody could answer. Not recoverable (see #34).
- Evidence: `walk-390x844-15-q2-paused.png`, `walk-390x844-35-q7-mini-briefing.png`, `walk-390x844-44-highlights.png`, `walk-1280x720-35-q7-mini-briefing.png`.
- Proposed fix: give the secondary a clearly lower rank: narrower (`flex: 0 0 34%`), text-style/ghost (no heavy outline), and keep the primary at >= 60% so it stays at the same thumb position as in the other phases. For `close` from Paused/briefing add a `window.confirm` like the existing "Bonus overslaan" one ("Minigame nu sluiten? Niemand krijgt punten." / "Stemmen nu sluiten?"). Keep the explicit undo from #34 as the real fix; I agree with that proposal and this is additive.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H2 [P1] Host cannot see WHO has not answered (anonymous dots only)
- Where: every voting/collecting phase, e.g. "3 van 6 stemmen binnen". Code: `Round`, `App.tsx` ~1073-1081 (dots are `index < game.voteCount`, capped at 24).
- What is wrong: the host only sees a count and anonymous dots. The client snapshot has no per-player "has answered" flag, so the host cannot say "Bram, jij nog even" or notice that the missing voter has a dead phone. In a lobby a player's row says offline/online, but during the question the host never sees online state next to the missing vote. If one phone is asleep, "5 van 6" never completes and the host has no clue why or whom to ask.
- Why it matters tomorrow: the most common live problem in a friends quiz is "waiting for one person". The host will keep the table waiting or close early without knowing.
- Evidence: `walk-390x844-08-q1-3of6.png`, `walk-1440x900-23-q4-collecting-5of6.png`, `walk-1440x900-29-q5-ranking-4of6.png`, `walk-1440x900-33-q6-herd-5of6.png`.
- Proposed fix: add `pendingPlayerIds` (or per-player voted flags) to the host snapshot and render a muted line under the count, host only (not on the TV): "Wacht op: Bram, Chantal" (names of players without an answer; add "· offline" for those not in `connectedPlayers`; show only when <= 4 are missing, otherwise "Wacht op 7 spelers"). Names of non-voters are not an answer spoiler.
- Effort: M (server snapshot + client)      Regression risk: med      Safe before tomorrow evening: no (needs a server contract change; do right after)

### H3 [P1] Wachtmuziek card is repeated in every phase, pushes content down and invites a mis-tap
- Where: host console in all phases after the lobby (question, result, scoreboard, review, bonus, finale). Code: `App.tsx` ~541-542 `LobbyMusicPlayer` is only suppressed for music-fragment questions; shown whenever `lobbyMusic.mode !== 'off'`.
- What is wrong: a ~240px card "Aan tafel · Roundmates" with a full-width outlined button "Speel wachtmuziek", volume slider and "Klik om op dit apparaat te starten." renders under every phase. On a phone it fills the area right above the cockpit during a question (at 390x844 the question card ends at y~1280 and the music card starts directly after it), and pushes "Eerdere uitslagen"/"Individuele stemmen"/the pilot-feedback cards below the fold. Its button looks like a primary action and is within thumb reach of the cockpit.
- Why it matters tomorrow: a stray tap starts music over the question or a minigame (a hard-to-find mistake, the host has to scroll to stop it), and it makes every host screen look busier than needed.
- Evidence: `extra-12-offline-7s.png` (card under the question), `walk-390x844-08-q1-3of6.png`, `walk-390x844-12-q1-scoreboard.png`, `bonus-03-bonus-panel-full.png`, `extra-17-after-stop-full.png`.
- Proposed fix: render the `LobbyMusicPlayer` only in Lobby (and optionally the Leaderboard pause between questions) and in the finale; in other phases keep it reachable only through the menu ("Wachtmuziek instellen"). One-line condition around `App.tsx:542`.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H4 [P1] Connection loss is detected late and the cockpit gives no sign until an action fails
- Where: host console, network drop mid-question (390x844). Code: `useGame.ts` (SignalR `withAutomaticReconnect([0,1000,2000,4000])`), header dot, `statusBlocks` `App.tsx` ~485-495.
- What is wrong: 7s after the network dropped the header dot was still green, there was no banner, the red "Stemmen sluiten" looked fully active and the vote count was stale ("0 van 4"). The banner only appears after an action fails (`extra-13`/`14`), at the top of the page: invisible when the host has scrolled down (the lobby music card and long phases push the cockpit far from the top). The only connection indicator is a 12px dot that is colour-only (aria-label "Live" / "Opnieuw verbinden").
- Why it matters tomorrow: in a bar or garden with bad WiFi the host will tap "Stemmen sluiten" or "Onthul de uitslag" while offline and think the app is broken, tapping again. (Caveat: Playwright's offline emulation may not close an existing WebSocket; on a real phone the lag is up to SignalR's server timeout, about 30s, so I would expect the same or longer.)
- Evidence: `extra-12-offline-7s.png`, `extra-13-offline-after-click.png`, `extra-14-offline-after-click-full.png`, `extra-15-back-online.png`, `extra-notes.log`.
- Proposed fix: when `live === false` (or the last successful read is > 5s old) show a sticky one-line hint in the cockpit area (reuse `.cockpit-hint`): "Geen verbinding, we proberen opnieuw…" and disable the primary until it recovers; make the dot a pill with text ("Live" / "Offline"). Keep the auto-recovery as is.
- Effort: S-M      Regression risk: low      Safe before tomorrow evening: yes (hint only), disabling the primary can follow

### H5 [P1] Menu is one ~1400px scroll of ungrouped items, and "Stop spel" sits at the very bottom under two toggles
- Where: Meer opties (⋯) sheet, 390x844 (body 1403px against a 743px viewport, "Stop spel" at y~1437), also 1440. Code: `App.tsx` ~586-720, `MenuSheet.tsx`.
- What is wrong: the sheet mixes collapsed `<details>` rows, heavy-outline buttons and two toggles with no section headings: Backstage checklist, Wachtmuziek instellen, Nieuwe deelnemers blokkeren, Gespreksstarter, Open tv-scherm, Open privé-scorebord, Kopieer tv-link, Scorebord delen, Tv-code maken, Cast naar tv, Tv koppelen met QR, Toon QR-code, Bibliotheek, Spelers beheren, Geluidseffecten, Schermovergangen, Stop spel. Eight of them are TV/cast related, which a phone-only host does not need; the things a host needs mid-quiz (Spelers beheren, join lock, QR/code for a late friend) are buried in the middle. "Stop spel" is a pink button with an orange outline directly under the sound/transition toggles (frequent) and uses a native confirm.
- Why it matters tomorrow: finding "invite a latecomer" or "kick someone" under time pressure takes scrolling and reading 17 rows; the most dangerous action is next to frequently toggled ones. (The confirm and last position limit the damage.)
- Evidence: `walk-390x844-04-menu.png`, `walk-390x844-05-menu-scrolled.png`, `walk-1440x900-05-menu-scrolled.png`, `extra-04-menu-players-open.png`.
- Proposed fix: group with small headings and order by frequency: "Tijdens de quiz" (Spelers beheren, Nieuwe deelnemers blokkeren, Toon QR-code / Kopieer uitnodiging), "Scherm & tv" (all TV/cast/scorebord rows, collapsed under one `<details>`), "Geluid" (the two toggles), "Backstage" (checklist, muziek, gespreksstarter), and "Gevaarlijk" with extra top margin and a divider for Bibliotheek and Stop spel. Quick version: only add `margin-top: 2rem; border-top` above "Stop spel" and move Bibliotheek next to it.
- Effort: M (grouping) / S (danger spacing)      Regression risk: low-med      Safe before tomorrow evening: yes for the S part

### H6 [P1] Lobby: invite QR/code is under the player list (far below the fold on a phone) and there is no "copy invite link" in the lobby
- Where: host lobby at 390x844 (and 1280x720 when 6+ players). Code: `Lobby`, `App.tsx` ~958-1000 (QR card is the second grid cell, 152px), `StartGuideSlot`.
- What is wrong: the lobby order on a phone is language row, start-guide card, "Wie zit er al aan tafel?", subtitle, player rows, hint, then the QR with the code. With 6 players the QR starts around y~1100, beneath the fold and partly behind the cockpit; the code is a small mono link (~1rem). The host's job in the lobby is "get everyone in", yet to show the QR to a latecomer the host scrolls, or opens the menu ("Toon QR-code" / "Kopieer tv-link"). The invite link has no copy button here. The caption "Gebruik voor telefoons het netwerkadres van de quiz." appears when `localAddress` is set: it is meaningless for a host on the real site.
- Why it matters tomorrow: friends arrive in waves; the host will be asked "wat is de code?" repeatedly.
- Evidence: `walk-390x844-03-lobby-6-full.png`, `hostplays-02-lobby-host-joined.png`, `extra-02-lobby-with-guide-open-full.png`, `walk-1440x900-03-lobby-6-full.png`.
- Proposed fix: on `<= 700px` put the QR card first (or make it a sticky compact bar: "Code ZNNU78 · Kopieer link · QR"), show the code at ~2.5rem letter-spaced, add a "Kopieer uitnodiging" button, collapse the start-guide card into a one-line link, and hide the "netwerkadres" caption unless the host actually runs on a LAN address (copy: "Op dit netwerk: …").
- Effort: M      Regression risk: low      Safe before tomorrow evening: yes (CSS order) / no (new button, do after)

### H7 [P2] Lobby hint "De quizmaster start zodra er minstens twee spelers zijn." is always shown, also with 6 players
- Where: lobby, host and player phones (any non-TV view). Code: `App.tsx:985` `{!crowd && …}` where `crowd` (`:955`) is only ever set when `tv` is true, so `!crowd` is always true elsewhere.
- What is wrong: the sentence stays under the player list at 4, 6, 30 players; it reads as if the start is blocked. On the host console the "Start quiz" button is enabled next to it. (A different, correct message "Nog N spelers nodig" exists for < 2.)
- Why it matters tomorrow: mild confusion for the host (and for every player) right at the start of the evening.
- Evidence: `hostplays-02-lobby-host-joined.png` (4 players, hint still visible), `walk-390x844-03-lobby-6-full.png`.
- Proposed fix: `{game.players.length < 2 && <p …>}` instead of `!crowd`.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H8 [P2] Bonus finale: no way out once started, and 3 taps per player
- Where: BonusFinale phase (opened with "Start bonusfinale"), 390x844 with 8 players. Code: `App.tsx:714` (Stop spel is hidden while `primary.action === 'finish'`, which includes BonusFinale), `needsBonusScoring` `App.tsx:401`, `BonusFinale.tsx` AwardRow ~32-80.
- What is wrong: after "Start bonusfinale" the primary "Toon het eindpodium" is disabled until every player has been scored (select, "Controleer", "Definitief bevestigen" = 3 taps per player, 24 for 8 players, plus a native confirm), "Bonus overslaan" exists only before starting, and "Stop spel" is hidden in this phase. A host who starts it by mistake, or whose evening is winding down, cannot skip. No "Iedereen 0 punten" bulk action.
- Why it matters tomorrow: only if the quiz has a bonus finale. It would take several minutes of tapping at the end of the night, with the TV showing the bonus screen.
- Evidence: `bonus-02-bonus-panel.png`, `bonus-03-bonus-panel-full.png`, `bonus-05-bonus-one-done-full.png`, `extra-notes.log` ("bonus primary disabled before scoring: true"). The missing Stop spel is from the source (I did not open the menu in this phase).
- Proposed fix: show "Stop spel" (or a secondary "Bonus overslaan", confirm "Eindpodium tonen zonder bonuspunten?") in BonusFinale; add one action "Geef iedereen 0 en toon podium" for the quick case. Keep the per-player confirm for real awards.
- Effort: S (secondary) / M (bulk)      Regression risk: low      Safe before tomorrow evening: yes for the secondary

### H9 [P2] "Iedereen heeft gestemd." is a small grey hint; the primary does not change
- Where: QuestionActive when all votes are in (1280x720, 390). Code: `.cockpit-hint` (`room.css:53`, 14px grey, centered above the cockpit).
- What is wrong: the signal "you can close now" is easy to miss. The primary stays "Stemmen sluiten", same as when 2 of 6 voted. The host cannot distinguish "waiting" from "ready" without reading the count.
- Why it matters tomorrow: tables wait awkwardly for the host to notice that all have answered.
- Evidence: `walk-1280x720-09-q1-all-voted.png`, `walk-390x844-09-q1-all-voted.png`.
- Proposed fix: when `voteCount >= eligibleCount`, switch the primary label to "Iedereen klaar — sluit stemmen" and add a one-off highlight (`animation: pulse 1.2s 2`, respecting reduced motion). Optional later: a host setting "sluit automatisch als iedereen heeft gestemd".
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H10 [P2] No help or support entry inside the live host console; "Bibliotheek" in the menu leaves the room
- Where: host console menu. Code: SupportChat and Assistant exist only in `HostDashboard.tsx`/`SupportChat.tsx` (library and quiz editor); the menu item "Bibliotheek" navigates away from `?host=<code>`; resume is via "Open sessie" in Spelgeschiedenis (`HostDashboard.tsx` ~870). I did not click through the return path.
- What is wrong: when something breaks mid-quiz (TV stays blank, a player cannot join) there is no "Hulp" item next to the live controls, and no hint where support lives. "Bibliotheek" sits in the middle of the menu between QR and Spelers beheren and has no "je verlaat de quiz" warning.
- Why it matters tomorrow: a host with a problem has nobody to ask inside the app; an accidental Bibliotheek tap takes the host off the console (the quiz keeps running for others).
- Evidence: source reading only; `walk-390x844-05-menu-scrolled.png` for the item order.
- Proposed fix: add "Hulp nodig?" to the menu (link to the support chat / a short "tv blijft leeg? speler kan niet joinen?" help sheet) and open "Bibliotheek" in a new tab (`target="_blank"`), or confirm "Je verlaat de live quiz. Doorgaan?".
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes (new-tab/confirm)

### H11 [P2] Language row ("Taal NL EN ES") takes ~100px on every host screen
- Where: top of the host console in all phases; worst at 844x390. Code: language switcher rendered by `Shell` (`<Shell compact={inRoom && host}>`, `App.tsx` ~538), which `compact` does not remove.
- What is wrong: three large flag buttons stay at the top of the console throughout the quiz. They push the question down, and in landscape (844x390) the header, language row and start-guide card use ~300px of 390px: the lobby shows just a heading, and the content area is mostly cockpit.
- Why it matters tomorrow: small, but it is the first thing under the room code on every screen, and nothing a host changes mid-quiz.
- Evidence: `walk-844x390-02-lobby-6.png`, `walk-844x390-08-q1-3of6.png`, `walk-390x844-08-q1-3of6.png`.
- Proposed fix: once the game has started (phase != Lobby) hide the language row for the host (move it to the menu), and under `@media (max-height: 500px)` hide it plus the start-guide card.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H12 [P2] "Verwijderen" wraps mid-word in the answer review at desktop width
- Where: open-question answer review, 1440x900 (fine at 390). Code: `App.tsx` ~905-935 (`.review-list`, button at ~924-926), `styles.css:233`.
- What is wrong: in the narrow two-button column the label breaks as "Verwijdere / n".
- Why it matters tomorrow: looks broken in a core step of every open question; laptop hosts will see it.
- Evidence: `walk-1440x900-25-q4-review-full.png`.
- Proposed fix: `.review-list button { white-space: nowrap; }` and let the row wrap (or widen the action column).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H13 [P2] Kick button has the same weight as "Naam wijzigen" and the list is long
- Where: Menu → "Spelers beheren". Code: `App.tsx` ~703-707.
- What is wrong: each player row has two equal buttons ("Naam wijzigen", "Verwijder speler") side by side; with 8 players that is 16 identical buttons. Only a native `confirm` protects a kick.
- Why it matters tomorrow: a mis-tap kicks a friend mid-quiz and they have to rejoin (possibly under a new name / score lost, unverified).
- Evidence: `extra-04-menu-players-open.png`.
- Proposed fix: style "Verwijder speler" as a ghost/danger text button, put it right-aligned with a gap, and keep the confirm; consider a smaller "Naam wijzigen" link.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H14 [P2] Long names break mid-word in lobby seats, answer tiles and on the podium
- Where: lobby seat, answer tile (390), podium (1440). Code: `overflow-wrap: anywhere` on `.answer`/`h1`/`.leaderboard` (`styles.css:87,110,128`), `.seat-name`.
- What is wrong: "Wolfeschlegelsteinhausen" renders "…hausen / n" in the lobby and answer tile, and "Wolfeschl egelsteinh ausen" on the podium; `anywhere` breaks as early as possible instead of shrinking.
- Why it matters tomorrow: low odds, but a funny long name will show up on the TV podium at the moment of glory.
- Evidence: `walk-390x844-03-lobby-6-full.png`, `walk-1440x900-43-finale-full.png`, `walk-1440x900-45-end-state.png`.
- Proposed fix: `overflow-wrap: break-word; hyphens: auto;` plus a smaller `font-size` for names longer than ~14 characters on `.seat-name` and the podium name; or cap the display name at 16 chars with an ellipsis (full name in `title`).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H15 [P2] Tiny text for status labels: online/offline, "Klaar", tie notes, highlight captions
- Where: lobby seats, scoreboard, finale. Measured (`measure-walk-*.jsonl`): "offline"/"online"/"Klaar" 13px, "gedeeld 1e" 12px, finale highlight sub-captions 12.8px, bar labels "1 · 100% · meeste stemmen" 13.6px.
- What is wrong: the text a host must read at arm's length in a dim room is below 14px. "offline" is small grey text; there is no summary ("2 offline") above the list.
- Why it matters tomorrow: "who is offline" is exactly what the host needs in the lobby, but is nearly invisible. (Test players joined via API show "offline" by design; real phones show "online".)
- Evidence: `walk-390x844-03-lobby-6-full.png`, `measure-walk-390x844.jsonl`.
- Proposed fix: raise to >= 14px; show offline as an orange dot with text; add "2 offline" to the lobby counter "6 spelers in de lobby · 2 offline".
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H16 [P2] Host who also plays can close voting without having voted, and gets no reminder
- Where: QuestionActive, host joined as player ("Speel als quizmaster"), 390x844. Code: lobby "Je spelersnaam" form; cockpit unchanged.
- What is wrong: the host's own vote buttons are in the page body, far above the cockpit; "Stemmen sluiten" works even if the host did not vote, with no hint. The host is listed in the list like others (good), with "Jij" badge.
- Why it matters tomorrow: the host forgets their own answer while managing the room; their points are lost.
- Evidence: `hostplays-01-lobby-host-form.png`, `hostplays-03-q1-host-plays.png`, `hostplays-05-q1-host-voted.png`.
- Proposed fix: in the cockpit hint show "Jij hebt nog niet gestemd." while the host-player has no answer and voting is open.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H17 [P2] Join lock status is invisible after the lobby
- Where: menu toggle "Nieuwe deelnemers blokkeren"; state shown only in the lobby subtitle ("· Nieuwe deelnemers geblokkeerd", small muted text).
- What is wrong: in later phases nothing shows that joining is locked; a late friend gets the 409 and the host does not know why they cannot join. The toggle sits in a long menu (see H5).
- Why it matters tomorrow: "ik kom er niet in" from a latecomer after the host locked the room earlier.
- Evidence: `extra-05-menu-after-lock.png`, `extra-06-lobby-locked.png`, `extra-07-lobby-locked-full.png`, `extra-notes.log` (409 text).
- Proposed fix: show a small badge "Kamer op slot" next to the room code in the header while `game.joiningLocked`; tapping it opens the menu.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H18 [P2] Native `window.confirm` dialogs for the dangerous actions
- Where: kick, Stop spel, delete answer, close submissions, bonus overslaan.
- What is wrong: unthemed OS dialogs; button labels (OK/Annuleren) follow the device language, not the app language, and the confirm text is easy to dismiss with a reflex OK. Chrome can suppress repeated dialogs ("prevent this page from creating more dialogs"), after which the action runs or silently fails, depending on the browser.
- Why it matters tomorrow: low risk, but the dialogs are the only safety net for kick/stop.
- Evidence: `dialogs.log` (texts captured by the walk).
- Proposed fix (later): replace with an in-app confirm sheet with a red "Ja, stop spel" and a neutral "Terug".
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### H19 [P2] Finale page is very long; the cockpit primary covers the podium list
- Where: GameFinished, 390x844. Code: `Recap` `App.tsx` ~1233-1296.
- What is wrong: podium, stats grid, 9 highlight cards, "Anonieme avondkaart", the PilotFeedback card, FinaleReferral ("Nog een avond plannen?") and the music card stack in one scroll; on first view the fixed "Toon hoogtepunten" bar covers the 4th rank row. The 3-way tie podium shows a single "1" block with all names above (readable, but the animation shows an empty podium with confetti for a moment).
- Why it matters tomorrow: cosmetic at the end of the night, but the host's screen is often shared as the "scoreboard" at the end.
- Evidence: `walk-390x844-43-finale-full.png`, `walk-390x844-45-end-state.png`, `extra-17-after-stop-full.png`.
- Proposed fix: add `padding-bottom` equal to the cockpit height on the recap; move PilotFeedback/FinaleReferral below the fold behind one "Afsluiten" section.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### H20 [P2] Console shows 9 × "403 Forbidden" resource errors per host session
- Where: host page (every run, 4 viewports).
- What is wrong: I did not trace the source (not in the logs I captured). Likely a polling or asset request that the local stack denies; unverified whether it also happens in production.
- Why it matters tomorrow: if it is a real request the host needs (e.g. cast/pairing status or feedback), something silently fails.
- Evidence: Playwright console capture in the walk runs (not saved as a file).
- Proposed fix: open DevTools Network on the host page (`?host=<code>`) and filter on 403; fix or remove the call.
- Effort: S (investigate)      Regression risk: low      Safe before tomorrow evening: yes

### H21 [P2] Connection dot is colour-only on the host console
- Where: header room code pill. aria-label "Live"/"Opnieuw verbinden" but nothing visible.
- What is wrong: a 12px green/orange dot, hard to read for colour-blind hosts or in daylight; no text when it turns orange.
- Why it matters tomorrow: connection state is the one thing a host should check at a glance.
- Evidence: `extra-12-offline-7s.png` (green dot), `extra-15-back-online.png`.
- Proposed fix: show "Live" / "Verbinden…" next to the dot (see H4).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

---

## Quick wins (S effort, low risk, safe before tomorrow)

1. **H3** Show the wachtmuziek card only in Lobby/finale (`App.tsx:542` condition).
2. **H7** `game.players.length < 2 &&` instead of `!crowd` for the lobby hint.
3. **H1** Smaller, ghost-style secondary button + `confirm` for "Spel sluiten"/"Stemmen sluiten" in Paused/briefing.
4. **H12** `white-space: nowrap` on "Verwijderen" in the answer review.
5. **H9** Primary label "Iedereen klaar — sluit stemmen" when all voted.
6. **H5** Margin + divider above "Stop spel" and move "Bibliotheek" next to it.
7. **H8** Add a "Bonus overslaan"/Stop spel secondary in BonusFinale.
8. **H15 / H21** Raise status text to >= 14px; label the connection dot.
9. **H10** Open "Bibliotheek" in a new tab; add "Hulp nodig?" to the menu.
10. **H11** Hide the language row during the quiz and in landscape.

## Not covered / verified only from source

- TV pairing flows (tv-code, Cast, "Tv koppelen met QR", "geen tv"): the start guide only showed "Open de startgids"; I did not walk its steps, nor a real Chromecast. TV screens were checked at 1440/1280 only for q1/q3/finale.
- Media / music-fragment questions, AnswerReview corrections after reveal, manual scoring beyond the open-question vote, closing-voting undo (#33/#34 not re-reported).
- Real phones: online/offline flags use API-joined players, so I could not judge the real "online" indicator timing; minigames were not actually played by phones (the "0 van 0 spelers" result is an artifact).
- SupportChat and Assistant live only in the library (`HostDashboard`); reviewed from source, not interacted with during a run.
- English and Spanish copy, and Dutch copy outside the host console.
- The 403 console errors (H20) and the Bibliotheek return path (H10) were not traced.
- Harness left in my worktree only (untracked `tests/_review/`): `review.config.ts`, `h.ts`, `walk.spec.ts`, `extra.spec.ts`.
