# Updates and self-hosting

HY300 OS updates itself over Wi‑Fi. No cable, no computer and no ADB pairing are needed on the projector: it checks a release server over HTTPS, downloads the signed build, verifies its SHA-256 fingerprint, and hands it to Android to install in place. This page explains how that works for the person holding the remote, then how the hosted release server is laid out and how to publish or self-host your own builds.

> **Upgrading from 0.5.0 or earlier?** Builds up to 0.5.0 used an older package id and signing key, so HY300 OS 0.6.1 (`app.hy300.os`) cannot update them in place. Uninstall the old app from Android's app list, install `hy300-os-0.6.1.apk` once over ADB, and from 0.6.0 onward updates install in place through the in-app updater (0.6.0 → 0.6.1 is a normal in-place update and keeps your data and remote link).

## Updating on the projector

1. Press **Home**, open **Settings → System**.
2. Move down to **Software update → Check for updates** and press **OK**.
   - The status line shows **Checking…** while it asks the release server.
   - If nothing newer exists, it says **HY300 OS 0.6.1 is the latest.** (with your installed version).
   - If a newer version exists, it shows **Version X is ready**, the short release notes and the download size, and focus moves to **Install update**.
3. Press **OK** on **Install update**. The line counts up **Downloading 42%** — progress is plain words, with no spinner or bar.
4. When the download finishes and its fingerprint matches, the line says **Installing… the launcher will restart.** Android then shows its own update prompt: *"HY300 OS — Do you want to update this app?"* It opens with **Cancel** focused. Press **Left** to move focus to **Update**, then **OK**.
5. Android installs the new build in place. After about a second or two of black, HY300 OS reopens on the new version; **Settings → System** and **All details** show the new version number and versionCode.

What survives an in-place update: your settings, favorites, onboarding state, themes, widgets, remote token, the system-access grants (`WRITE_SETTINGS`, `GET_USAGE_STATS`, Wi‑Fi/Bluetooth permissions) and the optional device admin. The remote server runs in its own lightweight foreground process and restarts with the update; it comes back on the same token and links.

If anything fails, the screen explains it in plain words — for example "Couldn't check for updates. Check the projector's Wi‑Fi and try again." or "The update file didn't match its fingerprint. Nothing was installed. Try again." — and focus moves to **Try again**. A failed check or install never touches the installed version. It works on any internet connection the projector can reach; Tailscale and ADB are not required.

> The Android confirmation prompt appears for every update and is not skippable: HY300 OS creates a self-update install session, but Android always asks the person to confirm it. That is the "one-tap" step (Cancel is focused, so **Left** then **OK**).

## The current hosted release

- **Landing page:** <https://hy300.reeyan.md/> (the release host also answers at <https://hy300-os-releases.exe.xyz/> for the manifest and APKs)
- **Manifest:** <https://hy300-os-releases.exe.xyz/latest.json>
- **APK:** <https://hy300-os-releases.exe.xyz/hy300-os-0.6.1.apk>
- **Version:** HY300 OS **0.6.1**, versionCode **11**, package `app.hy300.os`
- **Size:** 439,443 bytes (439 KB)
- **SHA-256:** `dcd7e091a8109f5ea544f9f580bc0f6725193abe2bb45e417ee170394141867f`
- **Published:** 2026-12-19 (exact timestamp in `latest.json`)
- **Signing certificate:** `CN=HY300 OS, O=HY300 OS`, certificate SHA-256 `5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73`
- **GitHub Releases:** <https://github.com/reeyank/hy300-os/releases> carries the signed APK and notes for each version.

The same APK is attached to GitHub Releases and served by the hosted release server; both are signed with the release key above. Every 0.6.x version stays on the release server at `/hy300-os-<version>.apk`.

### `latest.json`

```json
{
  "versionCode": 11,
  "versionName": "0.6.1",
  "apk": "hy300-os-0.6.1.apk",
  "url": "https://hy300-os-releases.exe.xyz/hy300-os-0.6.1.apk",
  "sha256": "dcd7e091a8109f5ea544f9f580bc0f6725193abe2bb45e417ee170394141867f",
  "size": 439443,
  "publishedAt": "2026-12-19T20:19:12Z",
  "notes": "HY300 Remote now stays online while YouTube, Netflix, or another app is open, and even if Android reclaims the launcher process on the 1 GB HY300 Pro. The remote server, power controls, app launching, volume and brightness run in a lightweight foreground service in its own process; Home or a message brings HY300 OS back and runs the queued action. Also fixed the launcher WebView being reclaimed while Home loads. Existing settings, favorites and your remote link keep working; updates install in place from 0.6.0."
}
```

