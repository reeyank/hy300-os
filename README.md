# HY300 OS

**HY300 OS is a fast, standalone home screen for the Magcubic / Alwtniet HY300 Pro projector — I built it for my own projector; if you have one too, you can use it or build your own.** Install the signed build from [hy300.reeyan.md](https://hy300.reeyan.md), or clone this repo, build it, and host your own updates.

<p align="center">
  <img src="docs/assets/hero.png" alt="HY300 OS: Hero image with the HY300 OS wordmark on a Signal blue panel next to the Home screen of the HY300 Pro projector showing the clock, apps, and projector controls" width="100%">
</p>

[![CI](https://github.com/reeyank/hy300-os/actions/workflows/ci.yml/badge.svg)](https://github.com/reeyank/hy300-os/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Release](https://img.shields.io/badge/release-0.6.1-1D2EBD.svg)](https://github.com/reeyank/hy300-os/releases/latest)
[![Android TV / HY300 Pro](https://img.shields.io/badge/Android%20TV-HY300%20Pro-black.svg)](docs/install.md)

## Highlights

- **Standalone default home screen:** one small Android app (`app.hy300.os`, 439,443 bytes) installs over stock Android 14 as the HOME app without root and without uninstalling anything. Every built-in projector feature stays: ScreenCast / AirPlay mirroring, HDMI and USB input, focus and keystone, rotation, Wi-Fi, Bluetooth and the speaker.
- **System screens inside the OS:** Wi-Fi, Bluetooth, Sound and Storage are HY300 OS screens instead of the stock Android settings app, and Settings covers Display, Projector, Network, Home, Ambient, Remote and System (About, All details, Software update, Power).
- **HY300 Remote for iPhone and the web:** a built-in web remote on port 8787 over your home LAN or Tailscale. Scan the QR code in Settings → Remote, then launch apps, switch lights, push text or photos to the wall, and Shut off or Power on — no accounts and no extra app on the projector. The remote server runs in its own lightweight foreground process, so it stays online while YouTube or Netflix is open and even if Android reclaims the launcher process; Home or a message brings HY300 OS back.
- **Updates through an in-app updater:** Settings → System → Software update checks the release server, downloads the signed APK, verifies its SHA-256, and hands it to Android's own install prompt. No cable, no ADB, and your data stays.
- **Shut off and Power on:** Shut off puts the projector into standby — the lamp goes dark after about 10–13 seconds while Wi-Fi and the remote stay up — and Power on wakes it from the projector UI, Quick settings, HY300 Remote, or the physical remote.
- **Boots straight into HY300 OS:** Direct Boot support, a boot-completed safety net, and the HOME-role check in the installer mean a power-on lands on HY300 OS without pressing HOME.
- **Three lights, widgets, ambient, calibration:** Signal, Tungsten and Daylight themes; Home favorites and a widget slot (mirroring, weather, or a focus timer); a slow-clock ambient screensaver; and four static test patterns for focus, alignment, greyscale and colour.
- **Tiny and 1 GB-RAM friendly:** Vite + React 19 + TypeScript in a WebView shell with a small Kotlin bridge (v6), D-pad-first focus, lazy-loaded screens, reduced-motion support, and no external requests from the web app — every screen is served from the APK.

## Use the hosted build

The hosted path is the signed release APK plus its update server. The landing page is at [hy300.reeyan.md](https://hy300.reeyan.md); the release and update host is [hy300-os-releases.exe.xyz](https://hy300-os-releases.exe.xyz) (the same server, serving the manifest `latest.json` and versioned APKs, which the in-app updater uses). You install it once over ADB from a computer; after that the projector updates itself.

1. **Download the signed APK.** Get [hy300-os-0.6.1.apk](https://hy300-os-releases.exe.xyz/hy300-os-0.6.1.apk) from the release host or from [GitHub Releases](https://github.com/reeyank/hy300-os/releases/latest). It is **HY300 OS 0.6.1 (versionCode 11)**, 439 KB (439,443 bytes), Android 8.0+ (minSdk 26, targetSdk 34), SHA-256 `dcd7e091a8109f5ea544f9f580bc0f6725193abe2bb45e417ee170394141867f`.
2. **Turn on debugging on the projector.** On the stock firmware, open **Activity Launcher → Development** (or Settings → About → tap **Build number** / **Model** 7–10 times if your build exposes Developer options) and turn on **ADB debug** and **Wireless debugging**. Leave **USB debug** off — on the HY300 Pro it disables the USB-A port — unless you are installing over a USB-A to USB-C data cable, and turn it off again when done.
3. **Install it over ADB.** Clone this repo on your computer for the toolkit scripts, then run `provision.sh` with the downloaded APK. It installs the APK, grants the six system-access permissions the in-OS screens use, makes HY300 OS the HOME app, and opens it:
   ```bash
   git clone https://github.com/reeyank/hy300-os.git
   cd hy300-os
   bash toolkit/adb/provision.sh --ip 192.168.1.50 --apk ~/Downloads/hy300-os-0.6.1.apk
   # over a USB data cable, omit --ip:
   bash toolkit/adb/provision.sh --apk ~/Downloads/hy300-os-0.6.1.apk
   ```
   If you are already connected with `adb`, the manual path is `adb install -r hy300-os-0.6.1.apk`, the two `adb shell` commands in [docs/install.md](docs/install.md), then `bash toolkit/adb/provision.sh --grants-only`. Source checkouts can run `bash toolkit/install.sh 192.168.1.50` instead, which builds the APK if needed and then runs provisioning plus a read-only inventory. The stock launcher stays installed as a fallback; `bash toolkit/adb/restore.sh --stock-home` switches back and `--remove-hy300` uninstalls HY300 OS. Full walkthrough: [docs/install.md](docs/install.md).
   Upgrading from 0.5.0 or earlier? Those builds used an older package id and signing key, so HY300 OS 0.6.1 installs as a fresh app and cannot update them in place. Uninstall the old app first from Android's app list, then install 0.6.1 and run first-time setup again. Updating from 0.6.0 is in place through Settings → System → Software update and keeps your settings, favorites and remote link.
4. **Update from the projector from now on.** Open **Settings → System → Software update → Check for updates → Install update**. Android shows its own update prompt with **Cancel** focused: press **LEFT** to move to **Update**, then **OK**. The new build installs in place over Wi-Fi with your data, grants and HOME role intact.
5. **Optional extras.** Connect HY300 Remote from **Settings → Remote** (scan the QR with an iPhone Camera; add Tailscale on the projector to reach it away from home), and run the reversible firmware cleanup with `bash toolkit/adb/debloat.sh` — it is a dry run unless you add `--apply`, never uninstalls, and writes a restore script first.

## Build it yourself / self-setup

Everything in the hosted build is built from this repo (`hy300-os`, matching the app name). You need Node.js 20.19+ or 22.12+ (CI tests on Node 24), JDK 17, and Android SDK platform 34 with build-tools 34.0.0 for the APK.

```bash
npm install
npm run dev -- --port 5171   # browser preview with the mock bridge → http://127.0.0.1:5171/#/home
npm run typecheck
npm run build        # web app → dist/
bash scripts/android-build.sh debug     # or: npm run android:build
bash scripts/android-build.sh release   # signed release APK → .out/apk/hy300-os-release.apk
```

In the browser preview, arrow keys drive the D-pad, Enter is OK, Esc or Backspace is Back, `q` opens Quick settings, and `/` opens Search. Preview flags include `?perf=low`, `?motion=reduced`, `?power=asleep`, and `?update=available`.

- **Build and sign:** [docs/build.md](docs/build.md) covers the toolchain, the web and APK builds, and release signing. `bash scripts/android-build.sh init-signing` creates your own release keystore outside the repo (`~/.config/hy300-os/signing/`); back it up — Android only installs in-place updates signed with the same key.
- **Host your own updates:** [docs/updates.md](docs/updates.md) explains the manifest format, how to point the updater at a server you control, and how `scripts/publish-update.sh` builds, checks the signing certificate, uploads `latest.json` plus a versioned APK, and verifies the public URLs. The release host only ever holds the manifest, APKs and a static page — never source or keys.
- **Make it yours:** [docs/customization.md](docs/customization.md) covers themes and tokens, Home favorites, widgets, device facts, and renaming or forking the app for a different projector or under your own name.
- **Develop and test:** [docs/development.md](docs/development.md) lists the D-pad and screenshot harnesses, the HY300 Remote iPhone-emulation audit, and the host-JVM tests for the updater and remote server.

## Screenshots

| Home, Signal light | Quick settings |
| --- | --- |
| ![Home screen, Signal light](docs/assets/screenshots/home.png) | ![Quick settings with Shut off and Power on](docs/assets/screenshots/quick-settings.png) |
| **Home, Tungsten light** | **Apps** |
| ![Home screen, Tungsten light](docs/assets/screenshots/home-tungsten.png) | ![Apps word index](docs/assets/screenshots/apps.png) |
| **Wi-Fi inside HY300 OS** | **Bluetooth inside HY300 OS** |
| ![Wi-Fi screen](docs/assets/screenshots/wifi.png) | ![Bluetooth screen](docs/assets/screenshots/bluetooth.png) |
| **Sound** | **Storage** |
| ![Sound screen](docs/assets/screenshots/sound.png) | ![Storage screen](docs/assets/screenshots/storage.png) |
| **Search finds the Wi-Fi screen** | **Settings → System on 0.6.0, real projector** |
| ![Search for Wi-Fi](docs/assets/screenshots/search-wifi.png) | ![Settings System with Power rows and Software update](docs/assets/screenshots/settings-system-power.png) |
| **Software update on 0.6.0, real projector** | **Connect HY300 Remote by QR** |
| ![HY300 OS 0.6.0 is the latest after Check for updates](docs/assets/screenshots/update-ready.png) | ![Point your iPhone camera at the code](docs/assets/screenshots/remote-connect-qr.png) |
| **HY300 Remote on iPhone** | **Asleep in HY300 Remote** |
| ![HY300 Remote phone home](docs/assets/screenshots/remote-phone-home.png) | ![HY300 Remote asleep with Wake key](docs/assets/screenshots/remote-phone-asleep.png) |
| **Ambient clock** | **Calibration alignment grid** |
| ![Ambient clock screensaver](docs/assets/screenshots/ambient-clock.png) | ![Calibration alignment grid pattern](docs/assets/screenshots/calibrate-grid.png) |

The UI and HY300 Remote screenshots are renders of the shipped web app and remote page using the preview bridge with placeholder data (the network is shown as `Home-5G`, addresses use `192.168.x.x` / `100.64.x.x`). The Settings → System and Software update captures are from a real HY300 Pro running 0.6.0.

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/index.md](docs/index.md) | Documentation home and reading order |
| [docs/install.md](docs/install.md) | Install on the HY300 Pro: debugging, ADB, system-access grants, HOME role, optional cleanup |
| [docs/guide.md](docs/guide.md) | Using HY300 OS: remote D-pad, Home, quick settings, in-OS system screens, power, themes, ambient, calibration |
| [docs/remote.md](docs/remote.md) | HY300 Remote: LAN and Tailscale, QR connect, push text and photos, HTTP API, security notes |
| [docs/updates.md](docs/updates.md) | In-app OTA updater, release host, publishing your own releases |
| [docs/build.md](docs/build.md) | Build from source: web app, Android APK, release signing, toolchain |
| [docs/development.md](docs/development.md) | Dev setup, D-pad and screenshot harnesses, remote audit, host-JVM tests |
| [docs/architecture.md](docs/architecture.md) | Web app, Kotlin shell, bridge v6, Throw design tokens, performance budgets |
| [docs/customization.md](docs/customization.md) | Themes, Home favorites and widgets, device facts, forking and renaming |
| [docs/troubleshooting.md](docs/troubleshooting.md) | Fixes for setup, ADB, Wi-Fi, Bluetooth, remote and update problems |
| [docs/faq.md](docs/faq.md) | Short answers about hardware, stock features, updates and privacy |
| [toolkit/README.md](toolkit/README.md) | ADB toolkit: install, inventory, system grants, reversible debloat and restore |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development setup, coding conventions, harnesses, PR rules |
| [SECURITY.md](SECURITY.md) | Supported versions, private vulnerability reporting, security model |
| [LICENSE](LICENSE) | MIT license |

## Repository structure

| Path | Role |
| --- | --- |
| `src/` | Vite + React 19 + TypeScript web app: Throw design system (`src/design`), shell and mock bridge (`src/os`), screens (`src/features`), shared UI (`src/ui`), and the HY300 Remote phone page (`src/features/remote/web`) |
| `android/` | Kotlin Android shell: `MainActivity` (Direct Boot HOME), `NativeBridge` / `V5Bridge` (bridge v6), `RemoteService` / `RemoteServer` (foreground `:remote` process), `UpdateManager` / `UpdateCore`, `PowerBridge`, Gradle project |
| `toolkit/` | ADB toolkit (`install.sh`, `provision.sh`, `inventory.sh`, `debloat.sh`, `restore.sh`, `checks.sh`), the protected package lists, and browser harnesses for HY300 Remote |
| `scripts/` | Build, release and test scripts: `android-build.sh`, `publish-update.sh`, `screenshot.mjs`, `verify.mjs`, `wave5-*`, `power-*`, `update-shots.mjs`, `test-update-core.sh` |
| `docs/` | Install, usage, remote, updates, build, development, architecture, customization, troubleshooting and FAQ guides, plus `docs/assets/` (hero and screenshots) |
| `.github/` | CI workflow (`ci.yml`: web typecheck and build, Android debug build, host tests) and issue/PR templates |
| `seams.json` | Machine-readable map of file ownership per workstream, used by `scripts/verify.mjs` |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks (`npm run typecheck`, the D-pad and screenshot harnesses, the host-JVM tests), and the rules that keep the repo healthy: keep dependencies minimal, keep every screen D-pad complete and within the 720p / 1 GB budgets, verify with the harnesses before opening a PR, and never commit signing keys, keystores, remote tokens, personal network details, or unscrubbed device captures. Report vulnerabilities privately through [SECURITY.md](SECURITY.md), never in a public issue.

## License

[MIT](LICENSE) © HY300 OS contributors. HY300 OS is an independent project and is not affiliated with or endorsed by Magcubic, Alwtniet, or Allwinner; HY300 Pro and Android are trademarks of their respective owners. Bundled fonts — Throw Display (a modified Anybody) and Atkinson Hyperlegible Next — are licensed under the SIL Open Font License 1.1; see [src/design/fonts/LICENSE.txt](src/design/fonts/LICENSE.txt).
