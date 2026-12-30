# Roundmates marketing guide

How Roundmates talks, who it talks to and where. It sits next to the
[style guide](STYLEGUIDE.md) (looks, art, prompts, validation) and builds on
[design-direction.md](../design-direction.md) §14 (voice) and §15 (promo structure). Use it
before you write a headline, a caption, a mail, a flyer or an ad, and before you ask the image
model for a marketing visual.

## Contents

1. [Strategy and guard rails](#1-strategy-and-guard-rails)
2. [Audience](#2-audience)
3. [Positioning and messages](#3-positioning-and-messages)
4. [Voice and microcopy](#4-voice-and-microcopy)
5. [Funnel](#5-funnel)
6. [Channels and formats](#6-channels-and-formats)
7. [Campaign ideas](#7-campaign-ideas)
8. [Six-week plan](#8-six-week-plan)
9. [Consent and compliance](#9-consent-and-compliance)
10. [Measuring without tracking](#10-measuring-without-tracking)
11. [Approval checklist](#11-approval-checklist)

## 1. Strategy and guard rails

**Proposed goal for the beta** (replace the number when the owner sets one): a first group of
about 20 approved quizmasters who each run at least one evening and tell us why the next
evening happens, or does not. Players are the growth loop: every evening puts a link in 2 to
50 phones.

| Lever | What we do |
| --- | --- |
| Make the first evening easy | the demo, example quizzes in NL, EN and ES, and Assistmate that drafts questions |
| Make the evening share itself | a join link in WhatsApp, a result worth showing, an invitation to host your own |
| Keep a warm list | two opt-ins: news (double opt-in) and "I want an account" |
| Stay credible | say only what is true today (below) |

### What we say, and what we never say

| Say | Never say |
| --- | --- |
| "In beta. Every quizmaster is approved by hand." | "Thousands of groups play Roundmates." (no numbers we cannot show) |
| "No app and no account for players." | Fake quotes, fake reviews, fake logos, fake counters |
| "2 to 50 players, one TV, everyone's phone." | "The best", "number one", "revolutionary" |
| "Tested with simulations and a pilot. Not yet at a large live event." | "Works on every TV." (Chromecast is not tested on a real device, and an old Chromecast cannot show the quiz view) |
| "The group decides." | A price or "free forever" before the pricing decision is made |
| "Answers can be anonymous." | Anything that implies we read private answers |

Numbers we quote (players, teams, rounds, questions, mini-games, question types, templates, languages) come from one module,
`client/src/claims.ts`. `tests/claims-sync.spec.ts` fails when copy, README or this guide quotes a different number than the
real data, and lints the built-in packs for complete NL/EN/ES content.

The only proof we show is **the demo**: a live join, a real reveal, the real screens.
Testimonials appear only when a real quizmaster has agreed to be quoted in writing.

## 2. Audience

### Primary: Sanne, the host (28 to 45)

Organises birthdays, game nights, family evenings and team drinks. Has a TV (or a laptop and
an HDMI cable), a group chat and about one hour. Is the kind of person who makes the playlist.

- **Wants:** an evening that works first time and makes the group laugh at *themselves*.
- **Fears:** setup pain, a quiz that is boring or mean, a friend who feels singled out.
- **Needs from us:** a template she can start with, questions she can edit, a TV screen that
  explains itself, and a quick way to say "this is how we play".
- **Where she finds us:** a friend's WhatsApp link, an Instagram story, a search for "quiz
  vrienden avond", a flyer at a game night.

### Secondary: Daan, the player (18 to 50)

Opens a link on the couch. He decides in ten seconds whether this is for him.

- **Wants:** to join without a signup and to feel the reveal.
- **Fears:** being exposed (an answer with his name), a phone full of notifications.
- **Needs:** a code and a name, an anonymous option, a reveal that is funny for the group.

### Tertiary: Mila, the borrel host (18+)

Hosts pre-drinks, a bachelorette or an office borrel. Wants spice without cringe.

- **Needs:** "met of zonder alcohol", no punishments, a separate 18+ page she can send to
  adults only.

### Objections and answers

| Objection | Answer (NL) |
| --- | --- |
| "Moet iedereen een app of account?" | Nee. Spelers openen een link en kiezen een naam. |
| "Waarom moet ik wachten op goedkeuring?" | We zijn in beta en keuren elke quizmaster met de hand goed. Zo blijft de avond fijn. |
| "Wat als iemand pijnlijk wordt?" | Jij kiest de vragen. Stemmen kan anoniem. Een buitenbeentje-claim kan maximaal twee keer per speler per avond en nooit bij anoniem stemmen. |
| "Ik heb geen Chromecast." | Open de tv-pagina in de browser van je tv of laptop en spiegel je scherm. |
| "Is dit voor drinkspelletjes?" | Daar is een aparte 18+ pagina voor: met of zonder alcohol, zonder drankstraffen. |

## 3. Positioning and messages

**Positioning line:** For friend groups who want an evening about *each other*, Roundmates is
the quiz on tv and phones where the group decides, unlike trivia apps that ask what you
know and score you on a database.

### Message house

| Level | Message |
| --- | --- |
| Promise | **Wie kent jullie écht?** |
| Support line | De quiz op tv en telefoon waarin de groep beslist. |
| Pillar 1: Jij tegen de groep | Iedereen kiest, daarna zie je jouw antwoord naast dat van de groep. Waar de groep het eens is, gaat de lamp aan. |
| Pillar 2: Klaar in vijf minuten | Eén tv, ieders telefoon. Geen app, geen account voor spelers. |
| Pillar 3: Jullie quiz | Begin met een sjabloon of schrijf zelf. Assistmate helpt met vragen en antwoorden. |
| Pillar 4: Veilig lachen | Anoniem stemmen, grenzen die de quizmaster bepaalt en 18+ apart. |
| Proof | de demo, de echte schermen, de handmatige goedkeuring |

### Taglines (use one per placement)

| Idea | NL | EN | ES |
| --- | --- | --- | --- |
| Promise | Wie kent jullie écht? | How well do you really know each other? | ¿Cuánto os conocéis de verdad? |
| Group decides | De quiz waarin de groep beslist. | The quiz where the group decides. | El quiz donde decide el grupo. |
| No setup | Eén tv. Veel telefoons. Geen app. | One TV. Many phones. No app. | Una tele. Muchos móviles. Ninguna app. |
| Hero mechanic | Jij tegen de groep. | You against the group. | Tú contra el grupo. |
| Invite | Schuif aan. | Pull up a chair. | Acércate una silla. |
| Lamp | Doe de lamp aan. | Light the lamp. | Enciende la lámpara. |
| Beta | Nog in beta, met de hand goedgekeurd. | Still in beta, approved by hand. | Aún en beta, aprobado a mano. |

## 4. Voice and microcopy

### Principles

1. **Jullie.** The group is the hero. Say "jullie" and "we", not "users" and "players".
2. **Short.** Sentences of about twelve words. One idea per sentence.
3. **Tease the group, never a person.** "Wie zegt altijd ja en komt dan niet?" is fine as a
   quiz question the quizmaster chooses; our own copy never names, ranks or shames anyone.
4. **A wink, not a shout.** Warm and a bit dry. No exclamation mark storms, no all-caps, no
   emoji walls. One emoji at most in a social caption, none in the product.
5. **Say what happens next.** Every button says the result: "Vraag toegang aan", not "Verzend".
6. **Errors name the fix, not the blame.** "Dat e-mailadres klopt nog niet. Controleer het
   @-teken." not "Ongeldige invoer".
7. **Beta honesty.** We say "in beta" once, where it matters, with the reason.
8. **No invented proof.** See section 1.

### Dos and don'ts

| Do | Don't |
| --- | --- |
| "Jullie kiezen. De groep beslist." | "Beleef de ultieme quizervaring!" |
| "Geen app nodig." | "Revolutionair nieuw platform." |
| "Eén tv, ieders telefoon." | "Gebruikers kunnen via hun device deelnemen." |
| "Vraag toegang aan." | "Registreer nu gratis!" |
| "Met of zonder alcohol." | "Drink mee en ga los!" |

### Microcopy bank

What the product says today, copied from the code (the file is in brackets). Change the product
and this table in the same pull request. Tests pin several of these strings.

| Where | NL | EN | ES |
| --- | --- | --- | --- |
| Join button (`promoForms.tsx`, the pinned bar) | Ik doe mee | Join | Entrar |
| Host button (`promotion.tsx`, `HostInvite.tsx`) | Organiseer een avond | Host a night | Organiza una velada |
| Request sent (`promoForms.tsx`) | Aanvraag verstuurd. | Request sent. | Solicitud enviada. |
| Beta notice on the request form (`promoForms.tsx`) | Roundmates is in bèta. We keuren quizmasteraanvragen handmatig goed. | Roundmates is in beta. We review and approve quizmaster requests by hand. | Roundmates está en fase beta. Revisamos y aprobamos manualmente las solicitudes de anfitrión. |
| Newsletter, footer (`promotion.tsx`) | Blijf op de hoogte. Af en toe nieuws, tips en nieuwe spellen van Roundmates, rechtstreeks in je mailbox. | Stay in the loop. Occasional news, tips and new games from Roundmates, straight to your inbox. | Mantente al día. De vez en cuando, novedades, consejos y juegos nuevos de Roundmates, directamente en tu correo. |
| Newsletter, after signing up (`useContactSignup.ts`) | Er is een bevestigingsmail onderweg, dat kan even duren. Open de link erin om je aanmelding te bevestigen; kijk ook in je spam. Zonder bevestiging ontvang je geen nieuws. | A confirmation email is on its way and can take a few minutes. Open the link in it to confirm; check your spam folder too. Until you confirm, you receive no news. | Hay un correo de confirmación en camino y puede tardar unos minutos. Abre el enlace para confirmar; mira también en el spam. Hasta que confirmes, no recibirás novedades. |
| Newsletter, confirm button (`ContactLink.tsx`) | Ja, ik wil nieuws ontvangen | Yes, send me news | Sí, quiero recibir novedades |
| Empty evenings (`HostDashboard.tsx`) | Nog geen avonden gespeeld. Druk bij een quiz op Spelen. | No evenings played yet. Press Play on a quiz. | Todavía no se ha jugado ninguna sesión. Pulsa Jugar en un concurso. |
| Room gone (`App.tsx`) | Deze kamer is niet meer beschikbaar. Controleer de kamercode. Vraag de quizmaster om de code. | This room is no longer available. Check the room code. Ask the quizmaster for the code. | Esta sala ya no está disponible. Comprueba el código de sala. Pide el código al anfitrión. |
| After the quiz, players only (`HostInvite.tsx`) | Goed gespeeld. Zelf een avond organiseren? Jij kiest de vragen. De groep beslist. | Well played. Want to host an evening yourself? You pick the questions. The group decides. | Bien jugado. ¿Quieres organizar una velada tú? Tú eliges las preguntas. El grupo decide. |
| 18+ notice (`borrel.tsx`) | Voor volwassenen. Roundmates controleert geen leeftijd: het is een afspraak binnen jullie groep. Met of zonder alcohol, en rijd nooit na alcoholgebruik. | For adults. Roundmates does not check age: it is an agreement within your group. With or without alcohol, and never drive after drinking. | Para adultos. Roundmates no comprueba la edad: es un acuerdo dentro del grupo. Con o sin alcohol, y no conduzcas nunca después de beber alcohol. |
| Host start-up guide, title and first question (`StartGuide.tsx`, `StartGuideSteps.tsx`) | Voordat jullie beginnen. Eén tv, ieders telefoon. Kies hoe de tv meedoet. | Before you begin. One TV, everyone’s phone. Choose how the TV joins in. | Antes de empezar. Una tele, el móvil de cada uno. Elige cómo se suma la tele. |
| Host start-up guide, phones only (`StartGuideSteps.tsx`) | Dat werkt prima. Iedereen speelt op de eigen telefoon. | That works well. Everyone plays on their own phone. | Funciona muy bien. Cada uno juega con su móvil. |
| Host start-up guide, rules step (`StartGuideSteps.tsx`) | Dertig seconden is genoeg. Zeg dit hardop: | Thirty seconds is enough. Say this out loud: | Con treinta segundos basta. Dilo en voz alta: |
| Host start-up guide, buttons (`StartGuide.tsx`) | Klaar, naar de lobby · Sla de startgids over · Open de startgids | Done, to the lobby · Skip the guide · Open the start-up guide | Listo, a la sala · Omitir la guía · Abrir la guía de inicio |

## 5. Funnel

| Stage | Surface | Primary action | What we count (no tracking) |
| --- | --- | --- | --- |
| Discover | share link, search, flyer, social | open the site | nothing; we do not track visits |
| Understand | hero, three steps, `StageMock`, demo videos | scroll to "Zo werkt het" | nothing |
| Try | join with a code at a friend's evening | join a room | rooms played, players per room (server totals) |
| Request | "Organiseer een avond" | submit a request with a confirmed email | requests, confirmed emails |
| Approve | administrator console | approve within 3 working days | median time to approval |
| First quiz | host dashboard, example quizzes, Assistmate | start a quiz | first evenings per new quizmaster |
| Share | the website share button, the join link in the group chat | send the link to a friend | nothing; we do not track shares |
| Keep | "Bewaar je e-mailadres" after the finale, news footer | confirm a news opt-in | confirmed opt-ins, unsubscribes |

**Target:** a median approval time of three working days or less. A request that waits longer
gets a personal mail, written by hand.

## 6. Channels and formats

Every visual is built from a backdrop in the style guide's art system plus real text and the
real logo. `npm run brand:share` composes them (`scripts/render-share-images.mjs`: HTML to
JPEG, no API call, no cost). Text is never part of the AI image, and it only goes inside the
safe zone that the backdrop's validation promised.

| Channel | Format | Asset id | File and notes |
| --- | --- | --- | --- |
| Website link preview | 1200 x 630 | `social-og-backdrop` | `client/public/brand/share/og-roundmates.jpg`, Dutch, named in the Open Graph and Twitter tags. Calm left half for the headline. Under 300 KB, a common rule of thumb for reliable WhatsApp previews (the script fails above it) |
| 18+ page link preview | 1200 x 630 | `social-borrel-og-backdrop` | `og-borrel.jpg` in the same folder. Night variant; only for 18+ audiences |
| WhatsApp / feed post | 1080 x 1080 | `social-square-backdrop` | `docs/brand/kit/square-nl.jpg`, `-en`, `-es`. One headline, one line of support |
| Story / reel cover | 1080 x 1920 | `social-story-backdrop` | `docs/brand/kit/story-nl.jpg`, `-en`, `-es`. The headline starts below 250 px, where the profile bar ends, and the lowest 250 px stay free for the reply bar and the link sticker |
| Flyer, game night table | 1088 x 1536 | `social-flyer-backdrop` | `docs/brand/kit/flyer-nl.jpg`, `-en`, `-es`. Headline on top; the call to action ("Vraag toegang aan als quizmaster." / "Request access as a quizmaster." / "Solicita acceso como anfitrión.") and the beta note at the bottom. Add the QR code and the web address once the domain exists. For larger prints, redraw as vector |
| Email header | 600 x 240 | crop of `cast-lineup` | pastel paper background, logo left. Not made yet |
| Quizmaster outreach | text-first mail | none | plain text, the invite link, one sentence about beta |
| In product | empty states, 404, join, invitation to host | `empty-*`, `error-404`, `join-welcome`, `cast-celebrate` | the product is a channel too |

The kit is made for posting, so it is JPEG (about 200 KB each, the apps recompress anyway).
`docs/brand/kit/ALT-TEXT.md` holds the alt text for every file; paste it with the post.

### Social copy patterns

- **Hook** (one line, the tension): "Wie kent jullie écht?"
- **Body** (one line, the how): "Eén tv, ieders telefoon, geen app. De groep beslist."
- **CTA** (one line, the next step): "Vraag toegang aan als quizmaster."
- Links carry a campaign tag (section 10). Captions in Dutch first, English or Spanish on
  request. Alt text for every image post.

## 7. Campaign ideas

| Name | Idea | Hero asset | Message |
| --- | --- | --- | --- |
| **Wie kent jullie écht?** (always on) | The brand question, shown with friends at a table | `scene-friends-evening` | Promise and support line |
| **Jij tegen de groep** | The reveal mechanic: your pick next to the group's, lamp on where you agree | `scene-lone-pick` | Pillar 1 |
| **Schuif aan** | The empty chair: the quiz works best when everyone is in; invite the one who is missing | `scene-empty-chair` | Invite, share, "doe mee" |
| **Voor elke reden** | Four occasions as one series | `scene-birthday`, `scene-reunion`, `scene-new-year` | Pillar 3 |
| **Achter de schermen** | The quizmaster at night, preparing with Assistmate | `scene-host-night` | Pillar 3, beta access |
| **Borrelavond (18+)** | Drinks games with or without alcohol, from the separate page | `borrel-hero-night`, `borrel-toast` | Pillar 4, adults only |

Seasonal hooks: new year (reflection, predictions), spring birthdays, summer garden evenings,
December borrel. Do not use references to living people, brands or trending memes.

## 8. Six-week plan

One main message a week. All times Dutch time. Posts are drafted in NL and reviewed against
section 11 before they go out.

| Week | Theme | Assets | Actions |
| --- | --- | --- | --- |
| 1 | Launch the look | `social-og-backdrop`, `scene-friends-evening`, `cast-lineup` | Update link previews. Post "Wie kent jullie écht?". Mail the pilot hosts |
| 2 | Jij tegen de groep | `scene-lone-pick`, `social-square-backdrop` | Short demo video, three-step explainer, FAQ post |
| 3 | Schuif aan | `scene-empty-chair`, `social-story-backdrop` | Invite campaign: "stuur dit naar wie nog ontbreekt" |
| 4 | Voor elke reden | occasion scenes (all four) | One post per occasion, each linking to its template |
| 5 | Quizmaster story | `scene-host-night`, `scene-beta-signup` | Interview a pilot host (with consent), post the beta note |
| 6 | Borrelavond | `borrel-hero-night`, `borrel-toast`, `social-borrel-og-backdrop` | 18+ only: age-gated audiences, never on the main feed |

## 9. Consent and compliance

This is a guide, not legal advice. Check it with a lawyer before a paid campaign.

- **Email opt-ins.** News is double opt-in (pending until the link is clicked; the link works
  7 days; unanswered requests lapse after 14). "Account interest" is a separate unticked
  box. Neither box is ever pre-ticked, and a ticked box never hides in a bundle with another
  purpose. Every mail has a working unsubscribe link. The consent text is versioned
  (`ConsentVersion`); change the text, bump the version.
- **Send only to confirmed addresses.** Refresh consent before a campaign.
- **No tracking.** No analytics scripts, no ad pixels, no third-party embeds. Do not add them
  for a campaign without updating the privacy copy first.
- **Minors.** Roundmates is for general audiences. The 18+ page is explicitly adults only.
  Ads for the 18+ page target adult audiences only and never use imagery appealing to minors.
- **Alcohol.** The 18+ page says "met of zonder alcohol", shows soft drinks next to
  cocktails, never shows drunkenness, never promotes drinking quickly or heavily, and never
  uses a real alcohol brand. Check the Dutch advertising code for alcohol before paid media.
- **AI-generated images.** Illustrations are AI-generated (Azure MAI-Image-2.7) and curated
  by hand. They contain no real people and no real brands. Say so in the colophon, and
  always say so when asked.
- **Claims.** Section 1 applies to every channel, including captions and alt texts.
- **Quotes and photos of real people.** Only with written permission, and never of minors.
- **Quizmaster data.** Never use support or quiz content for marketing. Assistmate and
  administrators see the quiz setup, not the players' answers.

## 10. Measuring without tracking

We do not track visitors. We count what the product already knows:

| Metric | Source | Reading |
| --- | --- | --- |
| Quizmaster requests, confirmed emails, approvals | administrator console | the top of the funnel that matters |
| Median time to approval | request timestamps | the beta service level (target in section 5) |
| Evenings played, players per evening | host dashboard totals | the product loop |
| Confirmed news opt-ins, account interest, unsubscribes | Contacten tab | the list health |
| Assistant usage | administrator usage report | whether drafting questions helps |

**Links we place ourselves** carry `?utm_source=<channel>&utm_campaign=<name>`; a campaign is
judged by the change in requests that week, not by clicks. Use a distinct short link per
channel when you need to compare channels. Add a privacy-friendly counter only after the
privacy text is updated.

**Where a UTM link lands, and what search engines do with it.** Put the parameters on the
public page, `https://roundmates.net/?utm_source=...`, or on `/borrel/?utm_source=...`. Both
show the public page; campaign parameters (`utm_*`, `fbclid`, `gclid`, `msclkid`, `ref`,
`source`) change nothing on screen. Search engines index such a link as `/` (or `/borrel/`):
the page names that address as its canonical, and the sitemap lists only those two. Never
add the parameters of an app link (`room`, `host`, `screen`, `join`, `tv`, `minigame`,
`account`, `contact`) to a campaign link: those open the game or the account pages, and the
server marks them `noindex`. Do not link to `/ontdek/`; it redirects to `/`. Submitting the
sitemap in Google Search Console and Bing Webmaster Tools is a one-time owner task.

**Experiments to run, one at a time:** hero line (question versus statement), CTA wording
("Organiseer een avond" versus "Vraag toegang aan"), scene card versus Mate-only card,
newsletter art versus no art. A change stays only if the request or opt-in rate does not
fall over two comparable weeks.

## 11. Approval checklist

Before anything goes out:

- [ ] Does it say something true today (section 1)?
- [ ] Is it in the voice (section 4): jullie, short, no pressure, no mean teasing?
- [ ] Is every claim shown in the demo or the docs?
- [ ] Is every visual from the art system, with a log entry in
      [validation-log.md](validation-log.md) and alt text in NL, EN and ES?
- [ ] No text, logo or number inside the generated art; the real logo is composed in HTML?
- [ ] Contrast 4.5:1 for text on art (3:1 for large text)?
- [ ] If it touches email: opt-in wording, double opt-in, unsubscribe link?
- [ ] If it is 18+: adult audience only, with or without alcohol, no real brands?
- [ ] Link carries the campaign tag, and the page it opens works in NL, EN and ES?
