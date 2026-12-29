# Roundmates design direction: "De Ronde Tafel"

Status: **wave 1 is built** (this commit series); waves 2 to 4 are still a plan. Reviewed 26 December 2026 by three
specialist roles (web designer, UX expert, marketing expert) in three rounds. See
[How this was produced](#how-this-was-produced) for what was and was not verified, and
[§18](#18-decisions-that-need-the-owner) for the owner's decisions and what wave 1 deliberately left out.

**Update, later the same day:** the owner asked for less promotional language on
the public page. The promo copy was therefore rewritten around concrete mechanics
and limits, and no longer uses the tagline "Wie kent jullie écht?" proposed in
§4, §9 and §15. Treat the copy in those sections as superseded; the structure,
palette and identity proposals are unchanged. The promo page and its six demo
videos were updated to match the current build, without the new visual identity.

**Artwork and marketing:** illustrations, logo use, UI elements, prompts and the image
validation checklist live in [brand/STYLEGUIDE.md](brand/STYLEGUIDE.md); audience, voice,
funnel, channels and the six-week plan live in [brand/MARKETING-GUIDE.md](brand/MARKETING-GUIDE.md).
Every generated image and its checks are logged in [brand/validation-log.md](brand/validation-log.md).
This document stays the source for palette, themes, type and motion.

## Contents

1. [Verdict: why Roundmates looks generic today](#1-verdict-why-roundmates-looks-generic-today)
2. [Market white space](#2-market-white-space)
3. [The identity](#3-the-identity)
4. [Brand platform](#4-brand-platform)
5. [Palette](#5-palette)
6. [Themes](#6-themes)
7. [Typography and TV scale](#7-typography-and-tv-scale)
8. [Shape and motion](#8-shape-and-motion)
9. [Mark, icons, avatars, share image](#9-mark-icons-avatars-share-image)
10. [Answer styles](#10-answer-styles)
11. [Signature moment: Buitenbeentje](#11-signature-moment-buitenbeentje)
12. [Changes per surface](#12-changes-per-surface)
13. [Host cockpit state machine](#13-host-cockpit-state-machine)
14. [Dutch voice guide](#14-dutch-voice-guide)
15. [Promo page structure](#15-promo-page-structure)
16. [Accessibility and Playwright acceptance](#16-accessibility-and-playwright-acceptance)
17. [Waves](#17-waves)
18. [Decisions that need the owner](#18-decisions-that-need-the-owner)
19. [Disagreements and how they were settled](#19-disagreements-and-how-they-were-settled)
20. [Success metrics](#20-success-metrics)
21. [UX review of the built product](#21-ux-review-of-the-built-product)
22. [How this was produced](#how-this-was-produced)

## 1. Verdict: why Roundmates looks generic today

The promise is strong ("Wie kent jullie écht?") but the product never shows it.
The look is an editorial SaaS template: cream background, crimson tracked-caps
eyebrows, a heavy system-font headline and grey 1px cards.

Evidence (checked against the code unless noted):

| Finding | Where |
| --- | --- |
| The app and TV have no mark, only tracked caps. The promo uses an "RM" tile. The app icon is a gold sparkle on navy. Three unrelated marks. | `App.tsx:56-58`, `promotion.tsx:77`, `app-icon.svg`, `index.html:15` (`theme-color #141023`) |
| No `og:image` or `twitter:card`, so links shared in group chats show no preview. | `client\index.html`, promo `index.html` |
| Weights 850/950 on a system font stack render differently per device. Tracking of -0.035em to -0.055em makes letters collide. | `styles.css`, `promotion.css` |
| The TV is the phone page scaled up: body text is capped at about 26 px at 1080p, the QR is about 127 px (about 10 cm on a 55-inch screen), the QR sits in a `<details>`, buttons stay visible, results and finale pages scroll (1230 px and 2050 px tall at an 810 px viewport). | `party-tv-*` screenshots, `styles.css` |
| The reveal shows vote counts only. Who chose what is hidden in a `<details>`. After voting the answer buttons disappear (`!chosen` gate). | `App.tsx:833`, `App.tsx:729` |
| The selected answer is an 8% tint (1.14 to 1.17:1) with a 1px border, colour only. | `party-player-question.png` |
| The winner bar (#b11f4b) and runner-up bar (#5c5c5c) differ by hue only: 1.01:1 non-text contrast. | result screens |
| Neon and Klassiek card borders are 2.76:1 and 2.31:1. | theme blocks, `styles.css` |
| The four themes are four palettes on one layout. `--mint`, `--pink` and `--gold` all alias `--cp-accent`. | `styles.css` |
| The "Spelshow" answer style copies Kahoot's red/blue/yellow/green tiles with triangle, circle, square and diamond shapes. | `party-answer-gameshow.png` |
| The host panel is a row of equal buttons. Only start and reveal are primary. "Stop spel" sits next to "Toon scorebord". | `App.tsx:223-233` and the host screenshots |
| The join screen shows the native English "Choose File" input. | `party-player-join.png` |
| Both promo demo videos render as black frames. | `site-landing-desktop.png` |
| Dutch copy is stiff in places: "Het gezelschap beslist" (`App.tsx:127`), "netwerkadres" (`App.tsx:660`), "Quizmastersleutel". | code |

## 2. Market white space

| Brand | Colour and vibe | Space it owns |
| --- | --- | --- |
| Kahoot | Purple #46178F, red/blue/yellow/green shape tiles | Classroom and corporate game show |
| Jackbox | Late-night purple and gold, room code on the TV | Comedy-driven console party games |
| Quizizz (now Wayground) | Blackberry, magenta, oat | Teacher edtech |
| Cards Against Humanity | Black and white, Helvetica | Irreverent |
| Hitster | Multicolour physical box | Music party game |
| OnlineQuiz.nl, QuizWitz | Functional | Hosting tools for pubs and companies |
| Slido, Mentimeter | Neutral, themeable | Meetings |

White space: nobody owns **the evening where friends find out how they see each
other**. It is warm, social, a bit teasing and TV-first in a dim living room.

Sources (read by the marketing reviewer; colour values not independently
re-verified by me): colorcodehub.com/brand/kahoot, kahoot.com/library/kahoot-logo,
jackbox.studio/presskit, jackboxgames.com, wayground.com/home/media-kit,
onlinequiz.nl, quizwitz.com/nl/pub-quiz-app, community.slido.com.

## 3. The identity

**One idea in three layers.** These are not three competing concepts.

| Layer | What it is |
| --- | --- |
| Hero mechanic | **Jij versus de groep.** The reveal shows your pick against the group's. |
| Visual grammar | **Circles and overlap.** A face is a circle, a majority is faces overlapping on one option, and the logo is the same overlap. "De Ronde Tafel": friends sit around a table. |
| Lighting state | **Lamplicht.** The majority ring glows gold. It is a state of the circle, not a separate concept. On dark it glows. On light it is a 2 px ink ring with a crown and a label, because gold on paper is only 1.39:1. |

Colour semantics, always paired with an icon or text:

- **Gold** = where the group agrees.
- **Indigo (periwinkle on dark)** = you.
- **Crimson (coral on dark)** = action.

Rejected: a mascot (the 12 SVG "mates" are the characters), teal for "you"
(close to crimson for protan and deutan viewers and about 3.3:1 on dark), and
Bubbles as the default answer style.

## 4. Brand platform

- **Positioning:** Voor vriendengroepen die méér willen dan een pubquiz: Roundmates is
  de quiz op tv en telefoon waarin de groep beslist, zodat jullie ontdekken wie jullie
  écht kent.
- **Promise:** Wie kent jullie écht?
- **Traits:** warm, plagerig (nooit gemeen), vlot.
- **We are:** a quiz about each other, one TV and 2 to 50 phones, no app, no player
  account, hosted by approved quizmasters.
- **We are not:** a classroom tool, a trivia database, a roast app, or open self-serve SaaS.
- **Audience order:** friend groups first. Families, teams, associations and bars only
  after those audiences are validated.
- **Name:** keep Roundmates (pronounceable in Dutch). Use the pun "rondje" plus "maten"
  in copy.

## 5. Palette

All ratios below were recomputed with a script (WCAG relative luminance).

### Light (Feest on phones)

| Role | Hex | Contrast |
| --- | --- | --- |
| paper (bg) | `#FBF3E4` | ink on it 15.5 |
| surface | `#FFFDF8` | ink on it 16.8 |
| ink (text) | `#2A1230` | |
| muted | `#5B5168` | 6.75 on paper |
| crimson (accent) | `#B11F4B` | 6.01 as text on paper, white on it 6.63 |
| lamp gold | `#FFC94D` | **fill only**. Ink on it 11.17. Gold on paper 1.39. |
| you (indigo) | `#3036B5` | 8.21 on paper |
| success | `#0B7A4B` | 4.88 |
| danger | `#C2410C` | 4.70 |
| control border | 2 px ink | |
| runner-up fill | `#D9CDB8` | crimson vs it 4.22 |

### Dark (Feest stage: TV and dark-mode phones)

| Role | Hex | Contrast |
| --- | --- | --- |
| base (= ink) | `#2A1230` | hue 288 degrees (Kahoot purple is 264) |
| panel | `#3A1D44` | |
| text | `#FBF3E4` | 15.5 on base, 13.2 on panel |
| muted | `#C9B8D6` | 9.2 / 7.9 |
| accent (coral) | `#FF7A98` | 6.9 / 5.9. **Crimson is never text on dark (2.58).** |
| lamp gold | `#FFC94D` | 11.2 / 9.5 |
| you (periwinkle) | `#9AA5FF` | 7.5 / 6.4 |
| success / danger | `#5BD39A` / `#FF9A6B` | 9.2 / 8.2 |
| control border | `#A58BB0` | 5.6 on base, 4.8 on panel |
| runner-up fill | `#7E6E8C` | 3.46 vs panel, 3.05 vs gold (designer-computed) |

Rules that apply everywhere:

- Winner versus runner-up differ by at least 3:1 luminance **and** carry a crown or label.
- Colour is never the only cue. Correct and wrong never rest on hue alone (crimson versus
  green is ΔE 4.1 under deutan simulation; success versus danger on dark is ΔE 15 under
  protan). Always add a ✓ or ✗ icon and text.
- Gold on crimson is 4.33 and gold on indigo is 5.91 in the light mark.

### Token sheet

`A` = admin-editable through the appearance editor, `D` = derived, `F` = fixed per theme.

| Token | Feest light | Feest stage dark | Nacht (`neon`) | Klassiek (`classic`) | Contrast |
| --- | --- | --- | --- | --- | --- |
| `--cp-bg` A | #FBF3E4 | #2A1230 | #1D0C24 | #4A0D26 | #000 |
| `--cp-surface` A | #FFFDF8 | #3A1D44 | #2F1738 | #5E1A36 | #000 |
| `--cp-text` A | #2A1230 | #FBF3E4 | #FBF3E4 | #FFF1DC | #FFF |
| `--cp-muted` A | #5B5168 | #C9B8D6 | #C9B8D6 | #E8C9C9 | #FFF |
| `--cp-accent` A | #B11F4B | #FF7A98 | #FF7A98 | #FFC94D | #FFEF64 |
| `--cp-accent-fg` A | #FFF | #2A1230 | #2A1230 | #2A1230 | #000 |
| `--cp-border` A (decorative) | #E4D8C4 | #4F3059 | #4F3059 | #7A2F4A | #DDD |
| `--cp-border-strong` (controls) | #5B5168 | #A58BB0 | #A58BB0 | #C9A3B1 | #DDD |
| `--cp-lamp` F | #FFC94D | #FFC94D | #FFC94D | #FFC94D | #FFEF64 |
| `--cp-you` F | #3036B5 | #9AA5FF | #9AA5FF | #9AA5FF | #9FFAFF |
| ok / bad F | #0B7A4B / #C2410C | #5BD39A / #FF9A6B | stage values | stage values | #6EE7A8 / #FF9A6B |
| runner-up F | #D9CDB8 | #7E6E8C | #7E6E8C | outline only | outline only |

- **Name clash:** `--cp-highlight` already exists as a 12% accent tint used for the tap
  highlight (`Appearance.tsx:25`, `promotion.css:25,51`). Keep it. The new tokens are
  `--cp-lamp` and `--cp-you`.
- **Derived:** `surface-soft` = mix(text 6%, surface); `accent-soft` = mix(accent 10%,
  surface); `accent-hover` = mix(accent 88%, text); `--cp-lamp-fg` is always `#2A1230`.
- **Not admin-editable in wave 1:** lamp, you, ok, bad, runner-up. They are semantic.
  Extend `readable()` only if "you" is exposed later.
- **Dark stage never overrides an admin.** `appearanceStyle()` writes inline `--cp-*`
  onto `:root`. The automatic dark stage and `prefers-color-scheme` apply **only when the
  saved appearance equals the old defaults** (`#f7f4ef / #fff / #242424 / #b11f4b`,
  radius 10). Otherwise the admin's tokens win everywhere, including the TV.
- **Theme-colour bug fixes in wave 1:** raise the Neon and Klassiek card borders to at least
  3:1 and give the winner and runner-up the luminance gap and label above.

## 6. Themes

The enum keys `party`, `neon`, `classic`, `contrast` stay unchanged, so stored quizzes
need no migration. Only labels and tokens change.

| Key | Label | Character |
| --- | --- | --- |
| `party` | **Feest** | Default for new quizzes. Light on phones, follows the OS dark setting (light fallback, client-only). **The TV renders the dark stage by default**, with a host toggle "Licht scherm". The theme picker must preview both renderings so hosts do not think light means a white TV. |
| `neon` | **Nacht** | Permanently dark on every device. Deeper base `#1D0C24` (hue 282; cream 16.9, coral 7.5, gold 12.1, periwinkle 8.1). Glow and Arcade effects. No cyan. |
| `classic` | **Klassiek** | Burgundy `#4A0D26`, cream 13.8, gold 10.0, border `#B58A98` 5.1, system serif, hairline gold borders, near-square corners. Runner-up is an outline only (no fill passes 3:1 against both panel and gold, max 2.9). **Full re-expression is wave 3**; only the border contrast bug is fixed in wave 1. Burgundy is close to Wayground's blackberry (hue 335 versus about 326). |
| `contrast` | **Hoog contrast** | Unchanged hexes (black, `#ffef64`, `#9ffaff`). Same winner pattern. 3 px borders. No loops. Outline-only runner-up. This is an accessibility variant, not a brand expression. |

## 7. Typography and TV scale

Fonts are self-hosted and Latin-subset. All three packages exist on npm (checked
26 December 2026):

- `@fontsource-variable/bricolage-grotesque` 5.3.2: display, **wght axis only** (skip the
  width-axis file), weights 600 and 800.
- `@fontsource/atkinson-hyperlegible-next` 5.3.1: body.
- `@fontsource/atkinson-hyperlegible-mono` 5.3.1: room code, weight 700.

Reported sizes (designer figures, **not measured by me**): about 45 KB, 34 KB and 10 KB.
Measure after install and preload only the display font.

```css
--font-display: "Bricolage Grotesque Variable", var(--app-font);
--font-body: "Atkinson Hyperlegible Next", var(--app-font);
--font-mono: "Atkinson Hyperlegible Mono", ui-monospace, monospace;
```

The admin `sans` option maps to the house fonts. `serif` and `rounded` override both
display and body.

Rules: tracking no tighter than -0.02em. No tracked-caps eyebrows (sentence case,
weight 600).

**Phone:** meta 14, body 16 (inputs at least 16), lead 18, h3 22, question
`clamp(28px, 7.2vw, 36px) / 1.1`, h1 `clamp(36px, 9vw, 52px) / 1.05`. Spacing base 4:
4, 8, 12, 16, 24, 32, 48, 64. Controls at least 48 px, answers at least 56 px.

**TV (viewport-height units, 1080p in brackets):**

| Element | Size |
| --- | --- |
| Body | at least 3.7vh (40 px) |
| Secondary text | at least 2.8vh |
| Labels | at least 2.6vh |
| Question | 8vh up to 60 characters, 7vh up to 100, 6.4vh up to 140, with `text-wrap: balance` |
| Answers | 5.5vh |
| Scores | 6vh |
| Room code | 12vh |
| QR | 40 to 44vh in the lobby, at least 16vh in a corner during play |
| Safe margins | 5vh 5vw |
| Borders | at least 4.5:1 |
| Strokes | at least 0.4vh |
| Effects | no blur |

A 7vw question at 60 characters wraps to three lines and uses 41% of the screen, which
is why the question size steps down by length. Add a 140-character counter in the editor.

QR sizing: the lobby QR needs about 30 cm for a 3 m scan, which is about 44vh on a
55-inch screen. (A 25vh QR is only about 17 cm.)

## 8. Shape and motion

**Shape**

```css
--r-card: calc(var(--app-radius) * 2);
--r-pill: min(999px, calc(var(--app-radius) * 50)); /* radius 0 stays square */
```

- Klassiek sets `--r-pill: var(--app-radius)`.
- Controls: `2px solid var(--cp-text)` in light, `var(--cp-border-strong)` in dark,
  3 px in Contrast.
- Cards have no border. Light shadow:
  `0 1px 0 rgb(42 18 48/.08), 0 10px 24px -14px rgb(42 18 48/.35)`. Dark: none.
- Sticker press: buttons use `0 4px 0 var(--cp-text)`. On `:active`, `translateY(4px)`
  and the shadow goes away. In dark the press is `scale(.98)`.
- Spot (lamplicht): `--spot-color` is text in light and lamp in dark. `--spot-w` is
  3 px on phone and .5vh on TV. `--spot-glow` is
  `0 0 5vh color-mix(lamp 45%, transparent)` in dark only, on one element at a time.
- Every bar has a 2 px outline.
- Background motif: concentric rings at about 6% ink.

**Motion tokens**

```css
--t-tick: 120ms; --t-move: 320ms; --t-moment: 1200ms;
--ease-out: cubic-bezier(.22, 1, .36, 1);
--ease-spring: cubic-bezier(.3, 1.35, .5, 1); /* at most 8% overshoot */
```

Animate transform, opacity and stroke-dashoffset only. No infinite loops (remove
`bubble-bob`). Everything expands from circles.

| Animation | Full motion | Reduced motion |
| --- | --- | --- |
| Join ripple | Avatar scales .4 to 1 on its ring seat (420 ms spring). A 2 px ring scales 1 to 2.2 while fading .6 to 0 (700 ms). On the phone the ripple starts at the button (600 ms). | 120 ms fade. `aria-live` says "Jip doet mee". |
| Vote-drop | Phone: the `--cp-you` ring draws in 120 ms and the letter disc becomes ✓ (200 ms spring) with `vibrate(15)`. TV: a 40% dot falls 24 px into the option dock (320 ms spring, 60 ms stagger, max 600 ms). | Instant state change. The count text is a live region. |
| Reveal ring | Faces FLIP into clusters (600 ms ease-out, 40 ms stagger, 35% overlap). Hold 300 ms. The majority ring draws via dashoffset (800 ms) and lights. Buitenbeentje beat (1200 ms): others dim to 35%, the loner scales 1.15 and the caption fades in. Total at most 3.4 s. Skippable by tap or Space from frame 0. | Final state at once with a 150 ms fade. Same caption text and `data-state="revealed"`. |
| Finale podium | Columns rise `scaleY` 0 to 1 from the bottom, 3rd then 2nd then 1st (500 ms each, 400 ms stagger). Avatars drop (320 ms spring). The winner's ring pulses once (700 ms). 24 confetti circles fall for 1.6 s and are then removed from the DOM. Ties share step height. | Static podium with crown and ring. No confetti. |

Every staged animation lasts at most 5 s (WCAG 2.2.2) and nothing auto-advances on a
timer. The result text is announced at t=0, not after the animation.

## 9. Mark, icons, avatars, share image

**Mark** (inline SVG; two overlapping circles and a lens where they overlap):

```svg
<svg viewBox="0 0 64 40" role="img" aria-label="Roundmates">
  <circle cx="22" cy="20" r="16" fill="var(--mark-a,#B11F4B)"/>
  <circle cx="42" cy="20" r="16" fill="var(--mark-b,#3036B5)"/>
  <path d="M32 7.51A16 16 0 0 1 32 32.49A16 16 0 0 1 32 7.51Z"
        fill="var(--mark-lens,#FFC94D)"
        stroke="var(--mark-key,none)" stroke-width="2"/>
</svg>
```

- Dark values: `--mark-a:#FF7A98; --mark-b:#9AA5FF; --mark-key:#2A1230`. The keyline is
  needed because gold against coral is 1.62 and against periwinkle 1.49 on dark. In
  light, crimson versus indigo is only 1.36, so the lens (37% of the diameter)
  separates them.
- **Wordmark:** live text `roundmates`, lowercase, one colour, Bricolage 800, -0.01em,
  1.5rem with the mark at 1.1em.
- **Tagline lock-up** "Wie kent jullie écht?" appears only on the promo hero, the OG
  image and the TV lobby. The é is crimson on light and coral `#FF7A98` on dark.
- **Required before shipping:** a 16 px legibility test, **including a protan and deutan
  simulation**, and a check that it does not read as Mastercard's two-circle logo.

**Icons**

- `favicon.svg` (ink rounded tile with the dark mark) plus `favicon.ico` (16 and 32).
- `icon-192.png` and `icon-512.png` (rounded tiles).
- `icon-maskable-512.png`: full-bleed ink, mark at most 320 px wide (inside the 80% safe zone).
- `apple-touch-icon-180.png`: opaque ink, mark about 112 px.
- Manifest `theme_color` and `background_color` `#FBF3E4`. Two `theme-color` metas with
  `media="(prefers-color-scheme: light|dark)"` (`#FBF3E4` and `#2A1230`). Update the meta
  from JS when the stage goes dark.
- Replace the current gold sparkle `client\public\app-icon.svg` and `theme-color #141023`.

**Open Graph image** (1200 by 630 PNG, under 300 KB, absolute URL, with width, height
and `og:image:alt`, plus `twitter:card=summary_large_image`):

- Paper background. Mark and wordmark top-left, 72 px margin.
- Headline "Wie kent / jullie écht?" at 104 px / 1.0, Bricolage 800, ink, é in crimson.
- Subline 40 px muted: "De quizavond waarbij de groep beslist."
- Right side: a 4 degree tilted dark stage card with a gold-ringed option, three
  overlapping avatars and one lone indigo-ringed avatar.
- Keep text inside the central 1056 by 486 so previews can crop. Minimum text 36 px.
- Same title and description on app and promo: "Roundmates — Wie kent jullie écht?" and
  "Scan de code en doe mee. Geen app, geen account."
- Render it with a Playwright HTML to PNG run.

**Twelve "mates" (avatars)**, replacing unicode glyphs (the current "ϟ" renders as a
stray squiggle):

- 64 by 64 viewBox, circles only. Face r=28 filled with `--mate-fill`, 2.5 px ink outline,
  round caps, 8 px grid, no gradients.
- Features in ink only. Each mate gets one eye set (dots, wide rings, sleepy arcs, wink),
  one mouth (smile arc, open D, flat, tongue) and one extra (bangs half-circle, top-knot,
  cap arc, glasses, ear circles, stubble dots, none).
- Hand-set variation: offset features 1 to 2 px asymmetrically and tilt each face -6 to
  +6 degrees so none look stamped.
- At most 6 elements per mate, 300 to 500 B each, one hidden sprite of
  `<symbol id="mate-01..12">` used through `<use>`.
- Names for labels: Bolle, Knipoog, Slaapkop, Brildrager, Snor, Stekel, Pet, Hapje,
  Verbaasd, Koel, Giechel, Diva.
- Player fills (8, unique per room by join order, ink contrast at least 6.9):
  `#FF7A98 #FFC94D #7BDCB5 #8FC8FF #C4A9FF #FF9A6B #C9E265 #F7A8D8`. On light they sit
  inside the ink outline. Colour is never the identifier; face shape and name label
  always show.
- TV avatar size: 7vh up to 12 players, 5vh up to 30, 3.6vh up to 50.
- Photos are optional, circle-cropped with a 3 px ring in the player colour. Stacks
  overlap 30% with the "you" ring on top.

## 10. Answer styles

Enum keys stay unchanged. Only labels and rendering change.

| Style | Role |
| --- | --- |
| **Pillen** | **New default.** Stacked full-width pills (at least 56 px) with an A to D letter disc, the label and a voter-avatar dock. On the TV: large pills with letters. **The TV always shows the options.** |
| **Letters** | The re-skinned Spelshow: 2 by 2 ink tiles with letter discs in the house palette. No ▲●■◆ and no red/blue/yellow/green. |
| **Bubbels** | Opt-in. Answers of 12 characters or fewer, and "Wie van ons…?" questions with avatars inside. A 150 px circle holds about 6 characters at TV text size, so it fails as a default. |
| **Gezocht** | Cream poster with a crimson stamp. |
| **Arcade** | Nacht only. |
| **Balken, classic** | No longer a default. |

Letters let players say "ik koos B".

## 11. Signature moment: Buitenbeentje

The moment people retell the next day: **one face alone on an option**.

Sequence: faces drop onto the options, the group's ring lights up, then the lone voter
is revealed. TV copy: "Eigenwijs! Jip koos als enige Sushi."

| Situation | What is shown |
| --- | --- |
| Everyone else | Badge "Met de groep" (icon and text) |
| Lone voter, open room | Named: "Eigenwijs! Jip koos als enige Sushi." |
| Lone voter, anonymous room | TV: "Eén van jullie koos Sushi." The lone player's phone adds "Dat was jij." with an SVG eye icon (no emoji: system emoji differ per device and screen readers read "eyes"). |

Guard rails (marketing):

- At most one Buitenbeentje callout per question and two per player per evening.
- Skip it on questions flagged sensitive.
- Teasing, never shaming. A later Matekaart never shows a "least compatible" pair.

Feasibility: level 1 (your pick versus the group) needs no server change because
`game.myVote` already exists (`api.ts`). Faces on options need `individualVotes`, which is
only present in open rooms; anonymous rooms degrade to faceless dots with only your dot
highlighted.

## 12. Changes per surface

Wave tags are explained in [Waves](#17-waves).

**Phone**

| Screen | Change |
| --- | --- |
| Join [W1] | H1 "Schuif aan." The code is prefilled. Avatar is a radio group of the 12 mates. Photo behind a styled Dutch button "Foto toevoegen (optioneel)". Privacy line and the voting-visibility line sit above a sticky "Meedoen". Request the wake lock on that tap. |
| In-game header [W1] | Mark plus a "⋯" button, at most 64 px. The guide link and language move into the sheet. |
| Utility sheet [W1] | A dialog with sound (off by default), keep awake, language, "Uitleg" and the scoring "?". |
| Lobby [W1] | "Je zit aan tafel", your own circle ringed and labelled "Jij". |
| Intro [W1 copy, W2 art] | One sentence, no empty card. |
| Question [W1] | Pills at least 56 px with A to D discs. Draining timer bar plus text instead of a pill. Scoring accordion becomes the "?" button. Chips collapse to one line. |
| Voted [W1] | The pill list stays, disabled. Your pick is filled with ✓ and "Jouw keuze". Below: "3 van 5 gestemd" and a voter dock (avatars light up, choices not shown). |
| Reveal [W2] | A "Jij vs groep" card first, badge "Met de groep" or "Eigenwijs", then bars or faces. The leaderboard moves to its own step. |
| Leaderboard [W2] | Your row ringed. Ties read "gedeeld 1e". Rank delta as text ("+2"). |
| Finale [W3] | A personal card first (place, points, % with the group, eigenwijs count), then the podium of circles, stats collapsed. |
| Minigames [W2] | One rule line and a full-width 56 px "Start". Instructions collapse once play starts. "Tot 3 punten · dubbel" replaces "basispunten". |

**TV**

| Screen | Change |
| --- | --- |
| Lobby [W1] | Code at 12vh, QR 40vh, short URL as text, players as circles seated on rings. |
| Intro [W1] | Round name and count only. |
| Question [W1] | Question, options always shown, full-width draining timer bar, voter dock, corner code and QR (at least 16vh) for the whole game. |
| Reveal [W1 static and larger, W2 faces] | See section 11. |
| Leaderboard [W1] | Top 8 on one screen. Rank slides in W3. |
| Finale [W3] | Podium of stacked circles with shared steps for ties. Nothing scrolls. |
| Minigames [W1] | Title, a one-sentence rule and a big "x/5 klaar". |
| No chrome [W1] | `100dvh` stage. No visible buttons or `<details>`. F toggles fullscreen. Sound is toggled from the host. |

**Host**

- **Cockpit [W1]:** the morphing primary button and "⋯" menu (section 13). The agreed
  position is that this ships in W1: `actions` is already derived from the phase
  (`App.tsx:223-233`), so it is a layout and CSS change with the largest quiz-night benefit.
- **Library [W1]:** nl-NL dates (they show as "12/26/2026" today), an empty state with a
  "Kies een sjabloon" call to action, feedback collapsed below the history, "Verwijder
  sessie" in a menu.
- **Editor [W2]:** sticky publish bar. Stepper later.
- **Sign-in [W3]:** lead with account, invitation and request. "Quizmastersleutel" becomes
  "Je toegangscode" under a "Beheerder" disclosure. A friendly waiting and status state
  replaces the error string after a request. *Built: the account form leads (button
  "Aanmelden"); invitation code, request form and "Ik ben de beheerder" are collapsed below it.*

**Admin console [W1]:** tokens and focus only.

**Promo [W3]:** section 15.

## 13. Host cockpit state machine

Exactly one `.primary` button per phase, at least 56 px, in a sticky bottom bar.

| Phase | Primary label | Goes to |
| --- | --- | --- |
| Lobby | Start quiz (disabled under 2 players, reason shown: "Nog 1 speler nodig") | RoundIntroduction |
| RoundIntroduction / QuestionReady | Open de vraag | QuestionActive |
| CollectingAnswers | Antwoorden controleren | ReviewingAnswers |
| ReviewingAnswers | Open de stemronde | QuestionActive |
| QuestionActive | Stemmen sluiten. When `voteCount == eligibleCount` the label becomes "Iedereen stemde — sluiten" and is focus-pulsed. | VotingClosed |
| Paused | Verder spelen | QuestionActive |
| VotingClosed | Onthul de uitslag | ResultsRevealed |
| ResultsRevealed | Toon tussenstand | Leaderboard |
| Leaderboard | Volgende vraag (last question: Naar de finale) | next question or finish |
| GameFinished | Toon hoogtepunten | Highlights |
| Highlights | Volgend hoogtepunt (secondary: Naar het podium) | next highlight or podium |

- Pause is a secondary icon button in the bar.
- The "⋯" menu holds Stop spel (with a confirm), Bibliotheek, Tv koppelen, Spelers beheren
  and Eerdere uitslagen.
- A "Straks: …" line previews the next question.
- Auto-close at time 0 already works server-side (`actions` is empty when
  `remaining === 0`). Server-side auto-close when everyone has voted is a separate
  option, off by default. Until then only the label changes.
- **No undo.** The server cannot roll back a phase, so the earlier 5-second undo idea is
  withdrawn.

## 14. Dutch voice guide

Rules: say "jullie", not "het gezelschap". Sentences of about 12 words. Tease the group or
the answer, never a person. Errors name the fix, not the blame. Drop jargon (sleutel,
sessie, netwerkadres). Keep "Wacht op de banaan…", "Schuif aan.", "Grootste comeback" and
"Meest unanieme vraag".

| # | Current string (file) | Proposed |
| --- | --- | --- |
| 1 | Het gezelschap beslist (`App.tsx:127`) | Jullie beslissen. (join H1: Schuif aan.) |
| 2 | Verzamel de groep / De lobby (`App.tsx:635`) | Wie zit er al aan tafel? |
| 3 | Het erepodium / Tussenstand (`App.tsx:863`) | Jullie podium / Zo staat het ervoor |
| 4 | Je stem op Sam is verzonden. (`App.tsx:718`) | Je koos Sam ✓ Nog 3 van de 7… |
| 5 | Gebruik voor telefoons het netwerkadres van de quiz. (`App.tsx:660`) | Zelfde wifi? Scan de code of ga naar … |
| 6 | Wacht tot de quizmaster de vraag opent. (`App.tsx:848`) | Pak je telefoon erbij, zo gaat de vraag open. |
| 7 | Je naam en score zijn zichtbaar… (`App.tsx:149`) | Jullie zien elkaars naam en score. Kies gerust een bijnaam. Stemmen zijn zichtbaar voor de groep. (or "blijven anoniem") |
| 8 | Deze naam is al in gebruik. (`language.ts:22`) | Die naam is al bezet. Kies een bijnaam. |
| 9 | Deze ronde is al begonnen. (`language.ts:20`) | Net te laat voor deze vraag. Vanaf de volgende doe je mee! |
| 10 | Onjuiste quizmastersleutel. (`language.ts:14`) | Die toegangscode klopt niet. Vraag een nieuwe aan. |
| 11 | Nog geen gespeelde sessies. (`HostDashboard.tsx:404`) | Nog geen avonden gespeeld. Je eerste staat in één klik klaar. |
| 12 | Quizmaster worden? Vraag toegang aan (`HostDashboard.tsx:258`) | Ik wil een avond organiseren |

Also: the recap's "Hoogtepunten" becomes "Wat jullie onthouden". The current strings and
line numbers above were checked against the code on 26 December 2026; they will shift as
files change. The real join notice reads "Je naam en score zijn zichtbaar in de kamer.
Kies gerust een bijnaam. De quizmaster bepaalt of stemmen na de uitslag zichtbaar zijn."

## 15. Promo page structure

1. **Hero.** H1 "Wie kent jullie écht?", sub "De quiz op tv en telefoon waarin de groep
   beslist." Primary CTA "Organiseer een avond" (opens the request form). Secondary:
   inline code field "Ik doe mee". Trust line: "Elke quizmaster is handmatig goedgekeurd ·
   geen app, geen account voor spelers · 2–50 spelers". The visual is a live-rendered
   stage mock built from the real components with demo data (no video, which also removes
   the black placeholders).
2. **"Zo ziet jullie avond eruit."** Three steps (tv aan, scan, kies), each with a real
   mini-screen.
3. **"Jij tegen de groep."** An 8-second Buitenbeentje loop with a reduced-motion fallback.
4. **Occasions:** vriendenavond, verjaardag, reünie, oud en nieuw.
5. **What is in the box:** question types and the 10 minigames as visual cards.
6. **Objections:** "Moet iedereen iets installeren?", "Wie ziet mijn stem?", "Hoe word ik
   quizmaster?", "Werkt het met 20 mensen?"
7. **Final CTA:** "Schuif aan." with the request form and the code field. Footer: "Een goede
   reden om weer af te spreken."

The approval gate stays and is framed as quality ("Elke quizmaster is handmatig
goedgekeurd."), because the owner wants control over who hosts. The request form asks
name, email, for whom, group size and date. The confirmation states the response time and
says "speel intussen mee".

No invented social proof. Proof is the demo until real quotes and pilot numbers exist.
Wider audiences (family, teamuitje, vereniging, kroeg) are added to the occasions row only
after they are validated.

**Share texts**

- "Vanavond 20:30 bij mij: Roundmates 🎉 Wie kent jullie écht? Open [link] en vul code QX7K
  in. Geen app, geen account."
- "Ik was de énige die Sushi koos 😅 Dit is ons podium: [link]"

## 16. Accessibility and Playwright acceptance

**Minimum bar (testable)**

1. One `h1` per screen. Focus moves to it on each phase change.
2. A single polite live region announces phase changes. The result is announced at t=0.
3. The selected answer has `aria-pressed`, a ✓ icon and the text "Jouw keuze".
4. The winner carries a crown icon and the text "Groep", plus at least 3:1 luminance
   against its neighbours.
5. Targets are at least 44 px. Answers and the primary button are at least 56 px.
6. A 3 px focus ring with at least 3:1 contrast in all four themes.
7. With reduced motion: no animation, no confetti, the result shows at once.
8. axe reports zero serious or critical issues in four themes, phone and TV.
9. The timer is a bar plus text, announced at 10 s and at 0 s.
10. A skip control is focusable from frame 0 on any animation longer than 3 s.
11. 320 px reflow works with no horizontal scroll.
12. Every file input has a Dutch label.

**Wave 1 Playwright criteria**

- **Join (390 by 844):** "Meedoen" is fully visible without scrolling. The H1 is "Schuif
  aan." and no "Choose File" text is visible.
- **Phone in-game:** the header is at most 64 px high and "Uitleg voor deelnemers" is absent
  on the question screen.
- **After voting:** the pill grid is still present, your pick has `aria-pressed=true` and
  "Jouw keuze", and the other pills are disabled.
- **Pills:** `boundingBox().height >= 56`. axe is clean in all themes.
- **TV (1920 by 1080; lobby, question, results, leaderboard):** `scrollHeight <=
  innerHeight`; no visible `button` or `details`; lobby QR height at least 0.4 by 1080 and
  in-game QR at least 0.16 by 1080; computed body font size at least 40 px; the classic
  style shows every option; a timer bar and timer text are present.
- **Host:** exactly one visible `.primary` per phase and "Stop spel" is not in the top-level
  bar.
- **Reduced motion** (`reducedMotion: 'reduce'`): the result text is visible within 100 ms.
- **Library:** dates match nl-NL.
- **Winner contrast:** winner versus runner-up luminance is at least 3:1, read from
  computed styles.

## 17. Waves

| Wave | Scope |
| --- | --- |
| **W1 Foundation, TV, phone** | Tokens, self-hosted fonts, mark, icon set, manifest and `theme-color`, static og:image, Dutch copy pass, border and winner-contrast bug fixes. TV stage layout. Phone fixes (slim header, kept pick with ✓ and ring, join CTA above the fold, styled photo picker, utility sheet). Cockpit morphing button and "⋯" menu. |
| **W2 Reveal and styles** | "Jij vs groep" reveal and Buitenbeentje, Pillen and Letters, Feest and Nacht re-expression, minigame screens, sticky publish bar. |
| **W3 Finale and promo** | Finale podium and rank movement, promo rebuild, request-access flow and sign-in rework, share card, Klassiek re-expression. |
| **W4 Later** | Matekaart (pairwise agreement), "Gok de groep" (guess how many pick yours), sound logo. |

**Status:** W1, W2 and W3 are built, except the share card and the full Klassiek
re-expression. Section 21 records the UX review that followed.

Any change to scoring (for example "Gok de groep") or a share-card generator is a
separate milestone, not part of W1.

## 18. Decisions that need the owner

**Answered by the owner** ("10.93 is akkoord, rest is ook akkoord"), read as follows:

1. **Open voting as the default for friend templates:** approved. The join screen says that
   votes are visible to the group and the host can switch it off per quiz.
2. **Wave 1:** approved and built. Built: tokens, self-hosted fonts (Bricolage Grotesque and
   Atkinson Hyperlegible), the mark and icon set, the manifest, the slim phone header and the
   utility sheet, the kept pick with a check mark, the chrome-free TV stage with the corner
   QR and the host cockpit with the "⋯" sheet. Waves 2 and 3 were built afterwards (section
   21): the reveal faces and Buitenbeentje, rank movement, a basic "Straks: …" line that
   shows only the round name (the game view still has no next-question preview), the
   finale, the mini-game screens and the promo rebuild.
   The TV "light stage" is a local key or `?stage=light`, not a saved room setting.
3. **Google Cast registration (US$5):** approved and done; the application is registered and its ID is set on the
   production web app. The receiver and sender are built and tested only against a simulated framework, the
   application is not published and nothing has run on a real Chromecast yet; see
   [chromecast.md](chromecast.md).
4. **Domain:** `roundmates.net`, registered by the owner at GoDaddy and verified in Entra. How it is connected to
   the site is in the README (*Custom domain*).
5. **Mascot:** rejected for now. Reopen only if you want a character beyond the 12 mates.

## 19. Disagreements and how they were settled

| Topic | Positions | Settlement |
| --- | --- | --- |
| Default answer style | Designer proposed Bubbles; UX proposed "Tafel" rings and pills; marketing proposed "Pillen". | Pillen. Bubbles fail on long text (about 6 characters in a 150 px circle). |
| Dark base colour | `#22102A`, `#2A1230`, `#231029`, `#150F26`. | `#2A1230`, the same token as ink. `#150F26` (hue 256) sits closest to Kahoot's 264. Nacht uses a deeper `#1D0C24`. |
| Secondary colour | Teal (designer) versus indigo (UX, marketing). | Indigo. Teal is ΔE 17 and 27 from crimson under protan and deutan and about 3.3:1 on dark. |
| Gold | `#FFB62E` versus `#FFC94D`. | `#FFC94D`: yellower (less like Mastercard's orange), ink contrast 11.17. |
| Default theme for new quizzes | Marketing wanted Nacht; the others wanted Feest. | Feest, because the TV already renders dark and phones follow the OS setting. Nacht is one tap away. |
| Signature moment name | "Eigenwijs" (UX) versus "Buitenbeentje" (marketing). | Buitenbeentje is the badge and concept; "Eigenwijs!" is the caption. |
| Question size on TV | 6 to 8vw (UX) versus 4.5 to 5.5vw (marketing) versus 8vh (designer). | 8vh stepping down by length (these are equivalent ranges at 16:9). |
| Cockpit timing | UX: first; marketing: second wave. | W1. It is a layout change in separate files and the largest quiz-night benefit. |
| Klassiek | Aubergine versus burgundy; marketing wanted it deferred. | Burgundy, full re-expression in W3, border bug fixed in W1. |
| Mascot | Optional (marketing) versus rejected (designer). | Rejected for now. |
| Self-serve hosting | Marketing asked for it. | Out. The owner built approval on purpose. The request flow is what improves. |

Corrections made during review: the QR sizing figure in the first designer pass (25vh,
about 17 cm) was too small (about 40 to 44vh is needed), teal was withdrawn as the "you"
colour, a "netwerkkader" string in the first marketing pass is really "netwerkadres", and
the round label "Wie kent wie?" does not exist in the product (see below).

## 20. Success metrics

Analytics does not exist. The admin console shows session and player totals, sessions
per day for 14 days, per-quizmaster sessions and last-active, and request counts.

| Metric | Measurable today? |
| --- | --- |
| Repeat hosts (quizmasters with two or more sessions in 30 days) | Yes, from per-quizmaster sessions and last-active. |
| Request, approved, then first hosted session within 14 days | Yes, from requests and quizmaster sessions. |
| Players per session | Yes, from the Spelers and Sessies totals. |
| Finale-reach rate and vote participation per question | Probably derivable from stored rooms (kept for at most 90 days) but not exposed in the console. Verify first. |
| Promo to request click-through and link-preview shares | No. It needs cookieless counters. |

Set no targets until a pilot baseline exists.

## 21. UX review of the built product

After waves 1 to 3 the product was reviewed end to end with a scripted harness: eight
simulated players, a five-question prepared quiz with open voting, the Feest, Nacht,
Klassiek and Contrast themes, phone (390×844) and TV (1600×900) viewports, plus the join
page, TV setup, sign-in, library, editor, administrator console and `/ontdek/`. The
harness reads computed styles for touch targets (at least 44 px), text size (phone at
least 12 px, TV at least 2vh), contrast, horizontal overflow and accessible names, and
the screenshots were checked by eye. This is simulation, not a test with real users on
real devices.

### Build order (importance)

1. Reveal faces, the named lone pick and "Jij vs groep" (the signature moment).
2. Leaderboard ties, rank movement, your own row, "Straks".
3. Finale: "Jouw avond" and the podium with shared steps.
4. Mini-game screens, evening overview and answer history.
5. Editor publish bar and the administrator console.
6. Sign-in rework and the request flow.
7. Promo rebuild at `/ontdek/` (with a server fallback route so deep links work).
8. Polish: emoji replaced by the icon set, wording.

### Fixed after the review

| Finding | Fix |
| --- | --- |
| Crowns on every tied leader made the leaderboard noisy. | A crown only appears for rank 1 with points and at most three people sharing it; the podium crowns are not repeated in the list below it. |
| Phone scoring chips overflowed the width. | The chips wrap. |
| The TV recap sat top-left and was small. | Centred, larger counts and headline. |
| Summaries, brand link and QR link were under 44 px high. | Minimum 44 px (2.75rem), with a zero-specificity default for `details > summary`. |
| Text of 11 to 12 px on phone and under 2vh on TV (`Jij` tag, podium note, admin bar labels). | Raised to 12 px and 2.2vh. |
| Four people tied for first stacked into a tall column on the phone podium. | Two-column grid from three people. |
| "pogingen afgerond" in the mini-game and history views was unclear. | "X van Y spelers hebben het spel uitgespeeld". |
| The empty library said "Nog geen avonden gespeeld" above the template chooser. | "Nog geen quizzen." |
| The administrator chart showed 14 empty bars with no explanation. | A short empty-state line and compact bars. |

### Deferred (known limits)

- No "sensitive question" flag, so the named lone pick relies on the host's judgment and
  the cap of two per player per evening. Anonymous rooms never show it.
- Anonymous quizzes clear the votes, so the "Jij vs groep" card has no group detail there.
- "Straks" shows only the round name, because the game view has no next-question preview.
- The answer review and the history have no "your pick vs the group" and no avatars: the
  recap does not carry a per-player vote.
- The answer-style and reveal-style pickers are still native selects. The later editor
  safety pass made publishing an explicit button action and added confirmation before
  returning a published quiz to draft.
- The TV setup form (`?tv=1`) is sized for a desktop, not for reading from a sofa.
- Some summaries (`.mini-help`, `.eve-more`, the scoring "?") show no disclosure triangle.
- Klassiek is only partly re-expressed; the share card is not built.
- Chromecast has only been tested against a simulated Cast framework, not on real hardware.
- Not checked: screen readers, real phones and TVs, slow networks, a live pilot.

Harness readings that were not defects: accessible names on closed `<details>` (the
content is not rendered), contrast readings taken mid-transition, the sticky "Meedoen"
button covering the privacy summary until the page scrolls, and 0 of 0 players in a mini-game
the harness never plays.

## How this was produced

Three specialist roles, each run as an independent AI agent, reviewed the product in
three rounds. I relayed findings between them, then settled the remaining disputes
(section 19) and had them confirm. The designer raised four objections and all were
accepted: keep `--cp-highlight` (use `--cp-lamp` and `--cp-you`), never let the OS dark
mode override an admin-customised appearance, add a keyline on the dark logo lens, and use
an outline-only runner-up in Klassiek and Contrast.

**Evidence base:** 88 screenshots of every screen (TV at 1440 by 810, phone at 390 by 844
at 2x, host console at 1280 by 800) in the four themes, captured from the local build
with a throwaway Playwright spec that was deleted afterwards, plus the CSS, the
components and the README.

**Verified by me:**

- All contrast ratios in sections 5 and 6 (WCAG relative luminance, script).
- That the three fonts exist on npm at the versions listed.
- That the cited code facts hold: `App.tsx:127`, `:660`, the `!chosen` gate at `:729`,
  `individualVotes` inside a `<details>` at `:833`, `theme-color #141023`, no `og:image`
  or `twitter:card` in the client, that `--cp-highlight` already exists, the gold sparkle
  in `app-icon.svg`, the "RM" tile at `promotion.tsx:77`, and every current string and
  line number quoted in section 14 (`App.tsx`, `language.ts`, `HostDashboard.tsx`).

**Not verified:**

- No real users, devices or TVs were involved. This is an expert review, not a usability test.
- Font file sizes are the designer's figures. Measure them after install.
- Colour-blindness ΔE figures were produced by the reviewers and not re-run by me.
- Competitor colours come from the marketing reviewer's sources listed in section 2.
- Line numbers for `styles.css` and `Appearance.tsx` come from the reviewers and were not
  all re-checked.
- The 16 px mark test and the Mastercard-resemblance check are still to do.

**One finding was dropped.** The marketing review flagged the round label "Wie kent wie?"
as contradicting the hero promise. That label comes from my own capture fixture
(`tests\zz-review.spec.ts`), not from the product, so it is not a real finding. The related
copy pair was removed from section 14.

## 22. Mini-game visual review

The ten active mini-games were reviewed in local Playwright sessions on a 320 px
phone viewport and a 1920 × 1080 TV viewport. Repeated tile layouts made the games
hard to distinguish, and the instructions disappeared during play. Each game now
has a decorative illustration and a persistent short instruction; memory cards,
duck holes, the maze and luggage have more distinctive boards. The TV displays
public progress with the illustration, never a player's private board. The
parade hides its choices while the sequence is being memorized.

At narrow widths the room header now grows when it wraps, and game titles, maze
buttons and four-column boards have been adjusted to fit. Automated checks also
exercise the instruction contrast and keyboard interaction in all five themes
with reduced motion. These are browser emulations, not tests with real devices
or participants; longer boards still require vertical scrolling.

Later: all twelve games moved from Blender clay renders to flat sticker art (style guide 6.1), and
the emoji game pieces became the app's own SVG stickers so they look the same on every phone.
