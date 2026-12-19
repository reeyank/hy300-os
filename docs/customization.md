# Customization

HY300 OS is built to be made yours: themes, defaults, favorites and widgets are plain code and plain settings, and a fork with your own name, key and update host is a straightforward (if wide) edit. This page covers what to change and where.

## Themes and design tokens

Everything visual comes from four files:

| File | What lives there |
|---|---|
| `src/design/tokens.css` | The Throw palette (`--wall`, `--lamp*`, `--ash*`, `--signal*`), semantic colors, type scale, spacing, radii, motion durations, layers. Reads the `--theme-*` variables and provides fallbacks for the default Signal theme |
| `src/design/themes.ts` | `ThemeId`, `Theme`, the `light()` helper, `THEMES`, `THEME_ORDER`, `themeVars()`, `themeArt()`, `rgba()` |
| `src/design/ThemeController.tsx` | Writes the active theme's `--theme-*` properties and `data-theme` onto `<html>` whenever `settings.theme` changes |
| `src/design/global.css` | Font faces, base resets, focus ring/plate rules, `.display`, `.tabular` |

A theme changes only two things: **the lamp temperature** (`lamp`, `lamp2`, `lamp3`) and **the Signal plane** (`signal`, `signal2`, `signalInk`). The wall stays true black, and focus is always the lamp. The three shipped themes are `aurora` ("Signal", the default), `ember` ("Tungsten") and `mono` ("Daylight"); `tide` is a hidden id kept as a copy of Signal so settings persisted before the v2 redesign still resolve.

### Add a theme

1. **`src/design/themes.ts`** — add the id to the `ThemeId` union, add an entry to `THEMES` using the `light()` helper, and add the id to `THEME_ORDER` (the order shown in Settings → Personalize, onboarding, quick settings and Search):

   ```ts
   export type ThemeId = 'aurora' | 'ember' | 'tide' | 'mono' | 'moss';

   export const THEMES: Record<ThemeId, Theme> = {
     // …existing themes…
     moss: light('moss', {
       name: 'Moss',
       tagline: 'Soft green for the garden wall',
       signal: '#1E4A34',
       signal2: '#BFE0CB',
       signalInk: '#EAF3EC',
       lamp: '#EDF2E9',
       lamp2: '#A6B3A3',
       lamp3: '#778475',
     }),
   };

   export const THEME_ORDER: ThemeId[] = ['aurora', 'ember', 'mono', 'moss'];
   ```

   Pick values that keep the Throw rules: `lamp3` must stay at least ~4.5:1 against `#000` (it is the dimmest text allowed), `signal` is a fill behind `signalInk`/`signal2` text and is never used as text on black, and there are no gradients.

2. **HY300 Remote parity.** The phone page keeps its own copy of the theme list so it can show the live theme and switch it over `/api/command`:
   - `THEMES` in `src/features/remote/web/remote.js` (id, name, tagline, signal, lamp, lamp2, ink),
   - `THEME_IDS` in `src/features/remote/commands.ts`,
   - `THEME_IDS` in `android/app/src/main/java/app/hy300/os/RemoteServer.kt`.

   Then rebuild the bundled phone page: `node toolkit/remote/build-web.mjs`.

3. **Check it.** `npm run verify -- --seam settings --theme moss` (or `node scripts/screenshot.mjs --dist dist --theme moss --route home,settings,apps`) renders it at 720p and 1080p, and `node scripts/wave5-dpad.mjs --dist dist` checks the system screens. Add the new id to any harness assertions that enumerate themes only if the harness needs it; the screens read `THEME_ORDER` automatically.

Theme ids are persisted in `settings.theme`, so **ids are append-only** — never rename or remove an existing id. `THEMES[themeId] ?? THEMES.aurora` is the fallback everywhere.

