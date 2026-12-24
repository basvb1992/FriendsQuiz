# Friends Quiz roadmap

The live game is a Dutch-first, browser-based party quiz. This roadmap separates
what is already available from proposed work; planned features are not implemented yet.

## Available now

- Quizmasters can prepare, preview, publish, duplicate, and organize multi-round
  quizzes, up to 12 rounds and 60 questions. A 50-question Dutch sample is included.
- Questions can use the joined players' names as answer choices, or the quizmaster
  can choose a majority poll with custom multiple-choice options.
- Trivia questions can designate one correct custom answer; only players who chose
  it score, even if a different answer is more popular. An optional speed bonus
  rewards correct answers submitted in the first half of the voting time.
- Ranking questions shuffle three to six options and score only the exact order.
  Any question can have a linked HTTPS image or audio clip.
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
  also delete revoked accounts and see recent account-management actions.
- Hosts can share versioned JSON quiz templates, choose a high-contrast theme,
  and preview question types and media descriptions before publishing. Voting and
  reveal sound cues are optional on each device.
- The public landing page presents the Glitter & Glamour — New Year's Eve experience
  with a responsive product walkthrough. Quiz owners can invite active quizmasters
  to co-edit quizzes with stale-edit protection. Hosts can submit feedback and the
  administrator can triage the persisted backlog.

## Suggested roadmap

### 0. Finish the first live-game check

- Create and publish a quiz, then test one complete question with the host, two
  phones, and a separate TV/browser. Confirm voting, reveal, scoring, reconnect,
  and fullscreen all work on the real network.

### 1. Improve hosting the room on a TV

- Keep the existing TV-browser route as the primary display; verify it on common
  TV browsers and at party-distance font sizes.
- Consider built-in casting only if direct casting is a real user need. The current
  app does not stream video and does not implement Chromecast or AirPlay.

### 2. Party polish and collaboration

- Consider installable PWA support.
- Validate quiz co-editing and feedback triage with real quizmasters, then refine
  the owner/editor experience based on their feedback.

### 3. Operational maturity

- Add alerting and useful application diagnostics before relying on the game for
  larger events. Review costs and data retention as usage grows.
- Keep the current single App Service instance until a scale-out design for realtime
  updates has been added and tested.
- Add backup/recovery and organizer documentation; revisit retention and privacy
  choices before allowing more quizmasters.

## Suggested first releases

| Release | Scope |
| --- | --- |
| **R1 — Prove the live game** | Finish quizmaster sign-in and test host, player, and TV views on separate devices. |
| **R2 — Clear question modes** | Player names, polls, trivia, and moderated open answers. |
| **R3 — Multiple quizmasters** | Single-use invitations, password reset, and owner-scoped libraries. |
| **R4 — Party extras** | Ranking and media questions, speed bonus, TV pairing, high contrast, quiz templates, and account deletion/audit history. |
