# Chromecast (Google Cast) for Roundmates

> **Status: registered and configured, but NOT tested on a real Chromecast and NOT yet published.** The receiver
> and the sender are covered by Playwright tests that use a fake Cast framework (`tests/cast.spec.ts`). Nobody
> has yet cast to a physical Chromecast or Google TV with this code. Treat it as unverified until the owner has
> run the checklist below.

The feature is **off** until the server has a valid Cast application ID. Without one, `GET /api/cast/config`
returns `enabled: false`, the cast button renders nothing and the Cast SDK is never downloaded. With one, the
**Cast naar tv** button shows in the host menu for Chrome and Edge. An unpublished application is only available
on devices that are registered in the console.

## What is done and what the owner still has to do

Done:

- The Custom Receiver is registered in the Cast SDK Developer Console and its 8-character **Application ID** is
  set on the production web app as `Cast__ApplicationId` (`GET /api/cast/config` answers `enabled: true`).
- The route fix for `/cast-receiver/` is in the code (`server/StaticEntries.cs`, see
  [Serving the receiver](#serving-the-receiver)) but **is only live after the next deploy**. The release that is
  running now answers `/cast-receiver/` with the quiz app's own page, which a Chromecast cannot use; there,
  `/cast-receiver/index.html` serves the receiver correctly.
- A Chromecast that is too old for the quiz view says so on screen and tells the sender
  (see [Which Chromecasts work](#which-chromecasts-work)).
- The Bicep template carries the Application ID (see [Setting the application ID](#setting-the-application-id)).

These steps need the owner's Google account and cannot be done from the repository:

1. In the Cast SDK Developer Console (<https://cast.google.com/publish>) open the application and check its
   **Receiver URL**: `https://friendsquiz-basvb1992.azurewebsites.net/cast-receiver/` (keep the trailing slash; a
   published receiver must use HTTPS). Until the next deploy is live, use
   `https://friendsquiz-basvb1992.azurewebsites.net/cast-receiver/index.html` instead; both work afterwards.
   Leave **Supports casting to audio-only devices** unchecked, because the receiver needs a screen. The receiver can
   stay on this address now that `roundmates.net` exists: a sender on either address can cast to it, because the
   receiver only talks to the address it is served from. Edit the URL only if you want the TV to use the new
   address, and keep the old address online (the app does not redirect it).
2. Register each Chromecast / Google TV test device: **Devices → Add New Device**, enter its serial number (for
   Google TV use the software "Cast" serial number; casting the console page to the device shows it on the TV).
   Wait about 15 minutes until the status reads "Ready for Testing", then unplug and reconnect the device.
   An unpublished application only works on registered devices.
3. Run the device checklist below on a registered device.
4. **Publish** the application (roadmap item B6) so unregistered devices can receive it. The console asks for the
   details first: title (50 characters or fewer), description (80 or fewer), a 512 × 512 icon
   (`client/public/icon-512.png`), a category and the countries. Publishing makes the receiver available to all Cast
   devices worldwide; it is listed on Google's Chromecast apps site only if you opt in under **Listing Details**.
   Republish after every receiver change that matters.

### Setting the application ID

No application ID is hard-coded in the repository. The server reads `Cast:ApplicationId` (environment variable
`Cast__ApplicationId`) once at startup and accepts only `^[A-Za-z0-9]{8}$`; anything else keeps the feature off and
logs a warning (without the value). The Google default media receiver is only used if its ID is configured
explicitly (it cannot render this app, so do not do that).

- **Right now, without a code deploy:**

  ```powershell
  az webapp config appsettings set --name <web app> --resource-group <group> `
    --settings Cast__ApplicationId=<APPLICATION_ID>
  ```

- **In the infrastructure:** `infra/main.bicep` owns the App Service app settings and replaces the whole collection
  on every deployment, so a setting made only with `az` is dropped by the next `az deployment group create` (as is
  any other setting added by hand). Set `$env:FRIENDSQUIZ_CAST_APPLICATION_ID = '<APPLICATION_ID>'` before that
  command: `infra/main.bicepparam` passes it to the `castApplicationId` parameter, which adds `Cast__ApplicationId`.
  With the variable empty or unset no setting is written and Cast stays off.
- **Locally:** the environment variable `Cast__ApplicationId`, or `appsettings`.

### Device checklist (not yet done)

- Cast from Chrome or Edge on a laptop and from Chrome on Android; confirm the waiting screen, pairing, a full
  quiz, and `Stop casten`. Do it once from the **Cast naar tv** menu button and once from the start-up guide
  (**Chromecast-koppeling** → **Verbind met Chromecast**), and confirm the guide shows **Verbonden met {device}**.
- Soak test: keep a room cast for 90 minutes on the oldest Chromecast you have (roadmap B5), watch for memory
  growth, black screens and burn-in.
- Confirm the Cast SDK scripts load on the venue network and the TV can reach the address the receiver is registered
  on (today `friendsquiz-basvb1992.azurewebsites.net`).
- Note for every device you own whether it shows the quiz view or the "too old" notice, and update
  [Which Chromecasts work](#which-chromecasts-work).

## How it works

```
host browser (Chrome/Edge)                   server                        Chromecast
  press "Cast naar tv"  ───────────────────────────────────────────────────▶ starts the receiver app
  requestSession (Google Cast sender SDK)                                      /cast-receiver/
  POST /api/rooms/{room}/screen-code  ─────▶ single-use pairing code
  ◀──────────────── { pairingCode }
  sendMessage {type:'pair', room, code} ─────────────────────────────────────▶ receiver
                                                                                POST /api/rooms/{room}/pair-screen
                                                    ◀───────────────────────── { pairingCode }
                                                    ─────────────────────────▶ { token }  (kept in memory)
                                                                                renders the read-only TV view
  ◀──────────────── optional {type:'status', state:'paired'}
```

### Contract

- **Config:** `GET /api/cast/config` → `{ "enabled": boolean, "applicationId": string | null, "namespace": "urn:x-cast:app.roundmates.pairing" }`.
  No authentication (it contains no secrets), `Cache-Control: no-store`.
- **Namespace:** `urn:x-cast:app.roundmates.pairing`, JSON messages.
- **Sender → receiver:** exactly one accepted message type, `{ "type": "pair", "room": "ABC123", "code": "ABCD2345" }`
  (room code 6 characters, pairing code 8 characters, both `A–Z0–9`). Everything else is ignored, including extra keys.
- **Receiver → sender (informational):** `{ "type": "status", "state": "waiting" | "paired" | "error" | "unsupported" }`.
  The sender uses `error` and `unsupported` to stop casting and show a message (`unsupported` means the Chromecast
  is too old for the quiz view, see [Which Chromecasts work](#which-chromecasts-work)), and `waiting` after `paired`
  (the receiver was reset) to re-pair once with a fresh code. Status messages never carry names, tokens or codes.
- The pairing code is the existing TV pairing code (single use, valid for 5 minutes, one active code per room).
  The receiver exchanges it with the same endpoint the manual TV setup uses.
  A pair message for the room that is already live is ignored without using another code, so a repeated message
  cannot evict an older paired screen.

### Serving the receiver

`/cast-receiver/` is built by Vite as its own entry (`client/dist/cast-receiver/index.html`), like `/ontdek/` and
`/borrel/`. The server's catch-all route (`MapFallbackToFile("index.html")`) is matched before static files, so a
Vite entry directory has to be mapped explicitly or its URL returns the quiz app's own page. That is exactly what
happened to `/cast-receiver/` on production before the fix: the console URL would have loaded the quiz instead of
the receiver. `/cast-receiver/index.html` was never affected. The Playwright tests did not catch it because they run in
Development mode, where the catch-all route is not registered.

- `server/StaticEntries.cs` discovers every directory in `wwwroot` that contains an `index.html`
  (`[a-z0-9-]+`) and maps `"{name}/{**path:nonfile}"` to it before the app's catch-all. A new Vite entry therefore
  needs no server change.
- `tests/engine/StaticEntriesChecks.cs` runs a real Kestrel server over a temporary web root and fails if an entry
  directory falls through to the app's page (it runs in CI through `dotnet run --project tests/engine`).
- The deploy workflow's smoke test (`.github/workflows/deploy.yml`) checks `/cast-receiver/` for the receiver page
  and `/api/cast/config` for the namespace and a boolean `enabled`, so a regression fails the release instead of
  showing up on a TV.

### Which Chromecasts work

The quiz view is a modern web app (ES2022 script, CSS cascade layers), so the receiver needs a Chromium of about
version 99 or newer. Google does not publish the Chromium version per Chromecast model, so which devices qualify is
**not known** from Google. Unverified reports suggest that some older models (the first generations, and the
Chromecast Ultra and Nest Hub according to some reports) are too old. Do not promise support for them.

Instead of showing a blank screen, the receiver page starts with a small ES5 guard in
`client/cast-receiver/index.html`. When it detects an engine without cascade layers (`CSSLayerBlockRule`) it:

- shows a plain notice on the TV in Dutch, English or Spanish (from the browser language, default Dutch):
  "this Chromecast is too old for Roundmates";
- never loads the quiz bundle (`window.__castUnsupported` makes `cast-receiver.tsx` skip it);
- still starts the Cast framework so the sender gets `{ "type": "status", "state": "unsupported" }` for any message
  and when it connects. The sender then ends the session and tells the host to open the TV link in a Chrome tab and
  cast that tab from the Chrome menu, which works on every Chromecast.

The guard cannot make the quiz view work on such a device; it only explains. The notice itself is plain ES5 and CSS, so it
shows on any engine. Only the `unsupported` reply needs the Cast framework script: if that cannot load, the device
cannot start the receiver at all and the host gets one of the generic Cast errors. A modern engine never runs this path.
Record what you see on each of your devices in the device checklist.

### Files

| Area | Files |
| --- | --- |
| Server config | `server/CastConfig.cs` (mapped in `server/Program.cs`) |
| Server routing | `server/StaticEntries.cs` (used by `server/Program.cs` in production) |
| Infrastructure | `infra/main.bicep` (`castApplicationId`), `infra/main.bicepparam` (`FRIENDSQUIZ_CAST_APPLICATION_ID`) |
| Receiver | `client/cast-receiver/index.html` (including the old-engine guard), `client/src/cast-receiver.tsx`, `client/src/cast-receiver.css`, `client/src/cast/receiver.ts`, `client/src/cast/LiveScreen.tsx`; built as `/cast-receiver/` by `vite.config.ts` |
| Sender | `client/src/cast/CastButton.tsx` (`CastButton` for the host menu, plus `useCastAvailability` and `CastControl`, which the start-up guide uses), `client/src/cast/sender.ts`, `client/src/cast/protocol.ts`, `client/src/cast/cast.css`, `client/src/cast/cast-sdk.d.ts` |
| Tests | `tests/cast.spec.ts` and its fake framework in `tests/cast-fixtures.ts` (run with `FRIENDSQUIZ_E2E_PORT_OFFSET` set if another run is active), `tests/start-guide.spec.ts` (the guide's Chromecast step), `tests/engine/StaticEntriesChecks.cs` |

### The button

`CastButton({ code, token, label? })` takes the room code and the **host token**. It is mounted in the host room
menu in `client/src/App.tsx`, after "Tv-code maken":

```tsx
<CastButton code={code} token={token} />
```

It renders nothing when the feature is off or the browser cannot cast. Because the application ID is already set on
production and the button ships in the deployed release, **Chrome and Edge hosts can already see "Cast naar tv" there**.
While the application is unpublished only registered test devices can receive it; other hosts get "Geen Chromecast
gevonden". Remove `Cast__ApplicationId` to hide the button again.

The host **start-up guide** (the "Voordat jullie beginnen" panel above the lobby) offers the same connection as one of
its TV choices, **Chromecast-koppeling**. It uses `useCastAvailability()` to check `GET /api/cast/config` and the browser's
support, and `CastControl` to show **Verbind met Chromecast**, **Verbonden met {device}** and **Stop casten**. Unlike the
menu button it asks the server for the pairing code itself, so the pairing notice never appears on top of the guide.
When the feature is off or the browser cannot cast, the guide says so and points the host to the Chrome-tab option
instead of showing a dead button. Nothing in the guide casts automatically; the Cast SDK is still only downloaded after
the host presses the connect button.

The sender is written defensively around Cast framework behaviour that the documentation describes: a closed device
picker is not an error (whether `requestSession` rejects or resolves with an error code), a session that arrives late
is waited for (up to 8 seconds), and the receiver's `error` / `unsupported` replies end the session with an
explanation. These paths are tested against the fake framework only; the real framework has not been observed on a device.

## Privacy and safety properties

- The Cast SDK scripts (`gstatic.com`) are loaded only after someone presses the cast button (sender) or on the
  receiver page itself. The quiz never loads Google scripts on its normal pages and never casts automatically.
- Only a single-use pairing code travels over the Cast channel. The host token is never sent to the Chromecast.
- The receiver keeps the screen token in memory. It replaces `window.sessionStorage` with an in-memory store
  (the quiz view stores its screen token there), never uses `localStorage`, and the quiz view drops the token from the
  address bar as soon as it has read it. The memory store is cleared when the last sender leaves, on `pagehide`, and when pairing
  is reset. Reloading the receiver therefore returns to the waiting screen.
- The receiver and sender make no `console` calls and log no names, tokens or codes. The Cast framework's own
  logger is set to errors only. The server's cast endpoint logs a warning when the ID is invalid, never the value.
- Burn-in protection: dark base colour, slowly drifting waiting screen, and a very slow position shift on the
  live view. The cursor is hidden.
- If the last sender disconnects, the receiver waits 30 seconds and then returns to the waiting screen. After
  10 further minutes without a sender it stops the receiver app so the TV returns to its home screen.
- The `?test=1` hook (`window.__roundmatesCastPair`) exists only in a development build or on `localhost` /
  `127.0.0.1`, never on the public host.

Residual risks: anyone on the same network who can start a Cast session on that Chromecast can send their own
pair message for a room whose code they know, and Google's SDK runs inside the receiver page. The server sends a
Content-Security-Policy for both pages (`docs/security-headers.md`): the host page may load the Cast sender from
`https://www.gstatic.com`, and the receiver page, the one route with its own policy, may load Google's receiver
framework from `https://www.gstatic.com/cast/sdk/libs/` and open the device's `ws://localhost:8008` message bus.
Everything else on the receiver stays on `'self'`. If a new receiver framework version needs another source, a
Chromecast shows a blank page: switch the policy to report-only first (see that document).

## Limitations

- Casting needs **Chrome or Edge** (Chromium) on a secure (`https:` or `localhost`) page. Firefox, Safari and iOS
  browsers have no Cast sender. AirPlay is a separate technology and is not part of this feature; see
  [the casting research](tv-casting-research.md).
- The sender uses a page-scoped session: after the host reloads the page, press the button again.
- Casting needs the sender device and the Chromecast on the same network (Cast discovery), and the Chromecast
  needs internet access to reach Google and the Roundmates server.
- Plain tab or screen mirroring (browser menu → Cast…) still works as before and does not need any of this.
- Older Chromecasts: see [Which Chromecasts work](#which-chromecasts-work). Even on a device that shows the quiz
  view, older models may be slower or run out of memory on long quizzes; this has not been measured on real hardware.