To change the shared look instead of adding a theme, edit `src/design/tokens.css` (palette, spacing, type scale, radii, durations) and `src/design/global.css`. Keep the legacy aliases (`--accent*`, `--aurora-*`, `--bg-tint` locked with `!important`) and the token names that components already use. The design rules are in [Development → Design rules](development.md#design-rules-throw-v2).

## Defaults, favorites, widgets and weather

Defaults live in `src/os/store.ts`. They apply to a fresh install (and after clearing app data); an existing install keeps what is in `localStorage['hy300-os:v1']`, because persisted state is merged over the defaults.

| What | Where | Default |
|---|---|---|
| Profile name / device name / avatar initial | `profile` in `src/os/store.ts` | `Friend`, `HY300 Projector`, `F` — editable by the user in Settings → Personalize (renaming yourself also updates the automatic device name and the greeting) |
| Theme | `settings.theme` | `aurora` |
| Reduce motion | `settings.reduceMotion` | `system` (`system` \| `on` \| `off`) |
| Performance tier | `settings.perf` | `auto` (`auto` picks `low` on the projector; `low` \| `high` \| `auto`) |
| 24-hour clock | `settings.clock24h` | `false` |
| Fit to wall (overscan shrink) | `settings.overscan` | `0` (0–0.08; Settings → Display) |
| Screensaver delay | `settings.screensaverMinutes` | `10` minutes (`0` = never; Settings → Ambient) |
| Ambient style | `settings.ambientStyle` | `clock` (`clock` \| `aurora` \| `gallery`) |
| UI sounds | `settings.sounds` | `false` |
| Temperature unit | `settings.tempUnit` | `f` (`c` \| `f`; Settings → Display) |
| Weather place | `settings.weatherPlace` | `New York` (Settings → Home) |
| Favorites | `DEFAULT_FAVORITES` in `src/os/store.ts` | YouTube TV, Netflix, Prime Video, Disney+, Spotify TV, Plex (package ids) |
| Widgets | `DEFAULT_WIDGETS` in `src/os/store.ts` | `clock`, `mirror-status`, `up-next` |

**Favorites** are an ordered list of ids in the store: an app package id (or a catalog id, which resolves to the installed package) or `feature:<SystemFeatureId>` for a built-in feature. Users reorder and remove them in **Settings → Home → Favorites**; you can change `DEFAULT_FAVORITES` for your fork. Package ids for popular TV apps are in `src/os/apps/catalog.ts` (TV package first, then phone/alternate packages).

**Widgets** come from `src/features/widgets/registry.tsx`:

- `WIDGETS` maps widget ids to `{ id, name, description, size, component, hiddenOnHome?, needsNetwork? }`. Current ids: `clock` ("Today", hidden on Home because Home already shows the time), `mirror-status` ("Mirroring"), `up-next` ("Up next"), `system` ("Storage"), `weather` ("Weather"), `focus-timer` ("Focus timer").
- `WIDGET_ORDER` sets the order in Settings → Home → Widgets; `WIDGET_DIMENSIONS` gives `sm`/`md`/`lg` sizes on the 720p canvas; `WidgetStack` renders the enabled widgets on Home's Signal plane; `useEnabledWidgets` drops unknown ids.
- To add a widget: create a component in `src/features/widgets/` using the `WidgetProps`/`WidgetDef` types (`types.ts`) and the words-only `TextWidget` pattern (a label and a value; the lamp plate is the focus), register it in `WIDGETS` and `WIDGET_ORDER`, and add its id to `DEFAULT_WIDGETS` if it should be on by default. Give it a `focusId` of `widget-<id>` so focus restore stays stable.

**Weather** uses [Open-Meteo](https://open-meteo.com/) (keyless geocoding + forecast) only in the native app; the browser preview shows a deterministic sample so screenshots stay offline (`src/features/widgets/weather.ts`). The place is a free-text setting shown as **Settings → Home → Weather place**, converted to coordinates by geocoding and cached in `localStorage['hy300.weather.v1']`; readings refresh every 20 minutes or when the place or day changes. The preview sample table (`KNOWN_SAMPLES`) is only for preview; changing `weatherPlace`'s default changes what a fresh install asks for. If you fork for another provider, keep the native-only gate (`isNative`) so the browser preview and offline harnesses never touch the network.

## HY300 Remote branding and QR

The phone page and the QR codes that open it are self-contained:

- **Page sources** are in `src/features/remote/web/`: `index.html` (title `HY300 Remote`, `apple-mobile-web-app-title`), `remote.css` (its own copy of the Throw tokens and font faces), `remote.js` (theme list, copy, tabs Home/Apps/Push/Look), and `apple-touch-icon.png`.
- **Bundle:** `node toolkit/remote/build-web.mjs` inlines the CSS, JS, both local fonts from `src/design/fonts/` and the touch icon into the single committed file `android/app/src/main/assets/remote/index.html`, which the APK bundles and `RemoteServer` serves at `/` with a strict CSP. Edit the sources, never the bundle, then rebuild.
- **Home-screen icon:** `node toolkit/remote/make-icon.mjs` re-renders `apple-touch-icon.png` (a flat Signal square with a lamp "H" in Throw Display). Change the letter, color or font there and re-run `build-web.mjs`.
- **QR codes** are generated offline in the launcher by `uqr` — black modules on a lamp square — in `src/features/remote/ConnectOverlay.tsx` (the big wall QR) and `src/features/settings/sections/RemoteSection.tsx` (the card in Settings → Remote). The encoded value is the tokenized URL from `getRemoteInfo()` (tailnet links first). Change the surrounding copy or layout there; the QR itself always encodes the real link.
- **Server:** `RemoteServer.kt` listens on `DEFAULT_PORT = 8787`; `MainActivity.startRemote()` starts it with the WebView. The token is generated once per install (16 random bytes hex) and stored in `SharedPreferences("hy300_remote")`. Changing the port means editing `DEFAULT_PORT` and the docs that mention 8787; the server builds loopback URLs from its bound port, so the photo wall follows automatically.
- **Name:** "HY300 Remote" appears in the page `<title>`/meta, the remote JS strings, the connect overlay, Settings → Remote, and the docs. See the rename checklist below.

## Rename the app or brand it for a fork

The app is HY300 OS, named for the HY300 Pro it is built for; forks are welcome to rename or rebrand it. Be honest about the size: it is a **broad but simple search-and-replace exercise**, not a one-file setting. The name touches the web UI, the Android resources, the package name, the toolkit, the build and release scripts, and the docs. Do it in one pass, then build, install and test.

Where the name and ids live:

| Area | Files |
|---|---|
| Web UI copy | Search `HY300 OS`, `HY300 Remote`, `Hy300Native` and `hy300` under `src/` (greeting, About, onboarding, remote overlays, Weather/remote strings, `src/os/bridge/mock.ts` preview data, `src/os/store.ts` profile defaults) and `index.html` (`<title>`). The remote page sources are in `src/features/remote/web/` |
| Android resources | `android/app/src/main/res/values/strings.xml` (`app_name`, `power_admin_description`), `themes.xml` and `values-v31/themes.xml` (style name `Theme.Hy300OS`, references in the manifest), `res/drawable/ic_launcher.xml`, `banner.xml`, `splash_mark.xml` |
| Android package and build | `android/app/build.gradle.kts`: `namespace`, `applicationId` (`app.hy300.os`), version fields, signing comments; `android/settings.gradle.kts` (`rootProject.name = "Hy300OS"`); the Kotlin package `package app.hy300.os` in **every** `.kt` file and the directory `android/app/src/main/java/app/hy300/os/`; `proguard-rules.pro` (`class app.hy300.os.NativeBridge` must match the new package); manifest uses relative class names (`.MainActivity`, `.PowerAdminReceiver`, `.UpdateResultReceiver`, `.BootHomeReceiver`, `.WakeActivity`) so they follow automatically |
| Toolkit | `toolkit/adb/lib.sh` (`HY300_PKG`, `HY300_HOME`, `HY300_HOME_FULL`, `HY300_TOOLKIT_OUT`, labels), `toolkit/install.sh`, `adb/provision.sh`, `adb/checks.sh`, `adb/restore.sh`, `adb/debloat.sh`, `adb/inventory.sh`, `adb/lists/keep.txt` (mentions the app package), `toolkit/docs/adb-setup.md`, `toolkit/remote/*` |
| Build and release scripts | `scripts/android-build.sh` (signing directory/file names, `CN=HY300 OS, O=HY300 OS`, alias `hy300-os`, output `hy300-os-<variant>.apk`, `.out/web-android`), `scripts/publish-update.sh` (VM and public base defaults, cert pin, service name, manifest/APK naming), `scripts/hy300-os-releases-server.py` (docstring, default dir), `scripts/hy300-os-releases-index.html`, `scripts/wave5-dpad.mjs` / other harnesses that assert on visible copy |
| Metadata and docs | `package.json` (`name`), `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/**`, `toolkit/README.md`, `.github/**` |

A useful first step is `rg -l 'HY300 OS|HY300 Remote' --glob '!node_modules' --glob '!android/.kotlin'` to list the visible copy, and `rg -l 'hy300' --glob '!node_modules' --glob '!android/.kotlin'` for identifiers.

Identifiers that cross the JS ↔ Kotlin boundary and must be changed **on both sides** if you change them at all — or better, left alone:

- `window.Hy300Native` — injected by `WebView.addJavascriptInterface(..., "Hy300Native")` in `MainActivity.kt`, read in `src/os/bridge/index.ts`.
- `window.__hy300NativeEvent` — `events.ts` defines it, `MainActivity.emit()` calls it.
- `window.__hy300Remote` and the `hy300:remote-command` CustomEvent — `commands.ts` and `MainActivity.deliverRemoteCommand()`.
- `hy300:mock-action` — mock bridge and `Toaster.tsx`.
- Storage keys: `localStorage['hy300-os:v1']`, `hy300-os:mock:*`, `hy300-os:remote:mock`, `hy300-os:shell:hdmi-port`, `hy300.weather.v1`; Android `SharedPreferences` names `hy300_remote` and `power`. Renaming these resets users' settings, remote token and weather cache.
- The application id `app.hy300.os`. Changing it makes the fork a **separate app**: it cannot update an installed HY300 OS in place, the toolkit constants must change, and the stock HOME role must be reassigned.

Two cautions:

- **Licensing of the fonts.** Both bundled fonts are SIL OFL 1.1 (`src/design/fonts/LICENSE.txt`). Throw Display is a modified, renamed version of Anybody (width axis pinned at 110, weights 300–700, latin subset); keep the license file with the font files, and if you modify or rename the font files yourself respect the OFL terms, including any Reserved Font Name.
- **The remote page bundle** must be rebuilt after editing its sources (`node toolkit/remote/build-web.mjs`), and the Android build regenerates the web assets from `src/` each time.

## Use your own release key and update host

The official hosted APK is signed with the HY300 OS release key and updates from `https://hy300-os-releases.exe.xyz/latest.json`. For a fork — or simply to own your signing key — you need three things: your key, your APK, and an HTTPS host for the manifest.

1. **Create your key** (once, never in the repo):
   `bash scripts/android-build.sh init-signing` creates a key in `$HY300_SIGN_DIR` (default `~/.config/hy300-os/signing/`), or generate your own with `keytool` and a `keystore.properties` file. See [Build → Signing](build.md#signing) for the exact property names and lookup order. Back it up: losing it blocks all future in-place updates.

2. **Point the app at your manifest.** The URL is compiled into `UpdateManager.kt`:

   ```kotlin
   const val MANIFEST_URL = "https://your-host.example/latest.json"
   ```

   It must be HTTPS; the app rejects plain HTTP update URLs.

3. **Host the files.** Any HTTPS static host works. `scripts/hy300-os-releases-server.py` is a tiny static server for the release directory (allow-listed extensions, no listings, no writes) meant to sit behind a reverse proxy such as Caddy or nginx; see [Build → Option 2](build.md#option-2-host-the-directory-yourself). The directory holds `latest.json`, `hy300-os-<version>.apk`, and optionally `index.html`.

4. **Publish.** Either copy the manifest and APK yourself (manifest last), or use `scripts/publish-update.sh` with your own environment:

   ```bash
   export HY300_CERT_SHA256="$(apksigner verify --print-certs .out/apk/hy300-os-release.apk | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')"
   HY300_PUBLIC_BASE="https://your-host.example" \
   HY300_VM="user@your-host.example" HY300_SSH_MODE=direct \
   HY300_REMOTE_DIR="/srv/hy300-os" HY300_REMOTE_USER="$(id -un)" \
   bash scripts/publish-update.sh --notes "First release from this fork."
   ```

   The script refuses to publish if the APK's signer does not match `HY300_CERT_SHA256`, writes the manifest with `versionCode`, `versionName`, `apk`, `url`, `sha256`, `size`, `publishedAt`, `notes`, uploads atomically and verifies the public URLs. Use `--dry-run` to build and inspect the manifest without uploading, or `--skip-build` to reuse `.out/apk/hy300-os-release.apk`. `HY300_DRIVE` is only for copying the APK to a local folder and is optional.

5. **Bump `versionCode` for every release** (`android/app/build.gradle.kts`, defaults `11` / `0.6.1`, overridable with `-PversionCode=` / `-PversionName=`). The app only offers an update whose `versionCode` is greater than the installed one.

6. **Key changes and existing installs.** Android refuses to install an APK signed with a different key over an existing app. If your projector already has the hosted HY300 OS, uninstall it once (or `bash toolkit/adb/restore.sh --remove-hy300`), install your build, and from then on keep using the same key. Your settings start fresh after a reinstall.

## Adapt to another projector or Android TV box

HY300 OS is tuned for the HY300 Pro and verified on its Android 14 / Allwinner H726 firmware. It is an ordinary Android app targeting SDK 34 with minSdk 26, so it can run on other projectors and TV boxes, but several parts are firmware-aware. **Not guaranteed** — proceed one piece at a time, on a device you own, and keep the stock launcher installed.

Start read-only: connect ADB, run `bash toolkit/adb/inventory.sh`, and read `toolkit/out/inventory-*/summary.txt` for the real HOME activities, vendor packages, HDMI inputs, WebView version and memory.

Vendor-specific hooks to check:

| Area | Where | What is vendor-specific and what to do |
|---|---|---|
| **Power: standby lamp off** | `PowerBridge.kt` | Shut off sets `SCREEN_OFF_TIMEOUT` to 500 ms so the platform enters Dreaming; on the HY300 Pro firmware a vendor hook (`persist.screenoff.enable=1`) calls `PrjScreen.set_led_power(3, 0)` and the lamp/fan go dark. The watchdog reads the vendor property `persist.screensave.running`. On a stock Android TV box these properties and `android.os.PrjScreen` do not exist: the reflection calls fail soft (logged, returned as `false`), the screen may dim or sleep instead of the lamp going off, and many boxes power the lamp via HDMI-CEC or a remote power key instead. `WRITE_SETTINGS` is still required, and `provision.sh`'s app-op grant or the system settings screen must work. If your device has its own lamp/sleep API, replace the vendor calls in `PowerBridge.lampPower()` / `screensaverRunning()` and test the wake path (`WakeActivity` uses only public APIs: `setShowWhenLocked(true)` + `setTurnScreenOn(true)`). |
| **Boot / HOME role** | `AndroidManifest.xml`, `MainActivity.kt`, `BootHomeReceiver.kt`, `toolkit/adb/provision.sh`, `restore.sh` | The app is a HOME activity with `directBootAware` and a one-shot boot/replace receiver. Provisioning sets both the preferred HOME activity and the `android.app.role.HOME` holder; Direct Boot resolves via the role holder. Some boxes ignore `set-home-activity` and need the HOME button prompt ("Always") or `cmd role add-role-holder`. `restore.sh --stock-home` puts the original launcher back; the stock launcher is never removed or disabled. |
| **Built-in feature deep links** | `src/os/device/features.ts`, `NativeBridge.openSettings()`, the `<queries>` block in `AndroidManifest.xml` | ScreenCast, HDMI input, keystone/focus, Files, Play Store and the stock launcher are reached by package/intent candidates derived from HY300-family teardowns, with label-regex and settings-panel fallbacks. On another device, put the real package names from your inventory into the right `targets` list (and add the packages to `<queries>`; the app never requests `QUERY_ALL_PACKAGES`). HDMI switching uses `TvInputManager` plus the Allwinner viewer intent (`com.softwinner.awlivetv/.MainActivity` with `input_source HDMI<n>`); a device without a TV input service will list no inputs, and Input falls back to the source picker or the display panel. Wi-Fi, Bluetooth, Sound and Display are in-OS screens and do not depend on vendor packages. |
| **In-OS system screens (bridge v5)** | `V5Bridge.kt`, `src/features/system/` | Wi-Fi, Bluetooth, audio, storage, permissions and system info use standard Android APIs: `WifiManager`/`ConnectivityManager` with nearby-Wi-Fi/fine-location permissions, `BluetoothAdapter` with `BLUETOOTH_SCAN`/`BLUETOOTH_CONNECT`, `AudioManager` (volume, mute, test tone, `AudioDeviceInfo` outputs — fixed-volume TV images report `volumeFixed`, read-only output switching), `StorageManager`/`StatFs`/`StorageStatsManager` (per-app sizes need the `PACKAGE_USAGE_STATS` app-op), `Settings.System.canWrite`. Screens degrade with plain "unavailable" states when something is missing; the permissions to grant are the ones `provision.sh` lists. Some firmware hides settings panels (`ACTION_*` intents fall back to the TV Settings main activity or `Settings.ACTION_SETTINGS`). |
| **The toolkit's debloat lists** | `toolkit/adb/lists/*.txt`, `toolkit/adb/debloat.sh` | `keep.txt` protects the HY300 Pro feature packages, and the debloat lists target that firmware family's malware/bloat. **Do not apply those lists to a different device** without checking every entry against your own inventory; `debloat.sh` is dry-run by default, refuses `keep.txt`, never uninstalls, and writes a `restore.sh` before changing anything. |
| **Updater and signing** | `UpdateManager.kt`, `PowerAdminReceiver`, `REQUEST_INSTALL_PACKAGES` | Self-update needs PackageInstaller and the `REQUEST_INSTALL_PACKAGES` permission to show its prompt; keep your own signing key and manifest host as above. Some TV boxes restrict app installs from unknown sources — grant the app "Install unknown apps" in system settings if prompted. |

If you adapt the app for another device, keep the stock launcher and built-ins, test every feature on the real hardware, and update the docs and `toolkit/README.md` with what you verified. For the HY300 Pro itself, the toolkit's `checks.sh` measures cold start, memory, WebView, grants and Direct Boot home in one run.
