# TV casting research: Chromecast and AirPlay

Status: research only. No casting code, Google registration or purchase exists yet.
Researched 26 December 2026 against Google Cast, Chrome, MDN, WebKit/Apple and
caniuse documentation; links are at the end.

## Question

Can Roundmates show its read-only TV screen on a TV through Chromecast and/or
Apple AirPlay, so a quizmaster does not need a TV browser or an HDMI laptop?

## Short answer

| Target | Verdict |
| --- | --- |
| **Chromecast / Google Cast** | **Feasible.** A *Custom Web Receiver* (a hosted HTML5 page) can render our own TV view on a Chromecast or Google TV. It needs a one-time US$5 Google developer registration, a registered test device, and a Chromium-based sender (Chrome/Edge on desktop or Android). Recommended as the first built-in casting integration. |
| **Apple AirPlay** | **Not as an integration.** Browsers can only AirPlay `<audio>`/`<video>` elements. A web page cannot be sent to an Apple TV as its own screen. The supported path is **Screen Mirroring** by the operating system, which we can only document. A true AirPlay/tvOS experience would need a native iOS/tvOS app, which is out of scope. |
| **Presentation API (no registration)** | **Unproven.** Chrome ships it, and its display picker can include Chromecasts, but we found no primary source proving that an arbitrary HTTPS page is rendered on a Chromecast through it. Worth a 30-minute experiment with a real Chromecast before paying for registration. |

## How the TV works today

- The TV is a normal web page, not a video stream: `/?tv=1` (pairing),
  `/?tv=check` (compatibility check), `/?screen=<room>#<token>` (private display link).
- A TV is paired by exchanging a single-use, five-minute eight-character code for a
  read-only display token (`createPairingCode` / `pairScreen` in `client/src/api.ts`).
  The TV only ever receives the read-only display token, never a host token.
- The page keeps live state through SignalR `GameChanged` notifications and then
  fetches its own authorized snapshot.
- Supported devices today: any TV with a browser (Samsung Internet, LG Web Browser,
  Fire TV Silk, some Google TV models), a laptop on HDMI, or tab mirroring.
  A Chromecast and an Apple TV have **no** general browser, so neither can open `/?tv=1`
  by itself.

## Option analysis

### A. Chrome "Cast tab" and OS mirroring (works today, no code)

- Chrome/Edge desktop: menu → *Cast…* → choose the device → *Sources* → *Cast tab*,
  then open the TV page in that tab. Works with any Chromecast/Google TV.
- iPhone/iPad/Mac: Control Center → *Screen Mirroring* → Apple TV or an AirPlay 2 TV.
  This mirrors the whole screen (or a Mac window), so keep the device awake and on the TV page.
- Cost: nothing. Downside: needs a spare computer/tab, mirrors at the sender's
  resolution, and stops when the sender sleeps or leaves the network.
- Action: turn this into explicit per-device instructions (README now, in-app help
  later). Do not claim a built-in integration.

### B. Presentation API (`PresentationRequest`)

- W3C API with a 1-UA mode (the controlling browser renders and sends the output) and
  a 2-UA mode (the receiver loads the page itself). MDN labels it limited availability:
  Chromium desktop and Android only; no Safari or Firefox support.
- A Chrome blog (2018) says the display picker "may also include remote endpoints such
  as Chromecast devices". An older Chrome blog said work was underway to present
  arbitrary pages to Cast devices without registration.
- **Unverified:** whether `new PresentationRequest(['https://…/?tv=1']).start()` actually
  renders on a Chromecast. If it works, it is a no-registration path, but it would
  still be Chromium-only and, in 1-UA mode, effectively tab mirroring with nicer UI.
- Action: run a throwaway test page against a real Chromecast. Stop here if it only
  mirrors or fails.

### C. Google Cast Custom Web Receiver (recommended)

How it works:

