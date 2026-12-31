# Roundmates roadmap

Roundmates is a Dutch-first, browser-based party quiz. This roadmap separates
implemented features from checks and work still to do.

For the original brief, game/marketing assessment, and prioritized milestones,
see [BEOORDELING.md](BEOORDELING.md). The agreed visual identity, themes, TV layout
and phased redesign (waves W1–W4) are in
[docs/design-direction.md](docs/design-direction.md). **Waves 1 to 3 are built** (tokens,
fonts, mark, phone screens, the 16:9 TV stage, the host cockpit, the reveal and finale
moments, the mini-game screens, the editor and administrator surfaces, the sign-in and the
promo rebuild) and were followed by a UX review; wave 4 is not. The art direction,
illustration rules, copy voice and share kit are in
[docs/brand/STYLEGUIDE.md](docs/brand/STYLEGUIDE.md) and
[docs/brand/MARKETING-GUIDE.md](docs/brand/MARKETING-GUIDE.md).

## Available now

- **Discuss answers together:** the host selects any revealed question for the
  TV or linked scoreboard, pages through its aggregate answers and returns to
  the game without changing scores. Highlights wait for the host and include
  question distributions, group points and completed mini-games. Individual
  mini-game attempts are not retained for shared review.

- **Lobby music:** an original 16-second Roundmates loop, custom direct HTTPS
  audio or silence. Quizmasters save a choice in the editor or override it for
  the current lobby under More options. Only host/TV devices offer playback,
  started by an explicit click, with separate pause and volume controls.
  Starting the quiz, changing tracks or hiding/leaving the page stops playback.
  Participant phones never start music; no streaming service integration,
  uploads or synchronized multi-device playback.

- A **hosting and joining pack** adds a private host checklist and prepared-quiz
  run sheet, persisted joining lock, optional player ready signals, a local
  no-score practice round and eight optional conversation starters for phones
  and TV. Readiness is separate from online status and never gates starting.
  Opening a question clears the conversation. No scoring rules or Azure resources
  change. See the [official-app research and guide](docs/hosting-research.md).

- A **start-up guide** ("Voordat jullie beginnen") opens above the lobby of a
  new room for quizmasters and administrators. The host chooses how the TV joins
  in (phones only, the address in the TV browser, a cast Chrome tab, or the
  built-in Chromecast connection), then gets only the steps that apply: joining,
  sound and music, teams, a short rules briefing and a final check that shares its
  ticks with the Backstage checklist. Nothing is stored on the server and it never
  starts the quiz. It has been tested in a browser, not yet with pilots or on a
  physical Chromecast.

- The template library has **25 editable examples**, five per content topic:
  Friends night, World travel, Music & film, Holidays and Social evening (18+).
  A mobile-friendly topic filter narrows the chooser to five quizzes.
  Each has three rounds, with nine questions or twelve in the social edition.
  Visual themes remain independently selectable.

- **Borrelavond (18+)**: a twelve-question social quiz template, plus independent
  **Lounge** styling and a **Borrelspel (18+)** option. Group votes, experience
  predictions, dilemmas and a creative toast use normal quiz points, with no
  drinking penalties or alcohol rewards. Anonymous voting is the starting point.
  [Research and house rules](docs/borrelquiz.md) explain the design and the
  ten-player, twelve-window rehearsal.

- Quizmasters can prepare, preview, publish, duplicate, and organize multi-round
  quizzes, up to 12 rounds and 60 questions. A 50-question Dutch sample is included.
- Questions can use the joined players' names as answer choices, or the quizmaster
  can choose a majority poll with custom multiple-choice options.
- Trivia questions can designate one correct custom answer; only players who chose
  it score, even if a different answer is more popular. An optional speed bonus
  rewards correct answers submitted in the first half of the voting time.
- Ranking questions shuffle three to six options and score only the exact order.
  Standard questions can have a linked HTTPS image, audio clip, video file, or embedded YouTube video.
- Open-answer questions collect short suggestions from players for private host
  moderation before a majority vote. Suggestions are not labeled with authors.
- **Same-answer** questions ("Zelfde antwoord") let every player type a short answer.
  Answers that match after ignoring capitals, accents, punctuation and one leading
  article form groups; only the biggest group scores (at least two players, tied
  groups all score) and everyone else earns nothing. Typed answers stay hidden until
  the reveal, and every built-in template includes one.
