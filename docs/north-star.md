# Privacy-first measurement: the North Star (issue #14)

Roundmates measures one thing about use: **real group evenings**. It is counted on the server, shown only in the admin overview
("North Star: echte quizavonden") and never leaves the server. There is no client tracking, no third-party analytics, no tracking
pixel and no per-person or per-device data.

## Definition of a real evening ("geldige avond")

An evening counts when its room has

- at least **3 players** (removed players are not counted; the highest number the room reached counts),
- at least **5 revealed scoring questions** (a question counts once it was revealed with at least one vote, or it is a mini-game),
- the **finale reached** (the quizmaster finished the quiz).

**Excluded:** test rooms. These are the local single-question rooms of the development server (a room without a quiz). The demo
round is client-only and never creates a room.

**Rehearsals:** an evening that meets all three conditions but is hosted by the administrator account is a practice run of the
beheer (the audit excludes "beheeroefensessies"). It is not a North Star evening; it is counted separately as a *rehearsal*
(`NorthStarStep.Rehearsal`, shown as "Repetities"). A rehearsal never adds to the evening counters or the player histogram. Quizmasters
who rehearse with their own account cannot be told apart from real hosts, so those evenings count as real evenings.

The rule lives in `server/NorthStarRules.cs` and is checked in `tests/engine/NorthStarChecks.cs`.

## What is measured

Per day, a counter of rooms that reached each step (a room reaches a step through the earlier ones, once):

1. room created, 2. at least 3 players joined, 3. first reveal, 4. finale reached, 5. real evening (all of the definition).
A sixth counter, rehearsals, counts evenings that meet the definition but were hosted by the administrator.

The admin card shows, for the last 28 days: the number of real evenings, the funnel above, and the **median number of players** of
real evenings with the number of evenings it rests on. It also shows real evenings per day (28 days), per week (8 weeks, from
Monday) and per month (6 months), all UTC. Small numbers are shown as counts, never as percentages.

A step is counted on the day it is reached, so the funnel counts events in the window, not a cohort of rooms.

## Access requests and feedback on the card

Both are computed on request from data that already exists server-side, over the same 28 days, and add no new storage:

- **Access requests:** quizmaster accounts that came from a request (they hold an application text) and were created in the window:
  requested, approved, declined, still open, and the **median and longest time to approval** in hours (creation to decision).
  Only counts and durations leave the server, no name, email or text.
- **Feedback:** the anonymous after-evening feedback (issue #28) of the window: how many came in, the median rating (1-5) with how
  many ratings it rests on, how many would repeat, how many reported trouble. Free text is not shown on this card. The separate
  host suggestion box (`FeedbackStore`) is not part of this.

Endpoint: `GET /api/host/admin/north-star`, administrator only.

## Storage and retention

- Room rows (existing) keep two extra counters, `PeakPlayers` and `NorthStar` (the steps already counted), so a step is counted once.
  Room rows expire as before (unfinished after 7 days, finished after 90 days).
- Table `FriendsQuizNorthStar` holds one row per day with counts only: the step counters (including rehearsals) and a histogram of the players of real
  evenings (3 up to 12 or more). Rows older than 200 days are removed every six hours.
- Nothing stored holds a room code, name, token, host, address or time of day.

## Not covered by this measurement

Individual requests and feedback texts stay in the admin overview and the feedback tab; the card shows aggregates only.