1. Register a Custom Receiver in the Google Cast SDK Developer Console
   (`cast.google.com/publish`); one-time, non-refundable US$5 fee. Registration yields an
   application ID. The receiver URL must be HTTPS when published (HTTP is allowed while
   developing; localhost is not).
2. Host a receiver page on our existing App Service, for example `/cast-receiver`. It
   loads Google's Web Receiver framework from gstatic (it must not be self-hosted),
   calls `CastReceiverContext.getInstance().start()`, and listens on a custom
   namespace (`urn:x-cast:` prefix) using `addCustomMessageListener`.
3. On the host page, a **Cast button** (the official `<google-cast-launcher>`) starts the
   session with `cast.framework.CastContext` and the application ID. The Web Sender SDK
   loads from `gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1` and needs
   HTTPS.
4. After the user picks a device, the sender calls `createPairingCode` and sends **only
   the single-use pairing code and room code** to the receiver over the custom channel.
   The receiver calls the existing `pairScreen`, gets a read-only display token, and
   renders the existing TV view.
5. A Custom Receiver is the only Cast receiver type that handles custom messages and
   non-media UI; the Default Media Receiver needs no registration but only plays
   audio/video, so it cannot show our quiz.

Fit with the existing architecture:

- The server stays the authority for timers and scoring; the receiver is read-only.
- The pairing code is already single-use and expires after five minutes, so intercepting
  or replaying the message is bounded.
- The display token must stay in memory on the receiver. Cast policy forbids
  persistent storage on the Web Receiver (3.4.10), so the existing `localStorage`
  habit must not be used there. If the receiver reloads, it asks the sender (still
  connected) for a fresh pairing code.

Policy constraints from the Cast SDK Additional Terms and Design Checklist:

- Cast only after a user action; never auto-cast (3.4.8).
- No personally identifiable information in the receiver's console logs (3.4.7). Player
  names and avatars must not be logged.
- Protect against screen burn-in (3.4.4): add a dimming/moving idle state to the receiver.
- Must work on all Cast receivers (3.4.5), including older Chromecasts, so the
  receiver bundle must stay lean and be tested on a low-end device. In practice the
  quiz view needs a Chromium of about version 99 or newer; an older Chromecast shows
  a plain "too old" notice and tells the sender, see [chromecast.md](chromecast.md).
- Registered test devices may only be used for development (3.5); publishing makes the
  receiver available to all devices. Google may de-register an application (2.4).
- The Cast button must be top level and appear on every page that can cast (5.1).
- The Android TV receiver and Cast Connect are optional and not worth the effort for a
  quiz that is already a web page.

Sender limitations:

- Chrome/Edge on Windows, macOS, Linux, ChromeOS and Android support the web sender.
- iOS Chrome and Safari cannot start a Cast session from the web sender. iPhone users
  need mirroring (option A) or a computer as host.

### D. Apple AirPlay

- Apple's AirPlay guide limits AirPlay for web content to HTML5 media elements.
  Safari exposes a media-element picker (`webkitShowPlaybackTargetPicker`), and the
  W3C Remote Playback API (`prompt()`) is available in Safari 13.1+, but both apply
  only to `<audio>`/`<video>`.
- There is no Presentation API in Safari, so a page cannot be presented as a second
  screen on an Apple TV. tvOS has no web browser either.
- Rendering the quiz into a `<canvas>` and streaming it through a `<video>` element would
  technically AirPlay, but it is a heavy hack (bandwidth, latency, accessibility, battery)
  and is not recommended.
- Conclusion: document Screen Mirroring; consider a native app only if the product
  has a proven audience that cannot be served otherwise.

### E. Other routes

- **TV browsers (Samsung, LG, Fire TV, some Google TV):** already supported through
  `/?tv=1`, QR pairing or the one-time code. Best option when the TV has a browser.
- **HDMI laptop:** the most reliable option for rehearsed events.
- **Native Android TV app / Cast Connect:** best experience on Google TV but a separate
  product to build and maintain. Not recommended now.

