# HY300 OS documentation

HY300 OS is a fast, standalone home screen for the Magcubic / Alwtniet **HY300 Pro** projector (Android 14, Allwinner H726, Mali-G31, 1 GB RAM, 1280×720). The interface is a Vite + React 19 + TypeScript app bundled into a small Android WebView shell that registers as the projector's HOME app on top of stock Android — every built-in feature (ScreenCast, keystone, focus, rotation, HDMI input, Wi-Fi and Bluetooth) keeps working.

You can install the signed hosted release from [https://hy300.reeyan.md](https://hy300.reeyan.md), or build and sign it yourself from source. Everything here is MIT licensed; the code lives at [github.com/reeyank/hy300-os](https://github.com/reeyank/hy300-os) — the repo name matches the product name.

## Where do you want to go?

| I want to… | Read |
|---|---|
| Put HY300 OS on my projector | [Install](install.md) |
| Learn the remote, screens and gestures | [Using HY300 OS](guide.md) |
| Control the projector from my phone | [HY300 Remote](remote.md) |
| Update the app or publish my own releases | [Updates and self-hosting](updates.md) |
| Build the web app, the APK, and run the test harnesses | [Build from source](build.md) |
| Contribute code | [Development](development.md) |
| Understand how the pieces fit together | [Architecture](architecture.md) |
| Change themes, defaults, branding, or target another device | [Customization](customization.md) |
| Something is broken | [Troubleshooting](troubleshooting.md) |
| Get the short answers | [FAQ](faq.md) |

## The repo at a glance

| Path | What it is |
|---|---|
| [`src/`](../src) | The web app: shell (`src/os`), design system (`src/design`), screens (`src/features`), components (`src/ui`) |
| [`android/`](../android) | The Android shell: one WebView activity, Kotlin bridges, the remote HTTP server, the OTA installer, Gradle build |
| [`toolkit/`](../toolkit) | ADB scripts to install, grant permissions, take a read-only inventory, and reversibly disable firmware bloat |
| [`scripts/`](../scripts) | Build, verify, screenshot, harness, release-publishing and release-hosting scripts |
| [`seams.json`](../seams.json) | Machine-readable map of which area owns which files, used by `scripts/verify.mjs` |
| [`toolkit/README.md`](../toolkit/README.md) | The installation toolkit reference |

## Quick links

- [README](../README.md) — what HY300 OS is, highlights, and the fastest path to running it
- [CONTRIBUTING](../CONTRIBUTING.md) — how to propose changes and open pull requests
- [SECURITY](../SECURITY.md) — how to report a vulnerability responsibly
- [LICENSE](../LICENSE) — MIT
- [Toolkit README](../toolkit/README.md) — `install.sh`, `provision.sh`, `debloat.sh`, `restore.sh`, `checks.sh`
- [Remote web page sources](../src/features/remote/web) — the phone page served by the projector on port 8787

## Facts at a glance

| | |
|---|---|
| App version | v0.6.0 (versionCode 10) |
| Package id | `app.hy300.os` |
| Android support | Android 8.0+ (minSdk 26); built and tested on Android 14 / SDK 34 |
| Bridge version | 6 (Wi-Fi, Bluetooth, audio, storage, system info, permissions, power, Remote, OTA) |
| Web stack | Vite 8, React 19, TypeScript, zustand 5, lucide-react, clsx, motion (lazy only), uqr |
| Design canvas | 1280×720 CSS px, scaled to the display |
| Remote | `http://<projector-ip>:8787/?t=<token>`, LAN and Tailscale |
| Landing page | `https://hy300.reeyan.md` |
| Update host | `https://hy300-os-releases.exe.xyz/latest.json` |
