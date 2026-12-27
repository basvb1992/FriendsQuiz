# Roundmates

**A quiz game for groups of friends.** Formerly Friends Quiz; existing room links, browser identities, exported template versions, accounts and Azure resource names remain compatible. The product name changes, not the underlying storage keys or API authentication headers.

A mobile-first party game where friends decide the winning answer. The public home introduces the game for friends' gatherings throughout the year; prepare quizzes in the host library, invite players by QR code, and optionally open the synchronized TV screen. A quizmaster account requires an administrator's invitation or approval; players do not need an account.

On the hosted HTTPS site, use your browser's **Install app** or **Add to Home Screen** menu where supported. The shortcut opens the Roundmates home page, not a private room. Installation is optional and a connection is still required to play.

## Share the promotional website

The root `/` is the mobile-first promotional onepager; `/ontdek/` serves the same content as a second Vite entry on the existing App Service. Share the root link before a quiz night. The page explains what the game is, how an evening runs in three steps, the four question types with their scoring rules, the twelve mini-games with their durations, the answer styles and reveal animations, what quizmasters and the administrator can do, and what Roundmates does *not* do (a Chromecast receiver exists but is not yet registered or tested on a real device, no AirPlay beyond screen mirroring, no offline play, no automatic translation of user-authored quizzes, tested with simulation rather than at a real event). It also has a participant checklist, a share button and an FAQ about privacy, retention and reconnecting. Dutch, English and Spanish are supported, with saved light or night appearance presets; there is no autoplay and no tracking, and sharing uses the native share sheet with a clipboard fallback and explicit error messages.