- In majority questions, the scoring rule is **pick the most popular option**. Players who chose a
  tied winning option all score. Points can include round/question multipliers,
  a unanimity bonus, and a double-points finale.
- Players join a room using the QR code or room code, choose an avatar, and enter a
  display name (up to 24 characters). Names must be unique in that room; no player
  account is needed.
- The quizmaster controls the session. A separate, synchronized, read-only screen
  shows the live game, with a fullscreen option.
- The TV view is a web page, not a video stream. Pair a TV browser with a short,
  single-use code, open its private display link, or mirror a browser tab.
  A Google Cast receiver and a **Cast naar tv** button are built and the Cast
  application is registered (the button shows when `Cast__ApplicationId` is set);
  they have only been tested against a simulated Cast framework, not on a real
  Chromecast (see [docs/chromecast.md](docs/chromecast.md)). AirPlay is only possible
  as OS screen mirroring; see the [casting research](docs/tv-casting-research.md).
- The configured administrator can create revocable quizmaster accounts using
  expiring one-time codes. Each invited host chooses an app password and has a
  separate library. A room code grants only player access. Administrators can
  also send invitations directly when Azure Email is configured, delete revoked
  accounts, and see recent account-management actions.
- Hosts can share versioned JSON quiz templates, choose a high-contrast theme,
  and preview question types and media descriptions before publishing. Voting and
  reveal sound cues are optional on each device.
- The public landing page introduces year-round friends' gatherings. It describes
  the mechanics, scoring, mini-games and limits, and embeds six recordings of the
  working app (scripted by `npm run promo:videos`, fictional participants, under a
  minute each, no autoplay). Supported browsers can install Roundmates
  as a standalone app; live gameplay still requires a connection. Quiz owners can
  invite active quizmasters to co-edit quizzes with stale-edit protection. Hosts
  can submit feedback and the administrator can triage the persisted backlog.

## Suggested roadmap

### Next milestones, in priority order

| Priority | Milestone | Done when |
| --- | --- | --- |
| P0 | Device and connection rehearsal | The ten-window run covers scoring, privacy and reconnect. Next, repeat a complete evening with iPhone Safari, Android Chrome and a physical TV; verify video start, scrubbing, background/resume and QR readability from the farthest seat. Then rehearse 25 and 50 browser clients before broader promotion. |
| P1 | Separate participant and host guides, not separate sites | **Built:** stable shareable `/` links jump to the participant and host guides. They cover joining, voting, reconnect, event rehearsal, recovery, TV safety and ending a session. Sharing omits room codes and access credentials; automated tests verify the URL. `/ontdek/` remains the public overview. |
| P2 | Quiz-level style presets with live previews | **Built:** Late night, Huisfeest and Retro TV bundle existing quiz themes, answer displays and reveal animations. Preview both phone and TV before applying. Per-question overrides, high contrast, reduced motion and administrator appearance are retained; no arbitrary CSS. |
| P3 | Small group-themed game pack | **Built:** Prijsgevoel (45 seconds, a fictional-price estimate) and Bliksemrangschikking (60 seconds, order three historical events with arrow controls), with pause/reload, replay protection and server scoring. Solutions stay private until reveal and are shown only to the player. Dezelfde Golflengte remains future work. |
| P4 | Privacy controls and a shareable finale | **Built:** per-question suppression of voter identities and personal callouts, including recap; an opt-in anonymous text card containing only group counts, combined points and the public link. No names, answers, individual scores or room credentials. |

### Latest implemented additions

- A voluntary, anonymous **60-second beta feedback form** (Dutch, English, Spanish)
  is offered after the finale, separately to the quizmaster and to each player.
  It is dismissible, never blocking, never repeated for the same room and role, and
  never shown on the TV. Answers are stored without room code, name, email, IP
  address or user agent for 90 days; the administrator console has a **Feedback**
  tab with counts, averages and comments (deletable). A Dutch
  [pilot checklist](docs/pilot/PILOT-CHECKLIST.md) explains how to run a pilot
  evening and read the results; its targets and owners are marked as owner
  decisions. No analytics or tracking were added.

- A public **practice round** (`/?demo=1`, "Probeer een ronde") lets a visitor try the
  majority-score rule without an account. It runs only in the browser with fictional
  players and eight simulated votes: no API call, no stored data, no randomness, and
  it never counts as a real evening in any metric. Dutch, English and Spanish, reduced
  motion and keyboard use are covered by `tests/demo-round.spec.ts`. The home page only
  gained a small secondary link; issue #3 reworks the homepage itself.

