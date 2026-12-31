# F. Event-night readiness and robustness: findings

Reviewer F, 2026-12-31. Everything below was measured against the **local** stack (Kestrel Development + Azurite, worktree `rv-ready`, ports 14702/19675/19773); production was only touched with GET requests. Artifacts (JSON results, logs, screenshots) are in `ready\` next to this file; the throwaway harness is in `tests\_review\ready-*.mjs` (untracked).

**Verdict: no P0 found. A 25-30 player quiz runs correctly: 0 lost, 0 duplicate and 0 wrong answers in every scenario, the state survives an API crash, and all clients recover without a reload.** The per-IP rate limits cannot block 30 phones behind one Wi-Fi/NAT IP under realistic play (analysis in F-09). What can hurt tomorrow is: votes that arrive in the last fraction of a second of a *timed* question being rejected because the server stamps the time after it waited in the per-room storage queue (F-01), a join error that is invisible on small phones (F-02), no HTTP compression for the 1.3 MB first load (F-03), and a locked-out name after a lost token (F-04).

**Scenarios run (N = 30 players unless noted; 6 real Chromium phones + host + TV + simulated SignalR clients for the rest):**

| # | Scenario | Result |
|---|---|---|
| S1 | Full quiz, 7 question types, all 30 answer at once, double submit, answer after close, double reveal | 0 problems. 30 joins in ~80-100 ms. Vote POST p50 40-140 ms; host and TV show 30/30 after 80-230 ms; a phase change reaches all 32 screens in 8-60 ms. Double submit, vote after close, double reveal: all 409 |
| S1-1core | Same, API pinned to one core | Same numbers; API CPU +2.05 s for the whole game, working set 160-175 MB (110 MB idle) |
| S1-slow30 | Storage behind a +15 ms/direction proxy (~30 ms RTT) | 0 lost. 30 joins take 3.6 s. 30 simultaneous votes: POST p50 1.3-1.8 s, max 3.2-3.4 s; host shows 30/30 after 3.1-3.3 s. 30 minigame taps: 9 s |
| S1-slow200 | ~200 ms RTT storage | 0 lost, 0 errors. 30 joins 13.6 s. 30 simultaneous votes: POST p50 ~7 s, max 13.1 s; host 30/30 after 13.3 s. Minigame burst 29 s |
| S1-photo | 30 players with real 128x128 JPEG photos (2.8 KB each) | Room read grows from 4.3 KB to 89 KB; 20-50 MB of reads per question (F-06). 0 lost |
| D | 30 votes sent N ms before a 10 s deadline | **Votes rejected as "too late"** (F-01) |
| L | Per-IP limiters switched on | No P0 (F-09) |
| B1 | API killed mid-question and restarted (also a 45 s outage) | State intact (vote count preserved); outage 2.4 s; clients recover alone, TV updates 0.3-0.7 s after the next vote |
| B2 | Host reload, second host tab, simultaneous close/reveal from two tabs, host offline 60 s | All consistent; recovery <= 1 s |
| B3 | Double/triple tap, player reload before/after vote, 5 phones offline at once, slow 3G, back button, late join, duplicate name, emoji/long name, join after finish, lost token | See findings; all vote-state cases correct |
| B4 | Join error visibility on 4 phone sizes | F-02 |

## What works well (keep)
- 30 simultaneous players: 0 lost, 0 duplicate and 0 wrong votes across all 7 question types (majority, trivia, open, herd, ranking, minigame, double points), also at ~200 ms storage latency and with the API pinned to one core.
- Double submit, vote after close and double reveal are all refused with a clear 409; the UI disables the answer buttons after the first tap (double and triple tap sends exactly one POST).
- Room state lives in Azure Table storage, not in memory. An API kill + restart mid-question lost nothing (vote count and phase preserved), and host, TV and phones recovered **without a manual reload**, also after a 45 s outage.
- Host faults are harmless: reload (controls back in 0.3 s), a second host tab, simultaneous Close/Reveal from two tabs (one wins, the other gets a silent 409), laptop offline for 60 s (recovered in 1.0 s).
- Player faults are harmless: reload before/after voting keeps "Je koos A ✓", five phones reconnecting at once catch up in 0.3-2.8 s, slow-3G (400 ms, 50 KB/s) still confirms a tap in ~0.7 s.
- Clear, friendly Dutch messages for late join ("Je kunt vanaf de volgende vraag stemmen.") and duplicate names (case-insensitive).
- Screen wake lock keeps phones awake; the connection dot next to the room code shows state.
- Operations basics are in place: `deploy.yml` is manual-only (`workflow_dispatch`) behind a green Verify gate with a smoke test; 6 Azure Monitor alerts; an independent 15-minute `uptime.yml` probe; rate limits can be changed live in the admin without a deploy; admin pause switches; nightly backup at 03:15; `docs/pilot/PILOT-CHECKLIST.md`.
- Hub notifications are payload-less (`GameChanged`), so SignalR message-size limits are irrelevant; avatar uploads are capped (<= 3072 base64 chars, <= 128x128), so photo upload limits cannot be hit by 30 players.

## Findings

### F-01 [P1] Taps in the last moments of a timed question are rejected as "too late" (server clocks the vote after the storage queue)
- Where: every question with a timer (majority, trivia, ranking, herd, open suggestion, team, ready, minigame); server `Program.cs` vote endpoint ~233-246 and `Game.cs` `Vote` ~358-362; players see the 409 text "Stemmen is niet meer mogelijk."
- What is wrong: `DateTimeOffset.UtcNow` is evaluated **inside** the `store.Change` lambda, i.e. after the request has waited for the per-room lock and after the storage Load. `Game.Vote` then does `CurrentPhase(now) != QuestionActive -> 409`, with no grace. So the time that counts is not when the phone's tap arrived but when its turn in the per-room queue came. Reproduce: `node tests\_review\ready-deadline.mjs` (30 players tap N ms before a 10 s deadline).
  Measured (30 simultaneous taps):

  | Storage RTT | Tap N ms before deadline | Accepted | Rejected |
  |---|---|---|---|
  | 0 ms (direct Azurite) | 300 | 30 | 0 |
  | 0 ms | 100 | 24 | 6 (handled 1-6 ms after the deadline) |
  | 10 ms | 300 | 4 | 26 |
  | 10 ms | 100 | 1 | 29 |
  | 200 ms | 300 | 1 | 29 |

  At 10 ms RTT the 30 votes were processed over p50 675 ms / max 1183 ms. The same pattern applies to `/suggestion`, `/team`, `/ready` and the minigame endpoint. The speed bonus (Game.cs ~390) also uses the late `now`, so the last player in the queue gets a lower speed bonus than the first for a tap made at the same moment.
- Why it matters tomorrow: a 30-player burst is the worst case; realistic last-second concurrency is perhaps 5-10 taps (queue 0.2-0.5 s at real Azure latency), but that is still enough that a player who tapped before "0" sees "Stemmen is niet meer mogelijk." and loses points, on exactly the exciting moment. Untimed questions and manual "Stemmen sluiten" are not affected.
- Evidence: numbers above (script `tests\_review\ready-deadline.mjs`); `ready\s1-slow30.json` and `ready\s1-slow200.json` for the queue timings.
- Proposed fix: (a) no-code mitigation for tomorrow, preferred: use timers of >= 30 s or no timer and close manually with "Stemmen sluiten"; do not rely on the last 2 s. (b) code fix: in each affected endpoint add `var arrived = DateTimeOffset.UtcNow;` **before** `store.Change` and pass `arrived` to `game.Vote/Suggest/...`; in `Game.Vote` accept votes while `arrived <= DeadlineUtc + TimeSpan.FromMilliseconds(1000)` (grace also covers phone-clock and network jitter). Keep the host-closed check as is. Add a unit test (vote with `now` = deadline - 1 ms processed later is accepted; vote at deadline + 2 s is refused).
- Effort: S      Regression risk: med      Safe before tomorrow evening: no (game-rule + server change; use mitigation (a) unless it is deployed and dry-run before the 12:00 freeze)

### F-02 [P1] Join error ("naam bezet", "kamer vol", "net te laat") is invisible on small phones
- Where: Join screen (`/?join=CODE`), after pressing "Meedoen" with an error; Dutch; iPhone SE 320x568 and iPhone 13 390x844 (Pixel 7 only visible because the page happened to be scrolled). `client\src\App.tsx` ~203-252: `{error && <p className="error" role="alert">}` is the **last** element of the long form (below the privacy notes); `.join-actions` (room.css:96) is `position: sticky; bottom: 0` and holds the Meedoen button. No `scrollIntoView` or focus move.
- What is wrong: after a rejected join the page does not scroll to the message; the alert sits below the fold or behind the sticky button bar. The DOM reports it as visible, so it is only noticeable on a real screen. The player taps Meedoen again and again and nothing seems to happen.
- Why it matters tomorrow: every error on the join screen is invisible for part of the phones; with 30 people, 2 or 3 will hit "naam bezet" (first names are common) and will blame the app. Hosts get "it does nothing" calls in the first 3 minutes.
- Evidence: `ready\b4-duplicate-name-iphoneSE-full.png`, `ready\b4-duplicate-name.png` (iPhone 13), `ready\b4-duplicate-name-pixel7.png`, `ready\b4-duplicate-name-galaxyS8.png`, `ready\b4-after-finish.png`, `ready\b3-p9-duplicate-name.png`.
- Proposed fix: move the `<p className="error" role="alert">` into `.join-actions`, directly above the button (so it is part of the sticky bar and always visible), e.g. `.join-actions .error { margin: 0 0 .5rem; }`. Optional extra: `ref.current?.scrollIntoView({ block: 'nearest' })` when `error` changes.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### F-03 [P1] No HTTP compression and no cache headers on the app bundle (1.33 MB per cold phone, x30 at once)
- Where: production `GET /?join=ABCDEF` entry and `/assets/*`, all languages; `server\Program.cs` static files setup; infra has no CDN.
- What is wrong: assets are served uncompressed with only an ETag (no `Content-Encoding`, no `Cache-Control`). Entry payload 1328 KB raw vs **403 KB gzip / 370 KB brotli** (measured on prod with GET only: `App-*.js` 754 KB -> 240 KB gzip, `api-*.js` 246 KB, `App-*.css` 94 KB, `moments-*.css` 65 KB). Hashed Vite assets are revalidated on every visit instead of being cached forever.
- Why it matters tomorrow: 30 phones open the link within about 2 minutes on one venue Wi-Fi or on mixed 4G. That is ~40 MB instead of ~12 MB through the B1 instance's outbound pipe and the bar's uplink; on a weak connection the join screen takes many seconds longer and people give up or reload. Local tests cannot show this.
- Evidence: ready-compress.mjs output (prod GET only, sizes above); `index.html` references the hashed files.
- Proposed fix: in `Program.cs`: `builder.Services.AddResponseCompression(o => o.EnableForHttps = true);` and `app.UseResponseCompression();` before `UseStaticFiles` (default providers: brotli + gzip, default MIME list covers js/css/html/svg/json); for `/assets/*` set `Cache-Control: public, max-age=31536000, immutable` in `StaticFileOptions.OnPrepareResponse`; leave `index.html` at `no-cache`. Verify with `curl -I -H "Accept-Encoding: br" <host>/assets/<file>.js` and the existing smoke test.
- Effort: S-M      Regression risk: med      Safe before tomorrow evening: no unless it is deployed and smoke-tested before the 12:00 freeze (see runbook); otherwise do it after the event. Mitigation tomorrow: tell guests to open the link on 4G or the venue Wi-Fi *before* the start and keep the page open (the phones then have it cached).

### F-04 [P1] A player who loses the browser session is locked out of their own name, with no hint what to do
- Where: Join screen, any language; `Game.cs:352-355` (`RequireUniqueName`, message "Die naam is al bezet. Kies een bijnaam."), token stored in `localStorage` key `friendsquiz:player:<code>`.
- What is wrong: the player identity is a token in the browser's localStorage. If someone scans the QR in one browser (WhatsApp/Instagram in-app browser, Safari) and later continues in another, clears site data, or uses a private tab, they come back as a stranger: joining with the same name gives "naam bezet". Combined with F-02 they do not even see that message. Reproduce: join as "Anna", open the room in a clean browser context, join as "Anna" (`b3-p12-lost-token.png`).
- Why it matters tomorrow: with 30 phones, 1-3 players will switch browser or reload in an in-app browser at some point; mid-quiz they lose their points and place or cannot get back in.
- Evidence: `ready\b3-p12-lost-token.png`, `ready\b3-p9-duplicate-name.png`, `ready\b3-result.json`.
- Proposed fix: (a) copy now (server `Game.cs:355`; if the client maps this string for EN/PT, change it there too): "Die naam is al bezet. Ben jij dit al? Open de link in dezelfde browser als eerst, of kies een bijnaam (bijvoorbeeld Anna2)." (b) runbook: the host taps "Verwijder speler" on the ghost (App.tsx:707, works in lobby, between questions and during a question; the name is freed because removed players are excluded from `ActivePlayers`), then the player re-joins; the ghost's points are lost, which should be told to the player. (c) later: a host-approved "Neem plek over" claim.
- Effort: S (copy) / M (claim)      Regression risk: low      Safe before tomorrow evening: yes (copy only)

### F-05 [P2] Every answer is a serialized read-modify-write on one storage entity: 30 answers take 1.2 s at 10 ms RTT but 13 s at 200 ms, with no "slow" feedback or timeout
- Where: `server\GameStore.cs` `Change` 51-80: per-room lock (64 SemaphoreSlim stripes) -> Load + deserialize -> mutate -> serialize (gzip + base64 chunks) -> `UpdateEntityAsync` (ETag Replace) -> `CountNorthStar`; ~2-3 storage round trips per write; on 412 retries 5x (20-100 ms), then 503 "De kamer is druk". Every `GET /api/rooms/{code}` also reloads the entity.
- What is wrong: write latency is linear in the number of simultaneous writers x storage RTT. Measured (30 simultaneous votes): 0 ms: p50 40-65 ms, host sees 30/30 after ~80-130 ms; 10 ms RTT: p50 675 ms, max 1.2 s; 30 ms RTT: p50 1.6 s, max 3.2 s, 30 joins 3.5 s, minigame burst 9 s; 200 ms RTT: p50 7 s, max 13.1 s, joins 13.6 s, minigame 29 s. **No vote was lost and no 503 occurred**, but the phone just waits: no timeout, no "bezig..." feedback beyond the disabled button. Also each write rewrites the whole room blob (with 30 photo avatars ~90 KB per vote). Azure Table throttling limits (2,000 entity ops/s per partition) are far away: 30 votes + 33 reads per question is ~100 ops/s peak.
- Why it matters tomorrow: normally RTT to storage in the same region should be 5-15 ms (not measured; assumption), so a burst costs about 1 s at the end of a question. If West Europe storage has a bad evening, voting gets slow rather than broken. Together with F-01 slowness becomes lost votes on timed questions.
- Evidence: `ready\s1-results.json`, `ready\s1-slow30.json`, `ready\s1-slow200.json`, `ready\s1-1core.json`.
- Proposed fix: after tomorrow: keep per-room state in memory behind the same lock and write-behind to storage (single instance anyway), or at least do the `Load` only on a cache miss; client: after 3 s of a pending POST show "Even geduld, je antwoord wordt verwerkt..." Tomorrow: nothing to deploy; use the runbook (watch "slow response" alert, prefer manual close).
- Effort: M-L      Regression risk: high      Safe before tomorrow evening: no

### F-06 [P2] Photo avatars are embedded in every room read (4 KB -> 89 KB per GET, 20x)
- Where: any room with photo avatars (`Quiz.cs` Avatar validation 79-125, <= 3072 base64 chars, <= 128x128), all clients (player, host, TV).
- What is wrong: avatars travel as data URLs inside the room JSON that every client re-downloads on every `GameChanged`. With 30 players each with a maximum-size photo: GET 4.3 KB -> 89 KB (player) / 8.4 KB -> 92 KB (host) / 89 KB (TV). 200 parallel GETs: p50 336 ms (vs ~20 ms). Per question 20-50 MB of traffic (vs 1.3-2.8 MB), ~1 MB per question per phone on mobile data. API working set 204 -> 223 MB. 0 errors in the run.
- Why it matters tomorrow: if everybody takes a selfie, phones on 4G download tens of MB over the evening, and the B1 uplink and the per-write blob (F-05) grow. Nothing breaks, it is just slower and heavier.
- Evidence: `ready\s1-photo.json`.
- Proposed fix: after the event serve avatars from a cacheable URL (`/api/rooms/{code}/avatars/{playerId}?v=hash`) and send only the URL in the room JSON. Tomorrow: ask guests to pick a mate-face ("kies een mate-gezicht, geen selfie") in the runbook announcement.
- Effort: M      Regression risk: med      Safe before tomorrow evening: no

### F-07 [P2] Every change makes every client re-download the full state (O(N^2)); B1 CPU headroom is unproven
- Where: `Program.cs` `Notify` ~411 (payload-less `GameChanged`) + `useGame.ts` (re-GET per notification, coalesced per client).
- What is wrong: with 32 screens every vote notifies all 32, so one question causes up to 32 x 33 = 1056 notifications (2080 for open questions) and 245-1056 full-room GETs (1.3-5 MB). Hub connects also broadcast presence. Local numbers are fine (API ~15 s CPU for the whole 30-player quiz, pinned to one core with no change), but my laptop core is about 2-3x a B1 core and the real storage latency adds to every GET.
- Why it matters tomorrow: probably fine for 30 players; the risk is a CPU spike at the end of every question on B1, shown as slow responses (alert "slow > 5 s" would fire).
- Evidence: `ready\s1-results.json`, `ready\s1-1core.json`, `ready\api-proc.csv`.
- Proposed fix: after the event debounce `GameChanged` per room to ~250 ms (trailing) so 30 votes produce 1-3 notifications. Tomorrow: if CPU > 70% in the 18:00 dry run with several phones, scale to B2 at midday (not during the evening: it may restart the app).
- Effort: S-M      Regression risk: med      Safe before tomorrow evening: no

### F-08 [P2] During an API restart or deploy every screen shows the technical banner "Het verzoek is mislukt (500)."
- Where: host, player and TV while the API is down/restarting; `client\src\api.ts:287/311/313` (network failure -> "Geen verbinding..."; 429 -> "Te veel verzoeken..."; every other status -> "Het verzoek is mislukt (N).").
- What is wrong: the last state stays visible, which is good, but the banner reads as a crash and gives no hint that it will fix itself. The connection dot next to the room code is small and unlabeled. Recovery is automatic (SignalR reconnect 0/1/2/4 s then a 3 s recovery poll).
- Why it matters tomorrow: if a restart happens mid-quiz, 30 people see an error and start reloading or leaving; reloads are harmless but add load right as the API starts.
- Evidence: `ready\b1-2-*` (host/phone/TV screenshots at 10/25/40 s of outage), `ready\b1-result.json` (recovered without reload, TV 0.3-0.7 s after the next vote).
- Proposed fix: in `api.ts` map 5xx (502/503/504/500) and network errors to one message "Verbinding wordt hersteld... je hoeft niets te doen." (EN: "Reconnecting... no need to do anything."); add a visible text label to the connection dot when it is not green.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### F-09 [P2] Per-IP limits are not a P0 for one NAT, but the margin is only 2-4x for a fast quiz
- Where: `server\Program.cs` 85-120 and `Limit()` ~412: fixed 1-minute window keyed on `RemoteIpAddress`. Per IP per minute: join 90, vote 240, create 12, screenpair 12, hostmanage 12, readiness 12 (only `/health/ready`).
- What is wrong / analysis: 30 phones behind one home or bar Wi-Fi share one IP. Realistic load: 30 joins at the start (< 90); vote group is `/vote`, `/team`, `/ready`, `/suggestion` and bonus-award, i.e. 1 request per player per question (2 for open questions): a quiz at 1-2 questions per minute is 30-120 requests/min against 240. The limit is reached at >= 8 questions per minute (>= 4 for open ones). `GET /api/rooms/{code}`, `POST /control` and the hub are not rate limited; reactions (6 per 10 s) and minigame (120/min) are keyed on the member token, not on the IP. The admin can change limits live (`rate.vote`/`rate.join`, max 10,000, no deploy). Unverified in prod: whether the app sees the real client IP (`ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` is set in infra, but `docs\legal\verwerkingsregister.md:188` says there is no ForwardedHeaders configuration); even in the worst case, where all traffic shares the proxy IP, tomorrow's load is the same as the single-NAT case.
- Why it matters tomorrow: no blocker. Edge risk: rapid-fire rounds or a restart storm with 30 phones retrying.
- Evidence: `ready\s1-limits-on.json` (30 players with limiters on: 0 x 429); code reading above.
- Proposed fix: before the event set `rate.vote` and `rate.join` to 1000 in the admin (Systeem tab); check for stale overrides and the pause switches; watch the 429 counter. Revert afterwards if wanted.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### F-10 [P2] Joining a finished game says "Net te laat voor deze vraag. Vanaf de volgende doe je mee!"
- Where: Join screen when the stage is GameFinished/Highlights/BonusFinale; `Game.cs:312`.
- What is wrong: the same message is used for "mid-question in a non-quiz room" and for a game that is over; for a finished game there is no next question.
- Why it matters tomorrow: a friend arriving after the end, or reopening an old link the next day, is told to wait for a question that never comes. Minor.
- Evidence: `ready\b3-p11-join-after-finish.png`, `ready\b4-after-finish.png`.
- Proposed fix: split the check: for `Stage is GameFinished or Highlights or BonusFinale` throw `GameError(409, "Deze quiz is afgelopen.")`.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### F-11 [P2] Browser/Android back on the player screen leaves the app (goes to `about:blank`)
- Where: player view after joining, mobile browsers; no history entry is pushed.
- What is wrong: back exits to the previous page (blank or the chat app). The token is in localStorage, so re-opening the link rejoins correctly (tested), but players do not know that.
- Why it matters tomorrow: someone swipes back by reflex and thinks the quiz is gone; they reopen the link and are fine. Low.
- Evidence: `ready\b3-p4-after-back.png`.
- Proposed fix: after the first join push one history state and on `popstate` re-push it; or announce in the intro: "Veeg niet terug; sluit de pagina niet."
- Effort: S      Regression risk: low-med      Safe before tomorrow evening: no (later)

### F-12 [P2] Default Information logging writes ~6 lines per request (7-17 MB per local 30-player session)
- Where: API process logging (App Service log stream / filesystem logs); no Application Insights.
- What is wrong: `Microsoft.AspNetCore` at Information logs request start/end, routing and endpoint lines for each of the ~10,000 requests of a quiz. Locally a slow stdout reader even produced a 2.7-3 s stall in one run (a local artifact of a piped stdout, but it shows that log I/O is on the request path).
- Why it matters tomorrow: with App Service filesystem logging enabled it can fill the quota or slow a B1; if it is off, no effect.
- Evidence: `ready\api-info.log` (8 MB), `ready\api-info-slow.log` (17 MB).
- Proposed fix: app setting `Logging__LogLevel__Microsoft.AspNetCore=Warning` (restarts the app, so before the freeze, and check that App Service filesystem logging is off).
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes (before 12:00)

### F-13 [P2] Production host sign-in behaviour across a restart is unverified
- Where: prod host auth: Entra Easy Auth (`X-MS-CLIENT-PRINCIPAL`) for the admin, or invited-host cookie (`host-stamp`, ASP.NET DataProtection); the room also needs the host token in `localStorage friendsquiz:host:<code>`.
- What is wrong: I could not verify in production that DataProtection keys persist across restart/deploy on Linux App Service, nor the Easy Auth session lifetime. If keys are not persisted, a restart signs the host out; if the host token is lost (other browser), the host loses room control.
- Why it matters tomorrow: a host who has to log in again in the middle of a quiz loses minutes; a host on a different laptop than the one that created the room cannot run it.
- Evidence: code reading only (not testable locally; local Dev uses `FriendsQuiz.LocalHost`).
- Proposed fix: runbook: create the room and run the quiz from the **same browser profile** on the host laptop, signed in fresh at 18:00; keep a second pre-signed-in host tab/device (tested: two host tabs are safe); after any restart reload the host page and sign in again if asked.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes (process only)

### F-14 [P2] Docs contradict the code in two places that matter for ops decisions
- Where: `docs\ops\architecture.md:31` says room state is "in het geheugen"; `docs\legal\verwerkingsregister.md:188` says there is no ForwardedHeaders configuration.
- What is wrong: state is stored in Azure Table (verified: survives an API kill); infra sets `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`.
- Why it matters tomorrow: someone may fear a restart "wipes the game" and delay a needed restart, or not know which IP the rate limiter sees.
- Evidence: `ready\b1-result.json`.
- Proposed fix: change the sentence in architecture.md to "Kamerstatus staat in Azure Table Storage; alleen aanwezigheid (RoomPresence) staat in het geheugen." and update the verwerkingsregister note.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

### F-15 [P2] Nothing prevents a deploy, setting change or scale-up during the quiz
- Where: `.github\workflows\deploy.yml` (`workflow_dispatch`, concurrency group `friendsquiz-production`), Azure portal settings.
- What is wrong: a deploy restarts the app and drops every WebSocket; `az appservice plan update --sku B2` and app-setting changes may restart or move the app too. Local restart took 2.4 s and clients recovered, but the production cold start was not measured, and F-08 shows what every guest sees in the meantime.
- Why it matters tomorrow: a well-meant late fix is the most likely cause of an outage during the quiz.
- Evidence: workflow reading; `ready\b1-result.json` for client recovery.
- Proposed fix: freeze policy in the runbook below (last deploy and setting change by 12:00; nothing during the event); `deploy.yml` is manual only, so nothing deploys by accident; Dependabot merges do not deploy.
- Effort: S      Regression risk: low      Safe before tomorrow evening: yes

## Tested and OK (no finding)
- Duplicate name (case-insensitive) -> 409 with clear Dutch text (but see F-02/F-04 for visibility and recovery).
- Late join during a question -> "Je kunt vanaf de volgende vraag stemmen."; late joiner votes from the next question.
- Emoji name and a 38-character name are accepted; the input has `maxLength={24}` and truncates. Not verified: how long/emoji names look on the TV (the TV leaderboard screenshot only shows the top 7); add one to the dry run.
- Host: reload, second tab, simultaneous Close/Reveal, 60 s offline. Players: reload, double tap, 5 reconnecting at once, slow 3G, offline blip (~8 s).
- API kill + restart: state intact, recovery without reload, also for a 45 s outage.
- Room limits: maxPlayers default 50 (admin max 100), "Deze kamer is vol." beyond; retention live rooms 7 days, finished 90 days (purge every 6 h) - no expiry risk for tomorrow.

## Not covered (be aware)
- Real Azure latency to Table storage (assumed 5-15 ms same region), real B1 CPU (my core is ~2-3x faster), production cold-start time, prod `X-Forwarded-For` behaviour, DataProtection key persistence and Easy Auth lifetime.
- Real phones: iOS Safari lock-screen/background behaviour (a locked iPhone drops the socket; the client reconnects on focus/visibility, tested only with emulation), 30 real phones on one real Wi-Fi, in-app browsers.
- A full storage outage (Azure Table unavailable): only code reading (writes fail with 500, no retry except the 412 path). Client clock skew vs the server deadline (matters for F-01). Photo upload from a real camera.
- No load or write test was run against production (GET only).

## Event-night runbook (for the host)

### Freeze policy
- **Last deploy: today (Dec 31) before 17:00, or tomorrow no later than 12:00**, followed by the smoke test (`deploy.yml` does it), the 3-player dry run below and a note of the release SHA (`/release.txt` on the prod host) as the rollback target.
- From 12:00 tomorrow until the quiz is over: **no deploys, no app-setting changes, no scale-up/scale-down, no admin settings changes except raising limits.** F-03 and F-01 only go in before this freeze, otherwise after the event.
- Do not merge dependency/automation PRs that could trigger a deploy (deploy is manual only, so this is just a reminder: nobody presses "Run workflow").
- Backup runs nightly at 03:15, not during the quiz.

### Pre-flight checklist (18:00 or earlier; takes ~20 minutes)
1. `GET <prod>/health/ready` returns "Ready"; `/release.txt` is the SHA you expect.
2. Host signs in **fresh on the laptop that will be used** (F-13), creates the room from that browser profile, keeps it open. Laptop on charger, sleep disabled ("never" on AC), notifications off, TV set to never sleep.
3. Admin -> Systeem: no pause switches (`pauseRooms`, `pauseJoining`, `pauseMiniGames`, `miniGamesOff`), no stale limit overrides, `maxPlayers` >= 35; 5xx and 429 counters at 0. Raise `rate.vote` and `rate.join` to 1000 (F-09).
4. Delete old test rooms.
5. Dry run with 3 phones (one iPhone Safari, one Android Chrome, one on 4G instead of Wi-Fi) plus the TV: join with a plain name, an emoji name and a 24-character name; one duplicate name; run a majority question, an open question, a ranking and a minigame; one timed question to see how the timer ends; watch the Systeem counters afterwards.
6. Pick timers: **>= 30 s or no timer, close manually with "Stemmen sluiten"** (F-01). Prefer a mate-face over a selfie (F-06).
7. Fallback network ready: phone hotspot for the host laptop; tell guests that 4G works too.
8. Announce to guests before the start: open the link in Safari/Chrome (not inside WhatsApp), keep the page open, do not swipe back, if "naam bezet" appears choose a nickname (F-02/F-04).
9. Open the Azure portal metrics for the web app on a second device (CPU, memory, Http 5xx, response time) and have `docs\pilot\PILOT-CHECKLIST.md` at hand.

### If X breaks mid-quiz
| Symptom | What to do |
|---|---|
| Banner "Het verzoek is mislukt (500)" or "Geen verbinding" on all screens (API restart/deploy/storage slow) | Do not reload the TV and do not tap things. Wait 10-60 s: clients reconnect on their own (tested up to 45 s) and state is kept. If > 60 s: check `/health/ready` and the portal; restart the app from the portal only as a last resort (state survives). |
| A few phones have no connection or a stale screen | Tell them to switch Wi-Fi/4G and reopen the link in the same browser; the token is in the browser so they stay the same player. |
| One player cannot join ("naam bezet") because they lost their session | Host taps "Verwijder speler" on the ghost player, then the player re-joins (loses previous points), or picks a nickname. |
| Fewer answers than players at close | Wait until the host counter equals the players present, or close manually; for a "too late" complaint on a timed question, award points by hand (bonus award) (F-01). |
| "Te veel verzoeken" (429) | Admin -> limits: raise `rate.vote`/`rate.join` (live, no deploy). |
| Host laptop dies or sleeps | Reopen `/?host=CODE` on the second pre-signed-in device (two host tabs are safe; a 60 s offline host catches up in about 1 s). |
| TV drops | Re-pair or open the screen link on another laptop (screenpair limit 12/min/IP), or continue with phones only. |
| Everything is slow (response time alert, CPU > 70%) | Use manual close, skip minigames (admin `pauseMiniGames`), pause 1-2 minutes between rounds; scale-up to B2 only between rounds if the app is otherwise dying. |
| Bad release discovered | Do not deploy mid-quiz unless the app is dead; afterwards redeploy the previous SHA via `deploy.yml`. |
| Total failure | Fallback from `docs\pilot\PILOT-CHECKLIST.md` (phones only, HDMI laptop, or a paper round) and finish the night; fix tomorrow. |

### What to watch
- Azure Monitor alerts (docs\ops\monitoring.md): health check, 5xx >= 20, storage availability, slow responses > 5 s, CPU > 90%, memory > 90% (evaluated every 5 min over 15 min, so they are slow; look at the portal graphs yourself).
- `uptime.yml` every 15 min from GitHub Actions: `/health/ready`, `/api/site`, `/`, certificate >= 14 days (mail to the repo owner).
- Admin -> Systeem: requests, 5xx, 429 and connection counters during the evening; early warnings: any 429, any 5xx, > 40 connections for 30 players.
- Own early warning: response time > 2 s or CPU > 70% in the portal.

## Quick wins (S effort, low risk, safe before tomorrow evening)
1. F-02: move the join error alert into `.join-actions` above the Meedoen button.
2. F-04: better "naam bezet" copy (+ host removes ghost players as per the runbook).
3. F-08: map 5xx/network errors to "Verbinding wordt hersteld..." and label the connection dot.
4. F-10: separate message "Deze quiz is afgelopen." for finished games.
5. F-09: raise `rate.vote` / `rate.join` to 1000 in the admin; check pause switches and stale overrides.
6. F-12: `Logging__LogLevel__Microsoft.AspNetCore=Warning` app setting (before the 12:00 freeze).
7. F-14: fix the two doc sentences.
8. F-01 mitigation: timers >= 30 s or manual close; F-06 mitigation: mate-face instead of selfie; F-13/F-15: runbook and freeze policy.

Not quick wins (need tests/deploy window): F-01 code fix (grace + arrival time), F-03 compression + cache headers (worth it only if deployed before the freeze).
