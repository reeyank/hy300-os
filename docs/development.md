# Development

This page is for contributing code: how the repo is laid out, the design and performance rules, how to add a screen or a bridge method, how to run the harnesses, and the lessons that were expensive to learn. Start with [CONTRIBUTING.md](../CONTRIBUTING.md) for the contribution workflow and [Build from source](build.md) for the toolchain.

## Repository map

```text
src/
  main.tsx, App.tsx          entry, shell mount order
  os/
    store.ts                 zustand store + persisted state (hy300-os:v1)
    router.ts, routes.tsx    hash routes, lazy screen loaders, dock routes, chunk preload
    input.ts, back.ts        key/remote mapping, LIFO BACK handler stack
    perf.ts                  perf tier (low/high), reduced motion, pageActive, useFrameLoop
    Stage.tsx, time.ts       fixed 1280x720 scaled stage, clock helpers
    focus/                   DOM focus engine: Focusable, FocusZone, FocusScope, engine
    bridge/                  native bridge contract (types.ts), client (index.ts), events, mock (mock.ts)
    device/features.ts       built-in projector features and deep-link targets
    apps/                    app catalog, offline brand art, installed-app hook
  design/                    tokens.css, global.css, themes.ts, motion.ts, ThemeController, fonts
  ui/                        shared primitives: Button, ListRow, Plane, Sheet, Slider, Toggle, Dock, Toaster, …
  features/
    home/ apps/ mirror/ ambient/ widgets/ settings/ onboarding/ calibrate/ system/ power/ update/ remote/
android/
  app/src/main/AndroidManifest.xml
  app/src/main/java/app/hy300/os/
    MainActivity.kt, AssetWebViewClient.kt
    NativeBridge.kt (v1–v4), V5Bridge.kt (v5), PowerBridge.kt (v6)
    RemoteServer.kt, AndroidRemoteHost.kt
    UpdateManager.kt, UpdateCore.kt
    BootHomeReceiver.kt, PowerAdminReceiver.kt, WakeActivity.kt
  app/src/main/assets/remote/index.html   generated phone page (see toolkit/remote/build-web.mjs)
  app/build.gradle.kts, settings.gradle.kts, gradle/ wrapper
scripts/                     build, verify, screenshots, D-pad/shot harnesses, OTA publishing + release server
toolkit/                     install.sh, adb/ scripts + lists, remote/ harnesses + host test, docs/adb-setup.md
docs/                        this documentation
seams.json                   file ownership map used by scripts/verify.mjs
index.html, vite.config.ts, tsconfig.json, package.json
```

CI ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) runs `npm run typecheck`, `npm run build`, the Android debug build, `scripts/test-update-core.sh` and `toolkit/remote/test/run-host-test.sh` on Node 24.

## Design rules (Throw v2)

