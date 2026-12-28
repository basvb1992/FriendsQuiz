# Roundmates

[![Verify Roundmates](https://github.com/basvb1992/FriendsQuiz/actions/workflows/verify.yml/badge.svg)](https://github.com/basvb1992/FriendsQuiz/actions/workflows/verify.yml)

**A quiz game for groups of friends.** Formerly Friends Quiz; existing room links, browser identities, exported template versions, accounts and Azure resource names remain compatible. The product name changes, not the underlying storage keys or API authentication headers.

A mobile-first party game where friends decide the winning answer. The public home introduces the game for friends' gatherings throughout the year; prepare quizzes in the host library, invite players by QR code, and optionally open the synchronized TV screen. A quizmaster account requires an administrator's invitation or approval; players do not need an account, but can optionally leave an email address after a quiz (see [Email opt-ins](#email-opt-ins)).

On the hosted HTTPS site, use your browser's **Install app** or **Add to Home Screen** menu where supported. The shortcut opens the Roundmates home page, not a private room. Installation is optional and a connection is still required to play.

## Share the promotional website

The root `/` is the mobile-first promotional onepager; `/ontdek/` serves the same content as a second Vite entry on the existing App Service. Share the root link before a quiz night. The page explains what the game is, how an evening runs in three steps, the four question types with their scoring rules, the twelve mini-games with their durations, the answer styles and reveal animations, what quizmasters and the administrator can do, and what Roundmates does *not* do (a Chromecast receiver exists but is not yet registered or tested on a real device, no AirPlay beyond screen mirroring, no offline play, no automatic translation of user-authored quizzes, tested with simulation rather than at a real event). It also has a participant checklist, a share button, an FAQ about privacy, retention and reconnecting and, at the bottom, an optional [news sign-up](#email-opt-ins). Dutch, English and Spanish are supported, with saved light or night appearance presets; there is no autoplay and no tracking, and sharing uses the native share sheet with a clipboard fallback and explicit error messages.

The drinking-game evening (the social edition, 18+) has its own one-pager at `/borrel/`, a third Vite entry on the same App Service, so its content stays off the regular page. A pill at the top of both pages, **Borrelspel (18+)** on the regular page and **Gewone quiz** on the social one, switches between them, and each footer links to the other; the regular page only keeps a pointer FAQ. The social page explains the evening in three steps, the three moods with their rituals, the house rules and an FAQ in Dutch, English and Spanish. Its button opens the existing quizmaster dashboard with the template chooser already on the social topic (`/?host=dashboard&topic=social`), so hosting, editing and languages stay in the shared screens.

Share the [participants' guide](/#deelnemers) or [quizmaster guide](/#quizmastergids) directly. Both are public sections on the same site; their share buttons create clean links without room codes or TV credentials.

**Inloggen** links to the existing same-origin quizmaster login, not a new identity system. **Meedoen** opens the existing room-code form; sharing the guide does not share a room credential. The app and promotional page share browser storage only for the existing language preference and normal app sign-in.

### Languages

Use the flag buttons at the top of the website, introductory screens and personal room screens to choose **Nederlands**, **English** or **Español**. The choice is stored as `friendsquiz:language` in that browser and takes effect through a page reload; your existing room identity is retained. Participants choose their interface language independently. The quizmaster selects the **quiz language for TV and scoreboard** in the quiz editor; the shared TV, Chromecast receiver and scoreboard follow that setting instead of the TV browser's preference. New blank quizzes start in the host's interface language. Old quizzes without a language default to Dutch; edit and save them to select another language. A running session keeps its quiz snapshot: start a new session to use a changed quiz language. Dutch remains the default and unsupported saved values fall back to Dutch.

Spanish covers the website and guides, quiz library/editor, administrator tools, invitations, game controls, mini-game rules and clues, conversation starters, TV, scoreboard, shared answer review and finales. The built-in library templates and 50-question example are available in Dutch, English and Spanish; the library's quiz-language filter is independent of the interface language. Existing/custom quiz titles, questions, answers, names and media remain as authored; changing either language setting does not translate or rewrite them. Previously recorded demonstration videos retain their original language. New interface translations require all three arguments to `tr(nl, en, es)`; legacy mini-game feedback recovers built-in translations without changing scored results.

Run `npm test -- --grep 'Spanish|direct invitation email'` for the Spanish-focused browser regression, including publishing all 29 templates and the 50-question sample, language persistence, invitation errors, and a complete game with ten independent player windows plus host, TV and scoreboard. The narrowest phone is 320 pixels wide and the TV is 1280 by 720; this is a browser simulation, not native-speaker or real-device validation.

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
- [docs/borrelquiz.md](docs/borrelquiz.md): social-game research, the nine social templates and three moods, the separate `/borrel/` page, house rules and browser rehearsal.
- [docs/expert-review-roundmates.md](docs/expert-review-roundmates.md): ten-perspective review, improvements and remaining limitations.
- [docs/hosting-research.md](docs/hosting-research.md): official-app research and the host/participant facilitation pack.
- [BEOORDELING.md](BEOORDELING.md): the architecture and marketing assessment.

## Customize the appearance

Administrators can open **Huisstijl aanpassen** in the quiz library. Choose a preset or set background, panel, text, secondary text, accent, accent-text and border colors; select Segoe UI, Georgia or Trebuchet MS, corners from 0 to 24 pixels and comfortable or compact spacing. The scoped preview does not change visitors' pages. **Huisstijl opslaan** persists the global settings in the `FriendsQuizSettings` Azure Table. Existing open pages do not receive a live appearance update. Quiz-specific neon, classic, high-contrast and Lounge themes keep their own colors on host and TV screens.

The homepage and participant view default to light, independently of the device's system setting. Participants can choose **Weergave → Licht / Donker** beside their name when joining, and change it again in the in-game menu. The homepage has the same choice. It is saved in that browser, not sent to the server, and does not change anyone else's screen. On the homepage and participant screens the chosen light or dark palette takes precedence over quiz and administrator colors; administrator font, corner and density settings still apply.

The quiz editor also offers **Late night**, **Huisfeest** and **Retro TV** style presets, each previewed on phone and TV before it is applied. Applying one changes the quiz theme and its default answer/reveal styles; question-specific overrides remain intact. The high-contrast theme, reduced-motion behavior and administrator appearance are not replaced, and custom CSS is not supported.

Only administrators can write `/api/host/appearance`; same-origin checks and the current `If-Match` version are required. `/api/appearance` is public and not cached. A concurrent change requires refreshing before saving again. Invalid fonts/colors and insufficient contrast are rejected by the server: text requires at least 4.5:1, and the accent against the background and panels at least 3:1. **Standaard herstellen** prepares a reset that still requires saving. Arbitrary CSS, scripts and externally loaded fonts are not supported.

Small accent labels and links use a readable text color when a custom accent is suitable for controls but not for text. Success/error colors adapt to the saved palette. Quiz themes keep their own colors, including nested phone/TV previews. Submitted answers remain legible: the selected choice has its own marker rather than fading the other choices. Bubbles grow to keep wrapped answers and selection markers inside their background; the TV layout fits four standard choices beside the join panel.

Run `npm test -- theme-contrast.spec.ts` for the rendered contrast matrix across all five quiz themes, host/player/TV screens, answer styles, mini-games, results and management pages. It checks WCAG AA text contrast (4.5:1 for normal text, 3:1 for large text); gradient backgrounds need screenshot-based checks in addition to axe. This is a browser regression, not a complete accessibility certification or a physical-TV assessment.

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
4. Choose **Nieuwe quiz**, load the 50-question example, or select **Kies een quizsjabloon**. The **Quiztaal** filter selects Dutch, English, Spanish or all languages independently of your interface language; **Onderwerp** filters the 29 examples per language: five for each of the four regular topics and nine for the social edition. Every template has three rounds with nine questions, or twelve for the social edition. The 50-question example is also available in each language in the chooser. Each opens as an editable copy and isn't saved until you save or publish it. You can change its visual theme independently of its topic. Then choose **Publiceren → Spelen**. In the lobby, choose **Open tv-scherm** and have players join.

To try separate phones on a trusted local network, run `npm run dev -- --host 0.0.0.0` and open the host view at the computer's LAN IP instead of `localhost`. The QR code uses the host page's address. Do not expose the development preview publicly. Use separate browser profiles if testing multiple players on one computer.

## How it works

### New social games and privacy

- The social edition offers up to fourteen optional, score-free rituals under **Meer opties > Borrelrituelen (18+)**. The **Sfeer van de avond** chosen in the editor decides how many: **Gezellig** (eight: a fictional toast, experience prediction, dilemma, funny greeting, cafe fantasy, saying cheers without a drinking instruction, a water round and an agreement on getting home safely), **Speels** (eleven: adds compliments, two truths and a lie about a made-up character and a banned word) and **Gewaagd** (fourteen: adds hot takes, red and green flags and a restaurant review of the evening). A bolder mood only adds rituals, stays mild, and the server refuses a ritual above the chosen mood. Phones and TV stay synchronized; reloading restores the activity and the next question clears it. No participation or consumption tracking, penalties, timer or points; alcohol-free or no drink works too.
- **Prijsgevoel** estimates a fictional item's price from a base price, extra and discount. Errors within 10%, 25% or 50% earn 3, 2 or 1 base points; larger errors earn zero. **Bliksemrangschikking** orders three historical events with arrow buttons: three correct positions earn 3 base points and one correct position earns 1. Existing multipliers and jokers apply. The owner of an attempt sees the target price or correct timeline only after reveal; host and TV see aggregate participation and points.
- The per-question **Geen persoonlijke uitlichting bij deze vraag** checkbox hides voter names, voter avatars and personal callouts, including the answer recap. Answer names and the scoreboard remain visible and scoring is unchanged. It cannot weaken quiz-wide anonymity; imports and old quizzes keep existing defaults.
- After the finale, explicitly copy an **anonymous evening card** containing only player and question/game counts, combined points and the public Roundmates link. No quiz title, names, answers, individual scores or room credentials. Clipboard errors are visible and the text remains selectable.

- **Authoring:** the host library supports up to 12 rounds and 60 questions per quiz, drafts, publishing, previews, duplication, themes, and drag-and-drop or keyboard-accessible move buttons. Quiz owners can share a quiz with another active quizmaster for co-editing. If another editor saves first, your work stays in the editor: choose **Bewaar mijn versie als concept** to save an independent draft in your own library, or **Laad nieuwste versie** to discard your unsaved edits after confirmation. Editing a template does not change a session already created from it.
- **Question types:** use player names or a custom majority poll, mark a correct trivia answer, collect moderated open answers, or ask players to arrange 3–6 items. A ranking scores only when the entire order is correct. Optional trivia speed scoring adds one point for a correct answer submitted in the first half of the voting time, before multipliers. Pausing does not count against that time.
- **Reveal and finale moments:** after a majority or trivia question the phone shows a **Jij vs groep** card (**Met de groep** or **Eigenwijs**; **Goed** or **Helaas** in trivia). In open-voting rooms the reveal shows who voted for what as small faces, and a single person who picked an option alone is named once (**Buitenbeentje**), at most twice per player per evening. Anonymous quizzes show none of this and never store who voted for what. Leaderboards read ties as shared places (competition ranking, so 1, 1, 3), show rank movement as text, and mark your own row. The finale opens with **Jouw avond** (place, points, percentage with the group, number of bold picks) before the podium of avatar circles with shared steps for ties.
- **Optional extras:** the editor can enable audience reactions between questions, a playful hidden duck with no points, and a comeback mention on the final podium. A separate scoreboard in the room menu shows only results and scores already revealed; its screen key grants access to the room's TV view as well, so share the link only with trusted people. The key stays in the link fragment rather than the query string. Table headings, ranks and points stay on one line on narrow screens; long player and team names wrap without truncation.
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

The nine social examples per language are **Borrelavond (18+)**, **Borrel: de huiskamerclub (18+)**, **Borrel: op avontuur (18+)**, **Borrel: café op de hoek (18+)**, **Borrel: de finale (18+)** (mood **Gezellig**), **Borrel: speelse keuzes (18+)**, **Borrel: feestkenners (18+)** (**Speels**), **Borrel: late avond (18+)** and **Borrel: hete meningen (18+)** (**Gewaagd**), with English and Spanish titles in those languages. They have different questions, not just renamed copies, and each template sets its own mood. The mood is stored as `socialLevel` (1–3, default 1 for older quizzes) and survives saving, duplication and template import/export.

In **Kies een quizsjabloon**, select **Gebruik Borrelavond (18+)** for twelve editable questions: who fits the prompt, experience predictions, dilemmas and an invented toast. Alcohol-free participation works identically; the game never awards points for drinking or prescribes drinking penalties or quantities.

The **Borrelspel (18+)** checkbox is independent of **Thema → Lounge**. It adds house rules to the editor, lobby and room menu without rewriting existing questions or changing scoring. Enabling it switches voting to anonymous; the host can deliberately choose open voting afterwards. Lounge adds a dark-blue, mint and cream palette to phone and TV views, even in a regular quiz. Settings survive saving, duplication and template import/export. The 18+ label describes the intended audience, not verified ages.

For experience prompts, predict the group's answer rather than disclose a personal fact. Players may let questions expire without losing existing points; the quizmaster can pause, close a question or stop the evening. Agree on boundaries and do not pressure anyone. See the [research and organizer guide](docs/borrelquiz.md). Run `npx playwright test tests/borrel.spec.ts tests/borrel-page.spec.ts` for the twelve-question, ten-player rehearsal and the checks of the moods, the rituals and the separate `/borrel/` page.

## Background and lobby music

Every lobby offers the original **Aan tafel / At the table** Roundmates melody,
a quiet 16-second instrumental loop. No third-party recording or streaming
subscription is needed. In the quiz editor under **Muziek tijdens het wachten**,
the quizmaster chooses the default, a custom direct public HTTPS audio link,
an external Spotify playlist link, or no music. Saving, duplication and template exports preserve that choice.
Under **Meer opties > Wachtmuziek instellen**, the host can override it for the
current room, including during the quiz; this does not edit the saved quiz.

Select **Speel wachtmuziek** on either the TV or the quizmaster's device, not
both. Participant phones never start music. Browsers require a deliberate click:
neither selecting a track nor a remote host action starts sound on the TV.
Playback has its own pause and volume controls and is separate from quiz sound
effects, which can play over the quiet loop. Music continues across quiz phases,
including pauses and the final scores. It stops after a track change, on reload, on leaving the
page, or when the page becomes hidden. Returning requires another click.

Custom tracks are fetched directly by the selected browser only after clicking
play, not by the server. Use audio you have permission to play and a format your
device supports (MP3 or PCM WAV are common choices). Spotify/YouTube page links
are not audio files. Playback failures are shown explicitly; replace the link,
choose the default or continue in silence. No uploads or synchronized playback
across devices are implemented.

Spotify links are bookmarks, not a streaming integration. Paste an
`https://open.spotify.com/playlist/...` link or `spotify:playlist:...` URI.
Roundmates stores a canonical playlist link, without sharing it with participants
or making background Spotify requests. **Open playlist in Spotify** opens Spotify
in another tab; playback, account requirements and volume are controlled there,
not by Roundmates. Selecting this option does not also play the default loop.
With no configured playlist/custom audio, the original melody is the default;
it still needs a click, and **Geen muziek** remains an explicit opt-out.
No Spotify SDK, embedded player, audio extraction or automatic mixing is used:
[Spotify's widget terms](https://developer.spotify.com/personal/documentation/embeds/terms)
(section IV, games/trivia) require written approval for Spotify content inside games.

Regenerate the original audio with `npm run music:assets`; the source composition
and synthesizer are in `scripts/render-lobby-music.mjs`. Focused browser tests:
`npm test -- hosting.spec.ts room-effects.spec.ts`.

## Music fragment questions

In an editor round, choose **Muziekvraag toevoegen / Add music question**. This
adds a draft trivia question: enter the prompt, at least two answers, the correct
answer and a single YouTube video link. **15-second music fragment** is enabled
automatically. A timestamp such as `?t=42` or `?t=1m30s` is copied into the start
field; change it if needed. Existing **Audio** or **YouTube** questions can enable
the same option. The start must be a whole number from 0 to 7200 seconds; playback
ends at start + 15 seconds. Normal media questions keep their existing behaviour.

No excerpt file is created, downloaded or stored. YouTube uses its official IFrame
Player API (`cueVideoById`, `loadVideoById`, `startSeconds`, `endSeconds`) inside a
visible privacy-enhanced embed. Direct audio uses the browser media player with a
bounded media fragment and an additional playback-position check. Use music you
have permission to play; 15 seconds is not a general copyright exemption.

1. Open the music question: its answer timer starts **paused**.
2. On the paired TV select **Prepare music on this TV**. Nothing plays automatically.
   YouTube preparation loads Google's player and shares device data; the UI links
   its terms and privacy policy. Alternatively prepare the quizmaster's device.
3. The quizmaster selects **TV screen** or **This device** and presses **Play 15 seconds**.
   The request is room-scoped and only the quizmaster can send it. No authentication
   tokens are sent to YouTube; player phones receive neither the source URL nor a player.
4. Select **Resume** to open voting. Replay and Stop do not change votes or scores.
   Pause, closing voting, revealing, advancing or finishing stops playback.

Some browsers require another **Play fragment here** click on the playback device;
remote control cannot grant browser autoplay permission. A refreshed or late-arriving
TV does not replay an old request automatically: ask the host to replay. Prepare and
rehearse on the actual TV/browser. Native lobby music pauses during this question and
does not resume automatically; pause any external Spotify playback yourself.

**Provider limitations:** YouTube must remain visible, including its title, branding,
controls and advertisements. These can reveal the answer. Embedding, age, territory,
ads, buffering and keyframe seeking affect playback; a clean, sample-exact 15 seconds
is not guaranteed. For blind guessing use a permitted direct audio file (MP3/PCM WAV)
of sufficient length, not a streaming-service web page. The source must support
seeking (normally through HTTP byte-range responses). If the selected start position
cannot be reached, the player reports an error rather than playing the wrong excerpt.

**Why not Spotify/Hitster integration?** Spotify's published developer policy explicitly
prohibits games including trivia quizzes; Premium does not remove this restriction.
Its Web Playback SDK would also require Spotify OAuth and Premium on the playback
device. There is no documented song-link parameter that grants an arbitrary 15-second
clip. Hitster's existence is not permission for another app. Spotify remains an external
playlist bookmark, not an embedded quiz provider; a Spotify partnership/approval and
the applicable music rights would need separate investigation before adding it.

Official references:
- [Spotify developer policy](https://developer.spotify.com/policy), section III.2.
- [Spotify Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk).
- [Spotify response about Hitster-like board games](https://community.spotify.com/t5/Spotify-for-Developers/use-of-the-API-for-a-board-game/td-p/6731152).
- [YouTube start/end parameters](https://developers.google.com/youtube/player_parameters).
- [YouTube IFrame player API](https://developers.google.com/youtube/iframe_api_reference).
- [YouTube minimum functionality](https://developers.google.com/youtube/terms/required-minimum-functionality).
- [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies).

No Azure resources, API keys, new subscriptions, Spotify/Google OAuth or additional
packages are needed. The implementation is local until explicitly deployed.

## Mini-game library

In each editor round, open **Minigame toevoegen**, choose a game and insert it before the first question, after any question, or at the end. Use the existing up/down buttons or drag handle to reorder it. A slot's **Vraagtype → Minigame** also converts an existing question. Mini-games survive saving, duplication and version-1 JSON template exports/imports; the 60-slot quiz limit includes them. Authorizing a quizmaster does not require giving them administrator-only account or appearance privileges.

Each mini-game question has its own **Basis**, **Standaard** or **Uitdagend** selector. The editor explains the selected variant in Dutch, English or Spanish; the same choice and explanation appear during play. Standard preserves the original rules for older quizzes. Levels change each game's actual challenge (such as board size, number of steps, memory time, move limit or scoring tolerance), not just its label.

| Game | Interaction | Default duration |
| --- | --- | --- |
| Banaanreflex / Banana reflex | One tap after a randomized signal; false starts score zero | 30s |
| Zeven seconden zen / Seven seconds of zen | Stop a hidden stopwatch near seven seconds | 30s |
| De gekke optocht / The silly parade | Memorize objects, then repeat their order | 60s |
| Kleurkolder / Color chaos | Choose ink color rather than the misleading word | 60s |
| De vreemde eend / The odd duck | Find subtle differences across randomly selected monochrome patterns | 75s |
| Eend meppen / Duck-a-tap | Hit the moving duck rather than empty holes | 45s |
| Sokkenchaos / Lost socks | Find memory pairs before you run out of flips | 90s |
| Verdwaalde feestganger / Lost party guest | Navigate a generated maze within the move limit | 90s |
| Kofferkomedie / Luggage shuffle | Reorder illustrated suitcases with weight tags on a baggage belt using accessible move buttons | 60s |
| Broodje bizar / Absurd sandwich | Assemble imaginary ingredients following a silly recipe | 60s |
| Prijsgevoel / Price sense | Estimate a fictional price from base price, extra and discount | 45s |
| Bliksemrangschikking / Lightning timeline | Order historical events from earliest to latest with arrow buttons | 60s |

The level selector changes each game as follows:

| Game | Basis | Standaard | Uitdagend |
| --- | --- | --- | --- |
| Banana reflex | 2.5–5s signal delay | 2–4s | 1–2.5s |
| Seven seconds of zen | ±1.5 / 2.5 / 4s scoring windows | ±0.7 / 1.4 / 2.5s | ±0.35 / 0.7 / 1.2s |
| Silly parade | 4 items, 8s to study | 6 items, 5s | 8 items, 3.5s |
| Color chaos | 4 prompts | 8 prompts | 12 prompts |
| Odd duck | 6 patterns on 3×3 | 10 on 4×4 | 12 on 5×5 |
| Duck-a-tap | 3×3, duck stays 3–5s | 4×4, 1–5s | 5×5, 1–3s |
| Lost socks | 3 pairs / 12 flips | 6 / 24 | 8 / 32 |
| Lost party guest | Up to 100 moves | 80 moves | 45 moves |
| Luggage shuffle | 5 suitcases | 8 | 10 |
| Absurd sandwich | 5 ingredients | 8 | 10 |
| Price sense | 3/2/1 points within 15/35/60% | 10/25/50% | 5/15/30% |
| Lightning timeline | 2 events | 3 | 5 |

Opening a mini-game first pauses for an explanation without starting the clock: participants see the full rules and selected level on their phones, while the TV shows a clearly labelled, illustrative example unrelated to any player's actual board. The quizmaster explains the game and selects **Start minigame**; each eligible player then selects **Start mijn spel**. The example disappears and the real individual game appears only after these starts. A short reminder stays visible during play, and each game has its own illustration and board style. There is one persisted attempt per player per slot, not unlimited retries. Reloading the same browser restores it. TV viewers and nonparticipating hosts see only the instructions and completion count, never other players' boards or pre-reveal points. The seven-second game hides the timer on all screens. Color chaos requires color recognition; hosts can omit it for groups where that is unsuitable. All games use touch/keyboard buttons rather than requiring dragging, sound or physical challenges.

Luggage shuffle shows illustrated suitcases with handles, wheels and readable weight tags on a baggage belt. Each suitcase keeps its colour when moved; colours and shapes do not indicate the correct order. Arrow buttons work with touch and keyboard, with a highlighted moved suitcase and a localized position announcement. The briefing and TV show decorative luggage only, never a player's weights. Reorder animations follow the optional screen-transitions setting and the device's reduced-motion preference.

The configured active time is 5–180 seconds (at least 15 for the hidden stopwatch and parade). It starts when the host starts the mini-game after the briefing. Pause/resume freezes attempt timing, but a hard five-minute wall-clock deadline from that start includes subsequent pauses and survives persistence/restarts. Expired/closed slots reject further actions; reveal awards points exactly once. Ending the entire quiz early never awards an unrevealed slot.

Scores are 0–3 **base points**. In the parade, color, odd-object, duck, pair, suitcase, sandwich and timeline games, all required answers/pairs/positions correct gives 3; at least 70% gives 2; at least 30% gives 1; otherwise 0. Correct progress also counts if time expires or a player finishes early. Banana reflex, stopwatch and price-estimation scoring windows vary by the selected difficulty; the editor shows the exact rules. Maze completion gives 3 within four moves of the shortest route, 2 within twelve, otherwise 1; an unfinished maze gives zero.

Round multipliers, question/finale doubling (not stacked) and an optional joker committed at **Start mijn spel** apply to earned base points. No unanimity or trivia speed bonus applies. Individual and team totals share the normal scoreboard. Revealed mini-game recaps report attempts, completions and total awarded points, not fabricated votes or majority winners. Attempts do not inflate the evening's vote count.

Price sense presents a fictional item and a receipt: add the extra charge to the base price, then subtract the discount. An example in the briefing explains the calculation; the receipt never calculates the answer for the player. Submit one integer amount from 1 to 500 euros, once. After reveal, the attempt's owner sees the correct price, their answer and the difference; other players and the TV cannot see those private values. Raw attempts are discarded and private feedback is cleared at the next question or when the game finishes.

`GET /api/host/minigames` returns the authenticated host catalog, including the three localized difficulty descriptions for each game. Room-scoped `POST /api/rooms/{code}/minigame` accepts a slot number, expected step and legal start/tap/choice/estimate/permutation/finish action; for the moving duck it also verifies the server-issued movement time so a stale tap cannot score. The server never accepts a client score. Stale or duplicate actions fail with 409. A per-room-credential limit allows 120 actions per minute without penalizing everyone behind the same Wi-Fi IP. Private moves refresh their sender; only completion changes trigger room-wide notifications. These are friendly party games, not bot-proof competitive contests: a determined participant can inspect information delivered to their own browser.

## Assistmate (AI quiz helper for quizmasters)

Signed-in quizmasters see a floating **Assistmate** button (with a localized quiz-helper label). It opens a chat that knows how Roundmates works, suggests questions, can turn a request into a complete **draft** quiz and can **change a quiz that was opened in the editor and has not been started**. A draft is validated with the same rules as the editor, shown as a card, and only becomes a new quiz when the quizmaster chooses **Openen als concept**. The assistant cannot save, publish or delete anything and never browses the quiz library: it only proposes, and the quizmaster decides what is stored. It only sees the quiz open in the editor, and only when the quizmaster leaves **share the open quiz** checked, as text without media addresses. The conversation is kept in the browser tab (`sessionStorage`) and is never logged by the server; the server only logs token counts.

**Changing a quiz that has not started.** With a quiz open in the editor and **share the open quiz** checked, the quizmaster can ask for a change ("make the questions harder", "replace question 3", "add a round about food"). The model reads the quiz as a numbered outline (settings, rounds, questions and answers) and may answer with a revision instead of a new draft. A revision names the rounds and questions to keep by number and only gives new content for what changes, so everything it does not mention stays as it is, including media, answers, correct answers, times and bonus settings. The result goes through the same validation as a draft (a published quiz as strictly as the editor requires, a draft as leniently), and a rejected revision is returned to the model with the reason so it can correct itself.

- **Nothing is saved by the assistant.** The answer is a card that lists what changes (**Wat verandert er?**, for example "Ronde 1, vraag 1 “Welk dier hoor je?”: tekst, tijd 20 → 30 s", plus new and removed questions). **Toepassen in de editor** puts the revised quiz in the editor as unsaved changes. The quizmaster reviews it and saves it as a draft or publishes it, so the usual **Niet opgeslagen** state, the warning before discarding and the version check against overwriting another editor's work all apply. If the quiz changes after the proposal, the card is marked as outdated (**De quiz is veranderd sinds dit voorstel**) and the question has to be asked again.
- **A quiz that was started is never changed.** A saved quiz is locked as soon as a quiz night of it moved past the lobby (a room that is only waiting for players does not count), so results always match the questions the players saw. A room opened from the library stores the id of its quiz; rooms from before that was recorded are recognised by quiz title and the account that opened them. Deleting the session, or the automatic cleanup of old sessions, unlocks the quiz again. The assistant is told why a quiz is locked and points to **Dupliceren** in the quiz library, because a copy can always be changed. A quiz that was deleted or is no longer available to the account is locked in the same way, since there is nothing left to revise. This is a product safeguard for consistent results, not a security boundary: quizmasters can always change their own quizzes in the editor. A new quiz that was never saved is always open for revision.
- **Limits.** The assistant can change the title, language, theme, the rules (anonymous votes, double finale, jokers, teams, answer and reveal style, social mode and its mood), and the rounds with their questions. It cannot read, change or add media, and the settings it does not know (host votes, mascot, reactions, comeback spotlight, lobby music, bonus finale) are preserved. A quiz that is too large to hand over in one go (an outline of about 40,000 characters) is not revised. A revision counts as one question towards the daily allowance.

It uses an Azure OpenAI chat deployment of **gpt-5-nano**, the cheapest generally available chat model: about USD 0.05 per million input tokens and USD 0.40 per million output tokens, so a typical question costs a fraction of a cent and a full quiz draft at most about half a cent. The app authenticates with its system-assigned managed identity (role **Cognitive Services OpenAI User**); the account has local key authentication disabled, so no key exists.

- `infra/assistant.bicep` provisions the Azure OpenAI account, the model deployment and the role assignment for an existing App Service: `az deployment group create -g <resource-group> --template-file infra/assistant.bicep --parameters appName=<app>`. `deploymentSku` defaults to `GlobalStandard` (cheapest; processing may happen in any Azure region). Use `DataZoneStandard` (about 10% more) to keep processing in the EU data zone. `capacity` (thousands of tokens per minute) is also a hard spending ceiling.
- Set the App Service settings `FRIENDSQUIZ_ASSISTANT_ENDPOINT` (the template's `endpoint` output, HTTPS) and `FRIENDSQUIZ_ASSISTANT_DEPLOYMENT` (its `deployment` output). Leave both unset to hide the assistant. A partial or invalid pair stops the app at startup. For local development the assistant uses your `az login` identity; the Playwright suite points it at a loopback mock in `tests/support/mock-assistant-model.mjs`.
- Optional settings: `FRIENDSQUIZ_ASSISTANT_REASONING` (`minimal`, `low`, `medium` (default), `high`; live tests showed `low` answers in about 10 seconds but writes weaker trivia, while `medium` takes 10-40 seconds for a full draft). The endpoint also has the usual per-IP rate limit (12 per minute).
- **Daily limits keep the cost predictable.** Every account has its own allowance per UTC day (midnight to midnight), and all quizmasters together have a second one. Both are counted in requests and tokens (prompt plus completion), and a request that would go over either is refused before the model is called. Tokens are the real cost driver, so long conversations are trimmed to about 24,000 characters and a draft that needs several model calls stops once the account's token budget for the day is spent. An account can also have only one question in flight, so parallel scripts cannot multiply its use; the extra request is refused without being counted.

  | Setting | Default | Meaning |
  | --- | --- | --- |
  | `FRIENDSQUIZ_ASSISTANT_DAILY_LIMIT` | 30 | Questions per account per day |
  | `FRIENDSQUIZ_ASSISTANT_DAILY_TOKENS` | 400000 | Tokens per account per day |
  | `FRIENDSQUIZ_ASSISTANT_GLOBAL_LIMIT` | 500 | Questions for all accounts together per day |
  | `FRIENDSQUIZ_ASSISTANT_GLOBAL_TOKENS` | 4000000 | Tokens for all accounts together per day |

  Invalid values stop the app at startup instead of silently removing a limit. The counters are stored in the `FriendsQuizAssistantUsage` Azure Table (partition = UTC day, row = account), so they survive restarts and scale-out; rows older than 35 days are deleted. Only numbers are stored, never conversation content. A refusal is an HTTP 429 problem response with a `code` of `daily`, `tokens`, `global` or `busy`. The chat shows the remaining questions (**Nog 29 van 30 vragen vandaag**), explains the refusal with the time the allowance returns and disables sending while it is used up. `GET /api/host/assistant/usage` returns the account's own allowance.
- **Monitoring for the administrator:** the **Assistmate** tab of the [administrator console](#administrator-console) shows today's questions, tokens, active quizmasters, limit hits and failed questions, a 14-day chart and one row per account. An account is marked **Hoog gebruik** from 80% of either daily allowance and **Limiet bereikt** once a question was refused; the **Opvallende accounts** figure counts both so excessive use stands out. The **Quizmasters vandaag** figure also notes how many quiz proposals (new drafts and revisions) were made. The tab has no conversation content. For the real spending, use Azure Cost Management on the OpenAI account: the tokens shown here are the same ones that are billed.
- The assistant's knowledge is `server/Assistant/knowledge.md`, embedded in the app. **Update it whenever a feature, label or limit changes**, so the answers stay correct.

## Administrator console

The configured administrator controls who may host quizzes from `/?host=admin` (the **Beheerpaneel** link in the quiz library). The console has seven tabs, kept in the URL as `?tab=`:

- **Overzicht:** aggregate counts only: quizmasters, open requests, quizzes, sessions, players, live sessions, new feedback and per-quizmaster activity. It never shows quiz titles, questions, player names, room codes or tokens.
- **Aanvragen:** approve or decline quizmaster requests. Approving activates the account immediately; the applicant signs in with the password they chose. **Aanvragen sluiten/openen** switches the public request form off and on.
- **Quizmasters:** invite, reset, revoke and delete accounts (see below).
- **Assistmate:** usage of the AI helper per day and per account, with the limits and the accounts that are close to or over them (see [Assistmate](#assistmate-ai-quiz-helper-for-quizmasters)).
- **Contacten:** counts of email opt-ins (people who left an address, interest in an account, confirmed, pending and unsubscribed news, mails waiting, origin and language, a 14-day chart), a warning when email is not configured, the two CSV downloads and **Adres verwijderen** for one address (see [Email opt-ins](#email-opt-ins)). Addresses leave the page only through the downloads.
- **Weergave:** the global appearance editor.
- **Activiteit:** the latest 50 account-management actions.

The sign-in screen of the quiz library leads with the account form (**Aanmelden**). Below it, three collapsed sections cover the less common paths: **Uitnodigingscode gebruiken**, **Ik wil een avond organiseren** (the request form) and **Ik ben de beheerder** (administrator key, or Microsoft sign-in in production).

Visitors request access by opening **Ik wil een avond organiseren**, giving a name, a password of at least 12 characters, a short message (10–300 characters) and an optional contact detail. Requests are **open by default**. The app keeps at most 50 open requests (further requests get HTTP 429), the form has a hidden spam trap and a per-IP rate limit, the password is stored only as a hash, and the contact detail is removed when the administrator decides. A pending or declined applicant who signs in with the right password sees a clear "not approved" message; a wrong password or unknown name gets one generic error. Only the administrator can approve or decline.

## Invite a quizmaster

Quizmaster accounts have a unique **Gebruikersnaam / Username / Nombre de usuario** for signing in (3-32 A-Z letters, digits, hyphens or underscores; **no spaces or email addresses**, case-insensitive) and a separate **Weergavenaam / Display name / Nombre para mostrar** (1-60 characters; spaces and accents allowed). Account requests ask for both. Signed-in quizmasters can change their display name under **Mijn profiel / My profile / Mi perfil**; the username stays fixed. Existing accounts without a display name use their username, without migration or changes to ownership. The admin lists show the display name and username together.

The configured Microsoft administrator can open **Quizmasters** in the administrator console (or follow **Inloggen** on the home page to the **Beheerpaneel** link), then create a username, optional display name and a one-time invitation code. The invitee can set a display name when activating the account. If Azure Email is configured, **Verstuur uitnodiging** sends the code and instructions to one recipient; creating or resetting an account never sends email automatically. Azure's send confirmation does not guarantee inbox delivery. Roundmates does not store the recipient address. **Open uitnodigingsmail** opens a draft in your email app, and **Kopieer uitnodiging** copies the instructions. Both remain available without Azure Email.

Share the code and account name privately. It expires after seven days; **Nieuwe code** replaces an unused code. The recipient opens the quiz library, opens **Uitnodigingscode gebruiken**, and chooses a password of at least 12 characters. They then sign in with their account name and password under **Aanmelden**. These accounts use a separate app password, not Microsoft sign-in.

To enable direct sending, link a verified sender domain (Azure-managed or custom) from Email Communication Services to an Azure Communication Services resource. Grant the App Service's system-assigned managed identity access at the Communication Services resource scope, using the [SDK managed identity sample's custom role permissions](https://learn.microsoft.com/en-us/samples/azure-samples/communication-services-dotnet-quickstarts/email-sample-send-email-with-managed-identity/). Set `FRIENDSQUIZ_EMAIL_ENDPOINT` to the Communication Services HTTPS endpoint, `FRIENDSQUIZ_EMAIL_SENDER` to the linked sender address, and `FRIENDSQUIZ_PUBLIC_ORIGIN` to the public Roundmates HTTPS origin with no path or query. Leave all three settings unset to disable direct email. No connection string is required. The same settings also send the confirmation and receipt mails of the [email opt-ins](#email-opt-ins).

For an existing Roundmates installation, `infra/invitation-email.bicep` provisions the email resources, Azure-managed domain, and scoped role assignment separately from the main app template. Use its `endpoint`, `sender`, and `publicOrigin` outputs for the three App Service settings. The template does not update the App Service settings or deploy application code.

Use a quizmaster name such as `quiz-host_1`, not an email address. Names must be 3–32 characters and may contain only A–Z letters, digits, hyphens, and underscores.

Each invited quizmaster owns a separate library and can manage only their own quizzes and sessions, except for quizzes explicitly shared with them by another active quizmaster. Shared editors can update and play the quiz but cannot share or delete its source. Only the configured administrator can create, reset, revoke, or delete quizmaster accounts. **Wachtwoord herstellen** immediately invalidates the account's existing password and sign-ins and creates a new single-use code; the recipient redeems it to set a new password. Revocation blocks library and host-room access without deleting data. After revocation, **Account en gegevens verwijderen** permanently removes the account, its invitations, library, rooms, quiz shares, feedback, and participant data. The name can then be reused for a separate account. The administrator can view the latest 50 account-management actions; records keep the actor ID, account name, action, and timestamp, not passwords or codes.

Keep invitation codes and passwords private. Invitation codes are shown once and only their hashes are stored; password hashes use ASP.NET Core Identity's password hasher. Local sign-in cookies last 12 hours and can be invalidated by an app restart.

## Email opt-ins

Roundmates captures two optional permissions, kept apart: **interest in a future Roundmates account** and **news, tips and offers**. This release only collects and stores them. There is no mailing tool and nothing is sent in bulk; the only mails are the confirmation and receipt mails below. Participant accounts do not exist yet, so the account interest is a list of people to approach once they do.

- **Where people sign up.** After the finale, a participant's phone shows **Bewaar je e-mailadres** (*Save your email address*, *Guarda tu correo*): an email field and two unticked checkboxes, one for an account and one for news. At least one must be ticked. The card is never shown on the TV or the host screen. The website footer, **Blijf op de hoogte** (*Stay in the loop*, *Mantente al día*) on `/`, `/ontdek/` and `/borrel/`, offers only the news opt-in. Both follow the interface language.
- **Kept apart from the game.** The address is not stored with the room, the player's name, the answers or the quizmaster's library, so quizmasters, the host screen and the TV never see it, and deleting a session does not touch it. A record holds the address (lower case), language, origin (`participant` or `website`), times and the consent version (`2026-12-28`; change `ContactRules.ConsentVersion` whenever the wording changes). It lives in the `FriendsQuizContacts` Azure Table under a hash key, so an address never appears in a key, a URL or a log.
- **Double opt-in for news.** A news request stays *pending* until the person clicks the link in the confirmation mail. The link works for seven days after the mail was sent, and an unanswered request lapses after 14 (the address goes with it unless it is also kept for an account). Asking again never counts as new consent: it can only send the link again, at most three mails per request and not within an hour of the previous one. The thank-you message never reveals whether an address was already known.
- **Account interest is not verified.** An address kept only for an account gets a receipt mail with a link to delete it again; asking again re-sends it within the same limits. Verify those addresses before ever mailing that list.
- **Links in every mail.** Each mail links to confirm, unsubscribe and delete all data (`/?contact=confirm|unsubscribe|delete&token=…`, a random per-person token). Opening a link changes nothing, because mail scanners open links too: only a button press on that page confirms, unsubscribes or deletes. Unsubscribing drops an address that was only kept for news; an address that is also kept for an account stays until it is deleted.
- **Retention.** Confirmed news consent stays until the person unsubscribes or deletes the data. An address kept only for an account and an unsubscribed marker (a hash without address) are removed after two years without activity. A cleanup runs every six hours and logs only counts.
- **Sending and limits.** Mails go through a paced outbox (a hosted service that retries with growing pauses, up to five attempts) using the same `FRIENDSQUIZ_EMAIL_ENDPOINT`, `FRIENDSQUIZ_EMAIL_SENDER` and `FRIENDSQUIZ_PUBLIC_ORIGIN` settings as the invitation mails. When they are unset, sign-ups are still stored and the page says plainly that no mail can be sent. `FRIENDSQUIZ_CONTACT_HOURLY_MAIL` (1 to 1000, default 6) caps these mails per hour for the whole app; an invalid value stops the app at startup. **The Azure-managed email domain allows only 5 mails a minute and 10 an hour for the whole subscription**, so keep the default there and link a custom sender domain before raising it (above 10 an hour the pause between two mails shrinks from 12 to 2 seconds). The contact endpoints also allow 20 requests a minute per IP.
- **Administrator.** The **Contacten** tab of the [administrator console](#administrator-console) shows counts only. Addresses leave the page through two CSV downloads: **Nieuwslijst** (confirmed news addresses only) and **Accountlijst** (everyone interested in an account, unverified). A cell that starts with `=`, `+`, `-` or `@` is prefixed with an apostrophe so spreadsheets do not run it, but the file is still personal data: store it securely and delete it afterwards. **Adres verwijderen** erases one address with all its consents for a data-erasure request. Quizmasters and visitors get HTTP 403 from these endpoints.
- **API.** `POST /api/contacts` takes `email`, `language`, `source`, `accountInterest`, `marketing` and a hidden `leaveEmpty` spam trap. `POST /api/contacts/confirm`, `/unsubscribe` and `/delete` take a `token`. For the administrator: `GET /api/host/admin/contacts`, `GET /api/host/admin/contacts/export?audience=marketing|accounts` and `POST /api/host/admin/contacts/delete`. Every POST needs the same-origin `X-FriendsQuiz-Request: 1` header. Only in Development does the sign-up answer carry the link token (`devToken`), so browser tests can follow a link without an inbox; the Playwright suite blanks the email settings and never sends mail.
- **Before you send marketing.** Someone can request a mail for another person's address; the per-IP limit, three mails per request and the hourly budget bound that, but ignoring such a mail does not delete the address when it was given for an account. Refresh consent before a campaign, send the confirmed list only, and put a working unsubscribe link in every mail (the stored token already allows one). The browser regression is `npx playwright test tests/contacts.spec.ts`; it is a simulation, not legal advice or a GDPR assessment.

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

### Full regression

Run these from the repository root; every step must exit 0. They are the steps of the **Verify Roundmates** workflow, which runs on every push to `main`, on pull requests, on demand (**Actions → Verify Roundmates → Run workflow**) and as the gate of the deployment workflow.

```powershell
npm ci
npm run build                                  # type-check and bundle the client
dotnet build server                            # compile the API
dotnet run --project tests\engine --nologo     # game engine checks: scoring, privacy, mini-games, assistant, music fragments, social moods, contact opt-ins
foreach ($template in 'main', 'invitation-email', 'assistant') { az bicep build --file "infra\$template.bicep" --stdout | Out-Null }
npx playwright install chromium
npm test                                       # the complete browser regression
```

`npm test` runs every spec in `tests\` with one worker against its own Azurite table emulator, assistant model mock, API (port 15075) and Vite server (port 15173). It never uses your Azure subscription and never sends mail, and the full suite takes about 40 minutes on a developer machine. Do not run two copies on the same ports: start a second checkout with `$env:FRIENDSQUIZ_E2E_PORT_OFFSET = 1000`. A failed test keeps a trace and screenshots in `test-results\`; open one with `npx playwright show-trace test-results\<test-folder>\trace.zip`. When the hosted workflow fails, download its `playwright-test-results` artifact for the same files.

### Publish

```powershell
dotnet publish server -c Release -o .artifacts\publish
```

The publish package includes the compiled frontend in `wwwroot`, so the API and UI share one origin.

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
3. On `main`, run **Actions → Deploy Roundmates → Run workflow**. The workflow first runs the full regression above (about 25 minutes on the hosted runner), then deploys over OIDC without a publish profile, and checks room storage readiness and the installable app assets. Open `/?host=dashboard` to sign in and use the quiz library. The regular join page remains anonymous.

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

Then update everything that names the old origin: add `https://roundmates.nl/.auth/login/aad/callback` as a Web redirect URI in the sign-in app registration (keep the `azurewebsites.net` one), set the GitHub environment variable `AZURE_WEBAPP_URL`, and set `FRIENDSQUIZ_PUBLIC_ORIGIN` if direct email invitations are enabled. Cast receiver URLs (see [docs/chromecast.md](docs/chromecast.md)) must use the new origin too. A sender address on the new domain, verified in Email Communication Services, also lifts the Azure-managed email domain's limit of 5 mails a minute and 10 an hour (see [Email opt-ins](#email-opt-ins)). The Azure DNS zone and the managed certificate may add small monthly or per-query costs; check the Azure pricing page before buying.
