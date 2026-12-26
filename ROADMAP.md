# Roundmates roadmap

Roundmates is a Dutch-first, browser-based party quiz. This roadmap separates
implemented features from checks and work still to do.

For the original brief, game/marketing assessment, and prioritized milestones,
see [BEOORDELING.md](BEOORDELING.md).

## Available now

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
  There is no built-in Chromecast/AirPlay integration.
- The configured administrator can create revocable quizmaster accounts using
  expiring one-time codes. Each invited host chooses an app password and has a
  separate library. A room code grants only player access. Administrators can
  also send invitations directly when Azure Email is configured, delete revoked
  accounts, and see recent account-management actions.
- Hosts can share versioned JSON quiz templates, choose a high-contrast theme,
  and preview question types and media descriptions before publishing. Voting and
  reveal sound cues are optional on each device.
- The public landing page introduces year-round friends' gatherings with a
  responsive product walkthrough and real demo videos. Supported browsers can install Roundmates
  as a standalone app; live gameplay still requires a connection. Quiz owners can
  invite active quizmasters to co-edit quizzes with stale-edit protection. Hosts
  can submit feedback and the administrator can triage the persisted backlog.

## Suggested roadmap

### Latest implemented additions

- A dedicated administrator console (`/?host=admin`) approves or declines
  quizmaster requests, switches requests on or off, and shows aggregate usage
  dashboards without exposing quiz content. Visitors can request quizmaster
  access from the library; nothing is granted until the administrator approves.
- The approved Roundmates name replaces public app branding, invitations,
  metadata, installed-app name and export filenames without migrating identities.
- Ten short, playable mini-games can be inserted anywhere in a quiz round.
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
- Consider built-in casting only if direct casting is a real user need. The current
  app does not stream video and does not implement Chromecast or AirPlay.

### 2. Party polish and collaboration

- Co-edit conflicts let editors keep their own draft copy or explicitly load the
  newest version. Validate this and feedback triage with real quizmasters.

### 3. Operational maturity

- Room-storage readiness and the installable app assets are checked by the
  deployment workflow. Configure external alerting and review costs and data
  retention before larger events.
- Keep the current single App Service instance until a scale-out design for realtime
  updates has been added and tested.
- The organizer guide covers room recovery and template/score exports. Design
  and test a full Azure Tables restore; revisit retention and privacy before
  widening access.

## Suggested first releases

| Release | Scope |
| --- | --- |
| **R1 — Prove the live game** | Finish quizmaster sign-in and test host, player, and TV views on separate devices. |
| **R2 — Clear question modes** | Player names, polls, trivia, and moderated open answers. |
| **R3 — Multiple quizmasters** | Single-use invitations, password reset, and owner-scoped libraries. |
| **R4 — Party extras** | Ranking and media questions, speed bonus, TV pairing, high contrast, quiz templates, and account deletion/audit history. |
