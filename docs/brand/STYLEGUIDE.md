# Roundmates style guide

The single reference for how Roundmates looks, sounds and moves. Use it before you make
an image, a logo, a page, a component or a piece of copy. It builds on
[design-direction.md](../design-direction.md) ("De Ronde Tafel") and adds the illustration
system, the AI image prompt kit and the validation rules for generated art. Tone and channel
rules live in [MARKETING-GUIDE.md](MARKETING-GUIDE.md). Every generated image has a decision
in [validation-log.md](validation-log.md).

If this guide and a quick idea disagree, the guide wins. If the guide is wrong, change the
guide first and the work second.

## Contents

1. [Brand in one page](#1-brand-in-one-page)
2. [Logo and marks](#2-logo-and-marks)
3. [Colour](#3-colour)
4. [Type](#4-type)
5. [Shape, space and motion](#5-shape-space-and-motion)
6. [Illustration system](#6-illustration-system)
7. [Image prompt kit (MAI-Image-2.7)](#7-image-prompt-kit-mai-image-27)
8. [Asset catalogue](#8-asset-catalogue)
9. [UI elements and art in the interface](#9-ui-elements-and-art-in-the-interface)
10. [Accessibility and performance budgets](#10-accessibility-and-performance-budgets)
11. [Validation checklist](#11-validation-checklist)
12. [Working with this system](#12-working-with-this-system)
13. [Lessons from the first run](#13-lessons-from-the-first-run)

## 1. Brand in one page

| | |
| --- | --- |
| Name | Roundmates (lowercase in the wordmark, "Roundmates" in running text) |
| Promise | **Wie kent jullie écht?** / How well do you really know each other? / ¿Cuánto os conocéis de verdad? |
| One line | De quiz op tv en telefoon waarin de groep beslist. |
| Idea | **De Ronde Tafel.** Friends sit around a table. A face is a circle, a majority is faces overlapping, and the logo is the same overlap. |
| Hero mechanic | **Jij tegen de groep.** The reveal shows your pick against the group's. |
| Light state | **Lamplicht.** Where the group agrees, a gold ring glows. |
| Personality | warm, teasing (never mean), easy-going |
| We are | a quiz about each other: one TV, 2 to 50 phones, no app, no player account, hosted by approved quizmasters |
| We are not | a classroom tool, a trivia database, a roast app, open self-serve SaaS |
| Cast | The **Mates**. There is no mascot and there will not be one |

Three feelings every piece must give, in this order: **warm** (a living room, not an
office), **playful** (a wink, not a joke at someone's cost), **clear** (you know what to do
in two seconds). If a design is only one of the three, it is not done.

## 2. Logo and marks

The logo is vector and lives in code. **Never generate a logo with the image model.** Text
in generated images is unreliable, and a raster logo cannot follow the themes.

| Mark | Source | Use |
| --- | --- | --- |
| Roundmates mark: two overlapping circles and a gold lens | `client/src/Mark.tsx` (`Mark`), `scripts/brand/` | app icon, favicon, header, social avatar |
| Wordmark: mark plus live lowercase text `roundmates`, Bricolage Grotesque 800, -0.01em | `Mark.tsx` (`Wordmark`) | header, footer, print |
| Assistmate mark | `client/src/Assistant.tsx` (`AssistmateMark`) | the host assistant only |
| 18+ switch ("Borrelspel (18+)") | text pill, `.promo-switch` | the link between the two sites; never a separate logo |

Rules:

- **Clear space** around the mark and the wordmark: the height of one circle (1x).
- **Minimum size:** mark 16 px (the favicon is a simplified mark), wordmark 96 px wide.
- **Colours:** the mark follows `--mark-a`, `--mark-b`, `--mark-lens` and `--mark-key` in
  every theme. On an illustration, put the logo on a paper or plum panel, not on the art.
- **Never:** recolour outside the tokens, outline it, add a shadow, rotate it, stretch it, put
  it in a speech bubble, set the wordmark in another font, write it in capitals, or put the
  mark inside a Mate's face.
- **Share images** (OG, WhatsApp card, story, flyer) get the real logo from
  `scripts/brand/components.mjs`, composed in HTML. The image model only supplies the
  backdrop.

## 3. Colour

Colours come from the token sheet in design-direction §5. Contrast ratios below were
recomputed with WCAG relative luminance for this guide.

### Light (the default)

| Role | Token | Hex | Contrast and rule |
| --- | --- | --- | --- |
| Paper (page) | `--cp-bg` | `#FBF3E4` | ink on it 15.51 |
| Surface (cards) | `--cp-surface` | `#FFFDF8` | ink on it 16.83 |
| Ink (text, outlines) | `--cp-text` | `#2A1230` | |
| Muted text | `--cp-text-muted` | `#5B5168` | 6.75 on paper |
| Crimson (action) | `--cp-accent` | `#B11F4B` | 6.01 as text on paper; white on it 6.63 |
| Lamp gold (the group agrees) | `--cp-lamp` | `#FFC94D` | **fill only.** Ink on it 11.17; gold on paper 1.39 |
| Indigo (you) | `--cp-you` | `#3036B5` | 8.21 on paper |
| Success | `--cp-ok` | `#0B7A4B` | 4.88 on paper |
| Danger | `--cp-bad` | `#C2410C` | 4.70 on paper |
| Border | `--cp-border` | `#E4D8C4` | decoration only |

### Dark (the TV stage and dark phones)

| Role | Hex | Contrast on `#2A1230` |
| --- | --- | --- |
| Base / panel | `#2A1230` / `#3A1D44` | text on base 15.51, on panel 13.23 |
| Text / muted | `#FBF3E4` / `#C9B8D6` | muted on base 9.21, on panel 7.86 |
| Coral (action) | `#FF7A98` | 6.92 |
| Gold (group) | `#FFC94D` | 11.17 |
| Periwinkle (you) | `#9AA5FF` | 7.49 |
| Success / danger | `#5BD39A` / `#FF9A6B` | 9.15 / 8.22 |
| Control border | `#A58BB0` | 5.64 |

The other themes (Nacht `#1D0C24`, Klassiek burgundy `#4A0D26`) keep the same roles.

### Colour rules

- **Proportion.** Paper and surface about 60 percent, ink 25, the three signal colours
  (crimson, indigo, gold) 15 together. A picture of the brand looks cream and plum with small
  warm accents, never like a rainbow.
- **Meaning is paired.** Gold = where the group agrees. Indigo = you. Crimson = act. Colour is
  never the only cue: add an icon, a label or a ring.
- **Mate fills** (the player colours): coral `#FF7A98`, gold `#FFC94D`, mint `#7BDCB5`, sky
  `#8FC8FF`, lilac `#C4A9FF`, orange `#FF9A6B`, lime `#C9E265`, pink `#F7A8D8`. Ink on each
  of them is at least 6.92:1, so a face or a label on a Mate always reads.
- **Never:** pure black or pure white fills, gradients as decoration, neon, gold text on
  paper, colours from other products, more than one signal colour as the main fill of a
  single illustration.
- **Art palette.** Generated art uses the colours above plus tints of the same hues. The
  validator measures this (V-04).
- **Plum ink on a plum panel is only 1.17:1**, so any illustration with ink outlines needs a
  paper matte or a die-cut border on dark surfaces (section 9.2).

## 4. Type

| Role | Font | Notes |
| --- | --- | --- |
| Display, headings, wordmark | Bricolage Grotesque Variable | weight 700 to 800, tracking no tighter than -0.02em |
| Body | Atkinson Hyperlegible Next | 16 px minimum on phones, line height 1.5 |
| Room code | Atkinson Hyperlegible Mono | always uppercase, letter-spaced |

- Sentence case. No tracked-caps eyebrows. At most two weights per view.
- TV scale: question text is at least 3 vh, so it reads from the back of the room.
- **Text never lives in a generated image.** Letters in raster art are wrong too often. Set
  every word in HTML or SVG so it can be translated (NL, EN, ES), selected and read aloud.

## 5. Shape, space and motion

| Token | Value |
| --- | --- |
| Card radius | `--r-card` = 2 x `--app-radius` (10 px, so 20 px) |
| Pills | `--r-pill`; controls are pills |
| Control border | 2 px ink (3 px in the contrast theme) |
| Sticker press | `0 4px 0 var(--cp-text)` and `translateY(4px)` on active; dark themes use `scale(.98)` |
| Card shadow | `0 1px 0 rgb(42 18 48 / .08), 0 10px 24px -14px rgb(42 18 48 / .35)` |
| Tap targets | 44 px minimum, controls 48, answers 56 |
| Spacing | 4 px grid; section padding `clamp(3rem, 8vw, 6rem)` |
| Background motif | concentric rings at about 6 percent ink |
| Motion | `--t-tick` 120 ms, `--t-move` 320 ms, `--t-moment` 1200 ms. Animate transform and opacity only. No infinite loops. Always give `prefers-reduced-motion` a fallback |

## 6. Illustration system

### 6.1 One renderer

| Look | Use it for | Source |
| --- | --- | --- |
| flat vector sticker, thick plum outlines, flat colour fills | scenes, spot illustrations, empty states, cut-outs, social backdrops, the twelve mini-game cards (`game-<id>`) | MAI-Image-2.7 via `scripts/brand/generate-art.py` |
| the same, drawn as SVG | the small pieces players tap inside mini-games | `client/src/GameIcon.tsx` |

No 3D, clay or soft-shaded renders, and no system emoji as game pieces: they differ per device.
Mini-game cards are cut-outs of one or two large objects that show what you do in the game, with
no words, and must stay readable at 48 px. The same card is used in the game, on the TV and on the
promo page.

### 6.2 Line, fill, light

- **Line:** one uniform plum outline (`#2A1230`), about 0.4 percent of the image width, round
  caps and joins. No hairlines, no variation in weight, no sketchy strokes.
- **Fill:** solid and flat. No gradients, no textures, no noise, no photo realism, no 3D, no
  soft shadows. Depth comes from overlap and from a lighter or darker flat tint.
- **Light:** one warm lamp, drawn as flat concentric rings in gold at low strength behind or
  around a light source. Nothing else glows.
- **Detail:** seven to ten objects per scene. Empty paper is a feature.

### 6.3 The cast: the Mates

The Mates are round-faced friends. In the interface they are head-only avatars
(`client/src/Mates.tsx`, twelve of them). In scenes they get simple bodies.

- **Head:** a perfect circle filled with one **Mate fill** colour (section 3). **Never skin
  tones.** The cast is colourful on purpose, so every viewer fits and nobody is stereotyped.
- **Face:** two small round dot eyes and one simple mouth. No nose, no eyebrows, no hair
  strands, no teeth. Expression comes from the mouth and from one accessory. Calm moments (a nap, a
  sip) may use two closed-eye arcs instead of dots, a puzzled moment a flat or downturned mouth.
  A big celebration may use an open smile drawn as one flat cream D shape (a mouth, not teeth).
- **Accessory:** one per Mate, from a short list: round glasses, a cap, a moustache, a bow, a
  party hat, a crown, a beanie, a headband, or nothing. Never two Mates with the same one in
  a scene.
- **Body:** a rounded torso in a flat colour, short rounded limbs, hands as mittens (no
  fingers; a small thumb notch is still a mitten), shoes as flat rounded shapes. Clothes are
  plain: hoodie, sweater, dress, t-shirt. No logos, no prints with text.
- **Group:** three to seven Mates per scene, each with a different head colour. If one Mate
  is "you", it is indigo.
- **Faces are visible** in front views. Back views show a round head and the accessory only.
- **Age and gender** are never stated. Accessories and clothes suggest variety, nothing more.

### 6.4 World vocabulary

The setting is a warm Dutch living room, kitchen table or garden at dusk. Reuse these props:
round table and chairs, sofa, hanging lamp with rings, floor lamp, string lights, plants in
pots, a shelf with books and a framed picture, a rug, a TV on the wall or on a stand, phones,
bowls of snacks, mugs, a cake, balloons, bunting without letters, confetti dots.

- A **TV or phone screen** shows only abstract shapes: circles, rounded bars and rings. It
  never shows words or numbers.
- **Food and drink** on the main site: snacks, cake, mugs, juice. On the 18+ site (6.6)
  cocktails and soft drinks stand side by side. No brand labels, ever.

### 6.5 Composition archetypes

| Archetype | Ratio | Background | Use |
| --- | --- | --- | --- |
| **Scene** | 4:3 or 3:2 | paper with the lamp, props and Mates | cards, sections, social backdrops |
| **Spot** | 1:1 | paper or none | empty states, small cards |
| **Cut-out** | any | **transparent** | placed on any surface with a die-cut border |
| **Backdrop** | 16:9, 2:1, 1:1, 9:16 | paper with a calm text zone | OG, WhatsApp, story, flyer |

- A **focal point** sits on a third, not in the middle, unless the scene is symmetrical on
  purpose (the round table).
- Marketing backdrops keep at least **30 percent calm negative space** where HTML text will
  sit. The zones are declared in the manifest (`safeZones`, fractions of the image) and measured
  (V-09). Night heroes declare the zone down to the **bottom edge**, because the model likes to
  add a pale floor strip under a night scene (section 13).
- Nothing important within 4 percent of the edge, because `object-fit` crops the art.
- Scenes are drawn **straight on**, like a stage. No dramatic perspective, no fisheye.

### 6.6 Night variant (the 18+ site and dark stages)

Same rules, other light: background plum `#3A1D44` (or `#2A1230`), outlines `#1D0C24`, lamp
light in gold and coral, string lights, one neon-style ring allowed. Drinks are cocktails
**and** soft drinks ("met of zonder alcohol"). The scenes are for adults but never explicit:
nobody is drunk, nobody smokes, there are no brand labels, no stunts, no minors. The 18+
imagery stays on `/borrel/` and in 18+ marketing. It never appears on the main site (V-12).

### 6.7 Never in an image

Letters, words, numbers or logos, including on clothes, signs, screens and posters. Real
people, celebrities, real brands, copyrighted characters or recognisable artwork. Skin tones
and photo realism. Gradients, 3D renders, glossy plastic. Weapons, blood, drugs, medical
scenes. Cropped faces, extra limbs or fingers, melted hands. Anything that reads as a stock
photo.

## 7. Image prompt kit (MAI-Image-2.7)

### 7.1 The endpoint

| | |
| --- | --- |
| Model | MAI-Image-2.7 on the owner's Azure AI Foundry resource (West Europe). The resource name, resource group and subscription id are left out on purpose because this repository is public; keep them in your own shell settings |
| Call | `POST {endpoint}/mai/v1/images/generations` with `{"model": "<deployment>", "prompt", "width", "height"}`; add `"background": "transparent"` for cut-outs |
| Auth | header `api-key`. The script reads the key from Azure at run time with your `az` login. **The key is never printed, logged or committed.** The Entra token route needs a data-plane role the signed-in account does not have today |
| Size | both sides at least 768 and at most 4,194,304 pixels in total; use multiples of 32. Measured: 1536 x 864 works |
| Rate | **one request per minute.** The script waits 62 seconds between requests and honours `Retry-After` |
| Latency and weight | about 33 seconds and 1.2 to 1.4 MB per PNG |
| Transparency | works. The response is an RGBA PNG (measured on the first probe: corner alpha 0, 78 percent transparent) |
| Cost | every image is billable. Plan assets, cap attempts (7.5) and keep the staging folder |

```text
python scripts/brand/generate-art.py --list
python scripts/brand/generate-art.py --dry-run --only scene-friends-evening
python scripts/brand/generate-art.py --only scene-friends-evening --max 1
python scripts/brand/generate-art.py --only scene-friends-evening --revise "All faces visible."
python scripts/brand/validate-art.py --all
```

Set `MAI_ENDPOINT`, `MAI_DEPLOYMENT`, `MAI_ACCOUNT`, `MAI_RESOURCE_GROUP` and
`MAI_SUBSCRIPTION` in your shell first (see the top of `generate-art.py`).

### 7.2 The prompt template

The generator builds every prompt from the manifest in this order. Do not improvise outside
it.

```text
Create {subject} for {use}.
Composition: {composition}
Environment: {environment}
Style: {style core}
Palette: {palette sentence}
Lighting: {lamp sentence}
Characters: {cast sentence}
Text: none. Do not render any letters, words, numbers, logos or watermarks.
Do not include {avoid list}.
```

### 7.3 The style blocks (kept in `scripts/brand/art-manifest.json`)

| Block | Text |
| --- | --- |
| Core, flat | Flat vector sticker illustration, thick uniform deep-plum outlines (#2A1230) with round joins, solid flat colour fills, no gradients, no textures, no soft shadows, no photo realism, no 3D. |
| Core, cut-out | Same as flat, plus: background fully transparent, no floor, no shadow, no backdrop, generous empty margin around the subject. |
| Core, cut-out edge | Same as cut-out, but the artwork reaches the bottom edge of the image (a Mate peeking up from the bottom of a section) and keeps a margin on the other three sides. The finalizer keeps the bottom edge when it trims. |
| Core, night | Same as flat, on a deep plum background (#3A1D44) with outlines in near-black plum (#1D0C24), warm gold and coral lamp light, string lights. The model renders the plum a little darker (about #2D1637); that is fine. |
| Palette | warm cream paper (#FBF3E4), deep plum ink (#2A1230), crimson (#B11F4B), lamp gold (#FFC94D), indigo (#3036B5), coral pink (#FF7A98), mint (#7BDCB5), sky blue (#8FC8FF), lilac (#C4A9FF). |
| Lamp | One warm gold lamp glow, drawn as flat concentric rings. Nothing else glows. |
| Cast | Round-faced friends: heads are perfect circles filled with a flat bright colour (mint, sky blue, lamp gold, coral, lilac), never skin tones; two small dot eyes and one simple curved mouth; no noses, no eyebrows, no hair strands; one accessory each (round glasses, a cap, a moustache, a bow, a party hat, nothing); simple rounded bodies, mitten hands, plain clothes without prints; all faces clearly visible in front views. |
| Avoid | real people, celebrities, photo realism, 3D rendering, gradients, skin-tone faces, text, letters, numbers, logos, brand names, watermarks, signatures, extra fingers, cropped faces. |

Writing a subject and a composition:

- **One idea per image.** "Friends on a sofa watching a TV that shows abstract circles" is one.
  "A party, a reunion and a new year in one" is three.
- **Say where the empty space is** ("calm empty cream area in the left 45 percent") and give
  the same zone to the manifest `safeZones`.
- **Count things.** "Five Mates", "one empty chair". Models drift on vague quantities.
- **Describe screens abstractly.** "The TV shows a big circle and three rounded bars."
- **Use hex codes and colour names together.** The model follows both.

### 7.4 Size table

| Use | Size (w x h) | Pixels |
| --- | --- | --- |
| Scene 4:3 | 1280 x 960 | 1.23 M |
| Scene 3:2 | 1536 x 1024 | 1.57 M |
| Spot / empty state 1:1 | 1024 x 1024 | 1.05 M |
| Cut-out wide | 1536 x 768 | 1.18 M |
| Backdrop 16:9 | 1536 x 864 | 1.33 M |
| OG backdrop (about 1.93:1) | 1664 x 864 | 1.44 M |
| WhatsApp / feed 1:1 | 1024 x 1024 | 1.05 M |
| Story 9:16 | 864 x 1536 | 1.33 M |
| Flyer | 1088 x 1536 | 1.67 M |

### 7.5 Process and limits

1. Add or edit the asset in the manifest (subject, composition, safe zones, usage, alt text).
2. `--dry-run`, read the prompt, fix it.
3. Generate. Each attempt is a new `aNN.png` plus a `.json` with the prompt, size, hash and
   time. Files are never overwritten. `art-staging/` is git-ignored, so it holds the only copy of
   the full-size PNG originals (about 47 MB for the first set) and `finalize-art.py build` needs
   them: back the folder up outside the repository. The committed WebP files are what ships.
   Never run two generations at once (one shared rate limit and one throttle file).
4. Run `validate-art.py --asset <id> --review`. It writes `aNN.check.json` and a review JPEG
   (cut-outs are shown on cream and on plum). Look at the image yourself against section 11,
   zoom with `--crop x0,y0,x1,y1` (fractions) on screens, signs, clothes and text zones.
5. **Maximum three attempts per brief.** If the third fails, change the brief (simplify the
   composition, fewer characters, another framing), not just the words. Record why. A revision
   does not inherit earlier revision text, and long revision lists confuse the model, so state
   only what must change. Attempt numbers keep counting after a brief change.
6. Record the decision with `finalize-art.py approve <id> <n> --note "..."` or
   `finalize-art.py reject <id> <n> --fail V-13 --note "..."`. `approve` refuses an attempt
   whose automatic checks failed or whose check file is older than the PNG. The decision, the
   measures and the eye checks are stored in `docs/brand/art-decisions.json`.
7. `finalize-art.py refresh` re-embeds the latest automatic results (run it after you change a
   threshold); it fails loudly if an approved attempt would now fail.
8. `finalize-art.py build` publishes the approved attempts: WebP (and a 640 px `-sm` variant)
   into `client/public/brand/`, social backdrops into `scripts/brand/backdrops/`, the typed
   registry `client/src/brandArt.generated.ts`, and `validation-log.md`.

## 8. Asset catalogue

The machine-readable list is `scripts/brand/art-manifest.json`. Summary by group:

| Group | Assets | Where they live |
| --- | --- | --- |
| `occasion` | friends evening, birthday, reunion, new year | promo "Voor elke reden" cards |
| `scene` | empty chair (final call), lone pick (Jij tegen de groep), host night (quizmaster section), newsletter (footer), beta signup (quizmaster form) | promo sections, quizmaster signup, footer |
| `borrel` | night bar table (hero), toast (band) | `/borrel/` hero and band |
| `empty` | evenings, library, admin, support, not found, join | host dashboard, library, admin, support desk, 404, join screen |
| `cast` | line-up, peek, celebrate, thinking, ring emblem | promo hero edge and cast band, success states, thinking and loading moments |
| `minigame` | one card per mini-game, `game-<id>` (ids as in `server/MiniGames.cs`) | game header, TV watch stage, price tag, promo game list |
| `social` | OG backdrop, story, square, flyer, 18+ OG backdrop | `scripts/brand/backdrops/`, composed into share images by `npm run brand:share` (text added in HTML, never in the art; see below) |

### Composed share images

The `social` backdrops carry no text, no logo and a calm zone where text goes. `npm run brand:share`
(`scripts/render-share-images.mjs`, template `scripts/brand/share-image.html`) puts the real wordmark
(`scripts/brand/components.mjs`) and live text on top, in the brand fonts (Bricolage Grotesque
Variable for the headline, Atkinson Hyperlegible Next 500 for the support lines), and renders the
result with Playwright. It makes no API call and costs nothing.

| Output | Size | Notes |
| --- | --- | --- |
| `client/public/brand/share/og-roundmates.jpg`, `og-borrel.jpg` | 1200 x 630 | Dutch only. JPEG quality 90, at most 300 KB or the script fails (127 and 142 KB today). Named by the `og:image` and `twitter:image` tags in `client/index.html`, `client/ontdek/index.html` and `client/borrel/index.html` |
| `docs/brand/kit/story-nl.jpg`, `-en`, `-es` | 1080 x 1920 | the headline starts below 250 px, and the bottom 250 px carry nothing, so story apps can put their bars there |
| `docs/brand/kit/square-nl.jpg`, `-en`, `-es` | 1080 x 1080 | one headline, one support line |
| `docs/brand/kit/flyer-nl.jpg`, `-en`, `-es` | 1088 x 1536 | headline in the top zone, call to action and beta note in the bottom zone |
| `docs/brand/kit/ALT-TEXT.md` | | generated: one alt text per image and language (the two link previews are Dutch only) |

The kit is JPEG quality 92 (about 200 KB each; PNG would be 650 KB, and the apps recompress anyway).
Text goes only inside the safe zones that the manifest promises for the backdrop. The page script
`fitZones()` lowers the type size, down to 55 percent of the nominal size, until every line fits its
zone, and the renderer fails when it cannot, so text never lands on the art. A zone that was validated
for cream text (night art) is refused for ink text, and the other way round. The story backdrop is moved
down 160 px and fades into paper over 90 px at the top, so its 5 to 28 percent zone is tall enough for
the headline and still starts below the 250 px that story apps cover.

Run all formats with `npm run brand:share`, or some with `npm run brand:share -- --only story`.
`ALT-TEXT.md` is written only when no `--only` is given. The copy for each language is the `copy`
object at the top of the script (marketing guide section 6). Not done on purpose: a QR code and the web
address on the flyer. Add them when `roundmates.net` answers, and check them with a phone.

## 9. UI elements and art in the interface

### 9.1 The art frame

An illustration in a card sits in an **art frame**: `--r-card` radius, 2 px ink border, the
card shadow, a paper matte behind transparent parts, and the aspect ratio reserved with
`width` and `height` so nothing jumps. The caption or the text sits below the frame, not on it.

### 9.2 Cut-outs and the die-cut border

Transparent cut-outs get a **paper die-cut border** so the plum outline never disappears on a
dark surface: four stacked `drop-shadow(2px 0 0 var(--art-diecut))` offsets (right, left, down, up),
paper coloured (`#FBF3E4`). In the contrast theme the border is white. A cut-out that stands on an
edge (`art-edge`, such as the Mates peeking up from the bottom of the hero) gets the border on three
sides only, so the edge it stands on stays clean.

### 9.3 Empty states

Anatomy, in this order: a **cut-out** (at most 160 px tall on phones and 192 px from 640 px up), a
**title of at most six words**, **one sentence** that says what happens next, **one action** where
there is one. Voice: warm and slightly funny, never blaming (marketing guide section 4). Where a
heading already stands above the empty state (the played evenings sit under "Spelgeschiedenis"), the
sentence is the whole message and the cut-out sits beside it.

What the product ships (copied from the code; several tests pin these strings, so change the
code, the tests and this table together). Each row is a cut-out in `.empty-art-row`: the picture
beside the text when there is room, stacked above it when the text column would get narrower than
14 rem:

| Where | Art | NL | EN | Action |
| --- | --- | --- | --- | --- |
| Quiz library, no quizzes (`HostDashboard.tsx`) | `empty-library` | **Nog geen quizzen.** Je eerste staat in één klik klaar. | **No quizzes yet.** Your first one is ready in one click. | Kies een sjabloon / Choose a template |
| Played evenings, none (`HostDashboard.tsx`) | `empty-evenings` | Nog geen avonden gespeeld. Druk bij een quiz op Spelen. | No evenings played yet. Press Play on a quiz. | the Play button on a quiz |
| Admin, no open requests (`AdminConsole.tsx`) | `empty-admin` | **Geen openstaande aanvragen.** Zodra iemand toegang vraagt, staat de aanvraag hier. | **No open requests.** When someone asks for access, the request shows up here. | none, it waits |
| Help desk, no shared quizzes (`SupportDesk.tsx`) | `empty-support` | **Er zijn nog geen gedeelde quizzen.** Zodra een quizmaster “Beheerders mogen meehelpen” aanzet in de editor, verschijnt de quiz hier. | **No quizzes are shared yet.** As soon as a quizmaster switches on “Administrators may help” in the editor, the quiz shows up here. | none, it waits |
| Help desk, all handled (`SupportDesk.tsx`) | `empty-admin` | **Alles is afgehandeld.** Er staan geen quizzen meer open. Bekijk de afgeronde quizzen met het filter Klaar. | **Everything is taken care of.** No quizzes are open any more. See the finished ones with the Done filter. | the Done filter |
| Room gone (`App.tsx`) | `error-404` | Deze kamer is niet meer beschikbaar. Controleer de kamercode. Vraag de quizmaster om de code. | This room is no longer available. Check the room code. Ask the quizmaster for the code. | Opnieuw deelnemen / Rejoin this game |

The other empty lists in the admin tools (no quizmasters, no admin activity, no Assistmate
usage, no search results) are text only. Give a list art only when it is the first thing a person
sees on that screen.

### 9.4 Other elements

- **Sticker label** (Beta, 18+, Nieuw): pill, 2 px ink border, gold fill, ink text, a 2 degree
  tilt (removed with reduced motion), at most one per card.
- **Ring divider:** a thin SVG of three concentric arcs at 8 percent ink between two bands.
  Decorative: `aria-hidden`.
- **Section rhythm:** paper, tint (`--cp-surface-soft`), paper. A scene follows a headline; it
  never replaces it.
- **Cards:** surface fill, `--r-card`, card shadow, 24 px padding on desktop and 16 on phones.
- **Buttons:** sticker pills. One primary (crimson) per view.
- **Hover and focus:** hover lifts a card 2 px; focus is a 3 px ring in the accent colour with
  a 2 px offset.

### 9.5 Placing art

| Rule | Detail |
| --- | --- |
| Components | Art goes through `BrandImage`, `ArtFrame`, `CutOut` or `EmptyArt` (`client/src/BrandArt.tsx`), never a hand-written `<img>`; the placement spec fails on any other image on `/ontdek/`, `/borrel/` and the join page. `ArtFrame` renders a `<figure>` with a `<figcaption>` only when it has a caption. Without one it is a plain `<div>`, so a screen reader never announces an empty figure |
| Format | One `<img>` with `srcset` (the 640 px `-sm` file and the full size), `sizes`, `width` and `height` from the registry, `decoding="async"` and `loading="lazy"`. The one picture above the fold on a page (`cast-peek` on `/ontdek/`) is `loading="eager"` with `fetchpriority="high"`; `/borrel/` has none, because its picture sits below the opening text |
| Registry | `client/src/brandArt.generated.ts` holds the URL (`/brand/<id>.webp?v=<first 8 hex of the file's SHA-256>`, so a changed picture is fetched again), the pixel sizes and the NL/EN/ES alt text. `finalize-art.py build` writes it; never edit it by hand |
| Alt text | Every placement today is decorative (`alt=""`, the `decorative` prop): the picture repeats what the heading or the visible caption already says, so a screen reader hears the words once. The registry alt (one sentence in NL, EN and ES, written in `art-manifest.json`) is for standalone use, such as the share images and `og:image:alt`. A picture that carries information of its own drops `decorative` and shows the registry text, or a more specific `alt` |
| Crop | Frames reserve the picture's own ratio, so nothing is cropped today. If a layout ever has to crop, pass `position` (a CSS `object-position`) for the focal point and check the crop against V-13 |
| Themes | Light by default. A frame has a paper matte behind it, a cut-out a paper die-cut border (white in the contrast theme). Night scenes sit only on dark pages: `/borrel/` puts its hero in a night band |
| Text over art | Only in the declared safe zone (or on a scrim), and only after the contrast test. The `/borrel/` night band is the one place in the product that does it: from 48 rem its caption sits in the calm left of the picture, in the zone's own text colour (`#FBF3E4`); below 48 rem the caption goes under the picture. A DOM audit cannot see pixels, so the contrast is V-09's measurement against the zone median, and `tests/brand-art.spec.ts` checks that the caption stays inside the zone from the manifest. The composed share images do the same off-screen |
| Weight | The first screen of a one-pager costs at most 200 KB of art, the whole page at most 600 KB (measured 21 to 108 KB at load and 164 to 419 KB for the whole page). A picture is never drawn wider than the file it comes from |
| Placement list | The pictures each page may show are listed in `tests/brand-art.spec.ts` (`placements`). Adding or removing one means editing that list, so it is a decision rather than an accident |

### 9.6 Product placements

The product borrows the art in six places, always as decoration that repeats the words next to it.
None of them appears on the TV or in the host's game controls:

| Where | Art | How it is placed |
| --- | --- | --- |
| Join page (`App.tsx`, `.join-head`) | `join-welcome` | Beside the heading, 4.75 rem wide (5.5 rem from 384 px, 7.5 rem from 640 px). Left out under 360 px, so the room code stays on the first screen |
| Room gone (`App.tsx`) | `error-404` | An empty state (9.3) with the way back |
| Assistmate while it thinks (`Assistant.tsx`) | `cast-thinking` | 4 rem high in the "Assistmate denkt na…" line; gone as soon as the answer arrives |
| Empty states of the quizmaster and admin tools | `empty-*` | Section 9.3 |
| Invitation after the last question (`HostInvite.tsx`) | `cast-celebrate` | Players only, on their own phone, once the game is over. "Goed gespeeld." / "Well played." / "Bien jugado.", then one sentence and one button, "Organiseer een avond" / "Host a night" / "Organiza una velada", that goes to `/ontdek/#organiseer`. It is the first step from player to quizmaster |
| Quizmaster request form (`promoForms.tsx`) | `scene-beta-signup` | In the head of the request form, next to the Beta sticker and the title, 6 rem wide |

### 9.7 The one-pager header and its call to action

One call to action is pinned at any width, never two:

- **Below 48 rem (768 px):** the bottom bar (`.promo-bar`) is pinned: the join link and the
  "Organiseer een avond" button in one row, about 73 px high. It shows once the hero actions and
  the form are out of sight and steps aside while the form is on screen. The header is **not**
  pinned there; it scrolls away with the page.
- **From 48 rem:** the header is pinned (about 65 px) and carries the same button; the bottom
  bar is hidden.
- The pinned header holds the logo and the main links only (sign-in, the switch to the other
  one-pager, section links from 72 rem, the call to action from 48 rem).
- Guides, appearance and language sit in a quiet row under the header (`PromoUtility.tsx`,
  `.promo-utility`) that scrolls away: the guides from 64 rem (below that they live in the page
  footers), the theme select and the language flags at every width. The words "Weergave" and
  "Taal" are visually hidden below 40 rem.
- Anchors land clear of the pinned element: `scroll-padding-top` is 5.5 rem from 48 rem (the
  header) and 1 rem below it; `scroll-padding-bottom` is 5.5 rem below 48 rem (the bar) and
  1 rem from it.

Budgets, all asserted by `tests/brand-art.spec.ts`: header at most 80 px (130 px below 480 px,
where it has two rows; 116 px measured), the strip at most 70 px (53 px measured), the phone bar
at most 76 px from 360 px wide (73 px measured) and 90 px below that, no sideways scrolling at
320 px and up. Spanish labels are longer, so its header keeps the two rows up to about 500 px; it
is not pinned there, so it scrolls away with the page. The phone bar was 153 px (three wrapped
rows) before. The Dutch call to action wraps to two lines below about 350 px, which costs the
extra 10 px (83 px). On a phone the join link is sized to its label and the call to action takes
the rest, so it stays on one line from 350 px.

## 10. Accessibility and performance budgets

- Text on or next to art keeps **4.5:1** (3:1 for text of 24 px or more). The contrast
  regression (`tests/theme-contrast.spec.ts`) must stay at zero failing text nodes in light
  and dark, NL, EN and ES, and at 320 px.
- Art never carries meaning alone. The idea is also in the text next to it.
- Reduced motion removes tilt and parallax. Nothing flashes.
- Targets: scene 1536 px wide at most 160 KB, 1280 px at most 120 KB, spots at most 90 KB,
  cut-outs at most 110 KB, small variants at most 45 KB. Total new art on the promo page stays
  under 1.2 MB, most of it lazy.
- No layout shift: every image has `width`, `height` and a reserved box.
- The hero image is the only image fetched with high priority.

## 11. Validation checklist

Every generated image is checked against this list **every time**: automatically where
possible (`validate-art.py`) and by eye where not. A single failed check sends the image back
for another attempt. The result of each check goes in `validation-log.md`.

| # | Check | Type | Pass rule |
| --- | --- | --- | --- |
| V-01 | File is a PNG of the requested size | auto | signature valid; width and height equal the manifest |
| V-02 | Transparency matches the brief | auto | cut-outs: corners alpha 0, at least 20 percent transparent, and **solid inside**: of the visible pixels that are at least 5 px away from a transparent pixel, at most 3 percent may have alpha below 225 (the approved cut-outs measure 0 to 1.5 percent). Others: fully opaque. A fully see-through hole (alpha 0) inside a figure is not detected, so look at the plum half of the review image |
| V-03 | Flat style | auto | the 64 most common 5-bit colours cover at least 72 percent of opaque pixels (65 percent for cut-outs). Gradients and photos fail |
| V-04 | Palette adherence | auto | at least 75 percent of opaque pixels are within dE76 20 of the art palette (night art: the night palette) |
| V-05 | Ink outlines present | auto | **day art:** 2 to 25 percent of opaque pixels are within dE76 18 of plum ink. **Cut-outs:** up to 32 percent, still measured over opaque pixels only. **Night art:** the plum background and the near-black outline are only dE 6 apart, so count the dark pixels (L* below 22) that touch a clearly lighter fill; 2 to 25 percent |
| V-06 | No neon | auto | at most 2 percent of pixels have Lab chroma C* above 90. The most vivid palette colour (indigo) is 79, so legitimate art never trips this. HSV saturation was tried and rejected (section 13) |
| V-07 | Weight budget | auto | a trial WebP encode (quality 88 down to 60) fits the section 10 budget; `finalize-art.py build` does the real conversion |
| V-08 | Not a duplicate | auto | the 16 x 16 dHash (256 bits) differs from every other asset by at least 40 bits (about 16 percent) |
| V-09 | Text-safe zone is calm | auto | inside every `safeZones` rectangle: 90 percent of pixels are within dE76 10 of the zone median; **every band of rows that is 1 percent of the image height (at least 2 rows) has at most 4 percent loud pixels** (loud = more than dE76 10 from the zone median); and the intended text colour keeps 4.5:1 against the zone median. The band rule catches thin things such as a lamp cord or a rim, which barely move a whole-zone share. The approved backdrops measure 0 to 3.1 percent in their busiest band (the 2.0 and 3.1 percent are the faint background rings of the two OG backdrops); the first story zone measured 14.4 percent in its busiest band while its whole-zone calm was still 97.6 percent |
| V-10 | **No text, letters, numbers or logos** | eye | zoom on screens, clothes, signs, posters, bunting |
| V-11 | **Cast rules** | eye | head fills are Mate colours (no skin tones; the one "you" Mate is indigo), dot eyes (or closed arcs for a calm moment), simple mouth, one accessory each, faces visible in front views, hands and limbs are sane, no extra or missing parts |
| V-12 | **Tone and audience** | eye | warm, teasing, never mean. 18+ imagery only in the borrel group. No real brands, people or copyrighted characters |
| V-13 | **Composition** | eye | one clear focal point, calm negative space where declared, nothing important within 4 percent of the edge, props from section 6.4 |
| V-14 | **Fit with the system** | eye | the same family as the approved assets: line weight, fill style, lamp, palette |
| V-15 | Alt text written | process | the manifest has NL, EN and ES alt text, or the asset is marked decorative |

Fail an image if any "eye" check fails, even when the numbers pass.

## 12. Working with this system

- **New asset:** manifest entry, dry run, generate, validate, review, log, integrate.
- **New UI element:** use tokens only, add it to section 9 if it is reusable, and prove
  contrast in light and dark and at 320 px.
- **New language:** write the alt text, copy and share text in the same pass as the art.
- **Regenerating a style:** if the family drifts, change the style blocks in the manifest once
  and regenerate every approved asset in one go, so the set stays consistent.
- **Secrets:** nothing in this folder or in `art-staging/` contains the API key. Check before
  every commit.
- **Disclosure:** the illustrations are generated with Azure AI Foundry (MAI-Image-2.7) and
  curated by hand. They show no real people. Say so in the colophon when asked.
- **Changes** go through a pull request that includes the updated guide and the updated log.

## 13. Lessons from the first run

What the first full generation, validation and integration round taught us. Each lesson changed a rule or
a threshold above, so the next run does not repeat it.

- **Yield.** 27 assets took 34 generations (plus 2 endpoint probes): 22 assets passed on the
  first attempt, four needed one revision and one (`cast-thinking`) needed a changed brief.
  Seven attempts were rejected, each with a recorded reason in `art-decisions.json`.
- **Auth.** The Entra token route to the image endpoint returned 401 because the signed-in
  account has no data-plane role on the resource. The script therefore reads the API key at run
  time with `az cognitiveservices account keys list`. We did not change anyone's role or the
  resource capacity.
- **Rate.** One request per minute is the hard limit of this deployment, so a full set of 27
  assets takes about half an hour of waiting. Generate in the background, validate while it runs,
  and queue revisions after it finishes.
- **Prompts name no brand.** The words "Roundmates", slogans and section names are never in a
  prompt. The model renders any word it is given as lettering.
- **Neon was measured wrongly.** HSV saturation flags every deep or dark colour that has a
  zero channel (a crimson jumper `#B00040` counts as 100 percent saturated), so a calm, correct
  image failed V-06. Lab chroma separates them: the palette tops out at C* 79, all generated
  art at 65 to 74. V-06 now counts C* above 90.
- **Night art has no visible ink to measure.** The background and the outline differ by dE 6,
  so the day measure read 63 percent "ink". V-05 for night counts dark pixels that touch a
  lighter fill instead (about 7 percent on the first borrel hero).
- **Cut-outs read higher on ink** because the share is taken over the opaque pixels only
  (16 to 26 percent against 6 to 13 percent for scenes), so their ceiling is 32 percent.
- **The model adds a pale floor under a night scene** unless the brief says the floor is plum.
  The first borrel hero passed the old text-safe check at 91 percent because the strip covered
  only the last few rows of the zone; the eye caught it, so the zone now runs to the bottom
  edge and the brief names the floor colour.
- **Counts and states drift.** "Three stacked chairs" came back as four, "an unlit bulb" came
  back lit. When the idea still reads, accept it and note it in the decision; when the count is
  the point (five faces, one empty chair), reject it.
- **Hexes come back a little different** (a deeper crimson, a darker plum, pastel mint). The
  palette check allows dE 20 for this and the log shows the measured share.
- **No OCR is available**, so "no text" (V-10) is checked by eye with zoomed crops of every
  screen, sign, shirt and flag, and the decision note says what was zoomed.
- **Skin tones are a judgment call.** An automatic skin check was tried and dropped: the
  warm orange `#FF9A6B` of the palette sits next to real skin hues. V-11 stays an eye check.
- **Cut-outs lose fills that look like paper.** The model removes the background after it
  draws, and it takes cream, white and very pale fills for background. Three attempts at
  `cast-thinking` came back with a pale head that was translucent, a coral circle at alpha 223
  (dull on plum) and a head that was see-through on plum. For every cut-out Mate, name a
  saturated head colour (mint, sky blue, lilac, coral, gold), keep cream for small parts only
  (shoes), and look at **both halves** of the review image: the cream half hides these faults,
  the plum half shows them.
- **V-02 measures solid fill** for exactly that reason (see section 11). It is calibrated on
  the approved cut-outs (0 to 1.5 percent) and fails a cut-out above 3 percent. It cannot see a
  fully transparent hole inside a figure, because the emblem ring has a legitimate one.
- **Long revisions confuse the model.** Attempt 3 of `cast-thinking` asked for a mint head,
  opaque fills and three solid circles in one revision and came back with a cream head and
  glasses. The brief was then changed instead (the thought circles belong in code, the Mate is
  drawn alone) and the next attempt passed.
- **Night art leaves pale strips.** A cream floor band (borrel hero) and a white band down the
  left edge (borrel share image) each failed once. The revision "deep plum to every edge, no
  pale band" fixed both. Pure white passes V-04, so V-09 and the eye catch it.
- **Story art needs the scene higher.** Instagram covers about 14 percent at the top and bottom
  of a story. The first backdrop put the ground at the bottom, so the revision set the ground
  line near 74 percent of the height and kept the bottom quarter calm paper.
- **A safe zone is a promise to the layout.** The first square and flyer zones were larger than
  the really calm area, so they were corrected to the calm area (0.29 and 0.31 of the height)
  instead of regenerating. The validator then proves the zone, so never widen a zone to make a
  check pass.
- **A zone can pass on average and still be wrong.** The story backdrop declared its top zone
  down to 36 percent of the height, while the review note said "top 29 percent calm" and the lamp
  flange starts at 28.6 percent. V-09 passed it (97.6 percent calm over the whole zone, because
  the lamp is thin), and the headline then collided with the lamp when the share image was
  composed. We found it by looking at the composed image, not at the numbers. The zone is now 5 to
  28 percent, and V-09 also measures every band of 1 percent of the height (the old zone scored
  14.4 percent in its busiest band; the limit is 4 percent). Compose and look at every share image
  before you trust the zones.
- **Small variants never upscale.** An image narrower than 640 px (`cast-thinking`, 614 px) gets
  an `-sm` file at its own width.
- **The longest language decides the bar.** The first run of the brand-art spec failed in Dutch and
  Spanish: next to the call to action the join link shrank until its label wrapped to two lines
  and the phone bar grew to 83 px. The join link is now sized to its label, so only the call to
  action can wrap, and only below about 350 px. Pinned elements are tested in all three languages
  at 320, 360 and 390 px.
- **A promised size needs a test.** The budgets of sections 9.5 and 9.7 (art weight at load and for
  the whole page, header, strip and bar heights, no sideways scrolling) and the file weight limits
  of the registry are asserted in `tests/brand-art.spec.ts`, and so is the night-hero caption
  staying inside its safe zone. A budget that only lives in this guide drifts the first time
  somebody moves a margin.
- **Calibrate a limit on the approved set, and show it.** The first V-09 band limit was 2 percent.
  The two OG backdrops measure 2.0 and 3.1 percent in their busiest band, from faint background
  rings, so the limit is 4 percent: above everything that was approved and far below the defect
  it exists for (14.4 percent). A limit set without measuring the good images either fails them or
  lets the bad one through, so the measured values stay in the V-09 row next to the limit.
