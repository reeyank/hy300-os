# Contributing

Thanks for considering a contribution to HY300 OS. Bug reports, documentation fixes, harness improvements, and focused pull requests are welcome.

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm (Vite 8's requirement; CI runs Node 24, the tested version, and `package-lock.json` pins the dependencies).
- JDK 17 and Android SDK platform 34 with build-tools 34.0.0 for Android builds and the host-JVM tests.
- Playwright's Chromium for the D-pad, screenshot, and HY300 Remote harnesses (`npx playwright-core install chromium`). The harnesses read `PLAYWRIGHT_BROWSERS_PATH`; set it if your browsers live somewhere other than the default. You need a real HY300 Pro only for manual on-device checks.

## Setup and checks

```bash
git clone https://github.com/reeyank/hy300-os.git
cd hy300-os
npm install
npm run typecheck                 # tsc --noEmit
npm run build                     # vite build → dist/
npm run dev                       # browser preview with the mock bridge (open the printed local URL, #/home)
npm run shot -- --route home,apps # screenshot the built dist/ (see scripts/screenshot.mjs for flags)
bash scripts/android-build.sh debug   # web build + ./gradlew assembleDebug → .out/apk/hy300-os-debug.apk
bash scripts/android-build.sh release # R8-minified release APK; sign with your own key, see docs/build.md
bash scripts/test-update-core.sh      # host-JVM test for UpdateCore.kt (after a debug build)
bash toolkit/remote/test/run-host-test.sh # host-JVM test for RemoteServer.kt (after a debug build)
node scripts/wave5-dpad.mjs --dist dist      # D-pad/behaviour harness for the in-OS system screens
node scripts/power-dpad.mjs --dist dist      # power controls D-pad/behaviour harness
node scripts/wave5-shots.mjs --dist dist --out <dir>   # screenshot + assertion matrix (720p headless)
node scripts/update-shots.mjs --dist dist --out <dir>  # Software update states and D-pad flow
REMOTE_SAMPLE_PHOTO=/path/to/photo.jpg node toolkit/remote/audit-buttons.mjs  # iPhone-emulation tap audit of HY300 Remote against the mock
```

- The browser preview uses the mock bridge in `src/os/bridge/mock.ts`, so every screen works offline with placeholder data. Arrow keys are the D-pad, Enter is OK, Esc or Backspace is Back, `q` opens Quick settings, and `/` opens Search. Preview query flags include `?perf=low|high`, `?motion=reduced`, and `?power=asleep|no-write`.
- CI runs on Node 24 via [.github/workflows/ci.yml](.github/workflows/ci.yml): `npm run typecheck`, `npm run build`, the Android debug build, `scripts/test-update-core.sh`, and `toolkit/remote/test/run-host-test.sh`.
- Android and desktop builds are independent of any one machine. Signing keys are never in the repo; see [docs/build.md](docs/build.md) and [docs/updates.md](docs/updates.md) for creating your own key and publishing your own releases.
- Deeper guides: [docs/development.md](docs/development.md) for the development workflow and harnesses, [docs/build.md](docs/build.md) for the toolchain, [docs/architecture.md](docs/architecture.md) for how the pieces fit together.

## Project layout

| Path | Role |
| --- | --- |
| `src/` | Vite + React 19 + TypeScript web app: design tokens and themes (`src/design`), shell, router, store, focus system and mock bridge (`src/os`), screens (`src/features`), shared UI (`src/ui`), and the HY300 Remote phone page (`src/features/remote/web`) |
| `android/` | Kotlin Android shell: `MainActivity` (Direct Boot HOME), `NativeBridge` / `V5Bridge` (bridge v6), `RemoteServer`, `UpdateManager` / `UpdateCore`, `PowerBridge`, `WakeActivity`, Gradle build |
| `toolkit/` | ADB toolkit (`install.sh`, `adb/*.sh`, `adb/lists/`), HY300 Remote fixtures and browser harnesses (`toolkit/remote/`), host-JVM remote test |
| `scripts/` | Build, release, and verification scripts: `android-build.sh`, `publish-update.sh`, `screenshot.mjs`, `verify.mjs`, D-pad and screenshot matrices, update and power harnesses, `UpdateCoreTest.java` |
| `docs/` | Guides, architecture, customization, troubleshooting, FAQ, and `docs/assets/` (hero and curated screenshots) |
| `.github/` | CI workflow and issue/PR templates |
| `seams.json` | Machine-readable map of file ownership per workstream, used by `scripts/verify.mjs` |

## Guidelines

- **Keep changes focused and dependencies minimal.** The web app runs on React 19, zustand, lucide-react, clsx, motion (lazy only) and uqr; Playwright is dev-only for the harnesses. Prefer fixing root causes or writing a small local implementation over adding a package, and explain any `package.json` dependency change in the PR.
- **Match the code style around you.** TypeScript/TSX in `src/`, Kotlin in `android/`, POSIX-friendly bash in `toolkit/` and `scripts/`. Keep the bridge contract additive: existing signatures are frozen, and any new native method bumps `BRIDGE_VERSION` in `src/os/bridge/types.ts` and `NativeBridge.kt` and is implemented in `src/os/bridge/mock.ts` so the browser preview keeps working.
- **Follow the Throw design language.** True-black wall, lamp-white type, one Signal blue plane, lamp-plate focus, Throw Display and Atkinson Hyperlegible Next. No glass, gradients, glow, pills, ALL-CAPS, middle dots, or serif italics. Work from `src/design/tokens.css` and [docs/architecture.md](docs/architecture.md); [docs/customization.md](docs/customization.md) covers themes and tokens.
- **Keep every screen D-pad complete.** The IR remote is the primary input: arrows move focus, OK activates, Back returns and restores the previous focus, and focus must be visible from across a room. Respect reduced motion (`?motion=reduced`), and keep copy in plain words with no dead-end errors.
- **Stay inside the 720p and 1 GB budgets.** 1280×720 is the design canvas and the primary target; text must not clip at 720p or 1080p. Screens are lazy-loaded, the first Home paint stays small, no canvas is added to system screens, DOM node counts stay within the harness limits, and the web app makes no external network requests of its own — update, remote, and weather traffic goes through the native bridge or the loopback server only. The harnesses enforce these budgets; if a change needs more, show the numbers in the PR.
- **Treat the updater and remote as security-sensitive.** Keep HTTPS-only APK URLs, manifest size and SHA-256 validation, a fixed signing certificate check for releases, token checks on every remote endpoint (including the page), request size caps, upload magic-byte validation, and the strict CSP. Remote commands must be validated on both the Kotlin and TypeScript sides, and the launcher should only display photos served from `/api/wall/<id>` on the projector itself.
- **Never commit secrets or private data.** No signing keystores, `*.jks`, `*.keystore`, `keystore.properties`, keystore passwords, remote URLs with live `?t=` tokens, Tailscale or LAN IPs of real devices, real Wi-Fi SSIDs or credentials, personal home-directory paths in defaults, or device dumps from your own projector. Use placeholders such as `Home-5G`, `192.168.x.x`, and `100.64.0.x` in mocks, tests, docs, and screenshots, and scrub or re-render any device screenshot before posting it. `HY300_*` environment variables are the supported way to point scripts at your own release host or drive.
- **Keep docs truthful.** Update the README, `docs/`, and `toolkit/README.md` when behavior, flags, or configuration change. Do not include unbacked product claims or stale local-deployment details.
- **Keep automated tests off real hardware.** The D-pad, screenshot, and remote harnesses use the mock bridge and local preview server; host-JVM tests compile and run the pure Kotlin logic alone. Do not add scripts that install, reboot, or drive a real projector from automated tests, and never post to the hosted release host from a pull request. On-device validation is a manual step on your own unit via the toolkit, described in the PR.
- **Open a pull request using the repository template** with what changed, how you verified it (the exact harness commands and their results), and any manual on-device steps. Branch from `main`; do not push directly to `main`.

## Reporting security issues

Do not open a public issue for a vulnerability. Follow [SECURITY.md](SECURITY.md) to report it privately.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