## Recommendation

1. **Now (no cost):** publish per-device TV instructions (Chrome Cast tab, AirPlay
   Screen Mirroring, TV browser, HDMI). Keep saying plainly that there is no built-in
   Chromecast/AirPlay integration.
2. **Experiment (needs a real Chromecast, no cost):** test the Presentation API against
   an HTTPS page. Record the result.
3. **Decision gate (needs the owner):** if at least two quizmasters actually need
   one-click casting and own a Chromecast/Google TV, approve the US$5 registration and
   build the Cast Custom Receiver (option C) behind a build-time feature flag.
4. **Do not build** an AirPlay integration. Revisit only with a native-app business case.

## Spike plan for option C

| Step | Output | Acceptance |
| --- | --- | --- |
| Register | Application ID, a registered test Chromecast. Owner approves the fee and the team email. | ID is stored as non-secret configuration; no credentials committed. |
| Receiver | `/cast-receiver` page loads the Cast framework, handles `urn:x-cast:app.roundmates.display`, pairs in memory only, renders the existing read-only TV view. | Receiver never logs names; idle burn-in protection; works with the existing display token only. |
| Sender | `<google-cast-launcher>` on the host room, loaded only when the feature flag and application ID are present and a Chromium browser is detected. | Never auto-casts; hidden on unsupported browsers; local copy explains iOS limits. |
| Security | Server tests: only a valid single-use code yields a read-only token; a host token is never sent to the receiver. | Existing `pair-screen` privacy tests extended. |
| Verification | Playwright tests with a fake Cast framework for sender/receiver messages; manual rehearsal on a real Chromecast over venue Wi-Fi. | Reconnect after receiver reload and after host refresh works; 90-minute soak without burn-in or crash. |
| Release | Check CSP and security headers for the two gstatic script sources, deploy through the protected workflow, verify a version-specific probe. | Publish the receiver in the console only after the rehearsal passes. |

Estimated effort: about two to four focused days plus real-device rehearsal time, and a
Google registration. Review time for publishing is not documented in the pages we
could retrieve; test devices work before publishing.

## Risks and open questions

- Publishing review requirements and timing were not verifiable from the Google pages
  retrieved. Ask Cast Support or run the console flow before promising dates.
- Receiver performance on older Chromecasts with a SignalR page and uploaded avatars. Devices with an engine older
  than about Chromium 99 get the "too old" notice (see [chromecast.md](chromecast.md)); the model-to-engine
  mapping is not published by Google and still has to be learned from real devices.
- Whether the venue network allows mDNS/device discovery (client isolation breaks
  Cast; the HDMI or TV-browser routes are the fallback).
- The sender and receiver depend on third-party scripts from gstatic. Cast is optional and
  must be lazy-loaded so the game works without it.
- Cast SDK terms allow Google to change or de-register an app without notice (2.3, 2.4).
  Do not make casting the only supported way to present.

## Sources

- Google Cast overview and receiver types: https://developers.google.com/cast/docs/overview
- Custom Web Receiver core features and custom messages: https://developers.google.com/cast/docs/web_receiver/core_features
- Google Cast SDK Additional Developer Terms: https://developers.google.com/cast/docs/terms
- Google Cast design checklist: https://developers.google.com/cast/docs/design_checklist
- Chrome: Cast Web SDK on Android and Presentation API plans: https://developer.chrome.com/blog/presentation-api
- Chrome: Presentation API for attached displays (Chrome 66): https://developer.chrome.com/blog/present-web-pages-to-secondary-attached-displays
- MDN Presentation API: https://developer.mozilla.org/en-US/docs/Web/API/Presentation_API
- Can I use RemotePlayback `prompt`: https://caniuse.com/mdn-api_remoteplayback_prompt
- Apple AirPlay guide (archived, media elements only): https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/AirPlayGuide/
