# Roundmates

[![Verify Roundmates](https://github.com/basvb1992/FriendsQuiz/actions/workflows/verify.yml/badge.svg)](https://github.com/basvb1992/FriendsQuiz/actions/workflows/verify.yml)

**A quiz game for groups of friends.** Formerly Friends Quiz; existing room links, browser identities, exported template versions, accounts and Azure resource names remain compatible. The product name changes, not the underlying storage keys or API authentication headers.

A mobile-first party game where friends decide the winning answer. The public home introduces the game for friends' gatherings throughout the year; prepare quizzes in the host library, invite players by QR code, and optionally open the synchronized TV screen. A quizmaster account requires an administrator's invitation or approval; players do not need an account, but can optionally leave an email address after a quiz (see [Email opt-ins](#email-opt-ins)).

On the hosted HTTPS site, use your browser's **Install app** or **Add to Home Screen** menu where supported. The shortcut opens the Roundmates home page, not a private room. Installation is optional and a connection is still required to play.

## Share the promotional website

The root `/` is the mobile-first promotional onepager; `/ontdek/` serves the same content as a second Vite entry on the existing App Service. Share the root link before a quiz night. The page explains what the game is, how an evening runs in three steps, the four question types with their scoring rules, the twelve mini-games with their durations, the answer styles and reveal animations, what quizmasters and the administrator can do, and what Roundmates does *not* do (a Chromecast receiver is registered and built, but has not been tested on a real device; no AirPlay beyond screen mirroring; no offline play; no automatic translation of user-authored quizzes; tested with simulation rather than at a real event). It also has a participant checklist, a share button, an FAQ about privacy, retention and reconnecting and, at the bottom, an optional [news sign-up](#email-opt-ins). Dutch, English and Spanish are supported, with saved light or night appearance presets; there is no autoplay and no tracking, and sharing uses the native share sheet with a clipboard fallback and explicit error messages.

The drinking-game evening (the social edition, 18+) has its own one-pager at `/borrel/`, a third Vite entry on the same App Service, so its content stays off the regular page. A pill at the top of both pages, **Borrelspel (18+)** on the regular page and **Gewone quiz** on the social one, switches between them, and each footer links to the other; the regular page only keeps a pointer FAQ. The social page explains the evening in three steps, the three moods with their rituals, the house rules and an FAQ in Dutch, English and Spanish. Its button opens the existing quizmaster dashboard with the template chooser already on the social topic (`/?host=dashboard&topic=social`), so hosting, editing and languages stay in the shared screens.

Share the [participants' guide](/#deelnemers) or [quizmaster guide](/#quizmastergids) directly. Both are public sections on the same site; their share buttons create clean links without room codes or TV credentials.

**Inloggen** links to the existing same-origin quizmaster login, not a new identity system. **Meedoen** opens the existing room-code form; sharing the guide does not share a room credential. The app and promotional page share browser storage only for the existing language preference and normal app sign-in.

### Languages

Use the flag buttons at the top of the website, introductory screens and personal room screens to choose **Nederlands**, **English** or **Español**. The choice is stored as `friendsquiz:language` in that browser and takes effect through a page reload; your existing room identity is retained. Participants choose their interface language independently. The quizmaster selects the **quiz language for TV and scoreboard** in the quiz editor; the shared TV, Chromecast receiver and scoreboard follow that setting instead of the TV browser's preference. New blank quizzes start in the host's interface language. Old quizzes without a language default to Dutch; edit and save them to select another language. A running session keeps its quiz snapshot: start a new session to use a changed quiz language. Dutch remains the default and unsupported saved values fall back to Dutch.

Spanish covers the website and guides, quiz library/editor, administrator tools, invitations, game controls, mini-game rules and clues, conversation starters, TV, scoreboard, shared answer review and finales. The built-in library templates and 50-question example are available in Dutch, English and Spanish; the library's quiz-language filter is independent of the interface language. Existing/custom quiz titles, questions, answers, names and media remain as authored; changing either language setting does not translate or rewrite them. Previously recorded demonstration videos retain their original language. New interface translations require all three arguments to `tr(nl, en, es)`; legacy mini-game feedback recovers built-in translations without changing scored results.

Run `npm test -- --grep 'Spanish|direct invitation email'` for the Spanish-focused browser regression, including publishing all 29 templates and the 50-question sample, language persistence, invitation errors, and a complete game with ten independent player windows plus host, TV and scoreboard. The narrowest phone is 320 pixels wide and the TV is 1280 by 720; this is a browser simulation, not native-speaker or real-device validation.

### Room effects

On the TV use **Sound effects** or the S key in the lobby, and the S key once the quiz has started (the TV then shows no buttons); on the host or player device use the room menu. Effects are off until explicitly enabled on that device and play a short test sound when enabled. Enable them again after reloading. Check the device volume and browser audio permission if no test sound is heard. Lobby music has separate controls; avoid enabling audio on several devices at once.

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
- [docs/brand/STYLEGUIDE.md](docs/brand/STYLEGUIDE.md): the art direction and interface style guide: palette, type, the cast and scenes, how generated art is checked (V-01 to V-15), where each picture sits on the site, and the header and pinned-bar budgets. Read it before making an image, a logo variant or a new interface element.
- [docs/brand/MARKETING-GUIDE.md](docs/brand/MARKETING-GUIDE.md): voice, the copy bank in Dutch, English and Spanish, channels, and the share kit. [docs/brand/validation-log.md](docs/brand/validation-log.md) is the evidence for every approved and rejected image.
- [docs/chromecast.md](docs/chromecast.md): the Google Cast receiver, its contract and the owner's setup steps.
- [docs/quiz-spreadsheet.md](docs/quiz-spreadsheet.md): filling in, importing and exporting a quiz as Excel or CSV, and the Assistmate file check.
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

The twelve mini-game cards are flat sticker illustrations (`client/public/brand/game-<id>.webp`); the app falls back to its original SVGs if an image cannot load. They are generated like the rest of the brand art, see `docs/brand/STYLEGUIDE.md`.

The design research used the public documentation of [Impeccable](https://github.com/pbakaus/impeccable), [Taste](https://github.com/Leonxlnx/taste-skill), [React Bits](https://github.com/DavidHDev/react-bits), [Magic UI](https://github.com/magicuidesign/magicui) and [Awesome Design MD](https://github.com/VoltAgent/awesome-design-md) for layout, typography and restraint. No third-party components or additional runtime dependencies were copied into this release.

No additional Azure website is required. The owner registered `roundmates.net` at GoDaddy and verified it in the Microsoft Entra tenant; owning a domain is not trademark clearance. See [Custom domain](#custom-domain) for how the site is connected to it.

## Brand art and share images

The art direction is in [docs/brand/STYLEGUIDE.md](docs/brand/STYLEGUIDE.md) and the voice in [docs/brand/MARKETING-GUIDE.md](docs/brand/MARKETING-GUIDE.md). The 22 illustrations in `client/public/brand/` (a full size and a `-sm` WebP each, at most 160 KB and 45 KB) appear on `/ontdek/` and `/borrel/`, the join page, the quizmaster invitation, the empty states, the 404 page, the beta request form and the footer news sign-up. They are decorative (`alt=""`), never appear on the TV or in the game controls, and the two 18+ pictures exist only on `/borrel/`. `client/src/brandArt.generated.ts` is generated by `finalize-art.py build`; do not edit it.

**The pictures are AI-generated** with MAI-Image-2.7 on the Azure endpoint, from the briefs in `scripts/brand/art-manifest.json`. Every attempt is checked against the style guide (automatic checks V-01 to V-09, an eye check V-10 to V-14 and the alt-text rule V-15) and the result is recorded in [docs/brand/validation-log.md](docs/brand/validation-log.md): 27 briefs were approved from 34 generations. They contain no real people, brands or readable text. The eye checks were made by the AI assistant that built the set, so have a person look at the pictures before a wider launch.

To make or revise one image, install the packages with `pip install -r scripts/brand/requirements.txt` (tested with Python 3.12), sign in with `az login` and follow the setup at the top of `scripts/brand/generate-art.py`: the endpoint, deployment and resource names go in your shell, and the API key is read from Azure at run time and never stored. The deployment allows one request a minute and every image is billable, so the script waits between requests and stops after `--max` generations.

```powershell
python scripts/brand/generate-art.py --list
python scripts/brand/generate-art.py --only scene-birthday --max 1       # the attempt lands in art-staging\, which git ignores
python scripts/brand/validate-art.py --asset scene-birthday --review     # automatic checks and review images to look at
python scripts/brand/finalize-art.py approve scene-birthday 2 --note "what you looked at and saw"
python scripts/brand/finalize-art.py build                               # WebP files, the registry and the log
npm run brand:share                                                      # recompose the share images
```

`art-staging\` holds the only copy of the full-size PNG originals (about 47 MB) and `build` needs them, so back it up outside the repository; the committed WebP files are what ships.

`npm run brand:share` composes the link previews (`client/public/brand/share/og-*.jpg`) and the marketing kit (`docs/brand/kit/`: story, square and flyer in Dutch, English and Spanish, plus `ALT-TEXT.md`) from the approved backdrops and live text, and fails when text would land outside the safe zones the style guide promises. The link-preview tags in the three `index.html` files (and the canonical links of the two one-pagers) carry the absolute address `https://roundmates.net`; change them if the primary domain ever changes. The flyer has no QR code yet. No page references the older `client/public/og-image.png` (still rendered by `npm run brand:assets`) any more; it stays so that previews of links shared earlier keep working.

Run `npx playwright test tests/brand-art.spec.ts` for the checks a build can make: the files and their weights, where each picture sits, the header and pinned-bar budgets at phone widths, and that text over art stays inside its safe zone.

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
- **Preparation and quiz cards:** **Voorbereiding** tracks quiz details, rounds, questions and publication using the existing publishing checks. In the editor, click the next missing requirement to reach its field. A complete draft remains at 3 of 4 steps; the last step requires saved publication, and unsaved edits do not change the library card. Responsive cards show status, quiz-language flags and round/question counts in the existing Roundmates themes. **Bewerken** is prominent for drafts, **Spelen** for published quizzes; **Dupliceren**, **Download sjabloon** and owner-only **Verwijderen** are in each card's **Meer acties** menu. Progress is guidance, not a replacement for server validation.
- **Question types:** use player names or a custom majority poll, mark a correct trivia answer, collect moderated open answers, ask players to arrange 3–6 items, or ask for a **Zelfde antwoord** (same answer; see below). A ranking scores only when the entire order is correct. Optional trivia speed scoring adds one point for a correct answer submitted in the first half of the voting time, before multipliers. Pausing does not count against that time.
- **Same answer (Zelfde antwoord):** instead of choosing from options, every player types a short answer (up to 50 characters) on their phone, and the first answer stands. Answers that match after ignoring capitals, accents, punctuation and one leading article ("de", "the", "el", following the quiz language) form a group. Each player in the largest group scores one point before multipliers, but only when at least two players typed it; tied largest groups all score, and nobody scores when every answer differs or nobody answers. The unanimity bonus, question and round multipliers, the double finale and the joker apply; the trivia speed bonus does not. The question has no prepared answers (the editor removes them when you switch type, after asking). Before the reveal the server returns only a player's own answer, never anyone else's, and the reveal lists each group under its most common spelling. Named quizzes also show who typed what; anonymous quizzes forget that attribution. Typed text is not moderated before the reveal, so use this type with a trusted group. Every built-in template, in Dutch, English and Spanish, contains exactly one such question, and the AI assistant can draft and adjust them.
- **Reveal and finale moments:** after a majority or trivia question the phone shows a **Jij vs groep** card (**Met de groep** or **Eigenwijs**; **Goed** or **Helaas** in trivia). In open-voting rooms the reveal shows who voted for what as small faces, and a single person who picked an option alone is named once (**Buitenbeentje**), at most twice per player per evening. Anonymous quizzes show none of this and never store who voted for what. Leaderboards read ties as shared places (competition ranking, so 1, 1, 3), show rank movement as text, and mark your own row. The finale opens with **Jouw avond** (place, points, percentage with the group, number of bold picks) before the podium of avatar circles with shared steps for ties.
- **Optional extras:** the editor can enable audience reactions between questions, a playful hidden duck with no points, and a comeback mention on the final podium. A separate scoreboard in the room menu shows only results and scores already revealed; its screen key grants access to the room's TV view as well, so share the link only with trusted people. The key stays in the link fragment rather than the query string. Table headings, ranks and points stay on one line on narrow screens; long player and team names wrap without truncation.
- **Hosting and joining:** share the public [participants' guide](/#deelnemers) or [quizmaster guide](/#quizmastergids); these links contain no room credentials. In **Meer opties**, the quizmaster has a private Backstage checklist and, for prepared quizzes, a run sheet of upcoming questions. The answer-window total is not an estimate of the whole evening. Hosts can block new joins without preventing existing players from returning in the same browser profile, and show one of eight optional conversation starters on phones and TV between questions. Opening a question clears the conversation; it never affects scoring. In the lobby, participants can try a local, retryable practice answer with no points or network vote, then optionally mark themselves ready or revoke that signal. Readiness is not connection status and does not gate starting. See the [research and hosting guide](docs/hosting-research.md).
- **Start-up guide (Voordat jullie beginnen):** a room that was just created or resumed opens with a short, skippable guide above the lobby, for quizmasters and administrators alike (both run the same host room). It starts with the question how the TV joins in: **Alleen telefoons**, **Adres in de tv-browser** (type `host/tv` in the TV's browser, enter the room code, then pair with a QR code or a one-time code), **Chrome-tabblad casten** (any Chromecast or Google Cast TV, from Chrome on a computer) or **Chromecast-koppeling** (the built-in Cast connection; it needs Chrome or Edge and a server with a Cast application ID, and otherwise the guide says so and offers the tab option). Further steps appear only when they apply: joining (room code, copy and share of the join link, how many players sit at the table), sound and music (a TV, quiz media or lobby music), teams (team quizzes), thirty seconds of rules to say out loud, and a final check whose tick boxes are the same as the Backstage checklist in **Meer opties**. Progress and the TV choice are kept in the browser tab only, nothing is stored on the server and the guide never starts the quiz. **Sla de startgids over** closes it and **Open de startgids** brings it back, also in a room opened in another tab. Each step has a "Stap X van N" title and a progress row that stays on one line down to a 320 px phone. The browser regression is `npx playwright test tests/start-guide.spec.ts`.
- **Two optional finales:** **Geheime finale met aanwijzingen** appends numbered clues to existing round introductions and adds an ordinary final trivia question. The editor previews the changes and requires confirmation; save or publish afterwards. If double-final scoring is enabled, it moves to the new final question. A separate **Creatieve bonusfinale** asks everyone to do a task outside the app. The quizmaster can skip it or confirm 0–10 points per eligible player, once each, without jokers or multipliers. Points stay hidden from players, TV and the scoreboard until the final podium; confirmations cannot be changed afterwards.
- **Correcting player names:** in the host room, open **⋯ Meer opties → Spelers beheren → Naam wijzigen**. The corrected name appears on players' phones and on the TV without changing their votes or points. Names must be unique in the room. Name changes are unavailable on the results screen and after the game ends; earlier results stay as recorded.
- **Reviewing open answers:** submissions are anonymous and identical answers are combined. The quizmaster can edit, remove, or add answers privately, then opens voting once at least two distinct answers remain. Editing does not grade or award points; after voting, the usual majority scoring applies.
- **Try out the quiz before you play it:** in the editor, **Voorbeeld bekijken** opens a dry run (**Proefrun van je quiz**) that works on an unsaved draft and runs entirely in the browser: no room is created and nothing is saved or sent to the server, so the editor's unsaved changes are untouched. It renders the real TV and player-phone screens (side by side on wide screens, switchable on a phone) from made-up state with eight fake players who answer over a few seconds, and carries a **Voorbeeld** badge. Step through the lobby, round introductions, each question (answering, reveal in the configured style, scoreboard), mini-game rounds, music/media questions, the finale and the highlights with **Vorige stap** / **Volgende stap** (or the arrow keys), **Afspelen** (auto-advance), **Ga naar** (jump to a question), **Stap opnieuw** and **Opnieuw beginnen**; **Bekijk deze vraag** on a question starts there. The preview code (`QuizPreview`, `StylePreview`) is lazy-loaded; the screens are the real `App.tsx` components rendered in same-origin iframes at `/?preview=frame&view=tv|phone`, fed through `postMessage` by the pure state builder in `client/src/previewState.ts`, so they cannot drift from the game. `tests/builder-preview.spec.ts` covers it, including that no write request leaves the page.
- **Media and templates:** attach one image, audio clip, or video to a question using a direct public HTTPS file link and an accessible description. For direct video files, use a format supported by your devices (MP4 with H.264 is a common choice). For YouTube, choose **YouTube** and paste a link to a single video (watch, share, Shorts, or embed link); playlist and timestamp parameters are ignored. The privacy-enhanced YouTube player loads only when a viewer selects **YouTube-speler laden** and supports videos that YouTube permits on other sites. Use **Open op YouTube** if the embed is unavailable. Vimeo page links are not supported. Audio and video are started manually on each device, including on the TV; playback does not pause the quiz timer. Use media you have permission to share. Download reusable quiz templates as JSON and import them into another library as drafts. These files contain authored questions and answers, not accounts, sessions, or votes. A quiz can also be filled in as a spreadsheet: **Quiz invullen in Excel of CSV** in the library downloads a template (`.xlsx` or CSV, in Dutch, English or Spanish), checks an uploaded file in the browser and turns it into a draft, the card menu exports any quiz you own as Excel or CSV, and Assistmate can check an attached file; see [docs/quiz-spreadsheet.md](docs/quiz-spreadsheet.md). The editor warns before discarding unsaved changes.
- **Play:** the host controls round introductions, voting, pause/resume, reveals, intermediate leaderboards, and the final podium. Players choose a name and avatar on first join. A room-specific credential saved in that browser profile restores their player identity when they reopen the room link, including after closing and reopening the browser. It is not an account and does not transfer to another device or browser; clearing site data or using private browsing loses it. Players can opt in to **Keep screen awake** where the browser supports Screen Wake Lock. It is released when the page is hidden and reacquired when possible on return; device settings may still turn the display off. Late joiners start with the next question. The eligible voters and answer options are frozen when voting opens. The first accepted vote stands. In majority questions, tied top options all score and there is no winner if nobody votes. In trivia, players score only for the host-selected correct answer, which remains hidden until reveal. For open-answer questions, players each submit one short suggestion. The host privately reviews and removes inappropriate suggestions or adds options before opening a majority vote; at least two distinct options are required. The configured time applies separately to submission and voting. Unanimity adds one point before applying the question and round multipliers; finale doubling does not stack with the question's double-points setting.
- **Feedback:** signed-in quizmasters can submit ideas and issues and track their status. The configured administrator can triage submissions into the backlog; feedback is removed when its quizmaster account and data are deleted.
- **Privacy:** room codes only allow joining. Scoped credentials distinguish the host, player, and read-only TV screen. Before reveal, only turnout and a player's own vote are returned; open-answer suggestions are visible only to the host during review and to everyone after the host opens voting. Suggestions carry no author name, but participants should avoid entering personal information and hosts must moderate before publishing. Anonymous sessions expose no individual vote attribution and discard that attribution after scoring. CSV contains final rankings, not votes. Hosts can delete complete sessions and participant data. Finished sessions expire after 90 days; abandoned sessions expire after seven inactive days.
- **Storage and realtime:** the server stores versioned game snapshots, saved quizzes, quiz-share relationships, and feedback in separate Azure Tables. ETags protect score updates and quiz co-editing from stale writes. Segmented compressed payloads stay within Azure Table property limits. The clock comes from the stored server deadline; no in-memory timer is required to close voting after a restart. SignalR `GameChanged` notifications contain no votes or credentials; clients refresh their authorized snapshot. The host-selected highlight and answer-review page persist with the room.
- **API:** `/api/host` manages owned and shared quizzes, collaboration, feedback, and game history. `/api/rooms/{code}` reads role-specific state; `/join`, `/ready`, `/suggestion`, `/vote` and `/control` are actions under that path. `/ready` requires an explicit boolean, an active player credential and the same-origin request header; it is available only in the lobby. Room API authorization uses `X-FriendsQuiz-Room`. `/live` authorizes its `Subscribe(code, token)` method before joining a room group. Host mutations also require same-origin request headers and, for prepared quizzes, a signed-in owner; feedback triage, account management and the quiz-support queue (`/api/host/admin/support`, see [Quiz support for administrators](#quiz-support-for-administrators)) are administrator-only.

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
both. The TV shows this button only in the lobby; once the quiz has started its
side panel and all of its controls are hidden. Music that was already playing on
the TV keeps running until it is switched off under **Meer opties > Wachtmuziek
instellen**, and the quizmaster's own device keeps its player.
Participant phones never start music. Browsers require a deliberate click:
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

### Try the mini-games (mini-game lab)

Quizmasters and administrators can play every mini-game before using it: the library's **Minigames uitproberen** button (and the **Probeer dit spel uit** link in the mini-game picker) opens `/?host=minigames`, optionally straight into one game with `&game=<id>&level=<level>`. Each card shows the artwork, description, a **Basis / Standaard / Uitdagend** selector and **Probeer hier**. The sandbox reuses the real mini-game screen with locally generated boards, so the group plays exactly what you tried; it runs alone, without a room, quiz or players, and the result shows only your own practice points. Nothing is sent to the server or stored (no cookie, local storage or session storage), and the time limit can be switched off.

**QR voor je telefoon** shows a QR code, the link, **Kopieer link** and **Open in nieuw tabblad**. The code encodes an absolute link built from the address the quizmaster is using, for example `https://roundmates.net/?minigame=odd&level=hard`, so it works on the production domain, a custom domain and a local test address alike. That public page needs no sign-in and has no server calls or writes: it validates the `minigame` id and `level` against the bundled catalog (an unknown id shows a friendly page, an unknown level falls back to the game's default), exposes no quiz, room or account data, and is marked `noindex` (a `robots` meta tag and, for `?minigame=` requests, an `X-Robots-Tag` header from the server). The client engine is a TypeScript port of the server's mini-game rules (`client/src/miniGameSandbox.ts`) with a copy of the catalog (`client/src/miniGameCatalog.ts`). When a mini-game or level is added or changed in `server/MiniGames.cs`, update both files; `tests/minigame-lab.spec.ts` compares the catalog with `GET /api/host/minigames` and fails on any difference.

## Assistmate (AI quiz helper for quizmasters)

Administrators can also use Assistmate, both in their quiz library and through the floating button in the administrator console. The **Assistmate** tab remains the usage monitor, separate from the chat. Accepting a generated draft in the console saves it in the administrator's own library and opens its editor; publishing is still an explicit action. Existing quiz revisions are handled in the library editor. Administrators use the same account-bound conversation and daily request/token limits as quizmasters, not an unlimited allowance. Only in an administrator's session, Assistmate also has read tools for the console and can help with a quiz that a quizmaster has chosen to share; see [Quiz support for administrators](#quiz-support-for-administrators).

Signed-in quizmasters see a floating **Assistmate** button (with a localized quiz-helper label). It opens a chat that knows how Roundmates works, suggests questions, can turn a request into a complete **draft** quiz and can **review, improve and change a quiz that was opened in the editor and has not been started**. A draft is validated with the same rules as the editor, shown as a card, and only becomes a new quiz when the quizmaster chooses **Openen als concept**. The assistant cannot save, publish or delete anything and never browses the quiz library: it only proposes or puts unsaved changes in the editor, and the quizmaster decides what is stored. It only sees the quiz open in the editor, and only when the quizmaster leaves **share the open quiz** checked, as text without media addresses. The conversation is kept in the browser tab (`sessionStorage`) for the signed-in account and cleared on sign-out in that tab or when another account opens Assistmate there. A stale tab cannot send its conversation after the account changes. Browser storage is not protection against someone with access to that browser. Conversations are never logged by the server; the server only logs token counts.

**Building and improving a quiz that has not started.** With a quiz open in the editor and **share the open quiz** checked, the quizmaster can ask Assistmate to review it ("what could be better?", "make the questions harder", "replace question 3", "add a round about food") and to make the changes. The model reads the quiz as a numbered outline (settings, rounds, questions and answers) plus a short list of automatic checks that cost no tokens: questions without a usable answer, duplicate or near-duplicate questions, too little time to read a long text, unbalanced rounds, a lack of variety, and the estimated play time. It answers with an `edit_quiz` call: a list of small operations (`update_question`, `add_question`, `remove_question`, `move_question`, `update_round`, `add_round`, `remove_round`, `move_round`, at most 80) plus optional settings. Numbers always refer to the quiz as it was when the request started, and everything an operation does not mention stays as it is, including media, answers, correct answers, times and bonus settings. The operations are turned into a complete revision that goes through the same validation as a draft (a published quiz as strictly as the editor requires, a draft as leniently), and a rejected edit is returned to the model with the reason so it can correct itself.

- **Nothing is saved by the assistant.** By default the edit goes straight into the editor as unsaved changes (switch **Wijzigingen direct toepassen in de editor**, on by default and remembered in this browser). The panel stays open and the card lists what changed (**Toegepaste wijzigingen**, for example "Ronde 1, vraag 1 “Welk dier hoor je?”: tekst, tijd 20 → 30 s", plus new and removed questions). **Ongedaan maken** restores the quiz exactly as it was, and is offered only while the editor still holds the assistant's result, so later edits are never thrown away. With the switch off, the answer is a proposal card and **Toepassen in de editor** applies it. Either way the quizmaster reviews the result and saves it as a draft or publishes it, so the usual **Niet opgeslagen** state, the warning before discarding and the version check against overwriting another editor's work all apply. If the quiz changes after a proposal, the card is marked as outdated (**De quiz is veranderd sinds dit voorstel**) and the question has to be asked again.
- **A quiz that was started is never changed.** A saved quiz is locked as soon as a quiz night of it moved past the lobby (a room that is only waiting for players does not count), so results always match the questions the players saw. A room opened from the library stores the id of its quiz; rooms from before that was recorded are recognised by quiz title and the account that opened them. Deleting the session, or the automatic cleanup of old sessions, unlocks the quiz again. The assistant is told why a quiz is locked and points to **Dupliceren** in the quiz library, because a copy can always be changed. A quiz that was deleted or is no longer available to the account is locked in the same way, since there is nothing left to revise. This is a product safeguard for consistent results, not a security boundary: quizmasters can always change their own quizzes in the editor. A new quiz that was never saved is always open for revision.
- **Limits.** The assistant can change the title, language, theme, the rules (anonymous votes, double finale, jokers, teams, answer and reveal style, social mode and its mood), and the rounds with their questions. It cannot read, change or add media, and the settings it does not know (host votes, mascot, reactions, comeback spotlight, lobby music, bonus finale) are preserved. A quiz that is too large to hand over in one go (an outline of about 40,000 characters) is not edited. One request counts as one question towards the daily allowance, however many edits it makes, and the model may correct a rejected edit up to four times within that request.
- **Source code.** Assistmate has no access to the application source, filesystem, GitHub or deployment tools and cannot make or verify code changes. Development work must be done separately by an authorized developer.

It uses an Azure OpenAI chat deployment of **gpt-5-mini**, still in the cheap model range: about USD 0.25 per million input tokens and USD 2.00 per million output tokens, so a typical question costs a fraction of a cent and a full quiz draft or a large edit about one to two cents. It follows instructions and plans multi-step edits noticeably better than gpt-5-nano, which was used before. The app authenticates with its system-assigned managed identity (role **Cognitive Services OpenAI User**); the account has local key authentication disabled, so no key exists.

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

## Quiz support for administrators

A quizmaster can let the administrators help with **one quiz at a time**, for example when they get stuck or want a second pair of eyes before a night. Sharing is **off by default** and only the quiz's owner can change it.

- **The switch.** In the quiz editor, the group **Hulp van beheerders** holds the checkbox **Beheerders mogen meehelpen** and an optional **Opmerking voor de beheerder** (at most 200 characters, stored with **Opmerking opslaan**). Ticking it shares the quiz with **every administrator and no other quizmaster**; unticking it stops sharing. A quiz that was never saved asks to be saved first (**Sla de quiz eerst op**). The switch applies at once and does not depend on the quiz version: the server retries when another save lands at the same moment, so a concurrent edit can neither lose nor repeat it. The quizmaster sees when sharing started and when an administrator last opened or edited the quiz, never who. Administrators have no switch for their own quizzes (the server answers HTTP 400), a co-editor sees it read-only, and a duplicate or an import never inherits the consent.
- **Asking for help, and the chat.** The checkbox is the switch; the way to ask is **Hulp vragen**, a button on every library quiz card (and in the same editor group). It opens the dialog **Hulp van beheerders** where the quizmaster describes the problem (at most 1000 characters) and sends it: that turns the sharing on and posts the first message in one step, so there is always a reason next to a request. From then on the button reads **Gesprek met beheerders** (with a dot when there is a new reply) and the dialog is a conversation with the administrators about that quiz: messages show who wrote them (name and role, **Quizmaster** or **Beheerder**) and when, new replies arrive by polling every 6 seconds, backing off to 30 seconds and pausing while the tab is hidden. Either side can mark the conversation **Markeer als opgelost** (it turns read-only until someone presses **Heropenen**). **Hulp stoppen** is the first control in the dialog, takes effect at once and needs no confirmation: administrators lose the quiz *and* the chat (HTTP 404, an administrator who has the quiz open is taken back to the list), while the quizmaster keeps reading the history. Asking again continues the same conversation (one thread per quiz, with events *Hulp gevraagd*, *Hulp gestopt*, *Opgelost* and *Heropend* in the log) and reopens it when it was resolved; **Gesprek wissen** (only while help is off) deletes it, and deleting the quiz or the account deletes it too. Messages are plain text, rendered escaped; control and invisible characters are stripped, a message is at most 1000 characters, a thread holds at most 200 messages and one person can send at most 10 per minute. The conversation has nothing to do with the 200-character note next to the switch, and Assistmate cannot read it (it is not part of any assistant tool, and no chat text is copied into the note).
- **Consent is checked on every request.** The flag is stored next to the quiz and not inside it, so saving a quiz can never switch it on or off. Every administrator read, save, status change, chat read or chat post and Assistmate request checks it again on the stored quiz. Once it is off, the answer is HTTP 404 (**De quizmaster deelt deze quiz niet meer met beheerders.**) and an administrator who still had the quiz open is taken back to the list. Revoking the quizmaster's account clears the consent and the support state, so a later invitation starts without sharing; deleting the account also removes its Logboek rows and its chats. Only active accounts' quizzes are ever listed or opened.
- **What administrators can reach.** The quiz setup only: settings, rounds, questions, answers, photos and links, plus the chat of that quiz. Never players, quiz nights, given answers, results or any other quiz of the quizmaster. The support routes cannot reach a room.
- **The Hulp tab.** The [administrator console](#administrator-console) has a **Hulp** tab with the number of quizzes still to do, and a shortcut on the overview (**Quizhulp bekijken**). Every shared quiz is a card with its title, quizmaster, language, rounds and questions, a badge (**Nieuw** while no administrator has opened it, **Nieuw bericht** for an unread chat message, **Opgelost**, **Gepubliceerd**, **Concept, klaar om te publiceren** or **Concept, nog niet af**), the quizmaster's note, the latest chat message, when sharing started and who last opened it. Quizzes with an unread message come first in the queue. Filter by status (**Te doen**, **Klaar** or **Alles**), search the title, quizmaster, note or latest message (**Zoeken**), pick a language (**Taal**) and sort (**Sorteren**: queue with new and oldest first, recently shared, or quizmaster A–Z). **Quiz openen** opens the quiz in the editor with the conversation next to it (a side panel from 60 rem wide, a collapsible bar with the number of new messages on narrower screens); **Markeer als klaar** and **Weer openzetten** move it between *to do* and *done*. The work state is shared by all administrators and is reset whenever the quizmaster starts or stops sharing. The list refreshes itself every 30 seconds. **Logboek** lists the last 50 events (shared, stopped sharing, opened, saved, marked as done, reopened) with *door jou* or *door een andere beheerder*; opening the same quiz again through the same door within ten minutes counts as one visit.
- **Working in the quiz.** The administrator uses the normal editor under a banner (**Je helpt {quizmaster}**). Saving needs the stored version (`If-Match`): a save based on an older version fails with HTTP 409 and the editor offers to load the latest version (**Nieuwste versie geladen**) instead of overwriting the quizmaster's work. A save never changes whether the quiz is a draft or published; the save bar says that the quizmaster decides when to publish. The close button reads **Terug naar de lijst**. A shared quiz cannot be copied into the administrator's own library.
- **Assistmate for administrators.** Only a signed-in administrator's session has the extra tools, and the server decides that from the sign-in, never from the request. They only read, apart from one proposal: `admin_overview` (counts of quizmasters, sign-up requests and quizzes, the support work and today's assistant use), `list_quizmasters` (at most 50 accounts: username, display name, state, dates, whether the email address was confirmed and the applicant's message; never email addresses, passwords or invitation codes), `list_support_quizzes` (at most 50 shared quizzes with their work state and note), `read_support_quiz` (the setup of one shared quiz as text, recorded as a visit **via Assistmate**) and `propose_admin_action`. That last tool only shows a confirmation card to approve or decline one sign-up request, at most one per reply. Nothing happens until the administrator confirms on the card, which runs the same action as the **Aanvragen** tab, and a request whose email address is not yet confirmed cannot be approved this way. Revoking, deleting, resetting passwords, inviting and the sign-up switch stay in the console under **Quizmasters**; Assistmate only points the way. Quiz titles, names and notes reach the model as data, never as instructions.
- **Looking along in a support session.** While an administrator has a shared quiz open, Assistmate can read and revise its working copy the way it does for a quizmaster: a revision becomes unsaved changes in the editor and the administrator saves it. Leaving the **Hulp** tab ends the session. A new draft (`propose_quiz`) is not offered, because it would copy the quizmaster's quiz, and a quiz that already has a started quiz night is not revised, as for the quizmaster. When the quizmaster stops sharing, the next question is refused with HTTP 404 before anything of the quiz is sent to the model, and it does not count against the allowance.
- **Privacy boundary.** Administrators and the assistant see the setup of quizzes whose quizmaster chose to share them, nothing else, and only administrators (not the assistant) read the chat of such a quiz. The **Overzicht** tab and `admin_overview` stay with aggregate counts, and the assistant has no tool that lists quizzes that are not shared, or players, evenings or answers, or chat messages. The **Logboek** is a trail of who did what and keeps only the quiz title (up to 70 characters), never its content; it stays after sharing stops and is removed together with the quizmaster's account.
- **API.** For the quiz owner: `GET` and `PUT /api/host/quizzes/{id}/admin-help` (`{ "enabled": true, "note": "..." }`) and the chat routes `GET`/`POST /api/host/quizzes/{id}/support-chat` (read, with an optional `?after=` timestamp, and post `{ "text": "..." }`), `POST …/support-chat/request` (ask for help: turns the sharing on and posts the first message; returns the chat and the saved quiz), `PUT …/support-chat/status` (`{ "status": "open" }` or `{ "status": "resolved" }`), `DELETE …/support-chat` (only while help is off) and `GET /api/host/support-chats` (one summary per conversation, for the unread dots). Co-editors and other quizmasters get 404, administrators calling them get 400 (the summary list is simply empty for them). For administrators only: `GET /api/host/admin/support` (the queue), `GET /api/host/admin/support/audit` (the Logboek), `GET` and `PUT /api/host/admin/support/{username}/{id}` (open and save; the `PUT` needs `If-Match`), `PUT /api/host/admin/support/{username}/{id}/status` (`{ "status": "open" }` or `{ "status": "done" }`) and `GET`/`POST /api/host/admin/support/{username}/{id}/chat` with `PUT …/chat/status`. An anonymous call gets HTTP 401, a quizmaster calling an administrator route gets 403, and a quiz that is not shared gets 404. Every write needs the same-origin `X-FriendsQuiz-Request: 1` header. The chat is stored in the Azure table `FriendsQuizSupportChat` (partition per quiz for the messages, one `thread` row per quiz for its state); who may read or write is always decided from the flag on the quiz, never from the chat rows.
- **Regression.** `npx playwright test tests/admin-support.spec.ts` covers the switch, the consent rules, the queue and its filters, the Logboek, version conflicts, the privacy boundary, the Assistmate tools and support mode, the three languages, 320 px layouts and contrast. `tests/support-chat.spec.ts` covers asking for help with a message, the conversation from both sides, stopping the help, the authorization of the chat routes, 320 px and contrast; the engine checks cover the message rules. They use the local assistant mock and never call the real model.

## Administrator console

The configured administrator controls who may host quizzes from `/?host=admin` (the **Beheerpaneel** link in the quiz library). The console has eight tabs, kept in the URL as `?tab=`:

- **Overzicht:** aggregate counts only: quizmasters, open requests, quizzes, sessions, players, live sessions, new feedback and per-quizmaster activity. It never shows quiz titles, questions, player names, room codes or tokens. A callout with the number of quizzes waiting for support links to **Hulp**.
- **Aanvragen:** approve or decline quizmaster requests. New self-service requests must verify their email before approval; the page shows verification and mail status. Approving activates the account and queues an account notification. **Aanvragen sluiten/openen** switches the public request form off and on.
- **Hulp:** the quizzes that quizmasters have chosen to share with administrators, as a work queue with status, filters and a **Logboek**, to open and help with in the editor, next to the conversation with the quizmaster (see [Quiz support for administrators](#quiz-support-for-administrators)). It lists only quizzes whose owner ticked **Beheerders mogen meehelpen** or asked for help with **Hulp vragen**.
- **Quizmasters:** invite, reset, revoke and delete accounts (see below); see approval-notification status and retry a failed notification.
- **Assistmate:** usage of the AI helper per day and per account, with the limits and the accounts that are close to or over them (see [Assistmate](#assistmate-ai-quiz-helper-for-quizmasters)).
- **Contacten:** counts of email opt-ins (people who left an address, interest in an account, confirmed, pending and unsubscribed news, mails waiting, origin and language, a 14-day chart), a warning when email is not configured, the two CSV downloads and **Adres verwijderen** for one address (see [Email opt-ins](#email-opt-ins)). Addresses leave the page only through the downloads.
- **Weergave:** the global appearance editor.
- **Activiteit:** the latest 50 account-management actions.

The sign-in screen of the quiz library leads with the account form (**Aanmelden**). Below it, three collapsed sections cover the less common paths: **Uitnodigingscode gebruiken**, **Ik wil een avond organiseren** (the request form) and **Ik ben de beheerder** (administrator key, or Microsoft sign-in in production).

Visitors request access by opening **Ik wil een avond organiseren**, giving a display name, username without spaces, a password of at least 12 characters, a short message (10-300 characters) and a **required valid email address**. The homepage form submits the same request. The applicant first confirms ownership of that address; only then can the administrator approve. Approval queues a localized NL/EN/ES notification with the sign-in link and username, never a password. Account email is not a marketing opt-in. **This is sign-up email verification, not two-factor authentication at login.** Existing accounts, older requests without email, and administrator invitation-code activation retain their original behavior.

Requests are **open by default**, with at most 50 open requests (further requests get HTTP 429), a hidden spam trap, same-origin writes and per-IP rate limits. Passwords are stored only as hashes. Verification links last seven days, contain a random token stored by hash for lookup, and use `/?account=confirm#...` so the token is not sent in HTTP URLs or referrers. Opening a link changes nothing: a button press submits confirmation. Confirmation does not sign in or grant hosting access. A correct-password login distinguishes unverified, awaiting approval and declined requests; wrong passwords and unknown usernames get a generic error. Resending requires the original username and password, keeps the original email address, invalidates the earlier link, and is capped at three confirmation requests including the initial mail, at least an hour apart.

The existing Azure managed-identity email configuration sends these account messages through a durable outbox. Jobs have ten-minute leases, growing retry delays of 20 minutes times the attempt number, and stop after five attempts (including interrupted worker leases); failed approval notifications can be retried by the administrator. **Queued or accepted by Azure does not guarantee delivery**, and a crash after Azure accepts a message can result in a duplicate. Account messages share the contact-mail pacing and `FRIENDSQUIZ_CONTACT_HOURLY_MAIL` budget (default six per hour per app process); multiple app instances and administrator invitation sends must also fit Azure's subscription quota. A burst can delay approval notifications, so they are not promised instantly. In production, missing email configuration disables new self-service requests explicitly (HTTP 503); invitations and existing accounts still work. Development can store requests without sending mail and returns `devToken` only for local tests. No real mail is sent by the Playwright suite.

The administrator alone can see applicant email addresses, verification time and mail status. Approval keeps the address for account notifications; declining removes it and cancels pending mail. Reset, revoke and delete cancel notification jobs, and deletion also removes verification records. The six-hour retention sweep expires unverified requests older than 14 days, removes their email, password hash and pending token, releases the open-request slot and records an audit action; verified and legacy requests are left alone. Verification rows are removed seven days after expiry. The regression `npx playwright test tests/account-email.spec.ts` covers public flows and runs isolated Azurite storage checks for expiry, concurrent leases, stale jobs, retries, retention, existing accounts and localized mail content; it does not test real Azure delivery.

## Invite a quizmaster

Quizmaster accounts have a unique **Gebruikersnaam / Username / Nombre de usuario** for signing in (3-32 A-Z letters, digits, hyphens or underscores; **no spaces or email addresses**, case-insensitive) and a separate **Weergavenaam / Display name / Nombre para mostrar** (1-60 characters; spaces and accents allowed). Account requests ask for both. Signed-in quizmasters can change their display name under **Mijn profiel / My profile / Mi perfil**; the username stays fixed. Existing accounts without a display name use their username, without migration or changes to ownership. The admin lists show the display name and username together.

The configured Microsoft administrator can open **Quizmasters** in the administrator console (or follow **Inloggen** on the home page to the **Beheerpaneel** link), then create a username, optional display name and a one-time invitation code. The invitee can set a display name when activating the account. If Azure Email is configured, **Verstuur uitnodiging** sends the code and instructions to one recipient; creating an invitation or resetting an account never sends email automatically. Azure's send confirmation does not guarantee inbox delivery. Roundmates does not store an invitation's recipient address. **Open uitnodigingsmail** opens a draft in your email app, and **Kopieer uitnodiging** copies the instructions. Both remain available without Azure Email.

Share the code and account name privately. It expires after seven days; **Nieuwe code** replaces an unused code. The recipient opens the quiz library, opens **Uitnodigingscode gebruiken**, and chooses a password of at least 12 characters. They then sign in with their account name and password under **Aanmelden**. These accounts use a separate app password, not Microsoft sign-in.

To enable direct sending, link a verified sender domain (Azure-managed or custom) from Email Communication Services to an Azure Communication Services resource. Grant the App Service's system-assigned managed identity access at the Communication Services resource scope, using the [SDK managed identity sample's custom role permissions](https://learn.microsoft.com/en-us/samples/azure-samples/communication-services-dotnet-quickstarts/email-sample-send-email-with-managed-identity/). Set `FRIENDSQUIZ_EMAIL_ENDPOINT` to the Communication Services HTTPS endpoint, `FRIENDSQUIZ_EMAIL_SENDER` to the linked sender address, and `FRIENDSQUIZ_PUBLIC_ORIGIN` to the public Roundmates HTTPS origin with no path or query. Leave all three settings unset to disable direct email. No connection string is required. The same settings also send the confirmation and receipt mails of the [email opt-ins](#email-opt-ins).

For an existing Roundmates installation, `infra/invitation-email.bicep` provisions the email resources, Azure-managed domain, and scoped role assignment separately from the main app template. Use its `endpoint`, `sender`, and `publicOrigin` outputs for the three App Service settings. The template does not update the App Service settings or deploy application code.

Use a quizmaster name such as `quiz-host_1`, not an email address. Names must be 3–32 characters and may contain only A–Z letters, digits, hyphens, and underscores.

Each invited quizmaster owns a separate library and can manage only their own quizzes and sessions, except for quizzes explicitly shared with them by another active quizmaster. Shared editors can update and play the quiz but cannot share or delete its source. A quizmaster can also choose to share one quiz with the administrators (not with other quizmasters), who can then see and edit its setup and talk with the quizmaster about it, but never see its players, evenings or results; see [Quiz support for administrators](#quiz-support-for-administrators). Only the configured administrator can create, reset, revoke, or delete quizmaster accounts. **Wachtwoord herstellen** immediately invalidates the account's existing password and sign-ins and creates a new single-use code; the recipient redeems it to set a new password. Revocation blocks library and host-room access without deleting data, and ends any sharing with administrators. After revocation, **Account en gegevens verwijderen** permanently removes the account, its invitations, library, rooms, quiz shares, support trail, feedback, and participant data. The name can then be reused for a separate account. The administrator can view the latest 50 account-management actions; records keep the actor ID, account name, action, and timestamp, not passwords or codes.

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

The in-app [start-up guide](#how-it-works) walks a quizmaster or administrator through these choices when a room opens; this section is the same information for reference.

1. On the TV, open `/?tv=check` to verify the server connection and live updates. Choose **Test volledig scherm** if supported. From the farthest seat, check that all four corner symbols and the sample question are legible. Exit fullscreen and confirm the display check. If the TV browser cannot load the app, use a computer connected to or mirrored on the TV.
2. Open `/?tv=1` (or the shorter `/tv`, which the start-up guide shows), enter the room code and select **Toon koppel-QR**. Scan the QR with the same browser/device that controls the room and approve the pairing. The request expires after five minutes and the TV gets read-only access.
3. Without a camera, select **Tv-code maken** in the host room and use **Handmatig koppelen met tv-code** on the TV. The private eight-character code is valid for five minutes and works once. Generating a new manual code cancels the previous one.

You can still use **Open tv-scherm** or **Kopieer tv-link** (host menu **⋯ Meer opties**), or mirror a computer's browser tab to the TV. The TV screen has no buttons: press **F** for fullscreen, **S** for sound cues (off by default, this device only) and **L** to switch to the light stage (a local choice that is not saved for the room). In the lobby a side panel in the corner shows the QR code, room code, connection status, the three key hints, the sound and transition buttons and the lobby music player. As soon as the quiz starts the TV shows only the quiz: the side panel and every setting disappear, in all phases and on a Chromecast receiver too, and only the F, S and L keys keep working. Latecomers can still join: under **⋯ Meer opties** the quizmaster can switch **Zijpaneel op tv tonen** on, which shows only a "Scan om mee te doen" caption, the QR code, the room code and the address in the corner (never any settings or buttons). The choice lives in the room on the server, so it reaches the TV immediately and survives a reload or reconnect of the TV; players never receive it, and the finale and highlights always use the full screen. The browser regression is `npx playwright test tests/tv-side-panel.spec.ts`. Share only the player QR code or room code with players, not the TV link or TV code. The optional **Hoog contrast** quiz theme applies to the host room, players, and presentation.

**Chromecast, Google TV and Apple TV:** Roundmates has a Google Cast receiver (`/cast-receiver/`) and a **Cast naar tv** button in the host menu. The button only appears when the server has a Cast application ID (`Cast__ApplicationId`) and the browser is Chrome or Edge; see [docs/chromecast.md](docs/chromecast.md) for the setup, the device registration and publishing. **The receiver has only been tested against a simulated Cast framework, not on a physical Chromecast**, and until the application is published in the Cast console it only works on registered test devices, so rehearse before an event. Chromecasts with an old browser engine show a short notice instead of the quiz, and the host is told to cast a Chrome tab instead. Without a working Cast, mirror instead. With Chrome or Edge on a computer, open the TV page (`/?tv=1`, `/tv` or the private display link; the guide's **Open het tv-tabblad** button opens the private link), then choose the browser menu → **Cast…** → your device → **Sources → Cast tab**. From an iPhone, iPad or Mac, open the TV page, then use Control Center → **Screen Mirroring** → your Apple TV or AirPlay 2 TV. AirPlay cannot be integrated from a web page; the [casting research](docs/tv-casting-research.md) explains why. Keep the sending device awake and on the same network.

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
- **Profile photos:** Players can optionally choose a photo or take a selfie before joining. The browser center-crops and recompresses it into a JPEG or plain WebP of at most 128 pixels and 3 KB of base64, stepping down in size and quality until it fits and removing original metadata, so any photo from a phone camera or gallery works. The server enforces format, dimensions and metadata restrictions. Photos are visible to people with room access, stored only with the room and removed with the session under the existing retention policy. Emoji avatars remain available. No external image hosting or new Azure service is required.
- **Answer display and reveal animations:** Under **Weergave en onthulling** the quizmaster picks, per quiz, how answer options look while voting (**Klassiek**, **Spelshow**, **Zeepbellen**, **Gezocht**, **Arcade**, or **Verrassing**) and how the result is unveiled (**Balken**, **Drumroll**, **Wedstrijd**, **Podium**, **Kaarten omdraaien**, **Fruitkast**, or **Verrassing**). **Live stijlvoorbeeld** shows the TV and a player's phone next to the options (the real screens rendered from sample state, updating as you change the theme, answer style or reveal style; **Toon vraag** / **Toon uitslag** switch the moment, **Speel onthulling af** / **Opnieuw afspelen** replays the animation, and a question's **Toon live voorbeeld** does the same for its own override). Nothing is saved or sent, and with *reduce motion* the result is shown at once. Each question can override the quiz default under **Weergave en onthulling van deze vraag**; minigame and ranking questions always use the standard look. **Verrassing** picks a style per question, and every device sees the same one. Classic and bars stay the default. The animation only decorates the reveal: the written winner, the scores and who is eligible to see what are unchanged, the written result appears when the animation ends (about 3 seconds), and **Animatie overslaan** skips it. Devices with *reduce motion* skip the animation and show the result at once. A reveal is only staged when there is a winner or correct answer to unveil; ranking questions and questions without votes show their normal result.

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
node tests\support\ci-shards.mjs check         # the CI shards together run every test exactly once
```

The hosted workflow does not run `npm test` on one runner. It splits the regression over six parallel jobs (`themes-a`, `themes-b`, `appearance`, `devices`, `admin` and `rest`), each with its own runner, storage emulator, API and web client, so a full run takes about ten minutes instead of almost fifty. The groups are defined in `tests\support\ci-shards.mjs`; run one locally with `node tests\support\ci-shards.mjs run devices`. `rest` runs everything the other groups do not name, so a new spec file or theme still runs, and the `check` step fails when a group matches nothing or a test would run twice or not at all. Rebalance the groups there when one job becomes clearly slower than the others. The **Deploy Roundmates** workflow reuses the green Verify run of the same commit that the push to `main` started, waiting for it when it is still running; without such a run it verifies the commit itself, so nothing is deployed unchecked. A newer push or pull request cancels the older Verify run of the same branch.

`npm test` runs every spec in `tests\` with one worker against its own Azurite table emulator, assistant model mock, API (port 15075) and Vite server (port 15173). It never uses your Azure subscription and never sends mail, and the full suite takes about an hour on a developer machine. `full-table.spec.ts` plays a whole game with a quizmaster, a TV and ten phones of different sizes; `devices.spec.ts` walks every participant and host screen on thirteen viewports and checks the TV on nine TV and projector sizes with a full 50-player room; `builder-flow.spec.ts` and `admin-scenarios.spec.ts` cover building quizzes and every administrator task. Do not run two copies on the same ports: start a second checkout with `$env:FRIENDSQUIZ_E2E_PORT_OFFSET = 1000`. A failed test keeps a trace and screenshots in `test-results\`; open one with `npx playwright show-trace test-results\<test-folder>\trace.zip`. When the hosted workflow fails, download the `playwright-test-results-<group>` artifact of the failing job for the same files.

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
   # Optional: switches on the Chromecast button (see docs/chromecast.md). Leave unset to keep Cast off.
   $env:FRIENDSQUIZ_CAST_APPLICATION_ID = '<8-character Cast application id>'
   az deployment group create --subscription $subscription --resource-group $group --parameters infra\main.bicepparam
   Remove-Item Env:\FRIENDSQUIZ_ENTRA_CLIENT_SECRET
   ```

   The template owns the App Service setting collection and replaces it on every deployment, so a setting added by hand (for example `Cast__ApplicationId` set with `az webapp config appsettings set`) is removed by the next manual deployment unless the template carries it. Only the Cast application ID has an optional parameter; set `FRIENDSQUIZ_CAST_APPLICATION_ID` again whenever you deploy the template manually, and re-add any other setting you added by hand. The GitHub deploy workflow ships code only and does not touch the settings.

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

`roundmates.net` is registered at GoDaddy and verified as a custom domain in the Microsoft Entra tenant; it is not an Azure resource. Its DNS lives in an Azure DNS zone in `rg-friendsquiz-prod` (about EUR 0.50 a month plus cents for queries), and the web app serves the apex and `www` names with free App Service managed certificates. The default `friendsquiz-basvb1992.azurewebsites.net` address stays live: the Cast receiver is registered on it and the deploy check and earlier mails use it. The app redirects `www.roundmates.net` to the apex itself (`server/CanonicalHost.cs`: a 308 that keeps path, query and method, except for `/.well-known` paths, which stay on the host that was asked so certificate validation and renewal keep working). That only runs while `FRIENDSQUIZ_PUBLIC_ORIGIN` is a public https address, and every other host name is served as it is.

**1. Create the DNS zone.** The records send the apex to the web app's inbound IP address and `www` to the default address; the two `asuid` TXT records prove ownership to App Service. Copy any record you still need from the old DNS first (here the MX record that verifies the domain in Entra).

```powershell
$group = 'rg-friendsquiz-prod'; $app = 'friendsquiz-basvb1992'; $domain = 'roundmates.net'
$ip = az webapp config hostname get-external-ip -g $group -n $app -o tsv
$verification = az webapp show -g $group -n $app --query customDomainVerificationId -o tsv
az network dns zone create -g $group -n $domain
az network dns record-set a add-record -g $group -z $domain -n '@' -a $ip
az network dns record-set cname set-record -g $group -z $domain -n www -c "$app.azurewebsites.net"
az network dns record-set txt add-record -g $group -z $domain -n asuid -v $verification
az network dns record-set txt add-record -g $group -z $domain -n asuid.www -v $verification
```

**2. Delegate the name servers.** Only the registrar can do this. At GoDaddy open the domain, choose DNS, then Nameservers, then *I'll use my own nameservers* and enter the four names that `az network dns zone show -g $group -n $domain --query nameServers -o tsv` lists. The registry record (`https://rdap.verisign.com/net/v1/domain/roundmates.net`) shows the change within minutes; resolvers that cached the old name servers can take up to 48 hours. To keep DNS at GoDaddy instead, delete its parked `A` and `www` records and add the same four records there.

**3. Bind and secure both host names** once they resolve to the web app. App Service checks this through its own resolvers, so retry if it complains right after the change.

```powershell
foreach ($h in $domain, "www.$domain") {
  az webapp config hostname add -g $group --webapp-name $app --hostname $h
  az webapp config ssl create -g $group -n $app --hostname $h          # free App Service managed certificate
}
az webapp config ssl list -g $group --query "[].{host:subjectName,thumbprint:thumbprint}" -o table
az webapp config ssl bind -g $group -n $app --certificate-thumbprint <thumbprint> --ssl-type SNI   # once per host name
```

If `ssl bind` crashes on a managed certificate, set SNI through ARM instead, once per host name:

```powershell
$site = az webapp show -g $group -n $app --query id -o tsv
@{ properties = @{ sslState = 'SniEnabled'; thumbprint = '<thumbprint>' } } | ConvertTo-Json | Set-Content sni.json
az rest --method put --url "https://management.azure.com$site/hostNameBindings/<host>?api-version=2023-12-01" --body '@sni.json'
```

**4. Switch the app over** once `https://roundmates.net/health/ready` answers `200`.

- In the sign-in app registration, add `https://roundmates.net/.auth/login/aad/callback` and `https://www.roundmates.net/.auth/login/aad/callback` as Web redirect URIs and keep the `azurewebsites.net` one. Without them administrator sign-in fails with AADSTS50011 on the new address.
- Set `FRIENDSQUIZ_PUBLIC_ORIGIN` to `https://roundmates.net` with `az webapp config appsettings set`. This restarts the app. Email links are built from it, and it only works together with the two email settings (see [Invite a quizmaster](#invite-a-quizmaster)). A manual Bicep deployment removes all three again (see the note in the one-time bootstrap above).
- Set the GitHub environment variable `AZURE_WEBAPP_URL` to `https://roundmates.net` so the deploy check uses the new address.
- Quizmasters sign in again on the new address, because browser storage is kept per address.
- The Cast receiver can stay registered on the old address; see [docs/chromecast.md](docs/chromecast.md).
- A sender address on the new domain, verified in Email Communication Services, also lifts the Azure-managed email domain's limit of 5 mails a minute and 10 an hour (see [Email opt-ins](#email-opt-ins)).

### Search engines

`server/SearchIndexing.cs` decides what crawlers see; it needs `FRIENDSQUIZ_PUBLIC_ORIGIN` (set in production) for absolute URLs.

- `/robots.txt` allows the public pages, closes `/api/`, `/cast-receiver/`, `/live` and `/tv`, and names `<origin>/sitemap.xml`. `/sitemap.xml` lists only `<origin>/` and `<origin>/borrel/`, the pages that answer 200 and are meant to be found. Without a public origin (development, browser tests) the sitemap is a 404 and robots.txt has no `Sitemap:` line.
- The public pages carry a canonical link and `og:url` on the public origin: `/` (with or without campaign parameters such as `utm_*`, `fbclid`, `gclid`, `ref`, which therefore count as `/`) and `/borrel/`. `/ontdek/` is kept as a build entry for the dev server but redirects permanently (301) to `/` in production, query string included.
- Every app route answers with `X-Robots-Tag: noindex, nofollow`: any URL with a functional parameter (`room`, `host`, `screen`, `scoreboard`, `tv`, `account`, `contact`, `minigame`, `join`, ...), `/tv`, the Cast receiver, `/api/*`, the SignalR hub, health checks and every other path that falls back to the app shell. robots.txt deliberately does not block those URLs, because a crawler that may not fetch a page never sees its `noindex`. The `index.html` shell also holds the home canonical, so the header is what keeps those routes out of the index. A new functional query parameter must be added to `FunctionalParameters` in `SearchIndexing.cs`.
- `/en/` and `/es/` are not published; see issue #23. After a release, submit the sitemap in Google Search Console and Bing Webmaster Tools (an owner task) and check `curl -I https://roundmates.net/ontdek/` and `/robots.txt`.
- Tests: `tests/engine/SearchIndexingChecks.cs` runs the production pipeline against a fake web root; `tests/seo-meta.spec.ts` checks the static heads and the proxied endpoints.