Share the [participants' guide](/#deelnemers) or [quizmaster guide](/#quizmastergids) directly. Both are public sections on the same site; their share buttons create clean links without room codes or TV credentials.

**Inloggen** links to the existing same-origin quizmaster login, not a new identity system. **Meedoen** opens the existing room-code form; sharing the guide does not share a room credential. The app and promotional page share browser storage only for the existing language preference and normal app sign-in.

### Languages

Use the **Taal / Language / Idioma** selector on the website and introductory screens, or the room's **More options** menu, to choose **Nederlands**, **English** or **Español**. The choice is stored as `friendsquiz:language` in that browser and takes effect through a page reload; your existing room identity is retained. Participants choose their interface language independently. The quizmaster selects the **quiz language for TV and scoreboard** in the quiz editor; the shared TV, Chromecast receiver and scoreboard follow that setting instead of the TV browser's preference. New blank quizzes start in the host's interface language. Old quizzes without a language default to Dutch; edit and save them to select another language. A running session keeps its quiz snapshot: start a new session to use a changed quiz language. Dutch remains the default and unsupported saved values fall back to Dutch.

Spanish covers the website and guides, quiz library/editor, administrator tools, invitations, game controls, mini-game rules and clues, conversation starters, TV, scoreboard, shared answer review and finales. Built-in library templates and the 50-question example open in Spanish when Spanish is selected, and otherwise contain Dutch questions. Existing/custom quiz titles, questions, answers, names and media remain as authored; changing either language setting does not translate or rewrite them. Previously recorded demonstration videos retain their original language. New interface translations require all three arguments to `tr(nl, en, es)`; legacy mini-game feedback recovers built-in translations without changing scored results.

Run `npm test -- --grep 'Spanish|direct invitation email'` for the Spanish-focused browser regression, including publishing all 25 templates and the 50-question sample, language persistence, invitation errors, and a complete game with ten independent player windows plus host, TV and scoreboard. The narrowest phone is 320 pixels wide and the TV is 1280 by 720; this is a browser simulation, not native-speaker or real-device validation.

### Room effects

On the TV use **Sound effects** or the S key; on the host or player device use the room menu. Effects are off until explicitly enabled on that device and play a short test sound when enabled. Enable them again after reloading. Check the device volume and browser audio permission if no test sound is heard. Lobby music has separate controls; avoid enabling audio on several devices at once.

**Screen transitions** are independently optional on the TV or in the room menu. The choice is stored per browser and defaults to off. System reduced-motion settings always suppress these transitions. Existing quiz-specific reveal animations remain separate.

### Demo videos

The page embeds six silent recordings under a minute: joining and voting and the mini-games on a phone, and the TV reveal and highlights, the answer styles and reveals, the quiz editor and the administrator console on a computer. Each has a JPG poster and starts only on request. **Speel video af** uses the inline player, with H.264 MP4 first and WebM as an alternative; **Open MP4 apart** opens the file in its own tab. All files live in `client/public/promo/`. The recorder drives the real app against a local emulator with fictional participants, never production data. Install FFmpeg with `libx264` on your PATH (or set `FFMPEG_PATH` to its executable) to regenerate both formats:

```powershell
npm run promo:videos                          # record all six videos and posters
npm run promo:videos -- --only=editor,admin   # only some scenarios
npm run promo:videos -- --dry                 # rehearse and refresh posters without recording
$env:PROMO_SHOTS = 'C:\temp\shots'            # optional: also save a screenshot per step
```

Scenarios are `join-and-vote`, `minigames`, `reveal-and-recap`, `reveal-styles`, `editor` and `admin`; `PROMO_OUT` changes the output folder. The recorder uses its own ports (10202, 15273, 15275), so do not run it at the same time as `npm test`. Check each video after re-recording: the end-to-end tests assert that each one plays and lasts between 5 and 60 seconds.

To rerun the ten-player browser rehearsal in isolation, run `npx playwright test tests/prepared-quiz.spec.ts -g "ten independent windows"`. It exercises five questions in 12 isolated Chromium windows (ten players, host and TV), including a player returning after going offline. It checks points per question, final scores, vote privacy, the answer recap and a profile photo. It does not replace a real-device rehearsal.

## Project documents

- [ROADMAP.md](ROADMAP.md): what is built, what is planned and the open decisions.
- [docs/design-direction.md](docs/design-direction.md): the design review and the visual identity "De Ronde Tafel". Waves 1–3 are built (tokens, fonts, mark, phone, TV stage, host cockpit, reveal and finale moments, mini-game screens, editor publish bar, sign-in and promo rebuild) and the UX review that followed is recorded in section 21; wave 4 is planned.
- [docs/chromecast.md](docs/chromecast.md): the Google Cast receiver, its contract and the owner's setup steps.
- [docs/tv-casting-research.md](docs/tv-casting-research.md): Chromecast and AirPlay research.
- [docs/borrelquiz.md](docs/borrelquiz.md): social-game research, the Borrelavond (18+) template, house rules and browser rehearsal.
- [docs/expert-review-roundmates.md](docs/expert-review-roundmates.md): ten-perspective review, improvements and remaining limitations.
- [docs/hosting-research.md](docs/hosting-research.md): official-app research and the host/participant facilitation pack.
- [BEOORDELING.md](BEOORDELING.md): the architecture and marketing assessment.

## Customize the appearance

Administrators can open **Huisstijl aanpassen** in the quiz library. Choose a preset or set background, panel, text, secondary text, accent, accent-text and border colors; select Segoe UI, Georgia or Trebuchet MS, corners from 0 to 24 pixels and comfortable or compact spacing. The scoped preview does not change visitors' pages. **Huisstijl opslaan** persists the global settings in the `FriendsQuizSettings` Azure Table and applies them to newly opened introductory, player, host and TV pages. Existing open pages do not receive a live appearance update. Quiz-specific neon, classic, high-contrast and Lounge themes preserve their own readable colors.

The quiz editor also offers **Late night**, **Huisfeest** and **Retro TV** style presets, each previewed on phone and TV before it is applied. Applying one changes the quiz theme and its default answer/reveal styles; question-specific overrides remain intact. The high-contrast theme, reduced-motion behavior and administrator appearance are not replaced, and custom CSS is not supported.

Only administrators can write `/api/host/appearance`; same-origin checks and the current `If-Match` version are required. `/api/appearance` is public and not cached. A concurrent change requires refreshing before saving again. Invalid fonts/colors and insufficient contrast are rejected by the server: text requires at least 4.5:1, and the accent against the background and panels at least 3:1. **Standaard herstellen** prepares a reset that still requires saving. Arbitrary CSS, scripts and externally loaded fonts are not supported.

The design research used the public documentation of [Impeccable](https://github.com/pbakaus/impeccable), [Taste](https://github.com/Leonxlnx/taste-skill), [React Bits](https://github.com/DavidHDev/react-bits), [Magic UI](https://github.com/magicuidesign/magicui) and [Awesome Design MD](https://github.com/VoltAgent/awesome-design-md) for layout, typography and restraint. No third-party components or additional runtime dependencies were copied into this release.

No additional Azure website is required. The owner approved one domain up to about EUR 10.93/year (App Service Domains, US$11.99 before tax and DNS). On the day of checking, `roundmates.com` was taken and `roundmates.nl`, `roundmates.net`, `roundmates.org` and `getroundmates.com` were available; availability can change, and none of these is trademark clearance. **No domain has been purchased or bound yet**: registration needs the owner's real contact details (WHOIS), which are never stored in the repository. See [Custom domain](#custom-domain) for the exact steps.

## Play locally

Install the .NET 10 SDK and Node.js 22.12+ (or Node.js 24+), then run `npm ci` in the repository root.

1. In one terminal, run `npm run storage`. Azurite keeps local quizzes and games in the ignored `.azurite` directory.
2. In a PowerShell terminal, start the API:

   ```powershell
   $env:ASPNETCORE_ENVIRONMENT = 'Development'
   $env:FRIENDSQUIZ_HOST_KEY = Read-Host -MaskInput 'Choose a private quizmaster key (at least 16 characters)'
   dotnet run --project server --no-launch-profile -- --urls http://127.0.0.1:5075
   ```

3. In a third terminal, run `npm run dev`. Open `http://localhost:5173/?host=dashboard` and sign in with that key.
4. Choose **Nieuwe quiz**, load the 50-question example, or select **Kies een quizsjabloon**. Its **Onderwerp** filter groups 25 examples: five each for **Vriendenavond**, **Wereldreis**, **Muziek & film**, **Feestdagen**, and **Borrelavond (18+)**. Every template has three rounds with nine questions, or twelve for the social edition; Spanish examples follow your interface language. Each opens as an editable copy and isn't saved until you save or publish it. You can change its visual theme independently of its topic. Then choose **Publiceren → Spelen**. In the lobby, choose **Open tv-scherm** and have players join.

To try separate phones on a trusted local network, run `npm run dev -- --host 0.0.0.0` and open the host view at the computer's LAN IP instead of `localhost`. The QR code uses the host page's address. Do not expose the development preview publicly. Use separate browser profiles if testing multiple players on one computer.

## How it works

### New social games and privacy

- The social edition offers six optional, score-free rituals under **Meer opties > Borrelrituelen (18+)**: a fictional toast, experience prediction, dilemma, funny greeting, cafe fantasy and saying cheers without a drinking instruction. Phones and TV stay synchronized; reloading restores the activity and the next question clears it. No participation or consumption tracking, penalties, timer or points; alcohol-free or no drink works too.
- **Prijsgevoel** estimates a fictional item's price from a base price, extra and discount. Errors within 10%, 25% or 50% earn 3, 2 or 1 base points; larger errors earn zero. **Bliksemrangschikking** orders three historical events with arrow buttons: three correct positions earn 3 base points and one correct position earns 1. Existing multipliers and jokers apply. The owner of an attempt sees the target price or correct timeline only after reveal; host and TV see aggregate participation and points.
- The per-question **Geen persoonlijke uitlichting bij deze vraag** checkbox hides voter names, voter avatars and personal callouts, including the answer recap. Answer names and the scoreboard remain visible and scoring is unchanged. It cannot weaken quiz-wide anonymity; imports and old quizzes keep existing defaults.
- After the finale, explicitly copy an **anonymous evening card** containing only player and question/game counts, combined points and the public Roundmates link. No quiz title, names, answers, individual scores or room credentials. Clipboard errors are visible and the text remains selectable.

- **Authoring:** the host library supports up to 12 rounds and 60 questions per quiz, drafts, publishing, previews, duplication, themes, and drag-and-drop or keyboard-accessible move buttons. Quiz owners can share a quiz with another active quizmaster for co-editing. If another editor saves first, your work stays in the editor: choose **Bewaar mijn versie als concept** to save an independent draft in your own library, or **Laad nieuwste versie** to discard your unsaved edits after confirmation. Editing a template does not change a session already created from it.
- **Question types:** use player names or a custom majority poll, mark a correct trivia answer, collect moderated open answers, or ask players to arrange 3–6 items. A ranking scores only when the entire order is correct. Optional trivia speed scoring adds one point for a correct answer submitted in the first half of the voting time, before multipliers. Pausing does not count against that time.
- **Reveal and finale moments:** after a majority or trivia question the phone shows a **Jij vs groep** card (**Met de groep** or **Eigenwijs**; **Goed** or **Helaas** in trivia). In open-voting rooms the reveal shows who voted for what as small faces, and a single person who picked an option alone is named once (**Buitenbeentje**), at most twice per player per evening. Anonymous quizzes show none of this and never store who voted for what. Leaderboards read ties as shared places (competition ranking, so 1, 1, 3), show rank movement as text, and mark your own row. The finale opens with **Jouw avond** (place, points, percentage with the group, number of bold picks) before the podium of avatar circles with shared steps for ties.
- **Optional extras:** the editor can enable audience reactions between questions, a playful hidden duck with no points, and a comeback mention on the final podium. A separate scoreboard in the room menu shows only results and scores already revealed; its screen key grants access to the room's TV view as well, so share the link only with trusted people. The key stays in the link fragment rather than the query string.
- **Hosting and joining:** share the public [participants' guide](/#deelnemers) or [quizmaster guide](/#quizmastergids); these links contain no room credentials. In **Meer opties**, the quizmaster has a private Backstage checklist and, for prepared quizzes, a run sheet of upcoming questions. The answer-window total is not an estimate of the whole evening. Hosts can block new joins without preventing existing players from returning in the same browser profile, and show one of eight optional conversation starters on phones and TV between questions. Opening a question clears the conversation; it never affects scoring. In the lobby, participants can try a local, retryable practice answer with no points or network vote, then optionally mark themselves ready or revoke that signal. Readiness is not connection status and does not gate starting. See the [research and hosting guide](docs/hosting-research.md).
- **Two optional finales:** **Geheime finale met aanwijzingen** appends numbered clues to existing round introductions and adds an ordinary final trivia question. The editor previews the changes and requires confirmation; save or publish afterwards. If double-final scoring is enabled, it moves to the new final question. A separate **Creatieve bonusfinale** asks everyone to do a task outside the app. The quizmaster can skip it or confirm 0–10 points per eligible player, once each, without jokers or multipliers. Points stay hidden from players, TV and the scoreboard until the final podium; confirmations cannot be changed afterwards.
- **Correcting player names:** in the host room, open **⋯ Meer opties → Spelers beheren → Naam wijzigen**. The corrected name appears on players' phones and on the TV without changing their votes or points. Names must be unique in the room. Name changes are unavailable on the results screen and after the game ends; earlier results stay as recorded.
- **Reviewing open answers:** submissions are anonymous and identical answers are combined. The quizmaster can edit, remove, or add answers privately, then opens voting once at least two distinct answers remain. Editing does not grade or award points; after voting, the usual majority scoring applies.
- **Media and templates:** attach one image, audio clip, or video to a question using a direct public HTTPS file link and an accessible description. For direct video files, use a format supported by your devices (MP4 with H.264 is a common choice). For YouTube, choose **YouTube** and paste a link to a single video (watch, share, Shorts, or embed link); playlist and timestamp parameters are ignored. The privacy-enhanced YouTube player loads only when a viewer selects **YouTube-speler laden** and supports videos that YouTube permits on other sites. Use **Open op YouTube** if the embed is unavailable. Vimeo page links are not supported. Audio and video are started manually on each device, including on the TV; playback does not pause the quiz timer. Use media you have permission to share. Download reusable quiz templates as JSON and import them into another library as drafts. These files contain authored questions and answers, not accounts, sessions, or votes. The editor warns before discarding unsaved changes.
- **Play:** the host controls round introductions, voting, pause/resume, reveals, intermediate leaderboards, and the final podium. Players choose a name and avatar on first join. A room-specific credential saved in that browser profile restores their player identity when they reopen the room link, including after closing and reopening the browser. It is not an account and does not transfer to another device or browser; clearing site data or using private browsing loses it. Players can opt in to **Keep screen awake** where the browser supports Screen Wake Lock. It is released when the page is hidden and reacquired when possible on return; device settings may still turn the display off. Late joiners start with the next question. The eligible voters and answer options are frozen when voting opens. The first accepted vote stands. In majority questions, tied top options all score and there is no winner if nobody votes. In trivia, players score only for the host-selected correct answer, which remains hidden until reveal. For open-answer questions, players each submit one short suggestion. The host privately reviews and removes inappropriate suggestions or adds options before opening a majority vote; at least two distinct options are required. The configured time applies separately to submission and voting. Unanimity adds one point before applying the question and round multipliers; finale doubling does not stack with the question's double-points setting.
- **Feedback:** signed-in quizmasters can submit ideas and issues and track their status. The configured administrator can triage submissions into the backlog; feedback is removed when its quizmaster account and data are deleted.
- **Privacy:** room codes only allow joining. Scoped credentials distinguish the host, player, and read-only TV screen. Before reveal, only turnout and a player's own vote are returned; open-answer suggestions are visible only to the host during review and to everyone after the host opens voting. Suggestions carry no author name, but participants should avoid entering personal information and hosts must moderate before publishing. Anonymous sessions expose no individual vote attribution and discard that attribution after scoring. CSV contains final rankings, not votes. Hosts can delete complete sessions and participant data. Finished sessions expire after 90 days; abandoned sessions expire after seven inactive days.
- **Storage and realtime:** the server stores versioned game snapshots, saved quizzes, quiz-share relationships, and feedback in separate Azure Tables. ETags protect score updates and quiz co-editing from stale writes. Segmented compressed payloads stay within Azure Table property limits. The clock comes from the stored server deadline; no in-memory timer is required to close voting after a restart. SignalR `GameChanged` notifications contain no votes or credentials; clients refresh their authorized snapshot. The host-selected highlight and answer-review page persist with the room.
- **API:** `/api/host` manages owned and shared quizzes, collaboration, feedback, and game history. `/api/rooms/{code}` reads role-specific state; `/join`, `/ready`, `/suggestion`, `/vote` and `/control` are actions under that path. `/ready` requires an explicit boolean, an active player credential and the same-origin request header; it is available only in the lobby. Room API authorization uses `X-FriendsQuiz-Room`. `/live` authorizes its `Subscribe(code, token)` method before joining a room group. Host mutations also require same-origin request headers and, for prepared quizzes, a signed-in owner; feedback triage and account management are administrator-only.

## Borrelavond / social edition (18+)

The five social examples are **Borrelavond (18+)**, **Borrel: de huiskamerclub (18+)**, **Borrel: op avontuur (18+)**, **Borrel: café op de hoek (18+)**, and **Borrel: de finale (18+)**. They have different questions, not just renamed copies.

In **Kies een quizsjabloon**, select **Gebruik Borrelavond (18+)** for twelve editable questions: who fits the prompt, experience predictions, dilemmas and an invented toast. Alcohol-free participation works identically; the game never awards points for drinking or prescribes drinking penalties or quantities.

The **Borrelspel (18+)** checkbox is independent of **Thema → Lounge**. It adds house rules to the editor, lobby and room menu without rewriting existing questions or changing scoring. Enabling it switches voting to anonymous; the host can deliberately choose open voting afterwards. Lounge adds a dark-blue, mint and cream palette to phone and TV views, even in a regular quiz. Settings survive saving, duplication and template import/export. The 18+ label describes the intended audience, not verified ages.

For experience prompts, predict the group's answer rather than disclose a personal fact. Players may let questions expire without losing existing points; the quizmaster can pause, close a question or stop the evening. Agree on boundaries and do not pressure anyone. See the [research and organizer guide](docs/borrelquiz.md). Run `npx playwright test tests/borrel.spec.ts` for the twelve-question, ten-player rehearsal.

## Lobby music

Every lobby offers the original **Aan tafel / At the table** Roundmates melody,
a quiet 16-second instrumental loop. No third-party recording or streaming
subscription is needed. In the quiz editor under **Muziek tijdens het wachten**,
the quizmaster chooses the default, a custom direct public HTTPS audio link,
or no music. Saving, duplication and template exports preserve that choice.
Under **Meer opties > Wachtmuziek instellen**, the host can override it for the
current room while the lobby is open; this does not edit the saved quiz.

Select **Speel wachtmuziek** on either the TV or the quizmaster's device, not
both. Participant phones never start music. Browsers require a deliberate click:
neither selecting a track nor a remote host action starts sound on the TV.
Playback has its own pause and volume controls and is separate from quiz sound
effects. It stops at quiz start, after a track change, on reload, on leaving the
page, or when the page becomes hidden. Returning requires another click.

Custom tracks are fetched directly by the selected browser only after clicking
play, not by the server. Use audio you have permission to play and a format your
device supports (MP3 or PCM WAV are common choices). Spotify/YouTube page links
are not audio files. Playback failures are shown explicitly; replace the link,
choose the default or continue in silence. No uploads or synchronized playback
across devices are implemented.

Regenerate the original audio with `npm run music:assets`; the source composition
and synthesizer are in `scripts/render-lobby-music.mjs`. Focused browser tests:
`npm test -- tests/hosting.spec.ts -g "lobby music|failed track"`.

## Mini-game library

In each editor round, open **Minigame toevoegen**, choose a game and insert it before the first question, after any question, or at the end. Use the existing up/down buttons or drag handle to reorder it. A slot's **Vraagtype → Minigame** also converts an existing question. Mini-games survive saving, duplication and version-1 JSON template exports/imports; the 60-slot quiz limit includes them. Authorizing a quizmaster does not require giving them administrator-only account or appearance privileges.

| Game | Interaction | Default duration |
| --- | --- | --- |
| Banaanreflex / Banana reflex | One tap after a randomized signal; false starts score zero | 30s |
| Zeven seconden zen / Seven seconds of zen | Stop a hidden stopwatch near seven seconds | 30s |
| De gekke optocht / The silly parade | Memorize six objects for five seconds, then repeat their order | 60s |
| Kleurkolder / Color chaos | Choose ink color rather than the misleading word, eight times | 60s |
| De vreemde eend / The odd duck | Find the different object in eight randomized grids | 60s |
| Eend meppen / Duck-a-tap | Hit the moving duck rather than empty holes, ten times | 45s |
| Sokkenchaos / Lost socks | Find six memory pairs with at most 24 flips | 90s |
| Verdwaalde feestganger / Lost party guest | Navigate a generated maze with at most 80 moves | 90s |
| Kofferkomedie / Luggage shuffle | Arrange eight suitcase weights with accessible move buttons | 60s |
| Broodje bizar / Absurd sandwich | Assemble eight imaginary ingredients following a silly recipe | 60s |
| Prijsgevoel / Price sense | Estimate a fictional price from base price, extra and discount | 45s |
| Bliksemrangschikking / Lightning timeline | Order three historical events from earliest to latest with arrow buttons | 60s |

Each eligible player reads the instructions and selects **Start mijn spel**. A short reminder stays visible during play, and each game has its own illustration and board style. There is one persisted attempt per player per slot, not unlimited retries. Reloading the same browser restores it. TV viewers and nonparticipating hosts see only the instructions and completion count, never other players' boards or pre-reveal points. Color chaos requires color recognition; hosts can omit it for groups where that is unsuitable. All games use touch/keyboard buttons rather than requiring dragging, sound or physical challenges.

The configured active time is 5–180 seconds (at least 15 for the hidden stopwatch and parade). It starts when the host opens the slot and includes reading time. Pause/resume freezes attempt timing, but a hard five-minute wall-clock deadline from opening includes all pauses and survives persistence/restarts. Expired/closed slots reject further actions; reveal awards points exactly once. Ending the entire quiz early never awards an unrevealed slot.

Scores are 0–3 **base points**. In the parade, color, odd-object, duck, pair, suitcase and sandwich games: all required answers/pairs correct gives 3; at least 70% gives 2; at least 30% gives 1; otherwise 0. Correct progress also counts if time expires or a player finishes early. Banana reflex gives 3/2/1 for a reaction within 1.5/2.5/4 seconds of the signal, and zero for an early or slower tap. The stopwatch gives 3/2/1 when the absolute error from seven seconds is at most 0.7/1.4/2.5 seconds. Maze completion gives 3 within four moves of the shortest route, 2 within twelve, otherwise 1; an unfinished maze gives zero.

Round multipliers, question/finale doubling (not stacked) and an optional joker committed at **Start mijn spel** apply to earned base points. No unanimity or trivia speed bonus applies. Individual and team totals share the normal scoreboard. Revealed mini-game recaps report attempts, completions and total awarded points, not fabricated votes or majority winners. Attempts do not inflate the evening's vote count.

Price sense accepts one integer estimate from 1 to 500 euros: an error within 10%, 25% or 50% of the fictional target earns 3, 2 or 1 base points. Lightning timeline earns 3 for three correct positions, 1 for one correct position, otherwise zero. After reveal only the attempt's owner sees their target/estimate or correct timeline; raw attempts are discarded and private feedback is cleared at the next question or when the game finishes.

`GET /api/host/minigames` returns the authenticated host catalog. Room-scoped `POST /api/rooms/{code}/minigame` accepts only a slot number, expected step and legal start/tap/choice/estimate/permutation/finish action, never a client score or client timestamp. Stale or duplicate actions fail with 409. A per-room-credential limit allows 120 actions per minute without penalizing everyone behind the same Wi-Fi IP. Private moves refresh their sender; only completion changes trigger room-wide notifications. These are friendly party games, not bot-proof competitive contests: a determined participant can inspect information delivered to their own browser.

## Administrator console

The configured administrator controls who may host quizzes from `/?host=admin` (the **Beheerpaneel** link in the quiz library). The console has five tabs, kept in the URL as `?tab=`:

- **Overzicht:** aggregate counts only: quizmasters, open requests, quizzes, sessions, players, live sessions, new feedback and per-quizmaster activity. It never shows quiz titles, questions, player names, room codes or tokens.
- **Aanvragen:** approve or decline quizmaster requests. Approving activates the account immediately; the applicant signs in with the password they chose. **Aanvragen sluiten/openen** switches the public request form off and on.
- **Quizmasters:** invite, reset, revoke and delete accounts (see below).
- **Weergave:** the global appearance editor.
- **Activiteit:** the latest 50 account-management actions.

The sign-in screen of the quiz library leads with the account form (**Aanmelden**). Below it, three collapsed sections cover the less common paths: **Uitnodigingscode gebruiken**, **Ik wil een avond organiseren** (the request form) and **Ik ben de beheerder** (administrator key, or Microsoft sign-in in production).

Visitors request access by opening **Ik wil een avond organiseren**, giving a name, a password of at least 12 characters, a short message (10–300 characters) and an optional contact detail. Requests are **open by default**. The app keeps at most 50 open requests (further requests get HTTP 429), the form has a hidden spam trap and a per-IP rate limit, the password is stored only as a hash, and the contact detail is removed when the administrator decides. A pending or declined applicant who signs in with the right password sees a clear "not approved" message; a wrong password or unknown name gets one generic error. Only the administrator can approve or decline.

## Invite a quizmaster

The configured Microsoft administrator can open **Quizmasters** in the administrator console (or follow **Inloggen** on the home page to the **Beheerpaneel** link), then create an account name and a one-time invitation code. If Azure Email is configured, **Verstuur uitnodiging** sends the code and instructions to one recipient; creating or resetting an account never sends email automatically. Azure's send confirmation does not guarantee inbox delivery. Roundmates does not store the recipient address. **Open uitnodigingsmail** opens a draft in your email app, and **Kopieer uitnodiging** copies the instructions. Both remain available without Azure Email.

Share the code and account name privately. It expires after seven days; **Nieuwe code** replaces an unused code. The recipient opens the quiz library, opens **Uitnodigingscode gebruiken**, and chooses a password of at least 12 characters. They then sign in with their account name and password under **Aanmelden**. These accounts use a separate app password, not Microsoft sign-in.

To enable direct sending, link a verified sender domain (Azure-managed or custom) from Email Communication Services to an Azure Communication Services resource. Grant the App Service's system-assigned managed identity access at the Communication Services resource scope, using the [SDK managed identity sample's custom role permissions](https://learn.microsoft.com/en-us/samples/azure-samples/communication-services-dotnet-quickstarts/email-sample-send-email-with-managed-identity/). Set `FRIENDSQUIZ_EMAIL_ENDPOINT` to the Communication Services HTTPS endpoint, `FRIENDSQUIZ_EMAIL_SENDER` to the linked sender address, and `FRIENDSQUIZ_PUBLIC_ORIGIN` to the public Roundmates HTTPS origin with no path or query. Leave all three settings unset to disable direct email. No connection string is required.

For an existing Roundmates installation, `infra/invitation-email.bicep` provisions the email resources, Azure-managed domain, and scoped role assignment separately from the main app template. Use its `endpoint`, `sender`, and `publicOrigin` outputs for the three App Service settings. The template does not update the App Service settings or deploy application code.

Use a quizmaster name such as `quiz-host_1`, not an email address. Names must be 3–32 characters and may contain only A–Z letters, digits, hyphens, and underscores.

Each invited quizmaster owns a separate library and can manage only their own quizzes and sessions, except for quizzes explicitly shared with them by another active quizmaster. Shared editors can update and play the quiz but cannot share or delete its source. Only the configured administrator can create, reset, revoke, or delete quizmaster accounts. **Wachtwoord herstellen** immediately invalidates the account's existing password and sign-ins and creates a new single-use code; the recipient redeems it to set a new password. Revocation blocks library and host-room access without deleting data. After revocation, **Account en gegevens verwijderen** permanently removes the account, its invitations, library, rooms, quiz shares, feedback, and participant data. The name can then be reused for a separate account. The administrator can view the latest 50 account-management actions; records keep the actor ID, account name, action, and timestamp, not passwords or codes.

Keep invitation codes and passwords private. Invitation codes are shown once and only their hashes are stored; password hashes use ASP.NET Core Identity's password hasher. Local sign-in cookies last 12 hours and can be invalidated by an app restart.

## Set up the TV

1. On the TV, open `/?tv=check` to verify the server connection and live updates. Choose **Test volledig scherm** if supported. From the farthest seat, check that all four corner symbols and the sample question are legible. Exit fullscreen and confirm the display check. If the TV browser cannot load the app, use a computer connected to or mirrored on the TV.
2. Open `/?tv=1`, enter the room code and select **Toon koppel-QR**. Scan the QR with the same browser/device that controls the room and approve the pairing. The request expires after five minutes and the TV gets read-only access.
3. Without a camera, select **Tv-code maken** in the host room and use **Handmatig koppelen met tv-code** on the TV. The private eight-character code is valid for five minutes and works once. Generating a new manual code cancels the previous one.

You can still use **Open tv-scherm** or **Kopieer tv-link** (host menu **⋯ Meer opties**), or mirror a computer's browser tab to the TV. The TV screen has no buttons: press **F** for fullscreen, **S** for sound cues (off by default, this device only) and **L** to switch to the light stage (a local choice that is not saved for the room). A small hint in the corner shows the three keys. Share only the player QR code or room code with players, not the TV link or TV code. The optional **Hoog contrast** quiz theme applies to the host room, players, and presentation.

**Chromecast, Google TV and Apple TV:** Roundmates has a Google Cast receiver (`/cast-receiver/`) and a **Cast naar tv** button in the host menu, but both stay off until the owner registers a Cast application and sets `Cast__ApplicationId`; see [docs/chromecast.md](docs/chromecast.md). **It has only been tested against a simulated Cast framework, not on a physical Chromecast**, so rehearse before an event. Without it, mirror instead. With Chrome or Edge on a computer, open the TV page (`/?tv=1` or the private display link), then choose the browser menu → **Cast…** → your device → **Sources → Cast tab**. From an iPhone, iPad or Mac, open the TV page, then use Control Center → **Screen Mirroring** → your Apple TV or AirPlay 2 TV. AirPlay cannot be integrated from a web page; the [casting research](docs/tv-casting-research.md) explains why. Keep the sending device awake and on the same network.

Live deployment deliberately uses one App Service instance. Add an appropriate SignalR scale-out service and retest before enabling multiple instances. English is available via the language switch; authored quiz text is not automatically translated.

## Rehearse and recover a quiz night

The automated ten-profile rehearsal (`npm test -- --grep "ten independent players"`) checks all 50 individual question awards and cumulative scores across majority, trivia, moderated open answers, ranking and a double-points finale. It also covers a profile photo, anonymous history and the full answer recap. A matching production rehearsal verified the same 71-point total; profile photos and answer recaps are available in the deployed game. Browser profiles do not replace physical-device and event-network testing.

1. On the network you will use at the event, sign in as the quizmaster, make a practice copy of the quiz, and publish it. Connect the TV, then use two phones to scan the player QR code. Play one question through voting, reveal, and the scoreboard. On one phone, reopen the same room in the same browser and verify the original player and score return. Try any external audio or video on the devices that will actually play it.
2. If the host browser disconnects, first reopen the same session in that browser. If the host has to switch devices, sign in as the session owner and choose **Spelgeschiedenis → Open sessie**. This keeps the room, players, and scores, but replaces the old host and TV access links. Pair the TV again and let players reuse their existing room links.
3. Before the event, download the owner’s quiz templates as JSON and keep them somewhere private. Restore a template by importing it as a new draft. After the event, export the final scores to CSV if you need them beyond the session retention period. Neither export is a full backup of Azure Tables, quizmaster accounts, or live rooms.

## Customize quiz night

- **Teams:** Set two to six team names in the editor. Players are initially assigned to the smallest team and can switch until the quiz starts. Everyone still answers individually; team scores add up individual points, so keep teams roughly equal.
- **Personal memories:** Choose **Herinneringsfoto uploaden** under question media, add a photo and write a matching question. The browser resizes the photo and stores it in the quiz (and exported template); each quiz supports up to six photos. Only share photos with permission. Players and paired screens can see the photo once its question opens.
- **Jokers and bonus rounds:** Optionally give each player one joker. They commit it with their answer; it doubles whatever points they earn on that question, including other bonuses, and is consumed even on a wrong answer. A round multiplier of 2×–5× makes a bonus round.
- **Quiz night recap:** The host advances the highlights manually so the group has time to talk. Question highlights show the recorded answer distribution, and **Bespreek deze vraag op tv** opens a fuller shared review. Group points and completed mini-games also have highlights. The previous highlight and podium remain available. Anonymous votes remain anonymous.
- **Answer history:** After a reveal, from the leaderboard or after the finale, the host can open **Eerdere uitslagen** or **Alle antwoorden terugkijken**, expand an already revealed question and choose **Bespreek op tv**. The TV displays the question, answer counts and percentages, or the correct ranking; the host can page through long answer lists and close the review to return without changing scores. Shared TV reviews never show individual voter identities, even in an open-voting quiz. Mini-games show their saved aggregate summary, not individual attempts. The separate scoreboard follows the shared review; otherwise it displays the most recently revealed answer distribution. Participants can review the full recorded history on their phones after the finale; individual votes there appear only when permitted by the quiz and question privacy settings. The owner's session history retains the same recap. Older sessions may lack distributions; the UI says so rather than inventing them.
- **Profile photos:** Players can optionally choose a photo or take a selfie before joining. The browser center-crops and recompresses it into a JPEG of at most 128 pixels and 2 KB of base64, removing original metadata. The server enforces format, dimensions and metadata restrictions. Photos are visible to people with room access, stored only with the room and removed with the session under the existing retention policy. Emoji avatars remain available. No external image hosting or new Azure service is required.
- **Answer display and reveal animations:** Under **Weergave en onthulling** the quizmaster picks, per quiz, how answer options look while voting (**Klassiek**, **Spelshow**, **Zeepbellen**, **Gezocht**, **Arcade**, or **Verrassing**) and how the result is unveiled (**Balken**, **Drumroll**, **Wedstrijd**, **Podium**, **Kaarten omdraaien**, **Fruitkast**, or **Verrassing**). **Speel onthulling af** previews it in the editor. Each question can override the quiz default under **Weergave en onthulling van deze vraag**; minigame and ranking questions always use the standard look. **Verrassing** picks a style per question, and every device sees the same one. Classic and bars stay the default. The animation only decorates the reveal: the written winner, the scores and who is eligible to see what are unchanged, the written result appears when the animation ends (about 3 seconds), and **Animatie overslaan** skips it. Devices with *reduce motion* skip the animation and show the result at once. A reveal is only staged when there is a winner or correct answer to unveil; ranking questions and questions without votes show their normal result.

## Verify and publish a package

```powershell
npm run build
dotnet build server
npx playwright install chromium
npm test
dotnet publish server -c Release -o .artifacts\publish
az bicep build --file infra\main.bicep --stdout
```

Playwright starts its own emulator, server, and browser preview on separate ports, and never uses your Azure subscription. The publish package includes the compiled frontend in `wwwroot`, so the API and UI share one origin.

## Deploy to Azure from GitHub

The template provisions a Linux App Service **Basic B1** plan and a Standard LRS storage account. It uses App Service Authentication for the quizmaster and the app's managed identity for Azure Tables. Azure charges for the App Service plan while it exists. Confirm your subscription, region, and budget before provisioning.

### One-time Azure bootstrap

1. In the subscription's Microsoft Entra tenant, register a **single-tenant web app** for quizmaster sign-in and create a client secret for App Service Authentication. Where necessary, invite the intended host into the tenant as a guest and use that tenant's **user object ID**, not the email address. No Microsoft Graph permissions are needed by Roundmates.
2. Sign in to Azure CLI and target the intended subscription explicitly. Use an account that can provision the resource group and grant Azure RBAC roles.

   ```powershell
   $subscription = '<subscription-id>'
   $group = '<resource-group>'
   az group create --subscription $subscription --name $group --location westeurope
   $env:FRIENDSQUIZ_AZURE_APP = '<globally-unique-app-name>'
   $env:FRIENDSQUIZ_ENTRA_CLIENT_ID = '<quizmaster-app-client-id>'
   $env:FRIENDSQUIZ_HOST_OBJECT_IDS = '<host-object-id>[,<another-host-object-id>]'
   $env:FRIENDSQUIZ_ENTRA_CLIENT_SECRET = Read-Host -MaskInput 'Quizmaster app client secret'
   az deployment group create --subscription $subscription --resource-group $group --parameters infra\main.bicepparam
   Remove-Item Env:\FRIENDSQUIZ_ENTRA_CLIENT_SECRET
   ```

3. In the sign-in app registration, set the Web redirect URI to the Bicep `appUrl` output followed by `/.auth/login/aad/callback`. Enable **ID tokens** under **Authentication → Implicit grant and hybrid flows** for the App Service's `code id_token` request. Do not enable implicit access tokens.

   Do not commit the sign-in secret. It is an App Service setting, not a workflow credential. Rotate it before it expires. App Service Authentication must remain enabled in production; the app relies on its validated identity headers, then checks the tenant and allowlisted host object ID.

### GitHub deployment

1. Create a **separate** Microsoft Entra deployment identity with a [GitHub OIDC federated credential](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect). Run `gh api repos/<owner>/<repository>/actions/oidc/customization/sub --jq .sub_claim_prefix` and append `:environment:production` to the returned prefix. Repositories with immutable subjects include the owner and repository IDs; legacy repositories use `repo:<owner>/<repository>`. Set the audience to `api://AzureADTokenExchange`. Grant **Website Contributor** on the Roundmates App Service only. Infrastructure RBAC remains part of the one-time bootstrap.
2. In GitHub, create a `production` environment, restrict deployments to `main`, and configure an approval if available. Add environment secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID` for the deployment identity. Set environment variables `AZURE_WEBAPP_NAME` to the provisioned web app name and `AZURE_WEBAPP_URL` to the Bicep `appUrl` output.
3. On `main`, run **Actions → Deploy Roundmates → Run workflow**. The workflow verifies the app, deploys over OIDC without a publish profile, and checks room storage readiness and the installable app assets. Open `/?host=dashboard` to sign in and use the quiz library. The regular join page remains anonymous.

### Operational checks

- `GET /health` checks that the API process responds; it does not contact storage.
- `GET /health/ready` checks that the app can read the room table. It returns `200 Ready` or `503 Not ready`, without exposing storage details. This is a read-only dependency check, not a gameplay or write test.
- For an external availability monitor, use `/health/ready` at a cadence below its limit of 12 requests per minute per source. Azure alerting is not configured automatically. To diagnose failures, check the App Service application logs for `room-storage`.

### Custom domain

The owner approved one domain at about EUR 10.93/year (US$11.99 listed by App Service Domains, before tax). The recommended pick is `roundmates.nl`. It is **not bought yet**: registration needs the owner's own contact details (name, address, postal code, city, phone and email), which must be typed by the owner and are never committed. A domain contact JSON uses the template format below; keep it outside the repository and delete it afterwards.

```json
{
  "name_first": {"value": "…", "required": true}, "name_last": {"value": "…", "required": true},
  "email": {"value": "…", "required": true}, "phone": {"value": "+31.612345678", "required": true},
  "address1": {"value": "…", "required": true}, "city": {"value": "…", "required": true},
  "state": {"value": "…", "required": true}, "postal_code": {"value": "…", "required": true},
  "country": {"value": "NL", "required": true}
}
```

```powershell
$group = 'rg-friendsquiz-prod'; $app = 'friendsquiz-basvb1992'; $domain = 'roundmates.nl'
az appservice domain create -g $group --hostname $domain --contact-info "@$env:TEMP\domain-contact.json" --dryrun   # price check, buys nothing
az appservice domain create -g $group --hostname $domain --contact-info "@$env:TEMP\domain-contact.json" --accept-terms --privacy true
```

After the purchase, add the DNS records in the domain's Azure DNS zone (an `A` record to the web app's inbound IP and a `TXT` record `asuid` with the app's custom-domain verification ID), then bind and secure the host name:

```powershell
az webapp config hostname add -g $group --webapp-name $app --hostname $domain
az webapp config ssl create -g $group -n $app --hostname $domain            # free App Service managed certificate
az webapp config ssl bind -g $group -n $app --certificate-thumbprint <thumbprint> --ssl-type SNI
```

Then update everything that names the old origin: add `https://roundmates.nl/.auth/login/aad/callback` as a Web redirect URI in the sign-in app registration (keep the `azurewebsites.net` one), set the GitHub environment variable `AZURE_WEBAPP_URL`, and set `FRIENDSQUIZ_PUBLIC_ORIGIN` if direct email invitations are enabled. Cast receiver URLs (see [docs/chromecast.md](docs/chromecast.md)) must use the new origin too. The Azure DNS zone and the managed certificate may add small monthly or per-query costs; check the Azure pricing page before buying.