- A new **Zelfde antwoord** ("same answer") question type: players type a short
  answer on their phone, equal answers form groups, and only the people in the
  biggest group score (at least two players; tied groups all score). Typed answers
  never leave the server before the reveal, anonymous quizzes forget who typed what,
  and all 29 templates per language (Dutch, English, Spanish) now contain exactly one.
  The editor, the AI assistant, the TV, the scoreboard and the answer history support
  it. Typed text is not moderated before the reveal, which is why the type suits a
  trusted group.

- A **style guide and a marketing guide** ([docs/brand](docs/brand/STYLEGUIDE.md))
  now govern every picture, logo variant, interface element and line of copy.
  Twenty-two AI-generated illustrations (the Mates cast, occasion scenes, empty
  states, a 404, the join welcome and two 18+ pictures for `/borrel/`) were made
  with MAI-Image-2.7 and each one was checked against the guide and logged in
  [validation-log.md](docs/brand/validation-log.md): 27 briefs were approved from
  34 generations, including five backdrops for the share images. They sit on
  `/ontdek/`, `/borrel/`, the join page, the quizmaster invitation and the empty and
  error screens, never on the TV or in the game controls. Link previews and a share
  kit (story, square and flyer in Dutch, English and Spanish) are composed from the
  approved backdrops with live text. The eye checks were made by the AI assistant, so
  a person should look at the set before a wider launch.
- The one-pager header is now the logo and the navigation; the guides, appearance and
  language choices moved to a quiet strip below it. The pinned phone bar went from
  153 to 73 px with one call to action, and anchors are no longer hidden behind it.
  `tests/brand-art.spec.ts` guards the files and their weights, the placements, the
  header and bar budgets and the text-over-art safe zone. If the appearance request
  fails, visitors no longer get a raw technical line above the page; the administrator
  editor shows the reason and offers a retry.

- The social edition offers **six optional borrel rituals** between questions,
  alongside eight ordinary conversation starters. Host-controlled activities
  synchronize to phones and TV, survive reload and close at the next question.
  They award no points and never instruct or track drinking or participation.
- **Prijsgevoel** uses base price + extra - discount for a fictional item.
  Errors within 10%, 25% or 50% earn 3, 2 or 1 base points; otherwise zero.
  **Bliksemrangschikking** awards 3 base points for three correct positions
  and 1 for one correct position. Existing round multipliers and jokers apply.
  Raw attempts are discarded at reveal; the player's private feedback is
  cleared at the next question or when the game finishes.
- Hosts can suppress voter names, avatars and personal callouts **per question**
  without changing scoring or weakening global anonymity. Answer names and
  the scoreboard remain visible. An opt-in finale card shares aggregate counts
  and points, not identifiable results; clipboard errors allow manual selection.

- The promotional page was rewritten with concrete claims and an explicit
  "what it does not do" section, and its six demo videos were re-recorded from
  the current build. Recording them surfaced two layout bugs that are fixed:
  a four-option Kleurkolder wrapping into 3+1 tiles and a game-show preview that
  split words mid-word; four-option game-show tiles now form a 2×2 grid.
- Quizmasters can choose how answers look while voting (game show, bubbles,
  wanted poster, arcade, surprise) and how results are revealed (drumroll,
  race, podium, card flip, slot machine, surprise), per quiz with a per-question
  override and an in-editor preview. The animation is client-side decoration
  with a skip button; scoring, privacy and the written result are unchanged,
  and reduced-motion devices skip it.
- Quiz-level presets (**Late night**, **Huisfeest**, **Retro TV**) apply existing
  theme, answer and reveal settings together. Quizmasters can preview the phone
  and TV layouts before applying; this leaves question overrides, administrator
  appearance, contrast options and reduced-motion behavior intact.

- A dedicated administrator console (`/?host=admin`) approves or declines
  quizmaster requests, switches requests on or off, and shows aggregate usage
  dashboards without exposing quiz content, except for the quizzes a quizmaster
  has explicitly chosen to share with administrators (see the README section
  *Quiz support for administrators*). Visitors can request quizmaster
  access from the library; nothing is granted until the administrator approves.
