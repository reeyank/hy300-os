# HY300 Remote

HY300 Remote turns a phone or laptop into the projector's remote. It is built into HY300 OS: the projector runs a small web server on port **8787**, and you open its address in a browser. On the same Wi‑Fi it works at home; install Tailscale on the projector and your phone and the same page works from anywhere on your own tailnet.

There is no extra app to install on the projector and no account or cloud service. The page is served from inside the APK and makes no requests to the internet.

## Where to find the link and token

Every install generates its own secret token once and keeps it in app-private storage. The full link carries it as `?t=<token>`.

- **On the projector (primary source of truth):** open **Settings → Remote** (or focus the **Remote** row on the Home plane, which opens the big QR overlay). It shows whether the remote is running and its port, a QR code for the primary link, and every link:
  - **Tailscale** — tagged "Works anywhere" and listed first when Tailscale is connected.
  - **Same Wi‑Fi** — tagged "On the same Wi‑Fi", for phones and laptops on the projector's network.
- **Over ADB:** the launcher logs its addresses at startup:

  ```bash
  adb logcat -s Hy300OS | grep "remote:"
  ```

  You will see lines like:

  ```
  remote: listening on 0.0.0.0:8787
  remote: open http://100.64.0.12:8787/?t=6f1c0e9a...
  remote: open http://192.168.1.50:8787/?t=6f1c0e9a...
  ```

Open the **whole link**, including `?t=…`. The token stays the same across restarts and in-place updates. It changes only if you clear HY300 OS's app data or reinstall the app — in that case the old link returns "This link is no longer valid" (HTTP 401), and you read the new one from Settings → Remote.

> Treat the link like a password. Anyone who can reach port 8787 and has the full link can control the projector. Do not share it or post screenshots of it.

## Same Wi‑Fi (LAN)

1. Put your phone or laptop on the same Wi‑Fi as the projector.
2. Open the **Same Wi‑Fi** link on the device, or scan the QR on the projector with your phone's camera and open it in the browser.
3. Keep it handy: bookmark it, or add it to your Home Screen.

### On iPhone or iPad