The full art direction lives in [Architecture → Design system](architecture.md#design-system-throw-v2) and in the comments at the top of `src/design/tokens.css`. When you add or change UI:

- **The wall is true black (`--wall`), and it stays unlit.** No gradients, glass, `backdrop-filter`, shadows, glow, textures, or alpha-grey text.
- **Light is for what the user reads or picks.** Text uses the three solid lamp levels (`--lamp`, `--lamp-2`, `--lamp-3`). Focus is the brightest thing on the wall: the lamp plate (inverted lamp fill with black text) via `@/ui` components, or the lit ring/lift for poster and brand tiles.
- **One Signal plane per screen.** `--signal` (and the `Plane` component) is the projector's voice: clock, machine status, projector controls. Never use Signal as text on black. User content lives on black.
- **No glass, gradients, glow, pills, ALL-CAPS, eyebrows, middle dots, or serif italics.** Sentence case everywhere. Radii are 0 for planes, 6 px for plates and buttons, 4 px for switches; only switches are pill-shaped. Lucide icons at 22–28 px.
- **Type:** Throw Display for the projector's voice (clock, big words, titles), Atkinson Hyperlegible Next for everything read. 15 px is the floor, ever. Both fonts are bundled locally; never load a font from the network.
- **Reduced motion:** focus moves never animate. Animate only `transform` and `opacity`, only in response to an action, and only if the change still makes sense at zero duration. Every animation must respect `html[data-motion='reduced']` (the tokens zero out `--dur-*`; `useFrameLoop` renders a single frame).
- **D-pad complete:** every screen must be fully operable with arrows, Enter, Back and Menu. Anything interactive is a `<Focusable>` (or a `@/ui` component built on it) with a stable `focusId` and at least a 44×44 px target on the 720p canvas. Use `<FocusZone>` for rows/grids, `<FocusScope>` for overlays, `useBackHandler` for screen-local BACK handling, and explicit `nav` props only when geometry is not enough. Focus must be visible from across a room.
- **720p first, 1080p also:** the design canvas is fixed at 1280×720 CSS px; never use `vw`/`vh`. Text must not clip at either resolution — the screenshot harnesses test both.
- **Copy:** plain words, sentence case, facts not moods. State facts concretely ("Home-5G", "Off", "12 min ago"). No dead-end errors: tell the user what happened and what to do next.

## Performance and memory budgets

These are enforced by the harnesses and by on-device checks (see [Architecture → Resource budgets](architecture.md#resource-budgets)):

| Budget | Limit |
|---|---|
| Initial JS gzip (shell + home + bridge) | ≤ 120 KB |
| Each lazy route chunk gzip | ≤ 60 KB |
| CSS total gzip | ≤ 30 KB |
| Fonts | ≤ 80 KB total (two local woff2 files) |
| DOM nodes per screen | ≤ 1500 |
| External requests | zero from the web app in preview; only Open-Meteo (Weather, native) and the release host (OTA) in the app |
| Total memory (app + WebView renderer) | ≤ 150 MB PSS target; 180 MB kill switch |
| Cold start to first paint | ≤ 1.5 s |
| Continuous animation | ≤ 1 canvas loop per screen, ≤ 20 fps on tier `low`; Home has none |

Rules of thumb: use `useFrameLoop(cb, fps)` from `@/os/perf` for any continuous animation (it pauses when the app is backgrounded and renders one still frame under reduced motion); keep the initial chunk small by lazy-loading screens and heavy dependencies; prefer CSS transitions and keyframes over animation libraries; lists longer than ~40 items must window or paginate; keep new screens at zero canvas.

## Dependency policy

Dependencies are pinned and deliberately few. **Add a package only when there is no reasonable local implementation, and explain why in the PR.** Every dependency must justify its weight against the 1 GB RAM and chunk budgets.

| Package | Runtime | Where it is used |
|---|---|---|
| `react`, `react-dom` 19 | yes | Everything |
| `zustand` 5 | yes | `src/os/store.ts`, `src/features/remote/store.ts`, settings UI store, app store |
| `lucide-react` | yes | Icons |
| `clsx` | yes | Class name joins |
| `uqr` | yes | Offline QR codes (remote connect overlays, settings) |
| `motion` | yes | Motion helpers in `src/design/motion.ts`; only allowed in lazy route chunks, never in the shell, Home or widgets |

Dev-only: `vite` 8, `@vitejs/plugin-react`, `typescript`, `playwright-core` (harnesses only; no browser downloaded at install), `@types/*`.

On Android there is no AndroidX and no third-party library: the shell uses only the platform SDK and Kotlin stdlib, which keeps the release APK tiny and the build reproducible. Do not add Gradle dependencies.

## How to add a route or screen

1. **Store:** add the id to `RouteId` in `src/os/store.ts`.
2. **Router:** add it to `ROUTES` in `src/os/router.ts` so `#/<id>` and hash sync accept it.
3. **Routes:** add a dynamic import to `loaders` and a `lazy()` entry to `SCREENS` in `src/os/routes.tsx` (only `home` is in the initial chunk). Add it to `DOCK_ROUTES` if the global dock should show on it.
4. **Screen:** create `src/features/<area>/<Name>Screen.tsx` with a default export. Compose from `@/ui` (`Plane`, `ListRow`, `Row`, `Button`, `IconButton`, `Toggle`, `Slider`, `Sheet`, `ScreenHeader`, `Toaster`) and `@/os/focus` (`FocusZone`, `FocusScope`, `Focusable`, `focusById`). Give every focusable a stable `focusId` (`screen-thing`), set `autoFocus` on the first item where appropriate, and register `useBackHandler` if BACK should close a sub-view instead of leaving the route.
5. **Data:** read state through `@/os/store` and device data through `@/os/bridge`. For a screen that needs new native data, follow the bridge rules below (types, client, Kotlin, mock, version bump).
6. **Remote and search (optional):** if the screen should be reachable from HY300 Remote, add it to `ROUTES` in `src/features/remote/commands.ts` and `RemoteServer.kt`, and to `ROUTE_NAMES` in `src/features/remote/web/remote.js`, then run `node toolkit/remote/build-web.mjs`. If it belongs in Search, add a result to `src/features/apps/searchIndex.ts`. If it is a built-in projector feature, wire it in `src/os/device/features.ts` (`IN_OS`).
7. **Preview states (optional):** if screenshots need to show alternative states, add a `?sim=`-style preview param or a mock scenario, and document it in [Architecture → Mock bridge and preview states](architecture.md#mock-bridge-and-preview-states).
8. **Verify:** add the route to the right seam's `routes` in `seams.json` if you use `npm run verify -- --seam <id>`, and add or extend a harness scenario (`scripts/wave5-dpad.mjs`, `scripts/wave5-shots.mjs`, `scripts/power-dpad.mjs`, `scripts/power-shots.mjs`, `scripts/update-shots.mjs`, `scripts/screenshot.mjs --route <id>`). Check both 1280×720 and 1920×1080, D-pad in every direction, BACK and focus restore, reduced motion, and the budgets.

## Bridge compatibility rules

`window.Hy300Native` is the contract between the web app and whatever shell version is installed on the projector. Users can run an older shell with a newer web bundle or the reverse, so the contract is strictly **additive**:

- **Existing signatures are frozen.** Never rename, remove or change the parameters/return shape of a raw method or an event payload. If new information is needed, add a new method or a new optional field.
- **Every new raw method is optional in TypeScript** (`method?(): string` in `RawNativeBridge`). The `native.*` wrapper must check for its presence and return a sensible fallback (neutral state or a plain error message) when an older shell lacks it — see how `native.power.*` and `native.checkForUpdate` do this.
- **Bump the version.** Adding raw methods means incrementing `BRIDGE_VERSION` in **both** `src/os/bridge/types.ts` and the companion object in `NativeBridge.kt`. Document the version in the table in `types.ts` and in [Architecture → Native bridge](architecture.md#native-bridge).
- **Primitives only across the boundary.** `@JavascriptInterface` accepts/returns strings, booleans, numbers and void. Structured values are JSON strings; parse them with the safe `parse()` helper in `src/os/bridge/index.ts`, and never let a Kotlin bridge method throw across the boundary (wrap in try/catch and return a JSON error/neutral payload).
- **Events:** add the new type to `NativeEventType` in `types.ts`, emit it with `activity.emit(type, JSONObject)` in Kotlin, and handle it in `onNativeEvent` consumers. Every subscription must be cleaned up when its component unmounts.
- **Mock parity is mandatory.** `src/os/bridge/mock.ts` must implement every raw method and event with realistic, typed data and state transitions that match the real shell, so preview, screenshots and D-pad harnesses exercise the same code paths. Keep mock data generic (no real SSIDs, IPs, tokens or personal paths — use `Home-5G`, `192.168.x.x`, `100.64.0.x`, `preview-token-…`).
- **Test the old-shell path.** New screens that depend on a new bridge method must render usefully (and say plainly what to do) on a shell that lacks it. `scripts/update-shots.mjs` has an old-shell (bridge v3) test you can copy.
- **Security-sensitive additions:** validate URLs (HTTPS only where the shell downloads), sizes, paths and command shapes on the Kotlin side, keep tokens out of logs, and re-validate on the TypeScript side for remote commands. The remote server and updater rules are described in [Architecture](architecture.md) and [CONTRIBUTING.md](../CONTRIBUTING.md).

## Running the harnesses

```bash
npm run typecheck
npm run build
npm run verify -- --seam shell --out .out/verify --no-shots   # seam-scoped typecheck + private build
node scripts/screenshot.mjs --dist dist --route home,apps --theme ember
node scripts/wave5-dpad.mjs --dist dist
node scripts/power-dpad.mjs --dist dist
node scripts/wave5-shots.mjs --dist dist --out .out/wave5-shots
node scripts/power-shots.mjs --dist dist --out .out/power-shots
node scripts/update-shots.mjs --dist dist --out .out/update-shots
bash toolkit/remote/test/run-host-test.sh               # after a debug Android build
bash scripts/test-update-core.sh                        # after a debug Android build
REMOTE_SAMPLE_PHOTO=/path/to/photo.jpg node toolkit/remote/audit-buttons.mjs
node toolkit/remote/launcher-check.mjs --dist .out/web-android
```

- **Offline rule:** `screenshot.mjs` and the shot/D-pad harnesses serve the build from `https://appassets.androidplatform.net/assets/www/` and block every other request; any external request or page error fails the run.
- **Dist argument:** the D-pad and shot harnesses need a built web app (`dist/` from `npm run build`, or whatever `--dist` points to).
- **Live remote audit:** `node toolkit/remote/audit-buttons.mjs --url 'http://<projector-ip>:8787/?t=<token>' --apps 3` taps every control in the phone page against a real projector in iPhone emulation (use `--apps N` to limit how many apps are launched on the 1 GB device). Run it only on a projector you own; the mock mode (no `--url`) is the default and is safe everywhere.
- **On-device:** `bash toolkit/adb/checks.sh --ip <projector-ip>` measures cold start, memory, WebView, grants and Direct Boot home, and can log remote keycodes (`--keys 20`). It restarts HY300 OS but changes no settings.
- **What each harness checks** is listed in [Build → Test and verification harnesses](build.md#test-and-verification-harnesses).

## Coding conventions

- **TypeScript:** strict mode with `noUnusedLocals` and `noUnusedParameters`. Import through the `@/` alias. Keep bridge access behind `native.*`; components never touch `window.Hy300Native` directly. Default-export screens; named-export shared helpers. Clean up event listeners, timers and `onNativeEvent` subscriptions in effect cleanups.
- **Styles:** one CSS module per feature area (`*.module.css`), values from the design tokens in `src/design/tokens.css` (`var(--...)`). No raw hex colors in components unless it is brand art; no `vw`/`vh`; no inline styles for anything a token covers. Class names join with `clsx`.
- **Kotlin:** official style, no AndroidX, no third-party libraries. Keep bridge methods small and defensive; do UI work on the main thread (`runOnUiThread`), do I/O on the worker pools (`UpdateManager`, `RemoteServer`), log through `MainActivity.TAG`. Pure logic that can be tested on a host JVM (like `UpdateCore`) belongs in its own object with no Android imports.
- **Bash (`scripts/`, `toolkit/`):** `set -euo pipefail`, quote variables, POSIX-friendly where practical. Everything machine-specific is an environment variable with a safe default (`ANDROID_HOME`, `JAVA_HOME`, `HY300_SIGN_DIR`, `HY300_SIGNING`, `HY300_WEB_OUT`, `HY300_PUBLIC_BASE`, `HY300_CERT_SHA256`, `HY300_TOOLKIT_OUT`, `ADB`, `PLAYWRIGHT_BROWSERS_PATH`, …). Scripts must never hard-code a personal path, IP, host or token — use placeholders in comments and examples.
- **Node scripts:** ESM `.mjs`, Node 20+, no new npm packages; `playwright-core` is dev-only.
- **Text:** user-facing copy follows the Throw writing rules (plain words, sentence case, no ALL-CAPS). Comments explain *why*, not *what*, and match the surrounding files.

## Commits and pull requests

Follow [CONTRIBUTING.md](../CONTRIBUTING.md) and the [pull request template](../.github/PULL_REQUEST_TEMPLATE.md):

- Branch from `main`; do not push directly to `main`.
- Keep changes focused and reviewable. One logical change per commit; write commit subjects in the imperative ("fix(power): …", "feat(remote): …", "docs: …") like the history does.
- Before opening a PR: `npm run typecheck`, `npm run build`, the relevant harnesses, and for Android changes a debug build (plus the two host-JVM tests if you touched `UpdateCore.kt` or `RemoteServer.kt`). Say exactly which commands you ran and what they reported.
- Never commit keystores, `keystore.properties`, signing passwords, live remote URLs with tokens, real device IPs, real Wi-Fi SSIDs, device dumps (`toolkit/out/` is gitignored), or personal home-directory paths. Use placeholders (`Home-5G`, `192.168.x.x`, `100.64.0.x`).
- Automated tests must stay off real hardware and must never publish to the hosted release host from a pull request.
- Security reports go through [SECURITY.md](../SECURITY.md), not public issues.

## Hard-won lessons and caveats

These cost real debugging time on the HY300 Pro; keep them in mind before changing related code.

- **Never read `/sys/class/prj/bl_duty`.** That vendor lamp node is not a safe thing to poll. Brightness goes through the public bridge (`setBrightness` → window brightness and `Settings.System.SCREEN_BRIGHTNESS` with `WRITE_SETTINGS`); standby and wake go through the paths in `PowerBridge.kt`.
- **Standby is not `lockNow()`.** On the HY300 Pro `DevicePolicyManager.lockNow()` is a no-op (`lockscreen.disabled=1`) and `GLOBAL_ACTION_LOCK_SCREEN` does not start the vendor nap. Standby instead shortens `Settings.System.SCREEN_OFF_TIMEOUT`; PowerManagerService clamps it to `config_minimumScreenOffTimeout` (10 s on this firmware) before Dreaming begins and the vendor hook (`persist.screenoff.enable=1`) turns the lamp off via `PrjScreen.set_led_power(3, 0)`. That is why Shut off takes up to ~10 s and why the watchdog restores the saved timeout after a wake by any route, after a 15 s grace, or after a reboot in standby.
- **`WRITE_SETTINGS` is required for Shut off** (as the `WRITE_SETTINGS` app-op granted by `provision.sh`). The device admin (`PowerAdminReceiver`, force-lock only) is optional. A firmware that does not expose the "Modify system settings" screen needs the provisioning script.
- **`REQUEST_INSTALL_PACKAGES` must stay declared.** PackageInstaller's install prompt refuses to appear for an app targeting O+ without it, even when the app is only updating itself. Removing it breaks in-app updates with a silent failure.
- **Direct Boot matters for HOME.** `MainActivity` is `directBootAware`, so the system starts it as HOME before user 0 is unlocked; anything that needs credential-encrypted storage (WebView, SharedPreferences with the remote token, the remote server) must wait for `ACTION_USER_UNLOCKED`. Provisioning must set both the preferred HOME activity (`cmd package set-home-activity`) and the HOME role holder (`cmd role add-role-holder`), because Direct Boot resolution uses the role holder. `BootHomeReceiver` is only a one-shot safety net after `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED`.
- **Never `file://`.** The app is served from the virtual origin `https://appassets.androidplatform.net/assets/www/` via `shouldInterceptRequest`, which is what makes ES modules, localStorage and local fonts work. The screenshot script emulates the same origin, so preview and device behave the same.
- **The WebView renderer can be reclaimed** while another app (Netflix) is in front. The shell rebuilds it on resume; JS must stop its loops on `pause` and restart on `resume`, and the remote command queue covers commands that arrive while the handler is down.
- **Cleartext is loopback-only.** `network_security_config.xml` blocks HTTP except `127.0.0.1`/`localhost`, and WebView mixed content is allowed only because the photo wall loads from the projector's own loopback server. Remote page traffic from a phone is plain HTTP on the LAN/tailnet by design; do not add other cleartext endpoints.
- **Remote commands are validated twice** (Kotlin `RemoteServer.validateCommand` normalizes and rejects; `src/features/remote/commands.ts` re-checks). The photo overlay may only load `/api/wall/<id>` on loopback, which is why `showPhoto` is rewritten server-side to the tokenized loopback URL.
- **The remote page is generated.** `android/app/src/main/assets/remote/index.html` is built from `src/features/remote/web/` by `node toolkit/remote/build-web.mjs`; edit the sources, not the bundle.
- **Weather only fetches in the native app.** `src/features/widgets/weather.ts` uses Open-Meteo (geocoding + forecast, no key) when `isNative`; in the browser preview the widget shows a deterministic sample and the offline harnesses would fail if the page touched the network.
- **`org.json` is an Android stub on the host JVM.** `RemoteServer.kt` carries its own small `RemoteJson` reader/writer so the host test needs nothing extra; `UpdateCoreTest` fetches the real `org.json` jar into `.out/test-cache/` once.
- **Vendor package ids are best-effort.** `src/os/device/features.ts`, the manifest `<queries>` and the toolkit lists are based on public teardowns of the HY300 Pro firmware family. Run `toolkit/adb/inventory.sh` on your unit and adjust candidates there; every feature list ends in a label match or a stock panel so an unknown firmware still lands somewhere useful.
- **Keep the stock launcher and built-ins.** Never uninstall or disable ScreenCast, HDMI input, keystone/focus, Settings, WebView or the stock launcher. `debloat.sh` checks `lists/keep.txt` even if a debloat list names a package.
- **Theme ids and storage keys are persisted user data.** `hy300-os:v1`, `aurora`/`ember`/`mono`/`tide`, and the `--accent*` lock in `tokens.css` exist for compatibility with settings saved by earlier builds; do not rename them in passing.
