# Build from source

This page covers everything from a first browser preview to a signed APK, the test harnesses, and self-hosting OTA updates. For putting a finished build on the projector, see [Install](install.md).

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| [Node.js](https://nodejs.org/) + npm | Node **20.19+** or **22.12+** (Vite 8's requirement; CI runs Node 24, which is the tested version) | Web app, harnesses |
| JDK | **17** or **21** (AGP 8.7 needs 17+; Kotlin target is 17) | Android build |
| Android SDK | Platform **android-34**, Build-Tools **34.0.0**, Platform-Tools (`adb`) | Android build, installing |
| Gradle | none separately — the wrapper (`android/gradlew`, Gradle 8.9) is committed | Android build |
| Python 3 + `openssl` | any recent | Only for `init-signing` and the local release server |
| A Chromium browser | any recent | Playwright screenshot and D-pad harnesses |

You only need Node for the web preview. JDK and the Android SDK are needed for the APK.

Environment the build scripts look for:

- `JAVA_HOME` — if unset, `scripts/android-build.sh` tries `/opt/homebrew/opt/openjdk@17`, `/opt/homebrew/opt/openjdk@21`, `/usr/local/opt/openjdk@17`, `/usr/lib/jvm/java-17-openjdk-amd64`, `/usr/lib/jvm/java-17-openjdk-arm64`.
- `ANDROID_HOME` — if unset, the script tries `~/Library/Android/sdk` then `~/Android/Sdk` and picks the first containing `platforms/android-34`. The script writes `android/local.properties` (`sdk.dir=…`, gitignored).
- `HY300_WEB_OUT` — optional directory for the web build that gets bundled into the APK (default `.out/web-android`).

## Quick start

```bash
npm install
npm run typecheck
npm run build                 # → dist/
npm run dev -- --port 5171    # http://127.0.0.1:5171/#/home with the mock bridge
```

`package.json` scripts:

| Script | Command | What it does |
|---|---|---|
| `npm run dev` | `vite --host 127.0.0.1` | Dev server with hot reload; pass `-- --port 5171` to pick a port |
| `npm run build` | `vite build` | Production web build into `dist/` |
| `npm run typecheck` | `tsc --noEmit -p tsconfig.json` | Full TypeScript check |
| `npm run verify` | `node scripts/verify.mjs` | Seam-scoped typecheck + private build + screenshots (see [Harnesses](#test-and-verification-harnesses)) |
| `npm run shot` | `node scripts/screenshot.mjs` | Screenshot `dist/` at 720p and 1080p, offline |
| `npm run android:build` | `bash scripts/android-build.sh` | Web build + Gradle APK (`-- debug`, `release`, `all`, `init-signing`) |

## Browser preview

The preview runs the exact app that ships in the APK, with `src/os/bridge/mock.ts` standing in for the Android shell. Native-only behavior is simulated: apps, Wi-Fi, Bluetooth, audio, storage, remote info, OTA and power all have realistic mock data and states, and side effects appear as toasts. The Weather widget shows a deterministic sample and makes no network request.

Open `http://127.0.0.1:5171/#/home`.

**Keyboard (remote mapping):**

| Key | Action |
|---|---|
| Arrow keys | D-pad — moves focus |
| Enter | OK / select |
| Escape, Backspace | BACK |
| `q` or the Menu key (`ContextMenu`) | Toggle quick settings |
| `/` | Search |

**Routes:** `#/home`, `#/apps`, `#/search`, `#/mirror`, `#/ambient`, `#/settings`, `#/onboarding`, `#/calibrate`, `#/wifi`, `#/bluetooth`, `#/sound`, `#/storage`.

**Preview query flags:**

- `?perf=low|high` — force the performance tier.
- `?motion=reduced` — force reduced motion.
- `?power=asleep` or `?power=no-write` (`no-admin` is also accepted) — preview the power states.
- `?update=up_to_date|available|error|install_error` — preview Software update states.

Screens also accept route params such as `#/wifi?sim=noperm`, `#/bluetooth?sim=off`, `#/mirror?guide=iphone`, `#/ambient?style=gallery`, `#/settings?section=display`. The full list is in [Architecture → Mock bridge and preview states](architecture.md#mock-bridge-and-preview-states).

## Android build

```bash
bash scripts/android-build.sh              # debug APK
bash scripts/android-build.sh release      # release APK (R8-minified, shrunk resources, signed)
bash scripts/android-build.sh all          # both
npm run android:build -- release           # same as above through npm
```

`scripts/android-build.sh` does the following:

1. Finds a JDK and an Android SDK (see prerequisites) and writes `android/local.properties`.
2. Builds the web app with Vite into `.out/web-android` (override with `HY300_WEB_OUT`, or pass `--outDir` yourself).
3. Runs Gradle `assembleDebug` / `assembleRelease` with `-PwebDist=<web build>`; the `syncWeb` Gradle task copies that directory into the APK's `assets/www/`.
4. Copies the APK to **`.out/apk/hy300-os-debug.apk`** or **`.out/apk/hy300-os-release.apk`** (also at `android/app/build/outputs/apk/<variant>/`).
5. Prints `aapt2` badging (package, SDK levels, label, launchers) and `apksigner` certificate DN and SHA-256 when Build-Tools 34.0.0 is present.

`versionCode` and `versionName` default to `10` and `0.6.0` (`android/app/build.gradle.kts`); override with Gradle properties, e.g. `./gradlew assembleRelease -PversionCode=11 -PversionName=0.6.1 -PwebDist=...`.

If you run Gradle directly (`cd android && ./gradlew assembleDebug`), the web assets come from `../dist` by default, so run `npm run build` first.

Debug vs release:

- **Debug** — not minified, WebView remote debugging enabled (`WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)`), signed with the automatically generated debug key. Fine for trying things on your own projector.
- **Release** — R8 minification + resource shrinking (`proguard-rules.pro` keeps the `@JavascriptInterface` bridge), zipaligned and signed with your release key if one is configured; otherwise Gradle warns and falls back to the debug key (which cannot update a release install signed with another key in place).

### Signing

Release signing lives **outside the repository**. The app id is `app.hy300.os`.

**Option A — generate a release key with the script (recommended):**

```bash
bash scripts/android-build.sh init-signing
```

This creates `hy300-os-release.p12` and `keystore.properties` in `$HY300_SIGN_DIR` (default `~/.config/hy300-os/signing/`), mode 600, with a random 64-hex-character password: a PKCS12 RSA 4096-bit key, alias `hy300-os`, valid 36,500 days, `CN=HY300 OS, O=HY300 OS`. It refuses to overwrite an existing key. **Back that folder up** — without it you cannot update an installed build in place.

**Option B — use your own key made with `keytool`:**

```bash
mkdir -p ~/.config/hy300-os/signing
keytool -genkeypair -v -storetype PKCS12 \
  -keystore ~/.config/hy300-os/signing/hy300-os-release.p12 \
  -alias my-release -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Your Name, O=Your Org"
cat > ~/.config/hy300-os/signing/keystore.properties <<'EOF'
storeFile=hy300-os-release.p12
storePassword=your-store-password
keyAlias=my-release
keyPassword=your-key-password
EOF
chmod 600 ~/.config/hy300-os/signing/keystore.properties
```

`keystore.properties` keys: `storeFile` (absolute, or relative to the properties file), `storePassword`, `keyAlias`, `keyPassword` (defaults to `storePassword`). Gradle looks for the properties file in this order, first hit wins:

1. `-Phy300Signing=<file>`
2. `$HY300_SIGNING`
3. `$HY300_SIGN_DIR/keystore.properties`
4. `android/keystore.properties` (gitignored)
5. `~/.config/hy300-os/signing/keystore.properties`

v1 signing is disabled, v2 and v3 are enabled. To inspect the certificate fingerprint of a built APK:

```bash
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --print-certs .out/apk/hy300-os-release.apk
```

The official hosted builds are signed with the HY300 OS release key (`CN=HY300 OS, O=HY300 OS`, SHA-256 `5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73`). Your own key works for your own builds, but Android refuses to install an APK signed by a different key over an existing install: uninstall the old HY300 OS first (its settings reset), then install yours. See [Customization → Using your own release key and update host](customization.md#use-your-own-release-key-and-update-host).

Never commit `*.p12`, `*.jks`, `*.keystore` or `keystore.properties` — all are in `.gitignore`.

## Install on the projector

Once you have an APK:

```bash
# USB data cable (USB debugging on)
adb install -r .out/apk/hy300-os-debug.apk

# or over Wi-Fi (wireless debugging), see docs/install.md for pairing
adb connect <projector-ip>:<port>
adb install -r .out/apk/hy300-os-debug.apk
```

To make it the home screen and grant the system-screen permissions, use the toolkit rather than raw `adb`:

```bash
bash toolkit/install.sh <projector-ip>                # Wi-Fi (or HOST:PORT from Wireless debugging)
bash toolkit/install.sh                               # USB cable
bash toolkit/adb/provision.sh --grants-only           # re-apply grants after a fresh install
bash toolkit/adb/provision.sh --dry-run               # print the plan without touching the device
```

`provision.sh` installs the APK (release by default if present, else debug; `--apk PATH` to pick), grants `NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT` and the app-ops `GET_USAGE_STATS` and `WRITE_SETTINGS` (`--no-system-access` to skip, `--grants-only` to run just this step), activates the optional `PowerAdminReceiver` device admin (`--no-power` to skip), sets HY300 OS as HOME activity and HOME role holder (`--no-home` to skip), and launches it. Full device setup, including enabling ADB, is in [Install](install.md) and [toolkit/docs/adb-setup.md](../toolkit/docs/adb-setup.md).

## Test and verification harnesses

Heavy steps (building, screenshots, Gradle) are meant to run where Node and the Android SDK are installed; none of them touch the projector except `toolkit/adb/checks.sh`.

| Command | Needs | What it verifies |
|---|---|---|
| `npm run typecheck` | Node | Whole-app TypeScript check (`tsconfig.json`, strict) |
| `npm run verify -- --seam <id> --out <dir>` | Node + Chromium | Typecheck fails only on files the seam owns in `seams.json`; private Vite build outside `dist/`; 720p + 1080p screenshots of the seam's routes (`--no-shots`, `--route`, `--theme`, `--keys`, `--motion`, `--perf`, `--state`, `--wait`, `--size`) |
| `npm run shot -- --route home,apps --theme ember` | Node + Chromium | Screenshots of `dist/` served from `https://appassets.androidplatform.net/assets/www/`; **fails on page errors or any request outside the app** (the offline rule). Supports `--dist`, `--out`, `--name`, `--size 720\|1080\|both`, `--theme`, `--keys`, `--wait`, `--motion reduced`, `--perf low\|high`, `--state '<persisted json>'`, `--fresh` |
| `node scripts/wave5-dpad.mjs --dist <build dir>` | Node + Chromium | Wave 5 D-pad/behaviour harness: Wi-Fi, Bluetooth, Sound, Storage screens, settings, quick settings, apps, search, mirror, sheets, focus restore, reduced motion; DOM-node, JS/CSS/chunk/font gzip budgets; `--only <name>` filters |
| `node scripts/wave5-shots.mjs --dist <build dir> --out <dir>` | Node + Chromium | Wave 5 screenshot + state matrix at 720p/1080p: zero page errors, zero external requests, no canvas on these screens, DOM ≤ 1500, expected/forbidden copy, no clipped text |
| `node scripts/update-shots.mjs --dist <build dir> --out <dir> [--no-shots]` | Node + Chromium | Software update screenshots for focus/checking/up-to-date/available/downloading/installing/error/install-error/success, D-pad checks, and the old-shell (bridge v3) fallback path |
| `node scripts/power-dpad.mjs --dist <build dir>` | Node + Chromium | Power controls D-pad/behaviour: Settings → System → Power, confirm and setup sheets, quick-settings power pair, `asleep` / `no-write` scenarios, reduced motion, budgets |
| `node scripts/power-shots.mjs --dist <build dir> --out <dir>` | Node + Chromium | Power screenshot + state matrix at 720p/1080p with the same offline/DOM/clipping assertions |
| `bash toolkit/remote/test/run-host-test.sh` | JDK 17 + debug Gradle build + Gradle cache | Host-JVM test of the real `RemoteServer.kt` handler over HTTP on localhost: auth, asset serving, `/api/state`, command validation/normalization, upload sniffing, photo ring and pruning, wall caching/ETag, limits, path traversal rejection, clean shutdown |
| `bash scripts/test-update-core.sh [latest.json]` | JDK 17 + debug Gradle build + Gradle cache (+ one-time download of `org.json`) | Host-JVM test of `UpdateCore.kt`: manifest parsing, version comparison, HTTPS-only URL and SHA-256 validation, SHA-256 hashing |
| `node toolkit/remote/build-web.mjs` | Node | Rebuilds the bundled phone page (`android/app/src/main/assets/remote/index.html`) from `src/features/remote/web/` with fonts and icon inlined |
| `node toolkit/remote/make-icon.mjs` | Node + Chromium | Re-renders `src/features/remote/web/apple-touch-icon.png` |
| `node toolkit/remote/shots.mjs` | Node + Chromium | Screenshots and exercises every HY300 Remote tab/command against the local preview harness (mock projector) |
| `node toolkit/remote/audit-buttons.mjs [--url <remote-url>]` | Node + Chromium | Taps every control in the remote page in iPhone emulation against the mock preview, or against a **live** projector when `--url` is given (`--apps N` limits launches on 1 GB hardware); checks request, projector-side effect and visible feedback |
| `node toolkit/remote/launcher-check.mjs --dist <build dir>` | Node + Chromium | Launcher side of HY300 Remote in the browser: `window.__hy300Remote`, announcement/photo overlays, D-pad focus preservation, BACK dismissal, every command against the mock bridge |
| `bash toolkit/adb/checks.sh [--ip HOST] [--runs 3] [--keys 20]` | Projector on ADB | On-device: cold start (`am TotalTime` and `first-paint` log) vs 1.5 s, app + WebView PSS vs 150 MB target / 180 MB kill switch, WebView version (needs Chrome 80+), system grants, Direct Boot home, power admin and wakefulness; `--keys N` logs every remote key |

Notes:

- Playwright is used through `playwright-core`. Install its Chromium once with `npx playwright-core install chromium`; the scripts read `PLAYWRIGHT_BROWSERS_PATH` and fall back to the Playwright default cache path, so set it if your browsers live elsewhere.
- Screenshot and D-pad harnesses take `--dist <dir>` pointing at any built web app (for example `.out/web-android` from the Android build, or the private build directory `npm run verify` uses). The offline harnesses block all network requests.
- The two host-JVM tests (`run-host-test.sh`, `test-update-core.sh`) need the Kotlin classes Gradle compiles during a debug build (`android/app/build/tmp/kotlin-classes/debug`), so run `bash scripts/android-build.sh debug` once first. `test-update-core.sh` downloads `json-20240303.jar` into `.out/test-cache/` (override with `HY300_TEST_CACHE`) because `org.json` is provided by Android on the device.
- The remote web page in the APK is a generated, committed file. If you edit anything under `src/features/remote/web/`, run `node toolkit/remote/build-web.mjs` and commit the regenerated `android/app/src/main/assets/remote/index.html`.

## Self-hosting OTA updates

HY300 OS checks `https://hy300-os-releases.exe.xyz/latest.json` for updates. To publish your own releases you need a static HTTPS host serving a directory with two kinds of files:

- `latest.json` — the manifest the app reads;
- `hy300-os-<versionName>.apk` — the signed APK the manifest points to (every published version stays available).

The manifest format (`scripts/publish-update.sh` writes it):

```json
{
  "versionCode": 10,
  "versionName": "0.6.0",
  "apk": "hy300-os-0.6.0.apk",
  "url": "https://your-host.example/hy300-os-0.6.0.apk",
  "sha256": "<64 hex characters>",
  "size": 451234,
  "publishedAt": "2026-12-19T19:14:07Z",
  "notes": "One line or a short paragraph shown in Software update."
}
```

Rules the app enforces: `url` must be `https://`, `sha256` must be 64 hex characters, `versionCode` must be greater than the installed app's versionCode for an update to be offered, and the APK must be signed with the same key as the installed app. The manifest request has a 10 s timeout and a 64 KB size cap; the download has a 30 s read timeout and a 120 MB cap.

### Option 1 — publish with `scripts/publish-update.sh`

`publish-update.sh` builds the signed release, checks the signer fingerprint, computes size and SHA-256, writes `latest.json` and a copy of the APK, uploads atomically (APK first, manifest last), deploys the static server and systemd unit on first run, verifies the public URLs with plain `curl`, and optionally copies the APK to a local folder.

```bash
bash scripts/publish-update.sh --dry-run --notes "Short release notes."   # build + manifest locally, no upload
bash scripts/publish-update.sh --notes "Short release notes."              # build, publish, verify
bash scripts/publish-update.sh --skip-build --notes-file CHANGELOG.md     # reuse .out/apk/hy300-os-release.apk
```

Flags: `--notes TEXT`, `--notes-file FILE`, `--dry-run`, `--skip-build`, `--no-drive`, `--help`.

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `HY300_VM` | `hy300-os-releases` | SSH destination / VM name (or `user@host` in direct SSH mode) |
| `HY300_PUBLIC_BASE` | `https://<HY300_VM>.exe.xyz` | Public HTTPS URL that serves the release directory |
| `HY300_REMOTE_DIR` | `/srv/hy300-os-releases` | Release directory on the server |
| `HY300_SSH_MODE` | `exe-dev` | `exe-dev` runs `ssh $HY300_SSH_HOST ssh <vm> <cmd>`; `direct` runs `ssh <vm> <cmd>` |
| `HY300_SSH_HOST` | `exe.dev` | Jump host used in `exe-dev` mode |
| `HY300_REMOTE_USER` | `exedev` | Account that owns the release directory and runs the service |
| `HY300_CERT_SHA256` | official release cert fingerprint | Expected APK signing certificate SHA-256; the script refuses to publish if it does not match — **set this to your own key's fingerprint** |
| `HY300_DRIVE` | unset | Optional folder containing `releases/` for a local APK copy |
| `HY300_PUBLISH_WORK` | `.out/publish` | Staging folder for the manifest and APK copy |
| `HEAVY_SH` | unset | Optional wrapper script or command run around the release build |

The script needs root-capable SSH to install the systemd service on first use (`sudo mkdir/chown`, writing `/usr/local/bin/hy300-os-releases-server.py` and `/etc/systemd/system/hy300-os-releases.service`). If your server is not set up that way, skip the script's upload and copy the files yourself (Option 2).

### Option 2: host the directory yourself

`scripts/hy300-os-releases-server.py` is a dependency-free static server for the release directory:

```bash
HY300_RELEASES_DIR=/srv/hy300-os-releases python3 scripts/hy300-os-releases-server.py 8000
```

It serves only `GET`/`HEAD`, only top-level files with extensions `.json`, `.apk`, `.html`, `.txt` (plus a root `index.html`), with no directory listings and no writes; `.json`/`.html` are `no-store`, `.apk` gets `Cache-Control: public, max-age=300`, and all responses send `X-Content-Type-Options: nosniff`. Put any HTTPS reverse proxy in front of it (the official host is an exe.dev VM at `https://hy300-os-releases.exe.xyz`).

Then publish by copying `latest.json` and `hy300-os-<version>.apk` into the directory, manifest last. Verify with plain `curl` (HTTP 200, size, SHA-256, manifest fields).

### Pointing the app at your host

The manifest URL is compiled into the Android shell as `UpdateManager.MANIFEST_URL` in `android/app/src/main/java/app/hy300/os/UpdateManager.kt`:

```kotlin
const val MANIFEST_URL = "https://hy300-os-releases.exe.xyz/latest.json"
```

Change it to your manifest URL (HTTPS only), rebuild the release APK with your own signing key, and publish that APK with a matching manifest. Existing installs signed with the official key cannot update to yours in place — uninstall the old app first, install your APK once, and from then on your own updates install in place as long as you keep the same key and bump `versionCode` each release.

The download URL does not have to be on the same host as the manifest; it only has to be HTTPS and return the exact bytes whose SHA-256 is in the manifest. See [Updates and self-hosting](updates.md) for the user-facing side and [Troubleshooting](troubleshooting.md) for failure modes.