| Field | Type | Meaning |
|---|---|---|
| `versionCode` | integer > 0 | Must be higher than the installed app's versionCode for the update to be offered. |
| `versionName` | string | Display version (for example `0.6.1`), shown in the UI and used in the APK filename. |
| `apk` | string | Filename of the versioned APK on the release host. |
| `url` | HTTPS URL | Direct download URL for that APK. Must be `https://` with a host; HTTP URLs are refused. |
| `sha256` | 64 hex characters | SHA-256 of the APK. The download is verified against this before install; a mismatch deletes the file. |
| `size` | integer, bytes | Optional display size; used for the size label next to Install update. |
| `publishedAt` | ISO-8601 UTC timestamp | When the release was published (checked by `publish-update.sh` on the public copy). |
| `notes` | string | Short plain-language changelog shown on the projector. |

## How the updater works

The web UI lives in `src/features/update/` and is mounted in Settings → System. On the native side, `UpdateManager.kt` and `UpdateCore.kt` (in `android/app/src/main/java/app/hy300/os/`) do the work:

- **Manifest check** — the manifest URL is built into the app: `UpdateManager.MANIFEST_URL = "https://hy300-os-releases.exe.xyz/latest.json"`. It is fetched with `HttpsURLConnection` (10-second connect and read timeouts, no cache, `Accept: application/json`, a `Hy300OS/<version>` user agent), capped at 64 KB. `UpdateCore.parseManifest` validates `versionCode`, `versionName`, `apk`, an HTTPS `url` and a 64-hex `sha256`, then compares `versionCode` with the installed package (falling back to the build's defaults). A versionCode at or below the installed one reports **up to date**; a malformed manifest or a non-HTTPS APK link reports "The update server sent something HY300 OS didn't understand." Failures map to plain messages with **Try again**.
- **Download** — HTTPS only, 10-second connect timeout, 30-second read timeout, 32 KB buffer, capped at 120 MB, written to `filesDir/updates/update.apk.part`, fsynced and then renamed to `update.apk`. Progress events are throttled (roughly every 120 ms, plus 0% and 100%).
- **Integrity** — the SHA-256 of the downloaded file is computed and compared with the manifest's `sha256` before Android ever sees it. On a mismatch the file is deleted and nothing is installed. A truncated download or a non-200 HTTP status is also rejected with a plain error.
- **Install** — a `PackageInstaller` session in full-install mode receives the verified APK, is fsynced and committed with a broadcast `PendingIntent`. Android's own confirmation prompt appears because `REQUEST_INSTALL_PACKAGES` is declared in `AndroidManifest.xml`; without that declaration Android 14 silently drops the prompt. Failures are mapped to plain messages and the installer status code.
- **Result** — `UpdateResultReceiver` (declared in the manifest, not exported) receives the commit result even if the update replaced the old process, then starts the updated launcher. The `BootHomeReceiver` safety net also brings HY300 OS home after `MY_PACKAGE_REPLACED` if needed.
- **UI** — black wall, lamp-plate focus, words only. Focus moves to **Install update** when an update becomes available, to **Try again** on an error, and stays on **Check for updates** while busy (pressing OK while busy is ignored so navigation never breaks). Reduced-motion safe. Checks are manual only; there is no background polling.

Permissions the updater relies on: `INTERNET` (manifest and APK over HTTPS), `REQUEST_INSTALL_PACKAGES` (Android's confirmation prompt for a self-update), `RECEIVE_BOOT_COMPLETED` (the boot-home safety net) and `WRITE_SETTINGS` (brightness and Shut off, not the updater itself). No other install permission is added.

## Publishing the next build

These steps are for the author and for anyone publishing their own signed builds.

### 1. Bump the version

Edit the defaults in `android/app/build.gradle.kts`:

```kotlin
versionCode = (findProperty("versionCode") as String?)?.toInt() ?: 11
versionName = (findProperty("versionName") as String?) ?: "0.6.1"
```

Raise `versionCode` by at least 1 (for example 11 → 12) and set `versionName` (for example `0.6.1` → `0.6.2`). Android will not install a build whose versionCode is not higher than the installed one. `publish-update.sh` reads the actual version back from the built APK.

### 2. Sign the release with a consistent key

Android only accepts an in-place update signed with the **same key** as the installed app. That makes the release key the most important thing to protect.

For the hosted HY300 OS releases, the release certificate is `CN=HY300 OS, O=HY300 OS`, SHA-256 `5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73`. That private key stays on the release maintainer's machine and is never committed or uploaded.

For your own builds, the easiest path is the helper:

```bash
bash scripts/android-build.sh init-signing
```

It creates, outside the repository:

- `~/.config/hy300-os/signing/hy300-os-release.p12` — a PKCS12 keystore with a 4096-bit RSA key, alias `hy300-os`, valid for 36,500 days, DN `CN=HY300 OS, O=HY300 OS`.
- `~/.config/hy300-os/signing/keystore.properties` — mode 600, with `storeFile`, `storePassword`, `keyAlias` and `keyPassword` and a random 64-hex-character password.

Override the folder with `HY300_SIGN_DIR=/path`. The helper refuses to overwrite an existing setup. **Back this folder up.** If you lose it, you can no longer update an installed HY300 OS in place.

Gradle finds `keystore.properties` in this order (first hit wins):

1. `-Phy300Signing=<file>`
2. `$HY300_SIGNING`
3. `$HY300_SIGN_DIR/keystore.properties`
4. `android/keystore.properties` (gitignored)
5. `~/.config/hy300-os/signing/keystore.properties`

If none exists, a release build falls back to the debug key and Gradle prints "no keystore.properties found, signing release with the DEBUG key". That is fine for local testing, not for updates in place: a debug-signed APK cannot replace a release install (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`).

To generate a key with your own name and identity instead of the helper's defaults, use `keytool` and write the same four properties:

```bash
PASS="$(openssl rand -hex 32)"
keytool -genkeypair -noprompt -storetype PKCS12 -keystore hy300-os-release.p12 -alias my-release \
  -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=My Projector OS, O=Your Name" \
  -storepass "$PASS" -keypass "$PASS"
printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=my-release\nkeyPassword=%s\n' \
  "$PWD/hy300-os-release.p12" "$PASS" "$PASS" > keystore.properties
chmod 600 hy300-os-release.p12 keystore.properties
export HY300_SIGNING="$PWD/keystore.properties"
```

Keep the keystore and properties file out of version control (for example in `~/.config/` outside the repo).

Build the signed release with:

```bash
bash scripts/android-build.sh release
```

The script builds the web app (`HY300_WEB_OUT`, default `.out/web-android`), runs Gradle `assembleRelease` with JDK 17 and your Android SDK (`ANDROID_HOME` with `platforms;android-34` and `build-tools/34.0.0`), copies the result to `.out/apk/hy300-os-release.apk`, and prints the APK's badging and signer certificate. See [Build from source](build.md) for the full toolchain.

You can check the signer at any time:

```bash
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --print-certs .out/apk/hy300-os-release.apk
```

`publish-update.sh` does this check automatically: it compares the APK's `Signer #1 certificate SHA-256 digest` with `HY300_CERT_SHA256` (default: the hosted HY300 OS release fingerprint) and refuses to publish on a mismatch with "APK signer is not the HY300 OS release key … Refusing to publish: an update must be signed with the same key as the installed app."

### 3. Publish with `scripts/publish-update.sh`

From the repo root:

```bash
bash scripts/publish-update.sh --notes "Faster Home and a calmer Remote."
```

Flags:

| Flag | Effect |
|---|---|
| `--notes "text"` or `--notes=text` | Release notes shown on the projector. |
| `--notes-file FILE` | Read the notes from a file instead. |
| `--skip-build` | Reuse the existing `.out/apk/hy300-os-release.apk` instead of rebuilding. |
| `--dry-run` | Build/write the manifest and versioned APK copy locally, upload nothing. |
| `--no-drive` | Skip the optional local Drive copy even if `HY300_DRIVE` is set. |
| `--help` | Print the header help. |

What it does:

1. **Builds** the signed release APK via `scripts/android-build.sh release` unless `--skip-build` (`HEAVY_SH`, if set, wraps that build).
2. **Checks version and signer** — reads `versionCode` and `versionName` from the APK with `aapt2 dump badging`, computes the signer certificate SHA-256 with `apksigner`, and stops if it does not match `HY300_CERT_SHA256`.
3. **Writes the manifest and versioned copy** — computes byte size and SHA-256, writes `latest.json`, and copies the APK to `hy300-os-<versionName>.apk` in the staging folder (`HY300_PUBLISH_WORK`, default `.out/publish`). If no notes are given and a `CHANGELOG.md` exists, it can pull a short excerpt, otherwise the notes default to "HY300 OS <version>.".
4. **Uploads atomically** — when the `hy300-os-releases` service is not already active on the release host, it installs the release server script and systemd unit (`/usr/local/bin/hy300-os-releases-server.py`, `/etc/systemd/system/hy300-os-releases.service`, enabled and restarted) and seeds `index.html` if missing. Then it uploads the APK to a staging folder, `mv`s it into place, uploads `latest.json` to staging, and `mv`s the manifest **last** — so a projector never sees a manifest pointing at a missing APK.
5. **Verifies the public URLs with plain `curl`** — `HEAD` must return 200 for both `latest.json` and the versioned APK; the APK's `Content-Length` must equal the local size; the downloaded APK's SHA-256 must match; and the public manifest's `versionCode`, `versionName`, `apk`, `url`, `sha256`, `size` must match, with non-empty `publishedAt` and `notes`.
6. **Optional local copy** — only when `HY300_DRIVE` is set to a folder containing `releases/`, it replaces `releases/hy300-os-release.apk` there (unless `--no-drive`).
7. Prints the manifest URL, APK URL, size and SHA-256, and reminds you to update from Settings → System → Software update.

The script is configured through environment variables. The defaults target the hosted HY300 OS release server (an exe.dev VM named `hy300-os-releases`):

| Variable | Default | Purpose |
|---|---|---|
| `HY300_PUBLIC_BASE` | `https://<HY300_VM>.exe.xyz` | Public HTTPS base URL where the release files are served. It is used for the manifest's `url` and for the curl verification. |
| `HY300_VM` | `hy300-os-releases` | SSH destination / VM name. In `direct` mode this is `user@host` or an `~/.ssh/config` host. |
| `HY300_SSH_MODE` | `exe-dev` | `exe-dev` runs `ssh exe.dev ssh <vm> '<cmd>'`; `direct` runs `ssh <vm> '<cmd>'`. |
| `HY300_SSH_HOST` | `exe.dev` | Host used in `exe-dev` mode. |
| `HY300_REMOTE_DIR` | `/srv/hy300-os-releases` | Server directory that holds `latest.json`, the APKs and `index.html`. |
| `HY300_REMOTE_USER` | `exedev` | Account that owns the server files and runs the systemd service. |
| `HY300_CERT_SHA256` | hosted release fingerprint (`5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73`) | Expected APK signing certificate SHA-256. **Set this to your own key's fingerprint when publishing your own builds.** |
| `HY300_PUBLISH_WORK` | `.out/publish` | Local staging folder for `latest.json` and the versioned APK copy. |
| `HEAVY_SH` | unset | Optional wrapper script run around the release build. |
| `HY300_DRIVE` | unset | Optional local folder with `releases/` for a convenience copy of the APK. |

The script needs `bash`, `ssh`, `python3`, `curl`, `shasum` (present on macOS and in Perl core on most Linux distributions), JDK 17, and Android SDK build-tools 34.0.0 (`aapt2`, `apksigner`) via `ANDROID_HOME`.

### Publishing with your own key

1. Create or point at your own keystore (above) and export `HY300_SIGNING` (or use `~/.config/hy300-os/signing/keystore.properties`).
2. Build once (`bash scripts/android-build.sh release`) and read your certificate's SHA-256 with `apksigner verify --print-certs .out/apk/hy300-os-release.apk`.
3. Export `HY300_CERT_SHA256=<your fingerprint>`.
4. Remember that a build signed with your key will **not** install over the hosted HY300 OS, and the hosted release will not install over yours — Android requires the same signing key for in-place updates of the same package. To switch keys, uninstall `app.hy300.os` first (which resets app data), or change the application id for your fork; see [Customization](customization.md).

## Self-hosting updates

### 1. Point the app at your manifest (if you are not using the hosted host)

The manifest URL is compiled into the app as `UpdateManager.MANIFEST_URL` in `android/app/src/main/java/app/hy300/os/UpdateManager.kt`:

```kotlin
const val MANIFEST_URL = "https://hy300-os-releases.exe.xyz/latest.json"
```

There is no runtime setting for it today. To use your own release host, change that constant to your HTTPS manifest URL and rebuild. The URL must be HTTPS (the code uses `HttpsURLConnection` and validates the APK link as HTTPS), and the manifest's `url` field must be the HTTPS URL of your APK — `publish-update.sh` fills that in from `HY300_PUBLIC_BASE`.

### 2. Run the release server behind HTTPS

`scripts/hy300-os-releases-server.py` is a minimal static file server with no dependencies, designed for a tiny VM behind an HTTPS reverse proxy:

```bash
HY300_RELEASES_DIR=/srv/hy300-os-releases python3 scripts/hy300-os-releases-server.py 8000
```

- Serves `HY300_RELEASES_DIR` (default `/srv/hy300-os-releases`) on `0.0.0.0:<port>` (default port 8000). Put a TLS-terminating reverse proxy (for example Caddy, nginx or your host's built-in HTTPS proxy) in front so the public base is `https://…`.
- Only top-level files with the extensions `.json`, `.apk`, `.html` and `.txt` are served; `index.html` (or `/`) serves the landing page. Dotfiles, subdirectories, path tricks and directory listings return 404. There is no auth, no upload and no write path.
- Adds `Cache-Control: public, max-age=300` for `.apk` files and `no-store, max-age=0` for everything else, plus `X-Content-Type-Options: nosniff`, and serves the right content types for `.apk`, `.json`, `.html` and `.txt`.

For the hosted server, `publish-update.sh` installs and manages a systemd unit named `hy300-os-releases` on the VM:

```ini
[Unit]
Description=HY300 OS OTA releases static server
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/python3 /usr/local/bin/hy300-os-releases-server.py 8000
Restart=always
RestartSec=2
User=exedev
Group=exedev
WorkingDirectory=/srv/hy300-os-releases
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadOnlyPaths=/srv/hy300-os-releases
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

The hosted server lives at `https://hy300-os-releases.exe.xyz` (exe.dev VM `hy300-os-releases`, HTTPS proxy forwarding to port 8000). Only the manifest, the APKs and a tiny `index.html` live there — never a keystore, password, token, source or private file.

For your own host, either let `publish-update.sh` install the same unit over SSH (it uses `sudo`, `systemctl` and `/usr/local/bin` on the remote host) or run the server yourself under systemd behind your HTTPS proxy. Set the environment for your host:

```bash
HY300_SSH_MODE=direct \
HY300_VM=user@updates.example.com \
HY300_PUBLIC_BASE=https://updates.example.com \
HY300_REMOTE_DIR=/srv/hy300-os-releases \
HY300_REMOTE_USER=youruser \
HY300_CERT_SHA256=<your APK certificate SHA-256> \
bash scripts/publish-update.sh --notes "What changed in this build."
```

If you prefer to upload by hand, run `bash scripts/publish-update.sh --dry-run --notes "…"` to produce `latest.json` and `hy300-os-<versionName>.apk` in `.out/publish/` (or your `HY300_PUBLISH_WORK`), then copy both to your server directory with APK first and manifest last, and verify that `https://your.host/latest.json` and the APK URL return 200 with matching size and SHA-256.

### 3. Upload layout

The release directory is flat and contains only public release files:

```
/srv/hy300-os-releases/
├── index.html                 # landing page (scripts/hy300-os-releases-index.html)
├── latest.json                # manifest the projector reads
└── hy300-os-0.6.1.apk        # newest versioned APK (older 0.6.x versions are kept alongside)
```

- `latest.json` must always describe an APK that is already uploaded. The publish script enforces this ordering with a staging folder: upload to `.staging/…tmp.<pid>`, `mv` the APK into place, then `mv` the manifest.
- `index.html` is a small landing page; edit `scripts/hy300-os-releases-index.html` if you want different wording and copy it to the server as `index.html`.
- Manifest and APK values must agree: `url` must point at the versioned APK on the same host within 2048 characters and no whitespace, `sha256` must be the 64-hex SHA-256 of that exact file, and `size` should equal its byte count.
- An HTTPS certificate the projector trusts is required; there is no "ignore certificate errors" mode. Plan for renewals so update checks keep working.

### 4. Test it

After publishing, the manifest and APK are publicly verifiable without any auth:

```bash
curl -fsS https://your.host/latest.json
curl -fsSI https://your.host/hy300-os-0.6.1.apk | grep -i content-length
curl -fsS https://your.host/hy300-os-0.6.1.apk -o /tmp/update.apk
shasum -a 256 /tmp/update.apk
```

Then on the projector: **Settings → System → Software update → Check for updates**. `publish-update.sh` already performs this verification for the hosted server and stops with an error if any check fails.

## Rollback and reinstalling a previous APK

HY300 OS has no built-in downgrade channel: the updater only offers a manifest whose `versionCode` is higher than the installed app, and the UI only reports "up to date" when the manifest is equal or lower. The release host is one small public VM, not a CDN with staged rollouts, and there is no rollback manifest.

If a new build has a problem:

- **Best path:** fix it, raise `versionCode` again, and publish a new build with `scripts/publish-update.sh`. Projectors pick it up with the next **Check for updates**.
- **If the projector is reachable over ADB:** install a locally built APK with `adb install -r path/to/hy300-os-release.apk`. An in-place install needs the same signing key and a versionCode equal to or higher than what is installed (or a debug build over a debug install). To reinstall an **older** versioned APK, Android normally refuses a lower versionCode with `INSTALL_FAILED_VERSION_DOWNGRADE`. You can try `adb install -r -d <older.apk>` to allow a downgrade where the device permits it; if Android still refuses, uninstall `app.hy300.os` first (which erases app data, favorites, settings and the remote token), install the older APK, then run `bash toolkit/adb/provision.sh --grants-only` and set home again if needed (see [Install](install.md)).
- **Older versions** remain at `https://hy300-os-releases.exe.xyz/hy300-os-<version>.apk` (0.6.x releases) if you need to reinstall a known-good build over ADB. Builds up to 0.5.0 are a separate app and are not offered on this host.
- **If the release host is stopped or the projector is offline:** the check shows a plain network error and the installed build keeps working normally. The updater never removes or alters the current installation until Android successfully installs the verified new APK.

## Limits and notes

- **Every update shows Android's confirmation prompt.** Cancel is focused; press **Left** then **OK** to accept. There is no silent install.
- **Manual checks only.** HY300 OS does not poll for updates in the background and does not install without you pressing Check for updates and Install update.
- **Only a higher versionCode is offered.** There is no staged rollout, no channels (beta/stable) and no in-app downgrade path.
- **The manifest is not separately signed.** Trust comes from HTTPS (system certificate validation for the manifest and APK), the SHA-256 check against the manifest before Android sees the file, and Android itself refusing any APK not signed with the same key as the installed app and a higher versionCode.
- **Signing-key loss is permanent for in-place updates.** Back up your release keystore and properties. If the key is lost, existing installs cannot be updated without uninstalling and reinstalling with a new key.
- **Android's installer replaces the running app process.** On the projector the sequence is: system prompt → about 1–2 seconds of black while the process restarts → HY300 OS reopens on the new version. The in-app "Updated to X. Restarting…" line is visible in the browser preview, not on the device. Data, grants, settings and the remote token survive.
- **Builds up to 0.5.0 cannot self-update to 0.6.x.** HY300 OS 0.6.0 introduced a new package id (`app.hy300.os`) and release signing key; builds up to 0.5.0 are a different app. Uninstall the old app from Android's app list and install `hy300-os-0.6.1.apk` once over ADB; from 0.6.0 on, in-app updates work normally (0.6.0 → 0.6.1 installs in place).
- **Size and time limits:** manifest up to 64 KB, APK up to 120 MB, manifest fetch 10 seconds connect/read, APK download 10 seconds connect and 30 seconds read. A too-large APK reports "That update is larger than HY300 OS expects. Nothing was installed."
- **One public VM for hosting.** `https://hy300-os-releases.exe.xyz` is a single small dedicated VM (1 vCPU, 2 GB RAM, 10 GB disk) serving only the manifest, APKs and landing page. Keep private files off it.
- **Publishing tools are desktop tools.** `publish-update.sh` runs on macOS/Linux with bash, `ssh`, `curl`, `python3`, `shasum`, JDK 17 and Android build-tools 34.0.0. If your environment lacks `shasum`, install Perl's `Digest::SHA` tooling, adapt the hashing lines, or run the script in an environment that has it (including WSL or a Linux container).

## See also

- [Install](install.md) — getting the APK and provisioning the projector.
- [Using HY300 OS](guide.md#software-update) — the Software update screen in context.
- [Build from source](build.md) — the full build and test toolchain.
- [Customization](customization.md) — package id, branding and targeting your own release host.
- [Troubleshooting](troubleshooting.md#software-update-and-ota) — missing prompts, fingerprint errors and signing problems.
