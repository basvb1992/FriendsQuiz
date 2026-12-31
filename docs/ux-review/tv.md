# Review D — TV / big-screen / presentation view + Cast receiver

Reviewer: D. Worktree `C:\Users\basbreda\fq-wt\rv-tv`, own dev stack (port offset 4400). All screenshots are in `tv\` next to this file; every screenshot cited was actually opened and looked at. Measurements come from `tv\deep-report.json`, `states-report.json`, `phases-report.json`, `more-report.json`.
Method: Playwright against the real stack at 1280x720, 1920x1080, 3840x2160 (scale 1), 4:3 (1024x768) and ultrawide; lobby with 3/12/25/40 players; every question mode (poll, trivia, open, ranking, herd, image, audio, audio fragment, YouTube, YouTube fragment, video, minigame) in active/closed/reveal/leaderboard; podium incl. ties and 40 players; all 5 themes, 4 answer styles, 6 reveal styles, light stage, reduced motion; side panel; mid-question reload; offline / API failure; Cast receiver (`/cast-receiver/?test=1`).

**Verdict:** no P0. No answer leak, no broken podium, no host-only data on the TV. The TV is solid for the common case (4 short answers, ≤12 players, default `bars` reveal). The risk is in the edges the host will realistically touch tomorrow: **long answer texts, the Studio/Neon style presets (`podium`/`slots`/`race` reveal), media questions, and 12-25 players on the scoreboard.** Everything is sized in `vh` and top-aligned inside a non-scrollable `.tv-stage` (`room.css`: `.tv-main { max-height:100%; overflow:hidden }`), so anything that does not fit is silently cut off.

## What works well (keep)

- **Lobby QR is big** (~455 px at 1080p) with a ~130 px room code; readable from across a room. Seats stay legible up to 40 players; emoji (`Zoë 🎉🎉`) and RTL (`مریم الأحمد`) names render correctly (`lobby-25-1920.png`, `lobby-40-*`).
- **No spoilers.** The raw screen-token state contains no correct answer in active, paused and closed phases; after reveal it only carries what is shown. Answer styles (`bubbles`, `wanted`, `gameshow`, `arcade`) don't hint at the right answer.
- **Side panel (`showTvPanel`) shows only join info** (QR, code, host URL), in active and reveal. No host-only settings, no answers.
- **Podium is robust**: shared 2nd place, everyone tied (`podium-alltied-1920.png`) and 40 players all render sensibly, all animations are done within ~4 s. (An early "only rank 2 visible" screenshot was a capture-timing artifact, not a bug.)
- **TV reload mid-question recovers in <1 s** (token moves from URL hash to sessionStorage; side-panel state survives). After network return the TV resyncs within ~5 s.
- **Contrast is good everywhere measured**: worst text ratio 6.0 (light stage eyebrow), 6.9 on party/neon, 10+ classic/lounge, 17+ contrast theme. Dark stage by default (kind to a dark room); light stage is opt-in.
- Question screens have large answer text, A-D glyphs, a big timer + progress bar, a vote-progress dock with dots ("6 van 6 stemmen binnen") and scoring chips (`theme-*-active.png`).
- Reveal for the default `bars` style is clear: "Juist antwoord" callout, bars, crowns, "gedeeld 1e" ties (`six-answers-reveal-bars.png`).
- Cast receiver has burn-in protection (slow drift, ≤6 px shift every 10 min, hidden cursor); reduced-motion is honoured; existing specs already assert "no controls on the TV".

## Findings

### TV-01 [P1] Realistic-length answers break the `race`, `podium` (and partly `drumroll`/`slots`) reveal — the correct answer ends up below the fold
- Where: Reveal phase, `Results` in `App.tsx` + `moments.css` (`.chart-name`) / `presentation.css` (`.race-name`). Affects the **style presets** in `PresentationEditor.tsx` (Neon → `slots`, Party → `drumroll`, Studio/classic → `podium`) and `surprise`.
- What is wrong: With six answers of normal length ("Het Rijksmuseum in Amsterdam", "Museum Boijmans in Rotterdam"…) the `race` reveal wraps names into a ~200 px column ("Mauritshui/s in Den/Haag", "Rijksmuse/um in/Amsterda/m") and the panel grows to **1912 px in a 972 px stage**: the pink "Juist antwoord: …" callout, the distribution and the real winner row are off-screen, and nothing marks which option was correct. `podium` bars: labels break mid-word ("Museu/m", "Stedeli/jk", "Rotter/dam") and the callout is pushed to the bottom edge, distribution list is cut after 2 rows (1232 px). `drumroll` clips the last bars (1037/972), `slots` 1107/972. All four with the 4-answer short case (Cheeta/Leeuw/Paard/Hond) look fine — the failure only shows with real quiz content.
- Why it matters tomorrow: the reveal is the payoff moment of every question; if the room can't see the right answer the host has to read it out. If the host picks a style preset (the editor invites it) or `surprise`, this will happen on most questions with 5-6 answers or long answers.
- Evidence: `six-answers-reveal-race.png`, `six-answers-reveal-podium.png` (vs. fine `six-answers-reveal-bars.png`, `six-answers-reveal-drumroll.png`); `more-report.json` → `reveal-race` mainScroll 1912/972, `reveal-podium` 1232/972; short-answer baseline fine in `style-reveal-race-3500.png`, `style-reveal-podium-3500.png`.
- Proposed fix: (quick, safe) in `Results`, fall back to `bars` when there are >4 answers or any answer is >20 chars (keep the fancy styles for short answers); (proper) give `.chart-name`/`.race-name` a min-width and `overflow-wrap:normal`, and always render the "Juist antwoord" callout *first* so it can never be pushed out. Tomorrow's mitigation without code: keep reveal style = `bars` (default) and don't use the style presets or `surprise` on questions with long answers.
- Effort: S (fallback) / M (proper)      Regression risk: low      Safe before tomorrow evening: yes (fallback only)

### TV-02 [P1] Long or many answers are silently clipped off-screen on the question screen
- Where: Active / closed question, `.tv-stage .tv-main` (`room.css` ~L112-165; `.answer-classic .answer { min-height:8.4vh; font-size:5.5vh }`).
- What is wrong: nothing scrolls on a TV and the answer cards have fixed size. Overflow matrix (scrollHeight vs 972 px stage at 1080p): **6 answers × 50 chars clip for every question length** (short q 1099, medium 1153, long 1226); **6 × 28 chars with a long question clips** (1003); **4 × 50 chars + long question has zero slack** (966/972). Answers C-F simply aren't visible. Meanwhile with 4 short answers the bottom ~45% of the screen is empty (see TV-10).
- Why it matters tomorrow: players see all options on their phone, but the room (and the quizmaster reading aloud) doesn't; "waar is optie E?" derails the question. 5-6 option questions with name-length answers are common in a friends quiz.
- Evidence: `p08-trivia-long-active-1920.png` (3-line question + 6×50 chars: C-F out of view), `matrix-qlong-n6-al-reveal.png`, `matrix-qshort-n6-al-reveal.png`, `deep-report.json` overflow matrix (27 combos; only the above clip).
- Proposed fix: let the answer grid take the remaining stage height (`.answers { flex:1; grid-auto-rows:1fr }`) and scale answer font/padding down by answer count/length (clamp), instead of fixed `8.4vh`/`5.5vh`. This also uses the empty lower half for short questions. Tomorrow's mitigation: ≤4 answers of ≤40 chars on the TV-facing questions; keep questions ≤2 lines.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no (content mitigation instead)

### TV-03 [P1] In-flow status banners (paused, voting closed, error) push the answers further off-screen
- Where: `statusBlocks`/`errorAlert` in `App.tsx` (~L469-495) render *inside* `.tv-main` above the question.
- What is wrong: "De vraag is gepauzeerd.", "Stemmen gesloten" and error alerts take ~90-130 px of the same non-scrolling column. A question that just fits (e.g. 4×50 chars + long question, 966/972) loses an answer the moment the host pauses; with 6×50 chars + banner the stage was 1300-1372 px tall vs 972.
- Why it matters tomorrow: pausing for a late joiner or a toast is exactly when the host wants the room to still see the question; instead the options shift/vanish.
- Evidence: `p10-trivia-paused-1920.png`, `p11-trivia-closed-1920.png`, `apifail-2s.png` (error row pushes the whole screen down).
- Proposed fix: render these as a fixed overlay (top-right chip or bottom bar, `position:fixed`, outside `.tv-main`) so they never change the layout; keep the text, make it ≥28 px.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-04 [P1] Reveal clips the distribution and the scoreboard for long questions or long answers
- Where: Reveal phase, `Results` (`App.tsx` ~L1163), two-column grid in `.tv-main`.
- What is wrong: the reveal uses ~75% of the stage for the short case, but a 3-line question or answers ≥28 chars push the scoreboard column ("en nog N anderen" line) and the lower distribution bars out of view (scroll 1006/972 for the long case). Ellipsized names add to the problem (see TV-12).
- Why it matters tomorrow: reveal is when people look for their own name and points; a cut-off scoreboard looks like a bug.
- Evidence: `p12-trivia-long-reveal-1920.png`, `p12-trivia-long-reveal-1280.png`, `matrix-qlong-n6-al-reveal.png`.
- Proposed fix: same height-aware layout as TV-02: cap the distribution list height, let the scoreboard column flex, and shrink the question font when it exceeds 2 lines.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### TV-05 [P1] Media question reveals use 40% of the width and clip the scoreboard
- Where: Reveal for image / audio / video / fragment questions (`PromptMedia`, `Results`).
- What is wrong: the media stays on top at its ~720 px size, left-aligned, the right 60% of the width is empty, and everything below (ranks 4-6, "en nog 6 anderen", fragment note "Een muziekfragment…") is below the viewport: image reveal 1389 px, video reveal 1123 px, fragment reveals cut mid-sentence.
- Why it matters tomorrow: music/picture rounds are the highlight of a quiz evening; the reveal screen after them looks broken.
- Evidence: `p29-media-image-reveal-1920.png`, `p39-media-video-reveal-1920.png`, `p31-media-audio-fragment-reveal-1920.png`, `p35-media-youtube-fragment-reveal-1920.png`.
- Proposed fix: on reveal, put media in the left column (smaller, `max-height:35vh`) with results on the right, or hide the media player on reveal entirely.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no (host can pre-test and avoid media on the last question of a round)

### TV-06 [P1] Media start/prepare controls on the TV need a pointer — unreachable on Chromecast (and on a TV browser without a mouse)
- Where: `PromptMedia` (~L1108): native `<audio|video controls preload="none">`, "YouTube-speler laden" button; `MusicFragment.tsx` "Muziek op deze tv voorbereiden" button + "Bereid dit apparaat eerst voor. Er start niets vanzelf."
- What is wrong: nothing on the TV starts by itself (good for autoplay policy, bad for operation). Fragment questions start in `Paused` with "De vraag is gepauzeerd." and the room waits for someone to click a button on the TV. A Chromecast has no pointer/keyboard at all; an HDMI laptop needs someone to walk to it.
- Why it matters tomorrow: if the quiz goes through Chromecast, audio/video/YouTube questions can't be played from the TV, and the host is stuck on a paused question.
- Evidence: `p30-media-audio-fragment-active-1920.png`, `p32-media-audio-active-1920.png`, `p34-media-youtube-fragment-active-1920.png`, `p28-media-image-active-1920.png` (image works because it is passive).
- Proposed fix: let the host start/prepare playback from the phone (`playFragment` control already exists) and auto-prepare on the receiver at pairing; at minimum show on the TV "Host start het fragment" instead of a button. Tomorrow's mitigation: use a laptop on HDMI with a mouse for any audio/video/YouTube question and rehearse the prepare click at the start; avoid media if it's Cast.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no (rehearse + laptop instead)

### TV-07 [P1] When the TV loses its API connection the screen goes stale silently or shows a phone-worded error that shoves the layout
- Where: `useGame.ts` (error + 3 s recovery poll), `App.tsx` `errorAlert`; `.connection` Live badge is only rendered in the lobby.
- What is wrong: (a) SignalR stays up when the API call fails → I reproduced a failing `GET /api/rooms/CODE` while the host paused: the TV kept showing "QuestionActive", the timer kept counting (57 s) although the game was paused, and the only signal is a full-width banner "Geen verbinding. Probeer het opnieuw zodra je weer online bent." at the top. That is phone wording ("try again once you're online") on a screen nobody can tap, and it pushes the question down (TV-03). (b) During a total network drop the Playwright offline switch did not kill the open WebSocket, so the TV looked fine for 18 s while frozen; no Live/Offline badge exists outside the lobby. (c) After recovery it caught up within ~5 s.
- Why it matters tomorrow: venue Wi-Fi / hotspot hiccups are the most likely thing to go wrong; the room can't tell "the quiz is stuck" from "the quiz is thinking", and the host has no signal on the TV.
- Evidence: `apifail-2s.png`, `more-report.json` (`apifail`: alert text, phase `QuestionActive`; `apifail-recovered`: phase `Paused`), `offline-18s.png`, `offline-recovered.png`.
- Proposed fix: show a small fixed corner badge on all TV phases ("Verbinding herstellen…" with a dot, ≥28 px, same style as the lobby `Live`), replace the phone text on the TV with "Even geduld — de verbinding wordt hersteld", and stop the local timer countdown when the last sync is >5 s old. Real-outage behaviour (SignalR timeout ~30 s) is inferred from code, not reproduced.
- Effort: S-M      Regression risk: low      Safe before tomorrow evening: yes (badge + wording)

### TV-08 [P1] Leaderboard / reveal / final show only the top 6 — with 12-40 players most of the room never sees their own name
- Where: `Results` + `FinalStandings` (`App.tsx` ~L1163-1273), `.tv-leaders` slice.
- What is wrong: the scoreboard lists 6 rows then "en nog N anderen" (40 players → 33 hidden); the bottom 20-25% of the screen stays empty, and the leaderboard rows have no avatar. The minigame "Tussenstand" already does a two-column list, so the pattern exists. The final shows podium + 4 rows + "en nog N".
- Why it matters tomorrow: in a 10-25 person quiz the social payoff is "where am I?"; phones show your own rank but the big-screen moment is where the banter happens.
- Evidence: `lb12-leaderboard-1920.png`, `lb25-leaderboard-1920.png`, `lb40-leaderboard-1920.png`, `p13-trivia-leaderboard-12-1920.png`, `p51-finish-podium-1920.png`, `podium40-after-4000.png`.
- Proposed fix: on the pure leaderboard phase show up to 12 rows in two columns (6+6) at the same font (the area below row 6 is free), and a compact "also: names…" list for the rest; keep top-6 + "en nog N" on reveal where space is tight.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### TV-09 [P1] Ranking reveal: the list numbers are clipped at the left edge
- Where: `Results` for `ranking` mode (`ol.list-decimal pl-6 reveal-cascade`, `App.tsx` ~L1196).
- What is wrong: the ordered-list markers sit outside the content box and are cut by `overflow:hidden`; they render as ". Groningen", ":. Zwolle" instead of "1. Groningen". The whole point of this reveal is the order.
- Why it matters tomorrow: ranking questions are one of the more advanced modes the host might showcase; the correct order is illegible/ambiguous on the big screen.
- Evidence: `p17-ranking-reveal-1920.png`, `zoom-ranking-order-clipped.png`.
- Proposed fix: `list-style-position: inside` (or explicit padding-left ≥ 2ch) on that list, or render numbers as spans.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-10 [P2] Most screens are top-aligned and leave 40-60% of the TV empty; fonts could be much larger
- Where: Round intro, active question (≤4 answers), open collecting/review, media active.
- What is wrong: with 4 short answers the cards (8.4vh high) end at ~55% of the screen height; the bottom ~45% is blank dark purple. Meanwhile the same layout overflows for long content (TV-02). Round intro (`p02`/`p27`), open mode (`p22`/`p24`) and media actives (`p28`/`p30`/`p32`) are similar.
- Why it matters tomorrow: this is the readability-at-4-m lever: bigger answer text would help the back of the room and would remove the "dead" lower half.
- Evidence: `cast-live-question.png`, `p03-poll-active-0votes-1920.png`, `style-answer-bubbles.png`, `style-answer-wanted.png`.
- Proposed fix: make the answer grid fill the remaining height (TV-02 fix) and vertically centre the round intro.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### TV-11 [P2] Several secondary texts are under the 28 px (at 1080p) essentials threshold
- Where: Measured at 1920x1080 (28 px scaled by vh).
- What is wrong: "gedeeld 1e" tie note 23.8 px; lobby F/S/L hints 25.9 px; lobby "Geluidseffecten/Schermovergangen" buttons 19.4 px; lobby-music widget 12.8-13.6 px; "Voorbeeld — niet het echte spel" 25.9 px; 40-player lobby seats 23.8 px; recap explanation 27 px and recap numbers 25.7 px; podium chart bar counts 22.4 px.
- Why it matters tomorrow: these are secondary, but "gedeeld 1e" (ties are common with a few players) and the recap numbers are information, not decoration.
- Evidence: `states-report.json`/`deep-report.json` (`small` lists), `theme-lounge-lobby.png` (music widget), `style-reveal-race-3500.png` (tie notes).
- Proposed fix: raise tie-note and recap numbers to ≥2.6vh; hide the lobby buttons/widget on the TV (see TV-18).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-12 [P2] Long names are ellipsized on the reveal scoreboard (prefix collisions get ambiguous)
- Where: `.who-text` in the reveal list.
- What is wrong: "Alexandra van Hoogenhuiz" is cut as "Alexandra van Hoogenh…" while it fits on the podium. Two people sharing a long prefix ("Alexandra van …") look identical.
- Evidence: `lb25-reveal-1920.png`, `deep-report.json` name tests; emoji and RTL names are fine.
- Proposed fix: allow the name to wrap to 2 lines (`white-space:normal; line-clamp:2`) or shrink the point column.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-13 [P2] Leaderboard rows carry no avatar/photo although the podium and lobby do
- Where: Reveal scoreboard and leaderboard rows.
- What is wrong: lobby seats and the podium show each player's avatar; the leaderboard (where identity matters most) shows only rank + name. Photos/avatars set by players aren't recognisable at a glance.
- Evidence: `lb12-leaderboard-1920.png` vs `podium12-after-4000.png`, `theme-lounge-lobby.png`.
- Proposed fix: add the avatar (4.5vh) before the name in `Results`/leaderboard rows.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-14 [P2] 4:3 and 16:10 fallbacks shrink everything
- Where: `room.css` zoom fallbacks (≤8/5 → .92, ≤3/2 → .84, ≤4/3 → .74, ≤5/4 → .68).
- What is wrong: on a 4:3 projector body text falls to ~16 px at 1080-equivalent and the lobby QR to ~190 px; 16:10 (.92) is fine. Ultrawide works but the content hugs the left side, leaving a large empty right half.
- Why it matters tomorrow: only if the quiz is shown on an old projector/office monitor; a laptop on HDMI at 16:9 is unaffected.
- Evidence: `lobby-3-1024x768.png` (4:3), `lobby-3-2560x1080.png` (ultrawide), `lobby-3-1366x768.png`.
- Proposed fix: for ≤4/3 keep the `vh` unit but cap by `vw` instead of zooming the whole stage; centre-max-width the stage on ultrawide.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### TV-15 [P2] Decorative `mate-NN` avatars on every answer option look like people
- Where: `.answer` cards in classic/bubbles/wanted.
- What is wrong: each option carries a random winking face, which a table will read as "who chose this?" (anonymous votes) — and they change per render (different faces in `cast-live-question.png` vs `p03`).
- Evidence: `style-answer-bubbles.png`, `style-answer-wanted.png`, `cast-live-question.png`.
- Proposed fix: replace by a neutral glyph or remove; the A-D letter already identifies the option.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-16 [P2] Fragment questions show technical lines and a "paused" banner instead of a "listen!" screen
- Where: `MusicFragment.tsx` (audio-fragment, YouTube-fragment).
- What is wrong: the TV shows "Muziekfragment · 15 s", "2–17 s", YouTube legal text/links and the "De vraag is gepauzeerd." banner, i.e. host/technical wording, while the room should only see "Luister goed…".
- Evidence: `p30-media-audio-fragment-active-1920.png`, `p34-media-youtube-fragment-active-1920.png`.
- Proposed fix: hide time-range lines and legal text from the screen view (keep on host view); replace the paused banner with a "Wacht tot de quizmaster het fragment start" line.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-17 [P2] Side-panel QR is small compared with the lobby QR
- Where: `tv-corner` / `showTvPanel`.
- What is wrong: the panel QR is ~195 px (lobby 455 px) with the code at ~5 vh; for latecomers across the room it is borderline for scanning at 4 m. The URL shows `location.host`; fine in production (roundmates.net), `127.0.0.1:port` only in dev.
- Why it matters tomorrow: late joiners are common; the panel is the only way to let them in during the game.
- Evidence: `sp-active-panel.png`, `sp-active-panel-votes.png`, `sp-reveal-panel.png`.
- Proposed fix: raise QR to ≥260 px and keep the code ≥7 vh; narrow the question column slightly.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-18 [P2] Cast lobby shows keyboard/pointer hints, effect buttons and a tiny music widget that cannot be used on Chromecast
- Where: lobby corner in `App.tsx` (~L511-530), shown inside the receiver via `LiveScreen`.
- What is wrong: "F volledig scherm / S Geluid uit / L licht", "Geluidseffecten: uit", "Schermovergangen: uit" and a lobby-music widget (13 px, native blue range slider) take up the right column under the QR on the screen the whole room stares at while waiting.
- Evidence: `cast-live-lobby.png`, `theme-lounge-lobby.png`.
- Proposed fix: hide the hint block, buttons and widget when running in the receiver (`cast-receiver`) or when no pointer (`@media (hover:none)` / `?cast=1`).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-19 [P2] Cast waiting screen has no pairing guidance
- Where: `cast-receiver.css` / waiting state.
- What is wrong: only "ROUNDMATES" (with "MATES" in a dim grey) and "Wacht op de quizmaster…" floating on a slow drift. No "Koppel via Cast in de host-app" hint, no code. `Koppelen mislukt — De quizmaster kan het opnieuw proberen via Cast naar tv.` is good and clear, but its block is visibly off-centre because of the drift animation.
- Evidence: `cast-waiting.png`, `cast-failed.png`.
- Proposed fix: add one muted line ("Open Roundmates op je telefoon → Kies Cast naar tv"), keep the drift at ≤5% of width.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-20 [P2] `contrast` theme: content hugs the white frame; the bottom scoreboard row is cut by it
- Where: `theme-contrast` `.tv-stage` frame (`presentation.css`).
- What is wrong: the 1.5 px white frame has no inner padding — the "Ronde · 1/1" eyebrow touches the left border and the frame's bottom edge passes through the last scoreboard row.
- Evidence: `theme-contrast-reveal.png`, `theme-contrast-active.png`.
- Proposed fix: add `padding: 2vh 2vw` inside the frame or inset the frame by the stage padding.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### TV-21 [P2] Reveal animations hold back the result for ~3 s with no host skip
- Where: `drumroll` (countdown "3…2…1"), `slots` ("Aan het draaien…"), `race`, reveal-cascade rows (450 ms per row).
- What is wrong: at 900 ms the drumroll shows a lone "2" in an otherwise empty screen and slots shows a spinning reel; the scoreboard/answer only appears at the end (done by the 3.5 s capture). Reduced-motion is respected, but a host in a hurry can't skip it, and a 12+ row cascade adds seconds.
- Evidence: `style-reveal-drumroll-900.png`, `style-reveal-slots-900.png` vs `style-reveal-drumroll-3500.png`, `reduced-reveal.png`.
- Proposed fix: let any host "reveal"/"leaderboard" press fast-forward the animation; shorten the cascade to 200 ms/row beyond 6 rows.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### TV-22 [P2] Lobby QR is a static bright white block in a dark room (burn-in / glare)
- Where: Lobby (`lobby-*`) and side panel.
- What is wrong: the QR sits on a white tile (needed for scanning) for the whole lobby time, which can be long, and doesn't drift or dim on the normal TV view (only the Cast receiver has drift/shift).
- Evidence: `lobby-12-1920.png`, `theme-lounge-lobby.png`.
- Proposed fix: apply the same ≤6 px periodic shift to the lobby corner as the receiver; optionally a light-grey (not white) tile at ~85% brightness. Not a problem for an evening of a few hours on an LCD/QLED; matters for OLED.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

## Not covered / caveats

- Photo avatars (uploaded photos) on lobby/podium: only the 12 `mate-NN` avatars and legacy glyphs were tested.
- A *real* network outage (SignalR serverTimeout ~30 s) was not reproduced; Playwright's offline mode didn't close the existing WebSocket. API-failure behaviour (TV-07) was reproduced via route abort; the rest is from `useGame.ts`.
- Light stage was reviewed on the reveal only; reduced-motion only on reveal and the podium.
- 3840x2160 was run for lobby, key phases and the podium; behaviour is identical to 1080p because everything scales with `vh` (verified in `matrix`/`phases` reports); not every screenshot was opened.
- Minigame variants: explainer, active and reveal seen once ("0 van 0 spelers" in the test run was a test artifact); not every mini-game type.
- Real Chromecast hardware, real TV overscan and real 4 m viewing were not possible; the cast receiver was exercised through its `?test=1` page and the test pairing hook.
- Several `style-*`, `theme-party-*`, `theme-lounge-active/reveal` and `podium-*-1280` shots were skimmed via measurements rather than opened.

## Quick wins (safe and small, pick any before tomorrow)

1. **TV-09** list-style-position on the ranking reveal list (1 line of CSS).
2. **TV-01** fallback to the `bars` reveal when there are >4 answers or any answer >20 chars; and keep presets off for long-answer quizzes.
3. **TV-03 / TV-07** move pause/closed/error banners to a fixed overlay, and replace the phone sentence with a TV-specific "verbinding wordt hersteld" badge.
4. **TV-18** hide F/S/L hints, effect buttons and the lobby-music widget on the Cast receiver.
5. **TV-17** enlarge the side-panel QR (≥260 px).
6. **TV-20** padding inside the contrast-theme frame.
7. **TV-12 / TV-13 / TV-15** allow name wrap on reveal, add avatars to scoreboard rows, drop the random winking faces on answer cards.
8. **Content mitigation tonight:** ≤4 answers of ≤40 chars, questions ≤2 lines, reveal = `bars`, a laptop with a mouse on HDMI for audio/video/YouTube questions, and rehearse the full flow once on the real TV.
