# Chromecast (Google Cast) for Roundmates

> **Status: implemented, but NOT tested on a real Chromecast.** The receiver and the sender are covered by
> Playwright tests that use a fake Cast framework (`tests/cast.spec.ts`). Nobody has yet cast to a physical
> Chromecast or Google TV with this code. Treat it as unverified until the owner has run the checklist below.

The feature is **off** until the server has a valid Cast application ID. Without one, `GET /api/cast/config`
returns `enabled: false`, the cast button renders nothing and the Cast SDK is never downloaded.

## What the owner has to do

These steps need the owner's Google account and cannot be done from the repository.

1. Register as a Cast developer at <https://cast.google.com/publish> (one-time US$5 fee).
2. In the Cast SDK Developer Console choose **Add new application → Custom Receiver** and use this receiver URL:
   `https://friendsquiz-basvb1992.azurewebsites.net/cast-receiver/`
   (add the custom domain as a second application, or edit the URL, once it exists). Keep the trailing slash.
3. Add the serial numbers of the Chromecast / Google TV test devices under **Cast Receiver Devices**, then reboot
   each device. An unpublished application only works on registered devices.
4. Copy the 8-character **Application ID** and set it on the web app (no redeploy of code is needed):

   ```powershell
   az webapp config appsettings set --name <web app> --resource-group <group> `
     --settings Cast__ApplicationId=<APPLICATION_ID>
   ```

   The ID must match `^[A-Za-z0-9]{8}$`; anything else keeps the feature off and logs a warning (without the value).
   The same setting works locally as the environment variable `Cast__ApplicationId` or in `appsettings`.
   No application ID is hard-coded, and the Google default media receiver is only used if its ID is configured
   explicitly (it cannot render this app, so do not do that).
5. `infra/main.bicep` owns the App Service app settings. A manual Bicep redeploy would overwrite a setting made
   with `az`, so add `Cast__ApplicationId` to the Bicep parameters when you keep the feature.
6. Run the device checklist below on a registered device, then **Publish** the application in the console
   (roadmap item B6) so unregistered devices can receive it. Re-publish after every receiver change that matters.

### Device checklist (not yet done)

- Cast from Chrome or Edge on a laptop and from Chrome on Android; confirm the waiting screen, pairing, a full
  quiz, and `Stop casten`.
- Soak test: keep a room cast for 90 minutes on the oldest Chromecast you have (roadmap B5), watch for memory
  growth, black screens and burn-in.
- Confirm the Cast SDK scripts load on the venue network and the TV can reach `friendsquiz-basvb1992.azurewebsites.net`.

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
- **Receiver → sender (informational):** `{ "type": "status", "state": "waiting" | "paired" | "error" }`.
  The sender uses `error` to stop casting and show a message, and `waiting` after `paired` (the receiver was
  reset) to re-pair once with a fresh code. Status messages never carry names, tokens or codes.
- The pairing code is the existing TV pairing code (single use, valid for 5 minutes, one active code per room).
  The receiver exchanges it with the same endpoint the manual TV setup uses.
  A pair message for the room that is already live is ignored without using another code, so a repeated message
  cannot evict an older paired screen.

### Files

| Area | Files |
| --- | --- |
| Server config | `server/CastConfig.cs` (mapped in `server/Program.cs`) |
| Receiver | `client/cast-receiver/index.html`, `client/src/cast-receiver.tsx`, `client/src/cast-receiver.css`, `client/src/cast/receiver.ts`, `client/src/cast/LiveScreen.tsx`; built as `/cast-receiver/` by `vite.config.ts` |
| Sender | `client/src/cast/CastButton.tsx`, `client/src/cast/sender.ts`, `client/src/cast/protocol.ts`, `client/src/cast/cast.css`, `client/src/cast/cast-sdk.d.ts` |
| Tests | `tests/cast.spec.ts` (run with `FRIENDSQUIZ_E2E_PORT_OFFSET` set if another run is active) |

`/cast-receiver/` is served from `client/dist` as its own `index.html`, in the same way as `/ontdek/`.

### Wiring the button

`CastButton({ code, token, label? })` takes the room code and the **host token** and is not yet mounted in the host
room menu. Mount it in `App.tsx` where the host controls live:

```tsx
<CastButton code={room.code} token={hostToken} />
```

It renders nothing when the feature is off or the browser cannot cast.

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
pair message for a room whose code they know, and Google's SDK runs inside the receiver page. If a Content
Security Policy is added later, allow scripts from `https://www.gstatic.com` for both the host page and the
receiver, and `connect-src 'self'`.

## Limitations

- Casting needs **Chrome or Edge** (Chromium) on a secure (`https:` or `localhost`) page. Firefox, Safari and iOS
  browsers have no Cast sender. AirPlay is a separate technology and is not part of this feature; see
  [the casting research](tv-casting-research.md).
- The sender uses a page-scoped session: after the host reloads the page, press the button again.
- Casting needs the sender device and the Chromecast on the same network (Cast discovery), and the Chromecast
  needs internet access to reach Google and the Roundmates server.
- Plain tab or screen mirroring (browser menu → Cast…) still works as before and does not need any of this.
- Not verified on real hardware: older Chromecast models may be slower or run out of memory on long quizzes.
