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
round is client-only and never creates a room. Evenings an administrator or quizmaster plays themselves with a quiz cannot be told
apart from real ones, so rehearsals with three or more people do count.

The rule lives in `server/NorthStarRules.cs` and is checked in `tests/engine/NorthStarChecks.cs`.

## What is measured

Per day, a counter of rooms that reached each step (a room reaches a step through the earlier ones, once):

1. room created, 2. at least 3 players joined, 3. first reveal, 4. finale reached, 5. real evening (all of the definition).

The admin card shows, for the last 28 days: the number of real evenings, the funnel above, and the **median number of players** of
real evenings with the number of evenings it rests on. It also shows real evenings per day (28 days), per week (8 weeks, from
Monday) and per month (6 months), all UTC. Small numbers are shown as counts, never as percentages.

A step is counted on the day it is reached, so the funnel counts events in the window, not a cohort of rooms.

## Storage and retention

- Room rows (existing) keep two extra counters, `PeakPlayers` and `NorthStar` (the steps already counted), so a step is counted once.
  Room rows expire as before (unfinished after 7 days, finished after 90 days).
- Table `FriendsQuizNorthStar` holds one row per day with counts only: the five step counters and a histogram of the players of real
  evenings (3 up to 12 or more). Rows older than 200 days are removed every six hours.
- Nothing stored holds a room code, name, token, host, address or time of day.

Endpoint: `GET /api/host/admin/north-star`, administrator only.

## Not covered by this measurement

Access requests to approval, time to approval and voluntary feedback are already in the admin overview and the feedback tab; they
were not merged into this card.
