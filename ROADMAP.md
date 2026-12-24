# Friends Quiz roadmap

The live game is a Dutch-first, browser-based party quiz. This roadmap separates
what is already available from proposed work; planned features are not implemented yet.

## Available now

- Quizmasters can prepare, preview, publish, duplicate, and organize multi-round
  quizzes, up to 12 rounds and 60 questions. A 50-question Dutch sample is included.
- Questions can use the joined players' names as answer choices, or the quizmaster
  can provide custom multiple-choice options.
- Trivia questions can designate one correct custom answer; only players who chose
  it score, even if a different answer is more popular.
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
- The TV view is a web page, not a video stream. Open its private display link on a
  TV browser, mirror/cast that browser tab, or connect the computer to the TV. There
  is no built-in Chromecast/AirPlay integration.
- The configured administrator can create revocable quizmaster accounts using
  expiring one-time codes. Each invited host chooses an app password and has a
  separate library. A room code grants only player access.

## Suggested roadmap

### 0. Finish the first live-game check

- Complete Microsoft sign-in using the quizmaster's own password in the browser.
  Playwright confirmed that `basvanbredaa@gmail.com` is recognized by Microsoft
  and reached its password prompt; no password was entered or stored by the app.
- Create and publish a quiz, then test one complete question with the host, two
  phones, and a separate TV/browser. Confirm voting, reveal, scoring, reconnect,
  and fullscreen all work on the real network.

### 1. Add distinct question modes

Make the question mode explicit in the quiz editor so instructions and scoring
match the selected mode:

1. **Who fits best?** Keep player names as answer choices and reward players who
   predict the group's most popular choice. This is the current signature mode.
2. **Majority poll** Keep custom choices and predict the option most people select.
   This is already supported; make it easier to author and clearly label its scoring.
3. **Trivia / correct answer** Implemented: mark one choice as correct and score
   correctness. A speed bonus is not implemented.
4. **Open answer** Implemented locally: players submit short suggestions and the
   host reviews or removes them before publishing choices for a majority vote.
   Moderation is manual; there is no automatic content filter.
5. **Later:** ranking/order questions and image or audio prompts. Decide how each
   mode scores before adding it to the editor.

### 2. Let other people own their quizzes

- Implemented: the administrator creates a named app account and an expiring,
  single-use invitation code. The recipient redeems it and sets their own password;
  they do not need an Entra identity. Each account owns a separate library.
- Implemented: the administrator can reissue unused codes, issue a password-reset
  code for active accounts, and revoke access.
- Still needed: account deletion, audit history, and any richer
  owner/editor roles or Microsoft-based invited-host identities.
- Keep invitation codes separate from short room codes. A room code must never
  grant account, library, or administration access.

### 3. Improve hosting the room on a TV

- Keep the existing TV-browser route as the primary display; verify it on common
  TV browsers and at party-distance font sizes.
- Implemented: copy the private TV link from the host view. Further improve the
  "Open TV screen" handoff and document how to open the private display
  link on the TV or cast/mirror it from a phone or laptop.
- Consider built-in casting only if direct casting is a real user need. The current
  app does not stream video and does not implement Chromecast or AirPlay.

### 4. Party polish and accessibility

- Improve editor guidance, question-mode examples, previewing, and recovery from
  accidental edits.
- Add optional sound, accessible high-contrast themes, and a strong mobile/TV
  layout for larger text and screen readers.
- Consider installable PWA support, media questions, and shareable quiz templates
  after the core multiplayer and permission flows are stable.

### 5. Operational maturity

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
| **R2 — Clear question modes** | Implemented locally: majority, correct-answer trivia, and host-moderated open-answer voting. |
| **R3 — Multiple quizmasters** | Implemented locally: revocable single-use invites, password-reset codes, and owner-scoped libraries; deletion and audit history remain. |
| **R4 — Party extras** | Better TV handoff, accessibility polish, and then evaluate media. |