1. On the projector, open **Settings → Remote** (or press OK on the Home plane's **Remote** row).
2. Open the **iPhone Camera** and point it at the QR code on the wall. Tap the banner to open HY300 Remote in Safari. The QR opens the primary link (the Tailscale link when Tailscale is connected; otherwise the Same Wi‑Fi link).
3. In Safari, tap **Share → Add to Home Screen**, name it **HY300 Remote**, and tap **Add**. It opens full-screen with the black wall, the Signal status plane and no browser bars, and gets a Signal blue icon with a lamp **R**.
4. Away from home, connect the Tailscale app on the iPhone and scan/open the Tailscale link instead.

If you are already on your tailnet, you can also tap the **Tailscale** link directly from the list on the projector, or copy it to your device.

## Anywhere with Tailscale (optional)

Tailscale builds a private WireGuard network between your own devices. The projector's remote server is already listening on all interfaces, so the only extra step is putting the projector and your phone or laptop on the same tailnet.

### Put Tailscale on the projector

Tailscale for Android runs on the HY300 Pro like any other Android 14 app.

1. **Get the APK.** On a phone or laptop, download the Tailscale Android APK from <https://pkgs.tailscale.com/stable/#android>. You can bring it to the projector in any of three ways:
   - copy it to a USB drive, plug the drive into the projector's USB‑A port, and open it with the stock file manager;
   - install it over ADB with `adb install -r tailscale.apk` (see [Install](install.md) for the ADB connection);
   - send it with Taildrop from your phone once a device on your tailnet is signed in.
2. **Install and open it** on the projector. If Android asks to allow installs from this source, allow it for the file manager.
3. **Sign in with a link.** Choose **Sign in with link from another device** (or the QR option). It shows a URL and a code. Open that link on your phone or laptop, approve the projector, and give it a name you will recognize. The projector's Tailscale screen should say **Connected** and show a `100.x.y.z` address.
4. **Keep it alive.** On a 1 GB Android box, firmware battery managers may stop background apps:
   - If Android offers **Always-on VPN** for Tailscale (for example under Network & internet → VPN), turn it on.
   - If battery optimization is offered, set Tailscale to **Unrestricted / Don't optimize**.
   - In the Tailscale admin console (<https://login.tailscale.com/admin/machines>), check that the projector shows **Connected** and note its `100.x.y.z` address. If it says *Last seen* hours ago, open Tailscale once on the projector.
   - On the projector, open **Settings → Remote → Refresh remote links**: the Tailscale link appears at the top of the list once the tailnet address is up.
5. **Put Tailscale on your phone or laptop** and sign in to the same account (your own tailnet). Connect it whenever you are away from home. You can use the `100.x.y.z` address directly, or enable MagicDNS in your tailnet and use the machine name you gave the projector in place of the IP address.

The projector's Tailscale link is `http://<tailnet-address>:8787/?t=<token>`. Tailscale encrypts the connection end to end, so the remote's plain HTTP is fine inside the tailnet. No Tailscale app is needed on a device that is on the same Wi‑Fi as the projector — Tailscale is only for reaching it from somewhere else.

> AirPlay and ScreenCast mirroring still need the sender and the projector on the same Wi‑Fi; multicast does not cross a tailnet. Tailscale is for HY300 Remote, Taildrop and (if you use it) ADB.

## What you can do

HY300 Remote uses the same Throw design as the projector: a true black wall, lamp-white words, and one Signal plane for the projector's status and voice. It has four tabs — **Home**, **Apps**, **Push** and **Look** — plus a **Power** section on Home.

### Home

- **The Signal plane** shows the projector's name, whether it is Online, what is on the wall right now (Home, Apps, Mirror, Ambient, Settings, Wi‑Fi, Bluetooth, Sound, Storage, or **Asleep**), the light in use, and the address it is being reached on. In standby the plane switches to **Asleep** with "Lamp off. Power on to wake it." and a full-width lamp-plate **Wake** key.
- **Home** and **Back** keys on the plane work from any tab. At the Home root they still send the command and show plain feedback ("Already at Home"); Back on the wall dismisses an announcement or photo first.
- **Power** is the last section on Home while awake and moves to the top while asleep:
  - **Shut off** (Standby) opens an inline confirm card with **Cancel** and a danger **Shut off**. Only confirming sends `powerOff` and shows "Going to standby". The projector takes about 10–13 seconds to go dark, and the remote server stays up while it is asleep.
  - **Power on** shows "Already on" while awake (tapping it sends nothing and explains the projector is already awake); while asleep it sends `powerOn`, turns the lamp back on and brings HY300 OS Home to the front.
  - The **Wake** key on the Asleep plane does the same thing from the main card.
- **Favorites** shows up to 8 of the projector's favorites by their real app names with how recently each was used. Only apps actually installed on the projector are tappable: a favorite that is not installed is shown as **Not installed**, and tapping it sends no command — it explains "*App* isn't installed on the projector." instead of pretending to open it. Aliases resolve to the installed package: Netflix's favorite launches the installed Netflix app.
- **Scenes** jumps the wall to **Mirror your phone**, **Ambient mode**, **Settings**, or the **Apps** tab, with a plain confirmation on the phone ("Mirror is on the wall", "Ambient mode on"). Ambient flips immediately and rolls back if the projector cannot be reached.

### Apps

- A searchable list of every launchable app on the projector, with TV apps first.
- Tap an app to launch it on the projector. The row shows *Opening* and a short confirmation appears.
- A known-but-missing app is refused with a toast on the wall ("*App* isn't installed on the projector.") instead of a fake Play Store open.

### Push

- **Text** shows your message full-screen on the wall on the Signal plane, in big lamp type, for up to 20 seconds — or until any remote key or Back is pressed. Focus returns to where you were.
- **Photo** sends a photo to the wall. The server accepts JPEG, PNG and WebP up to 12 MB. Large photos (and iPhone HEIC photos the phone's browser can decode) are scaled to a 1920 px JPEG on the phone first so they upload quickly. The photo appears full-screen, letterboxed on black, with a slow drift; any key or Back closes it. The projector keeps the last 20 photos in private app storage and prunes older ones.
- **Link** opens a link on the projector: YouTube links open in YouTube, other links open in the projector's browser.
- The **Choose a photo** button uses the phone's own photo picker. On iPhone, if a HEIC photo appears to fail, try a JPEG or share it through a Shortcut that converts it first — see [Known limits](#known-limits).

### Look

- **Light** — switch between **Signal**, **Tungsten** and **Daylight**. The launcher changes immediately.
- **Screensaver** — turn Ambient mode on (starts the dim clock screensaver on the wall) or off (goes back Home), with a plain confirmation.
- **Connection** — the device name, model, addresses, HY300 OS version and Android version the remote is talking to.

### Plain states

- **Projector offline** — shown if the remote cannot reach the projector at all, with a Try again button.
- **Projector offline. Retrying.** — a bar while the last known state stays on screen; commands show "Couldn't reach the projector."
- **This link is no longer valid** — shown if the projector no longer accepts this token (app data cleared or app reinstalled).

## How it works

```
Phone browser ──(HTTP over Wi‑Fi or Tailscale to <ip>:8787)──▶ RemoteService :remote (RemoteServer.kt, port 8787)
                                                                      │
                             GET /              bundled remote page (inside the APK)
                             GET /api/state     device + apps + addresses + launcher state
                             POST /api/command  validated command → the launcher's WebView
                             POST /api/upload   image sniffed → private storage → showPhoto
                             GET /api/wall/<id> the stored photo
```

- **Server:** `android/app/src/main/java/app/hy300/os/RemoteServer.kt` is pure Kotlin + the JDK, with no third-party libraries. Since 0.6.1 it runs inside `RemoteService`, a lightweight foreground service in its own `:remote` process started by the launcher and on boot (`BOOT_COMPLETED` / `MY_PACKAGE_REPLACED`). It binds `0.0.0.0:8787` and serves every request with timeouts and strict limits before closing the connection. Because the WebView/launcher lives in a separate process, Android's low-memory killer can reclaim it while YouTube or Netflix is open without taking the remote offline; `/api/state` stays reachable and the last launcher state is restored from disk. Commands that need no WebView — `launchApp`, `openUrl`, `setVolume`, `setBrightness`, `powerOff`, `powerOn` and `getState` — run directly in the service. Commands that need the launcher page (`home`, `back`, `navigate`, `openAmbient`, `setTheme`, `announce`, `showPhoto`, `dismiss`) are forwarded to `MainActivity` as an explicit same-app intent (queued up to 16 commands, older than 30 seconds dropped) and run as soon as the WebView reports ready; this also brings HY300 OS back to the front from another app or after the launcher process was killed. If the launcher cannot start at all, the API returns `{ok:false, error:"launcher unavailable"}`.
- **Token:** a 128-bit `SecureRandom` value (32 hex characters) generated on first launch and stored in the app's private preferences. Every endpoint — including the page itself — requires it as `?t=` or `Authorization: Bearer`. It is compared in constant time, so a wrong token gets `401 unauthorized`. Clearing app data creates a new token.
- **Launcher side:** `src/features/remote/` registers the page's bridge, runs commands against the launcher (routes, themes, overlays, ambient, favorites, power), and publishes the launcher's current state to `/api/state`.
- **Served page:** the HTML/CSS/JS, fonts and Home Screen icon are bundled into one self-contained page inside the APK. The source lives in `src/features/remote/web/`, and `node toolkit/remote/build-web.mjs` rebuilds `android/app/src/main/assets/remote/index.html`. The projector always serves the page that shipped in your installed build.

## HTTP API

Everything is on `http://<projector-address>:8787` (LAN address or `100.x` tailnet address). Every request needs the token, either as the `?t=<token>` query parameter or as `Authorization: Bearer <token>`. `POST` requests must send `Content-Length` (browsers, `curl` and Shortcuts do).

| Request | What it does |
|---|---|
| `GET /` or `GET /index.html` | The bundled remote page (`Cache-Control: no-store`, strict Content-Security-Policy). |
| `GET /assets/<path>` | Static files from the bundled remote assets. |
| `GET /api/state` | JSON: `{ok, port, running, foreground, power, time, device, addresses, urls, apps, launcher}`. `addresses` lists each IPv4 interface with its kind (`tailscale`, `wifi`, `network`), tailnet first. `power` is `{state, awake, canShutOff, canWake, method, canWrite, writeRequestable}`. `launcher.favoriteApps` carries `{id, pkg, label, installed}` for each favorite; `launcher` also has the current route, theme, overlay, ambient settings, brightness/volume/network and recents. |
| `POST /api/command` | JSON body `{type, ...params}`. Success: `{ok:true, type}`; when queued in the background: `{ok:true, queued:true, broughtToFront:true}`; failure: `{ok:false, error}`. |
| `POST /api/upload` | Raw image bytes (not multipart), `Content-Type: image/jpeg`, `image/png` or `image/webp`, up to 12 MB. Returns `{ok, url:"/api/wall/<id>", absoluteUrl:"http://127.0.0.1:8787/api/wall/<id>.<ext>?t=…", id, ext, size, shown}` and shows the photo on the wall. |
| `GET /api/wall/<id>` | A stored photo (`Cache-Control: private, max-age=31536000, immutable` with an ETag; conditional requests get `304`). |

### Commands accepted by `POST /api/command`

| `type` | Extra fields | Effect |
|---|---|---|
| `launchApp` | `pkg` | Opens an installed app on the projector. Missing apps are refused with a plain message. |
| `openUrl` | `url` (`http://` or `https://`, up to 2048 characters) | Opens a link with Android's handler (YouTube links open in YouTube). |
| `setTheme` | `id` — `aurora` (Signal), `ember` (Tungsten), `mono` (Daylight) | Changes the projector's light. |
| `navigate` | `route` plus optional `params` (object of strings, up to 6) | Goes to a launcher screen. Routes: `home`, `apps`, `search`, `mirror`, `ambient`, `settings`, `wifi`, `bluetooth`, `sound`, `storage`. For `settings`, `params` accepts `section` (`network`, `display`, `projector`, `system`) and `details=1` / `advanced=1` to open the About details or Advanced sheet directly. |
| `openAmbient` | — | Opens the ambient screen. |
| `home` | — | Closes overlays and goes Home. |
| `back` | — | Closes an overlay or steps back one screen. |
| `announce` | `text` (1–1000 characters) | Shows text full-wall on the Signal plane for up to 20 seconds. |
| `showPhoto` | `url` or `id` (a stored wall photo such as `/api/wall/<id>`) | Shows an uploaded photo. `/api/upload` does this for you. Remote image URLs are refused. |
| `setBrightness` | `v` (number, 0 to 1) | Sets projector brightness. |
| `setVolume` | `v` (number, 0 to 1) | Sets media volume (the same value as the Sound screen). |
| `getState` | — | Asks the launcher to publish fresh state. |
| `dismiss` | — | Closes any announcement or photo overlay. |
| `powerOff` | — | Puts the projector into standby (the same as **Shut off** after confirming). Needs `WRITE_SETTINGS`. |
| `powerOn` | — | Wakes the projector from standby, turns the lamp on, and brings HY300 OS Home to the front. |

The web page itself has no D-pad, volume or brightness buttons — those live on the projector remote. The API exposes `setVolume`, `setBrightness` and `dismiss` so you can drive them from iPhone Shortcuts, `curl` or your own scripts.

### Limits and error codes

- Headers up to 16 KB (431), request targets up to 4096 characters (414), command bodies up to 64 KB (413), uploads up to 12 MB (413).
- `400` for bad JSON, an unknown command, an unknown route or a missing/invalid field; `401` for a missing or wrong token; `405` for unsupported methods; `413` for too-large bodies; `415` when an upload is not a JPEG, PNG or WebP image.
- Announcements are capped at 1000 characters. Stored wall photos are pruned to the newest 20.

### Example requests

Replace `192.168.1.50` and `<token>` with your projector's address and token:

```bash
# Current state (device, addresses, apps, power, launcher)
curl -s -H "Authorization: Bearer <token>" \
  http://192.168.1.50:8787/api/state

# Show a message on the wall for up to 20 seconds
curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"type":"announce","text":"Dinner is ready"}' \
  http://192.168.1.50:8787/api/command

# Open a screen, change the light, or go Home
curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"type":"navigate","route":"settings","params":{"section":"system"}}' \
  http://192.168.1.50:8787/api/command
curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"type":"setTheme","id":"ember"}' \
  http://192.168.1.50:8787/api/command

# Push a photo to the wall
curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: image/jpeg" \
  --data-binary @photo.jpg \
  http://192.168.1.50:8787/api/upload

# Power controls (standby and wake)
curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"type":"powerOff"}' http://192.168.1.50:8787/api/command
curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"type":"powerOn"}' http://192.168.1.50:8787/api/command
```

The same endpoints work from iPhone **Shortcuts** using **Get Contents of URL** with an `Authorization: Bearer <token>` header and a JSON request body: send shared text as `announce`, shared links as `openUrl`, or a converted JPEG as the raw body of `/api/upload`. A Siri scene is as simple as `setTheme` + `launchApp` (for movie night) or `powerOff` / `powerOn`.

## Security notes

- **Keep the link private.** The token in the URL is the only credential. Treat the full link like a password; do not post it, share it publicly or commit it.
- **Treat it as a LAN device.** The server speaks plain HTTP. That is fine on your home Wi‑Fi and fine inside Tailscale's WireGuard tunnel, and **not** fine on the open internet. Do not port-forward 8787 from your router, and do not put it on an untrusted network where strangers can reach the projector. Tailscale is the intended way to reach it from outside.
- **Never expose ADB.** Do not forward port 5555 or wireless-debugging ports. Turn **ADB debug** and **Wireless debugging** off when you are not using ADB, and leave **USB debug** off so the USB‑A host port keeps working.
- **Same Wi‑Fi means same trust.** Anyone on the same Wi‑Fi network who has the full link (with the token) can control the projector. On a shared or public Wi‑Fi, turn the remote off or use Tailscale only.
- **The token is per install.** Clearing HY300 OS's app data or reinstalling regenerates it; old links stop working. Update any saved shortcuts then.
- **Uploads are constrained.** Photos are validated by magic bytes (JPEG, PNG, WebP), saved in app-private storage, pruned to the newest 20, and served only from the projector's own `/api/wall/<id>`; the launcher refuses remote image URLs.
- **No accounts, no cloud, no telemetry.** The page sends a strict Content-Security-Policy (`default-src 'none'`, inline styles/scripts only, same-origin connections) and loads nothing from the internet. Commands are validated and normalized on the projector before the launcher sees them.

## Checking the remote: `audit-buttons.mjs`

`toolkit/remote/audit-buttons.mjs` drives the real remote page in iPhone emulation (390×844, touch events, iOS Safari user agent) and taps every control — Home/Back keys, all four tabs, favorites, scenes, Apps search, Push text/photo/link, Light cards, the ambient switch, offline/invalid-link recovery, and the Power block — checking the requests it sends, the projector's response and the visible phone feedback.

```bash
# Preview mode (default): starts a local mock projector and audits the bundled page.
node toolkit/remote/audit-buttons.mjs --out renders/remote-audit

# Live against your projector. Use the token from Settings → Remote.
node toolkit/remote/audit-buttons.mjs \
  --url 'http://192.168.1.50:8787/?t=<token>' \
  --apps 3 \
  --out renders/remote-audit-live
```

- `--url` — a real projector's link. Without it, the script uses `toolkit/remote/preview.mjs`'s mock server.
- `--apps 3` — limits how many app rows get launched on a 1 GB device (`--apps all` launches every row).
- `--allow-power` — opt in to the live power round trip (Shut off → asleep → Wake → awake). Without it, a live run only opens and cancels the Shut off confirm so it never puts your projector to sleep unexpectedly.
- `--out <dir>` — where the JSON result is written (`remote-button-audit-preview.json` or `remote-button-audit-live.json`).
- **Reset the wall to Home first** (press Home on the projector remote or send the `home` command); several checks expect the Home route at the root.
- **Photos:** the photo-push check needs a JPEG. Pass `--photo /path/to/photo.jpg`, or set `REMOTE_SAMPLE_PHOTO`, or place a JPEG at the script's default sample location. Playwright's Chromium is required (installed with the dev dependencies).

Other developer checks in the same folder:

```bash
node toolkit/remote/preview.mjs                    # serve the page with a mock projector (prints its URL)
node toolkit/remote/build-web.mjs                  # rebuild android/app/src/main/assets/remote/index.html
node toolkit/remote/make-icon.mjs                  # re-render the 180 px Home Screen icon
bash toolkit/remote/test/run-host-test.sh          # host-JVM tests for RemoteServer.kt (needs a debug build)
```

## Known limits

- **Real iPhone Safari photo picker:** the **Choose a photo** slot is a real button with an in-layout hidden file input, touch taps and JPEG uploads are verified in Chromium iPhone emulation and in the live desktop audit against the real projector. Confirming the native iPhone picker end to end with a HEIC or JPEG photo on a physical iPhone in Safari (including Add to Home Screen mode) is the one path that is only verified in emulation. HEIC photos work when the phone's browser can decode them (Safari and recent Chrome can); the projector itself accepts JPEG, PNG and WebP.
- **No D-pad or volume buttons on the web page.** Use the physical remote for D-pad navigation; `setVolume`, `setBrightness` and `dismiss` exist on the API for Shortcuts and scripts.
- **No TLS on the projector.** Rely on your home Wi‑Fi and Tailscale for privacy. Local TLS would need a certificate your phone trusts, which is out of scope.
- **The launcher has to come to the front.** Commands sent while another app is in front bring HY300 OS forward first, which may take a moment while the WebView wakes and rebuilds if Android reclaimed it. The HTTP reply marks that with `queued: true` and `broughtToFront: true`.
- **The announcement timer pauses in the background.** If HY300 OS is backgrounded while an announcement is showing, its 20-second timer pauses with the WebView; the announcement closes when you return (or is replaced/dismissed). Any key or Back closes it immediately.
- **The plane shows the last reported state.** If the projector is off or the app is stopped, the remote keeps showing the last known state, marked Offline when polling fails, until the launcher reports again.
- **The address on the projector's own screens can show Tailscale first.** With Tailscale connected, the IPv4 shown in HY300 OS's Wi‑Fi/Network/System screens is the first address reported for the active network — the `100.x` tailnet address rather than the `192.168.x` LAN address. `/api/state` lists both with their kinds; this is cosmetic.
- **Missing favorites on the launcher's own Home screen** still try the Play Store; the remote side is fixed and shows **Not installed** without sending a command.
- **Power over Tailscale.** The remote server stays up in standby, so wake works the same over Tailscale as over LAN. The wake test and live remote audit ran over the home LAN; if you rely on waking from outside, try it once on your own tailnet.
- **Settings → Remote is the source of truth.** It shows status, port, QR and every current link; the same information is logged under the `Hy300OS` tag in logcat. If the remote says it is off, start HY300 OS again — the server starts and stops with the launcher.

## See also

- [Using HY300 OS](guide.md#remote) — the Settings → Remote section and the Home Remote row.
- [Updates and self-hosting](updates.md) — keeping the projector and remote on the same version.
- [Troubleshooting](troubleshooting.md#remote) — when the remote page will not load or control the projector.
