# Hosting and joining: research and implemented additions

Research checked against official product/help pages. Features may depend on subscriptions; this is a feature comparison, not a price comparison or endorsement.

| App | Verified capability | Relevance to Roundmates |
| --- | --- | --- |
| [Kahoot: live game settings](https://support.kahoot.com/hc/en-us/articles/115016055107-Live-game-settings) | Lock joining, player-selected teams, discussion time with Team Talk, nickname generation, accessible display options and live reactions. | Roundmates already has teams, readable phone questions and optional reactions. Joining control is useful; discussion should support the table rather than add more scoring mechanics. |
| [AhaSlides: make and run a quiz](https://docs.ahaslides.com/using-slide-types/how-to-make-and-run-a-quiz) | A lobby with participant names and avatars, QR/code joining, and a recommendation to test a quiz on your phone before hosting. | Reduce first-question confusion with a short local practice interaction and a host rehearsal checklist. |
| [Mentimeter: host the Quiz Competition](https://help.mentimeter.com/en/articles/4305015-how-to-host-the-quiz-competition) | An initial lobby, assigned avatars/nicknames, host-started questions and feedback on participant phones. It remembers returning devices. | Make the difference between joining, being connected and being ready explicit while preserving Roundmates' existing browser-profile identity. |
| [Wayground, formerly Quizizz: product overview](https://help.wayground.com/support/solutions/articles/158000403991-what-is-wayground-) | Instructor-paced and student-paced sessions, practice resources, accommodations, reports and co-editing. | A lightweight warm-up fits a friends' evening. A separate self-paced product, AI grading or learning-management integration would expand the scope unnecessarily. |

The ready signal, private run sheet and curated conversation starters below are Roundmates design choices inspired by those workflows; these sources do not establish that every competitor offers those exact features.

## Built in this release

**Quizmaster: open More options in the room.**

- **Backstage: checklist and run sheet** contains a manual checklist for the network, TV, media, rules and pacing. Its checks stay in the current tab for the room; they are not automatic hardware tests. Prepared quizzes also show upcoming question text, round, question type, configured answer time and media type. Only the authorized, signed-in owner receives that outline. It cannot be shared with players or the TV.
- **Block/allow new participants** persists the joining setting. Existing player credentials still work: reloading in the same browser profile does not require joining again. Someone on a new browser/device, or someone who cleared site data, needs the host to reopen joining. Blocking is not a replacement for safe handling of room links and credentials.
- **A table conversation starter** lets the host choose from eight original, bilingual prompts about a soundtrack, mascot, useless superpower, snack, holiday, film, robot dance or team motto. It is optional, has no timer or points, and accepts no personal submissions. Prompts appear on phones and the TV only in the lobby, introductions, question-ready screens and intermediate leaderboards. Opening a question or finishing the game clears the prompt.

**Participants: in the lobby.**

- **Practice round, no points** lets players try answer buttons without sending a vote, using a joker, recording a score or revealing a real question. Unlike the real game, they can change their practice answer. It is not a connectivity test.
- **I'm ready / Not ready after all** is an explicit, optional signal persisted in the room. The host sees how many people are ready, separately from connection status. Players can revoke it until the quiz starts. The host is not forced to wait for everyone; starting still requires the existing minimum of two players.

## Boundaries and next choices

No new Azure resources, third-party runtime dependencies, tracking, player accounts or changes to scoring are needed. Room retention and deletion cover ready signals and conversation state; local checklist state contains no room credential.

Remaining candidate features, not implemented here: host-only presenter notes, a safe multi-question spreadsheet import with preview, optional trivia explanations after reveal, and a venue rehearsal on real phones/TV. Automatic progression, individualized time limits and power-ups need explicit game-design work before adding them: they could undermine the shared pacing and existing fairness rules.

Tests cover role authorization, malformed readiness input, persistence and old snapshots, locked joining and existing-player return, no-score practice, both UI languages, ten independent player browser contexts, and phone/TV layout. Browser emulation is not physical-device or human usability testing.