- A quizmaster can switch **Beheerders mogen meehelpen** on for one quiz. Every
  administrator can then find it in the console's **Hulp** queue, edit its setup
  (with stale-edit protection; publishing stays with the quizmaster) and use
  Assistmate on it. Players, evenings and results are never shared, and the access
  ends the moment the switch is turned off.
- The approved Roundmates name replaces public app branding, invitations,
  metadata, installed-app name and export filenames without migrating identities.
- Twelve short, playable mini-games can be inserted anywhere in a quiz round.
  Server-controlled attempts, private boards, replay protection and bounded timers
  feed the existing individual/team scoreboard and truthful mini-game recaps.

- Hosts can review previously revealed answers during play; the final podium, TV
  and session history include a complete answer recap, preserving vote anonymity.
- Players can choose an optional bounded, metadata-free profile photo or selfie
  before joining. Photos follow room retention and deletion.
- A ten-profile browser rehearsal verifies question-by-question and final scores.

### 0. Rehearse on the event network

- The automated browser rehearsal covers host, phone-sized players, and a
  separate presentation browser. The [organizer checklist](README.md#rehearse-and-recover-a-quiz-night)
  covers the remaining rehearsal with two real phones and the venue network.
- A larger rehearsal with ten independent browser profiles and five questions
  checked all 50 individual awards and cumulative scores, both locally and
  against the current production version. The planned total of 71 points matched.

### 1. Improve hosting the room on a TV

- The TV compatibility check includes a fullscreen corner pattern and a sample
  question at presentation size. Verify both on the actual TV browser, from the
  farthest seat.
- The Chromecast path is implemented (B3 to B5 below) and the Cast application is
  registered, but it is **not tested on a real Chromecast** and not yet published.
  Chromecasts with an old browser engine show a "too old" notice (see
  [docs/chromecast.md](docs/chromecast.md)). AirPlay is not implemented: the
  [casting research](docs/tv-casting-research.md) concludes that a Google Cast
  Custom Web Receiver is feasible for Chromium senders (one-time US$5 Google
  registration, a registered test Chromecast), while AirPlay only supports OS
  screen mirroring.
- The TV is now a chrome-free `100dvh` 16:9 stage that clips instead of scrolling;
  automated tests check 1280×720 and 1920×1080. Still verify it on the actual TV
  browser, from the farthest seat.

### 2. Party polish and collaboration

- Co-edit conflicts let editors keep their own draft copy or explicitly load the
  newest version. Validate this and feedback triage with real quizmasters.
- The join form's photo and selfie pickers are styled (a Dutch "Foto toevoegen"
  button instead of the browser's default file input).

### 3. Operational maturity

- Room-storage readiness and the installable app assets are checked by the
  deployment workflow. Configure external alerting and review costs and data
  retention before larger events.
- Keep the current single App Service instance until a scale-out design for realtime
  updates has been added and tested.
- The organizer guide covers room recovery and template/score exports. Design
  and test a full Azure Tables restore; revisit retention and privacy before
  widening access.
- Assistmate has an in-app monthly cost estimate with a cap (default € 12), warnings
  at 50% and 80%, a hard stop and an administrator kill switch (see the README).
  It is an estimate from token counts, not an invoice. The Azure budget alerts, the
  Azure-side limits and any change to the daily limits stay **Owner** decisions.

## Phased roadmap

Phases are ordered by risk reduction first, then reach. Sizes are rough:
**S** = under a day, **M** = a few days, **L** = a week or more. Items marked
**Owner** need a decision, a purchase, or real people; they are not started
automatically.

### Phase A — Prove the live game on real hardware

Goal: show that a real quiz night works end to end before adding reach.

| Item | Size | Exit criterion |
| --- | --- | --- |
| Rehearse with two real phones, the real TV and the venue Wi-Fi (checklist in the README) | S, **Owner** | One full quiz played; reconnect and TV re-pair succeed. |
| Three independent pilot quizmasters with groups; define success criteria *before* the pilots (completion rate, setup time, issues found) | L, **Owner** | Written results; top five issues triaged into the backlog. The finale feedback form and the [pilot checklist](docs/pilot/PILOT-CHECKLIST.md) are built; running the pilots and confirming the targets in it is owner work. |
| Per-device TV instructions: Chrome *Cast tab*, AirPlay *Screen Mirroring*, TV browser, HDMI laptop | S | README and in-app help match what pilots can actually do. In-app start-up guide shipped for phones only, TV browser, Chrome tab and Chromecast; AirPlay and HDMI laptop are still to do, and pilots must confirm it. |
| Quizmaster onboarding walkthrough for first-time hosts | M | A new host prepares and publishes a quiz unaided in under 15 minutes. The start-up guide covers opening the room (screen, joining, sound, teams, rules, final check); preparing and publishing a quiz is not guided yet. |

### Phase B — Cast to the TV (Chromecast first)

Goal: remove the need for a TV browser or an HDMI laptop on Chromecast and
Google TV. Detailed analysis: [casting research](docs/tv-casting-research.md).

| Item | Size | Exit criterion |
| --- | --- | --- |
| B1. Presentation API experiment with a real Chromecast (no registration) | S, **Owner** (needs the device) | Documented yes/no: does an HTTPS page render on the Chromecast? |
| B2. Decision gate: at least two quizmasters want one-click casting and own a Chromecast/Google TV | — , **Owner** | Owner approves the one-time US$5 Cast developer registration and a team email. |
| B3. Cast Custom Web Receiver at `/cast-receiver`, receiving only a single-use pairing code over a custom namespace, pairing in memory, rendering the existing read-only TV view | M | **Built** and registered (receiver URL and app ID set), not yet verified on a registered test device; no names in logs; burn-in protection; a Chromecast too old for the quiz view shows a notice and tells the sender. The route fix that makes `/cast-receiver/` serve the receiver in production is in the code and goes live with the next deploy. |
| B4. Cast sender button on the host room, feature-flagged and lazy-loaded, hidden on unsupported browsers | S | **Built** (host menu, "Cast naar tv"). Never auto-casts; game works unchanged when the Cast scripts are blocked. Shown to Chrome/Edge hosts as soon as `Cast__ApplicationId` is set (it is, on production). |
| B5. Tests and hardening: fake-Cast Playwright tests, server privacy tests for the pairing path, 90-minute real-device soak, CSP/header review | M | Fake-Cast Playwright tests (`tests/cast.spec.ts`) and a routing regression check for the receiver URL (`tests/engine`, plus the deploy smoke test) are done. The real-device soak is still open. The header review is done: `server/SecurityHeaders.cs` and `docs/security-headers.md`. |
| B6. Publish the receiver in the Cast console and release through the protected workflow | S, **Owner** | The application is registered and `Cast__ApplicationId` is set. Still open and the owner's: confirm the receiver URL, register the test devices, run the device checklist, then **Publish** (see [docs/chromecast.md](docs/chromecast.md)). |

Out of scope unless there is a business case: an AirPlay integration (the web
platform only allows AirPlay for audio/video elements), a native iOS/tvOS app,
and an Android TV app with Cast Connect.

### Phase C — Reliable operations

Goal: a bigger event or a second quiz night in parallel does not need heroics.

| Item | Size | Exit criterion |
| --- | --- | --- |
| Alerts on availability, error rate and storage health, with an owner | M, **Owner** (budget) | A failure notifies someone within minutes. |
| Mail health: read-only administrator card (outbox status, oldest waiting mail, last send and failure, hourly budget) | S | **Built** (`/api/host/admin/mail-health`). Still **Owner**: an Azure Monitor alert on mail failures, an SPF/DKIM/DMARC check and a real-mailbox test in NL, EN and ES. |
| Table restore drill in an isolated environment; documented recovery targets and costs | M | A written, rehearsed runbook; no restore tests on production. |
| Multi-room load test: many rooms, real reconnects, long sessions, shared networks | M | Measured limits and a documented capacity per instance. |
| SignalR scale-out design (for example Azure SignalR Service) before adding instances | L | Design and test results; the single-instance rule stays until then. |
| Cost review and retention policy at larger volumes | S, **Owner** | Monthly cost forecast per active room. |

### Phase D — Responsible sharing

Goal: be able to invite strangers, not only friends of friends.

| Item | Size | Exit criterion |
| --- | --- | --- |
| Privacy statement, terms, contact and deletion procedure, incident process | M, **Owner** (legal review) | Published and linked from the intro page and join flow. **Draft built (R06, #6):** `/privacy/`, `/voorwaarden/`, `/contact/` in NL/EN/ES, linked from the footer and join/login/request screens; still needs the owner's legal review, a controller identity, a contact address and an incident process. |
| Policy for user-submitted content (avatars, photos, media links, open answers) with reporting and removal paths | M | Administrator can remove content; policy documented. |
| Administrator console: moderation queue, request notes, audit export and usage trends | M | Administrator can answer "who ran quizzes, and when" without reading quizzes. |
| Accessibility audit (keyboard, screen reader, contrast, reduced motion, large text on TV) | M | Findings fixed or tracked; results in the README. |

### Phase E — Measured growth

Goal: grow only with evidence from Phase A.

| Item | Size | Exit criterion |
| --- | --- | --- |
| Decide audience, access model and price from pilot results | S, **Owner** | One written strategy; no tracking added without a lawful basis and transparency. |
| Shareable end-of-night recap (image or page) with opt-in sharing | M | Players can share a recap without exposing individual votes. |
| Bring-your-own-quiz library: community or curated template packs | L | Templates import cleanly; moderation exists first (Phase D). |
| Spanish language support and further languages | M | NL/EN/ES interface, website, invitations, mini-games, 25 templates and the 50-question sample are implemented. Native-speaker and real-device review remain open; custom quiz content is not automatically translated. |
| Print and share the kit: flyer with a QR code and the web address | S, **Owner** | `roundmates.net` answers, and the link-preview and canonical tags in the three `index.html` files name it. The flyers in `docs/brand/kit/` still carry no QR code or web address. Add both and check the printed code with a phone. |
| Search-engine structured data (JSON-LD) for the one-pagers | S | Not added yet. `roundmates.net` answers now, so it can be added; the data may only say what the product can back (no ratings, reviews or price). |
| A person signs off the approved art set | S, **Owner** | The eye checks in `docs/brand/validation-log.md` were made by the AI assistant. Look at the 22 pictures and the share kit; replace any that is wrong as described in the README (*Brand art and share images*). |

### Phase F — Game depth

Goal: more reasons to replay, while keeping the simple majority rule central.

| Item | Size | Exit criterion |
| --- | --- | --- |
| Mini-game library expansion, seasonal packs, and difficulty tuning from pilot data | M | New games keep the server-controlled attempt and replay rules. |
| Team play improvements (team names, per-team recaps, tie-break rounds) | M | Verified by the ten-profile rehearsal. |
| Photo and audio rounds with host-supplied, permission-checked media | M | Playback verified on iOS, Android and TV; no timer coupling. |
| Optional AI-assisted question drafting for hosts | L, **Owner** | Only if privacy, cost and quality review pass; hosts always review output. |
| Visual identity redesign, waves W1–W4 ([design direction](docs/design-direction.md)) | L, **Owner** | **W1 to W3 are built and reviewed** (see section 21 of the doc for the UX review, what it fixed and what is deferred). The brand art, style guide, marketing guide and share images are built ([docs/brand](docs/brand/STYLEGUIDE.md)). W4 (Matekaart, "Gok de groep", sound logo) and the full Klassiek re-expression, a share card and the deferred review items are open; each wave passes the doc's accessibility and Playwright criteria. |
| Custom domain `roundmates.net` (registered at GoDaddy, verified in Entra) | S, **Owner** | **Done.** Azure DNS serves it, both host names have managed certificates, `www` redirects to the apex, and `FRIENDSQUIZ_PUBLIC_ORIGIN` and `AZURE_WEBAPP_URL` use `https://roundmates.net`. Resolvers that cached the old name servers can take up to 48 hours. |

## Suggested first releases

| Release | Scope |
| --- | --- |
| **R1 — Prove the live game** | Finish quizmaster sign-in and test host, player, and TV views on separate devices. |
| **R2 — Clear question modes** | Player names, polls, trivia, and moderated open answers. |
| **R3 — Multiple quizmasters** | Single-use invitations, password reset, and owner-scoped libraries. |
| **R4 — Party extras** | Ranking and media questions, speed bonus, TV pairing, high contrast, quiz templates, and account deletion/audit history. |
| **R5 — Real-world rehearsal** | Phase A: real-device rehearsal, three pilots, per-device TV instructions, host onboarding. |
| **R6 — Chromecast** | Phase B: Presentation API experiment, then, if approved, the Cast receiver, sender button, tests and publication. |
| **R7 — Trust and scale** | Phases C and D: alerting, restore drill, load test, privacy/terms, content policy, accessibility. |
| **R8 — Growth and depth** | Phases E and F, guided by pilot results. |
