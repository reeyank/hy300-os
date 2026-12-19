# Architecture

HY300 OS is two programs in one APK (`app.hy300.os`):

1. **A web app** — Vite + React 19 + TypeScript in `src/`, built to `dist/` and bundled into the APK as `assets/www/`.
2. **A small Android shell** — Kotlin in `android/app/src/main/java/app/hy300/os/`, with no AndroidX and no third-party libraries. It hosts one full-screen `WebView`, exposes the device through a JSON bridge, runs an embedded HTTP server for HY300 Remote, and installs its own updates in place.

The launcher registers as a `HOME` activity over stock Android. It never replaces firmware and never removes the stock launcher, ScreenCast, Settings, or the system WebView; every built-in projector feature is still reachable through deep links into the vendor apps and settings that own it.

## Target hardware

| | Magcubic / Alwtniet HY300 Pro |
|---|---|
| OS | Android 14 (SDK 34), stock firmware |
| SoC / GPU | Allwinner H726, 4× Cortex-A53, Mali-G31 |
| RAM / storage | 1 GB RAM / 8 GB |
| Panel | 1280×720 native, 16:9 |
| Input | IR remote (D-pad, OK, Back, Home, Menu, Volume), USB/Bluetooth keyboard, air mouse |
| Built-ins kept | ScreenCast (AirPlay/Miracast/DLNA), HDMI/USB input, keystone/focus/rotation, Wi-Fi, Bluetooth, speakers |

The project's minimum is Android 8.0 (minSdk 26); the build targets SDK 34 and is tuned for this hardware.

## System overview

```mermaid
flowchart LR
  subgraph Android["Android 14 (stock firmware, untouched)"]
    SC["Stock ScreenCast"]
    KS["Keystone / focus / rotation"]
    IN["HDMI / USB input"]
    ST["Android Settings"]
    APPS["YouTube, Netflix, …"]
    subgraph APK["app.hy300.os (HOME + LAUNCHER + LEANBACK_LAUNCHER)"]
      MA["MainActivity (launcher process)<br/>1 WebView, immersive, directBootAware"]
      AW["AssetWebViewClient<br/>https://appassets.androidplatform.net/assets/www/*<br/>/_native/icon|banner/&lt;pkg&gt;.png"]
      NB["NativeBridge + V5Bridge + PowerBridge<br/>window.Hy300Native"]
      UP["UpdateManager + UpdateCore<br/>PackageInstaller, SHA-256"]
      RS["RemoteService (:remote foreground process)<br/>RemoteServer :8787 + AndroidRemoteHost + PowerBridge"]
      BR["BootHomeReceiver · PowerAdminReceiver · WakeActivity"]
      MA --> AW
      MA --> NB
      MA --> UP
      MA --> BR
      MA -->|"startForegroundService"| RS
      RS -.->|"ACTION_REMOTE_COMMAND intent"| MA
    end
  end

  subgraph Web["Web app (bundled in assets/www)"]
    SH["Shell: Stage 1280×720 · hash router · D-pad focus engine · Dock · overlays"]
    FE["Screens: home · apps · search · mirror · ambient · settings · onboarding · calibrate · wifi · bluetooth · sound · storage"]
    BRG["src/os/bridge<br/>native.* promises, mock bridge, events"]
    DV["src/os/device<br/>SYSTEM_FEATURES deep links"]
    SH --> FE --> BRG & DV
    BRG --> NB
    DV --> NB
  end

  NB -->|"launch / deep link"| SC & KS & IN & ST & APPS
  PHONE["Phone browser<br/>HY300 Remote"] -->|"HTTP + per-install token<br/>LAN or Tailscale"| RS
  HOST["Release host<br/>https://hy300-os-releases.exe.xyz"] -->|"HTTPS latest.json + APK"| UP
```

## The web app (`src/`)

### Build and entry

- **Vite 8** with `@vitejs/plugin-react`, `base: './'`, build target `chrome80`, CSS target `chrome80`, `sourcemap: false`, `@` aliased to `src/`, `chunkSizeWarningLimit: 400` (`vite.config.ts`).
- **TypeScript** strict, `noUnusedLocals`, `noUnusedParameters`, JSX `react-jsx`.
- `index.html` boots `src/main.tsx`, which installs hash sync, focus memory, key input and performance guards, then renders `<App />` in `StrictMode`.
- `src/App.tsx` mounts the shell inside `<Stage>`: `ThemeController`, `ScreenHost`, `ShellDock`, `QuickSettings`, `Toaster`, `IdleWatcher`, `FirstRun`, `RemoteOverlays`. `preloadScreens()` warms lazy chunks when the browser is idle so the first navigation is instant.

### Stage, routes and navigation

- **Stage** (`src/os/Stage.tsx`) is a fixed **1280×720 CSS px** design canvas scaled to the viewport and letterboxed. On the HY300 Pro (1280×720 viewport) the scale is exactly 1 and no transform is applied. The user's "Fit to wall" setting (`settings.overscan`, 0–0.08) shrinks the scale slightly so projector overscan never crops edges. Components never size things in `vw`/`vh`.
- **Routes** (`src/os/store.ts`, `src/os/routes.tsx`, `src/os/router.ts`) are hash routes: `#/home`, `#/apps`, `#/search`, `#/mirror`, `#/ambient`, `#/settings`, `#/onboarding`, `#/calibrate`, `#/wifi`, `#/bluetooth`, `#/sound`, `#/storage`. Route params ride in the query string (`#/settings?section=display`).
- **Home is in the initial chunk**; every other screen is a `React.lazy` chunk loaded on demand (smaller boot on 1 GB RAM). `ScreenHost` keeps a `<Suspense>` boundary and retries `restoreRouteFocus` for up to ~1 s while a lazy screen mounts.
- **Navigation stack:** `useOs.navigate(id, params, { replace, reset })` pushes onto a stack capped at 16 entries; `back()` closes an overlay, then pops the stack, then falls back to home. `useBackHandler` in `src/os/back.ts` is a LIFO stack of screen-local BACK handlers (sheets, sub-pages) that run before the router.
- **Dock** (`ShellDock` in `App.tsx`, primitives in `src/ui/Dock.tsx`) shows on `DOCK_ROUTES`: home, apps, search, mirror, settings.
- **Overlays** are global: `quick-settings` (opened by remote MENU or `q`), the connect-with-your-phone QR wall, the remote announcement and photo overlays.

### D-pad focus engine

`src/os/focus/` is a DOM-based spatial focus engine built for remotes, not for touch:

- Anything with `[data-focusable]` inside the active scope is a candidate. `<Focusable>` is the single primitive for anything the remote can land on (button, row, tile); minimum target 44×44 px on the 720p canvas.
- `<FocusScope>` (overlays, modals) traps focus inside the newest scope. `<FocusZone>` groups items (rows, grids, the dock) and remembers the last focused item per zone; `restoreRouteFocus` remembers the last focused item per route.
- Geometry picks the nearest neighbour in a direction; explicit `data-nav-*` neighbours override it (`nav` prop). Scrolling containers marked `data-scroll="x|y|both"` reveal the focused item.
- Keyboard mapping in `src/os/input.ts`: arrows = D-pad, Enter = OK, `Escape`/`GoBack`/`BrowserBack`/`Backspace` = BACK, `ContextMenu` (remote MENU, keyCode 82) or `q` = quick settings, `/` = search. The native shell delivers BACK as a `back` event and HOME-while-home as a `home` event.
- Focus visuals never animate; only press feedback and poster-tile lift use transforms (`src/design/global.css`).

### State

`src/os/store.ts` is one zustand 5 store wrapped in `persist` (`localStorage` key `hy300-os:v1`, version 1). Persisted: `profile`, `settings`, `favorites`, `recents`, `widgets`. Runtime only: route, stack, overlay, perf tier, reduced motion, page-active flag, last input time. Defaults:

| Setting | Default |
|---|---|
| `theme` | `aurora` (Signal) |
| `reduceMotion` | `system` (follows `prefers-reduced-motion`) |
| `perf` | `auto` (picks `low` on the projector) |
| `clock24h` / `tempUnit` | `false` / `f` |
| `overscan` | `0` |
| `screensaverMinutes` | `10` (`0` = never) |
| `ambientStyle` | `clock` |
| `sounds` | `false` |
| `weatherPlace` | `New York` |
| Favorites | YouTube TV, Netflix, Prime Video, Disney+, Spotify TV, Plex |
| Widgets | `clock`, `mirror-status`, `up-next` |

Profile defaults are generic (`name: "Friend"`, `deviceName: "Friend's Projector"`) and are renamed on first run in onboarding or Settings → Personalize.

### Design system (Throw v2)

The visual system (`src/design/`) is called **Throw**: a projector throws light into a dark room, so the wall stays unlit and light is spent only on what you read or pick.

- **Tokens** (`src/design/tokens.css`, `global.css`): true-black `--wall`; three lamp levels `--lamp`, `--lamp-2`, `--lamp-3` for primary, secondary and meta text; `--ash*` for unlit structure; one **Signal** color (`--signal`, the deep blue of the projector's own no-signal screen) used as a fill for the machine's plane, never as text on black. No gradients, no glass or backdrop blur, no shadows, no glow, no pill shapes, no tracked ALL-CAPS labels, no eyebrows, no serif italics. Sentence case everywhere; 15 px type floor.
- **Fonts** are bundled latin subsets (local files, no network): **Throw Display** (a modified, renamed version of Anybody — width axis pinned at 110, weights 300–700; OFL) for the projector's voice — clock, big words, titles — and **Atkinson Hyperlegible Next** (OFL, Braille Institute) for everything read. Licenses are in `src/design/fonts/LICENSE.txt`. Total ≈ 56 KB.
- **Themes** (`src/design/themes.ts`): three lights — `aurora` ("Signal", projector blue on black), `ember` ("Tungsten", warm), `mono` ("Daylight", no color) — plus a hidden `tide` id kept as a copy of Signal for settings persisted before v2. `ThemeController` writes each theme's `--theme-*` custom properties onto `<html>`; `tokens.css` reads them. Focus stays lamp in every theme.
- **Motion** (`src/design/motion.ts`, tokens `--dur-*`, `--ease-*`): D-pad focus moves are instant. Only transforms and opacity animate, and only what answers an action (press, open, confirm). Reduced motion zeroes the durations and skips canvas animation.

### Screens and features (`src/features/`)

| Area | Files | What it does |
|---|---|---|
| `home` | `HomeScreen.tsx`, `ProjectorPlane.tsx` (Signal plane: clock, greeting, live projector controls, widgets), `AppList.tsx` (big-word favorites and recents on black) | The hero screen, with a one-time "lamp warm-up" reveal per app start |
| `apps` | `AppsScreen.tsx`, `SearchScreen.tsx`, `AppMenu.tsx`, `Keyboard.tsx`, `searchIndex.ts` | Installed-app hub with offline brand art (`src/os/apps/catalog.ts`, 30 known apps with TV/phone package ids), category index, on-screen keyboard, fuzzy search across apps, features, settings, themes and web |
| `mirror` | `MirrorScreen.tsx`, `Hub.tsx`, `GuideView.tsx`, `guides.ts`, `Qr.tsx` | Mirroring hub: receiver status, one-tap ScreenCast launch, per-sender guides (iPhone, Mac, Android, Windows), offline QR |
| `ambient` | `AmbientScreen.tsx`, `IdleWatcher.tsx`, `BeamSky.tsx`, `art.ts`, `useWake.ts` | Screensaver styles Clock / Projector light / Film stills with burn-in drift; any key wakes back to the previous route; idle timer starts it after `screensaverMinutes` |
| `widgets` | `registry.tsx`, `ClockWidget`, `MirrorWidget`, `UpNextWidget`, `SystemWidget`, `WeatherWidget`, `FocusTimerWidget`, `WidgetPreview` | Words-only widgets on the home Signal plane: Today, Mirroring, Up next, Storage, Weather, Focus timer. Weather uses Open-Meteo (keyless) only in the native app, cached 20 minutes; the preview shows a deterministic sample and never touches the network |
| `settings` | `SettingsScreen.tsx` (8 sections: Personalize, Display, Home, Ambient, Projector, Network, Remote, System), `QuickSettings.tsx`, `sections/*`, `TextEditSheet`, `ThemePreview` | Everything from theme and favorites to brightness, overscan, performance, motion, network, remote QR, software update, power and About |
| `onboarding` | `OnboardingScreen.tsx`, `FirstRun.tsx` | First-run gate: three counted steps (welcome, pick light, set home) then done |
| `calibrate` | `CalibrateScreen.tsx`, `patterns/*` | Full-screen focus, alignment grid, greyscale and color-bar test patterns |
| `system` | `WifiScreen`, `BluetoothScreen`, `SoundScreen`, `StorageScreen`, `AppDetailsSheet`, `AboutDetailsSheet`, `useSystem.ts` | In-OS system screens over bridge v5 |
| `power` | `PowerControls.tsx`, `usePower.ts` | Shut off (standby) and Power on rows, confirm and setup sheets, in settings and quick settings |
| `update` | `SoftwareUpdate.tsx`, `updateStore.ts` | Settings → System → Software update: check, download %, install, result; state lives outside React so it survives navigation |
| `remote` | `RemoteOverlays.tsx`, `ConnectOverlay.tsx`, `commands.ts`, `state.ts`, `store.ts`, `remoteInfo.ts`, `web/*` | Launcher side of HY300 Remote: command handler, state publisher, announcement/photo/connect overlays; the phone page sources |

### Device deep links (`src/os/device/features.ts`)

`SYSTEM_FEATURES` describes the built-in projector features that must keep working: `screencast`, `input-source`, `projector-settings`, `wifi`, `bluetooth`, `sound`, `display`, `settings`, `files`, `play-store`, `stock-launcher`. Each has an ordered list of targets (exact package, explicit intent, settings panel, label regex, HDMI port extra, or "the first non-HY300 OS HOME activity"). `resolveFeature()` tries them against the installed app list and `canLaunch()`; `launchFeature()` executes the first that works and records a recent. On bridge v5+, `wifi`, `bluetooth`, `sound` and `display` are routed **in-OS** to the dedicated screens instead of stock Android settings. Package candidates cover several HY300-family firmwares and always end in a label match or a stock panel, so an unknown firmware still lands somewhere useful. `toolkit/adb/inventory.sh` records the packages actually present on your unit.

## Native bridge

### Contract

Android injects a single JavaScript interface, `window.Hy300Native`, into the WebView. `@JavascriptInterface` methods can only take and return primitives, so every structured value crosses the boundary as a **JSON string**. Web code never touches `window.Hy300Native` directly; it imports `native` from `@/os/bridge` (`src/os/bridge/index.ts`), which:

- parses JSON with safe fallbacks,
- wraps every call in a Promise that never throws (errors are logged and a fallback value is returned),
- hides the difference between shell versions when a newer raw method is missing,
- falls back to a browser **mock bridge** (`src/os/bridge/mock.ts`) when `window.Hy300Native` is absent.

The contract lives in `src/os/bridge/types.ts`. `BRIDGE_VERSION` is **6** and is reported by `getInfo().bridgeVersion` and in About. Native pushes events into JS with `window.__hy300NativeEvent(type, json?)` (`src/os/bridge/events.ts`), consumed through `onNativeEvent(type, handler)`.

### Versions

Existing raw signatures are frozen. New methods are always **optional** on the TypeScript side (`method?(): string`) so an older installed shell keeps working; `native.*` returns a documented fallback or a plain error message instead of crashing.

| Version | Release | Raw `window.Hy300Native` methods added | Events added |
|---|---|---|---|
| v1 | base | `getInfo`, `getStatus`, `listApps`, `launchApp`, `launchIntent`, `canLaunch`, `openUrl`, `openSettings`, `openWifiSettings`, `setHome`, `isDefaultHome`, `setBrightness`, `setVolume`, `setKeepScreenOn`, `log` | `back`, `home`, `resume`, `pause`, `packages-changed`, `network-changed`, `trim-memory`, `key` |
| v2 | shell hardening | `listTvInputs`, `listHomeApps`, `openStockHome`, `getMemoryUsage`; `IntentSpec.flags`; `key` payload gains `scanCode` | — |
| v3 | HY300 Remote | `getRemoteInfo`, `remotePublishState`, `remoteReady` | — |
| v4 | OTA self-update | `checkForUpdate`, `installUpdate` | `update` |
| v5 | in-OS system screens | `getWifiState`, `scanWifi`, `openWifiPanel`, `getBluetoothState`, `scanBluetooth`, `stopBluetoothScan`, `pairBluetooth`, `requestBluetoothEnable`, `openBluetoothSettings`, `getAudioState`, `setAudioMuted`, `playTestSound`, `getStorageState`, `getSystemInfo`, `getPermissionState`, `requestPermission` | `wifi-scan`, `bluetooth-state`, `bluetooth-scan`, `bluetooth-bond`, `permission-result` |
| v6 | power controls | `getPowerState`, `powerShutOff`, `powerWake`, `powerRequestWrite` | `power-state` |

`NativeBridge.kt` (companion `BRIDGE_VERSION = 6`) owns v1–v4 and delegates v5 to `V5Bridge.kt` and v6 to `PowerBridge.kt`. Methods run on the WebView's JavaBridge thread; UI work hops to the main thread.

### Client namespaces (`native.*`)

| Namespace | Client | Raw interface |
|---|---|---|
| — | `native.getInfo/getStatus/listApps/launchApp/launchIntent/canLaunch/openUrl/openSettings/openWifiSettings/setHome/isDefaultHome/setBrightness/setVolume/setKeepScreenOn/listTvInputs/listHomeApps/openStockHome/getMemoryUsage/log` | `window.Hy300Native` flat methods |
| — | `native.getRemoteInfo/remotePublishState/remoteReady` | same |
| update | `native.checkForUpdate()`, `native.installUpdate(url, sha256)` + `update` events | `checkForUpdate`, `installUpdate` |
| `wifi` | `native.wifi.getState()`, `.scan()`, `.openPanel()` | `getWifiState`, `scanWifi`, `openWifiPanel` |
| `bluetooth` | `native.bluetooth.getState()`, `.scan()`, `.stopScan()`, `.pair(address)`, `.requestEnable()`, `.openSettings()` | `getBluetoothState`, `scanBluetooth`, `stopBluetoothScan`, `pairBluetooth`, `requestBluetoothEnable`, `openBluetoothSettings` |
| `audio` | `native.audio.getState()`, `.setVolume()`, `.setMuted()`, `.testSound()` | `getAudioState`, `setVolume`, `setAudioMuted`, `playTestSound` |
| `storage` | `native.storage.getState()` | `getStorageState` |
| `system` | `native.system.getInfo()` | `getSystemInfo` (synthesized from `getInfo`/`getStatus` on an older shell) |
| `permissions` | `native.permissions.getState()`, `.request('wifi' \| 'bluetooth')` | `getPermissionState`, `requestPermission` |
| `power` | `native.power.getState()`, `.shutOff()`, `.wake()`, `.requestWrite()` | `getPowerState`, `powerShutOff`, `powerWake`, `powerRequestWrite` |

### Events

`back` (remote BACK; the shell never finishes itself), `home` (HOME while already home), `resume`, `pause`, `packages-changed`, `network-changed`, `trim-memory` (`{level}`), `key` (`KeyEventPayload {keyCode, name, scanCode?}` for keys the shell does not consume), `update` (`UpdateEventPayload`), `wifi-scan`, `bluetooth-state`, `bluetooth-scan`, `bluetooth-bond`, `permission-result`, `power-state` (`PowerState`).

`onPause` emits `pause` *before* calling `webView.onPause()` and `pauseTimers()`, so JS can stop its loops and the launcher idles at ~0 CPU while Netflix is in front. `onResume` reverses it and emits `resume`.

### Mock bridge and preview states

Outside Android, `createMockBridge()` mirrors the HY300 Pro so every screen renders real-looking state in a desktop browser and in screenshots. The mock is deterministic, stores its knobs in `localStorage` under `hy300-os:mock:*`, and turns side effects into `hy300:mock-action` DOM events that `Toaster` shows as toasts. There is no network access in preview except where deliberately gated (the Weather widget uses its sample, and `screenshot.mjs` fails the run if any non-local request is attempted).

Preview-only query flags and params (ignored on the projector):

| Flag / param | Values | Effect |
|---|---|---|
| `?perf=` | `low` \| `high` | Force the performance tier |
| `?motion=` | `reduced` | Force reduced motion |
| `?power=` | `asleep` \| `no-write` (`no-admin` also accepted) | Power state shown in settings, quick settings and the remote preview |
| `?update=` | `up_to_date` (default) \| `available` \| `error` \| `install_error` | Software update scenario |
| `#/wifi?sim=` | `off`, `noperm`, `error`, `throttled`, … | Force a Wi-Fi screen state |
| `#/bluetooth?sim=` | `off`, `noperm`, `pairing`, `empty`, … | Force a Bluetooth screen state |
| `#/sound?sim=` | `fixed`, `usb`, `nooutputs`, `unavailable` | Force an audio state |
| `#/storage?sim=` | `low`, `nousage`, `nousb`, `unavailable` | Force a storage state |
| `#/mirror?sim=` | `missing` \| `offline` \| `checking` | Force a receiver/network state |
| `#/mirror?guide=` | `iphone` \| `mac` \| `android` \| `windows` | Open a sender guide |
| `#/ambient?style=&preview=widgets&still=1` | `clock`, `aurora`, `gallery` | Ambient style, widget preview, frozen frame |
| `#/settings?section=&advanced=1&details=1` | section id | Deep-link a settings section / sheet |
| `#/apps?preview=&category=`, `#/search?q=`, `#/onboarding?step=`, `#/calibrate?pattern=` | — | Screen params |
| `localStorage['hy300-os:remote:mock']` or `window.__hy300RemoteMock` | `tailscale`, `wifi`, `off`, `empty`, `missing`, `loading`, `error` | Force a remote-connect state |

## Android shell (`android/`)

The shell is a single-module Gradle project: AGP 8.7.3, Kotlin 2.0.21, Gradle wrapper 8.9, `namespace`/`applicationId` `app.hy300.os`, compileSdk/targetSdk 34, minSdk 26, Java/Kotlin target 17, no AndroidX. Release builds enable R8 (`isMinifyEnabled`) and `isShrinkResources`; `proguard-rules.pro` keeps `@JavascriptInterface` members of `NativeBridge`. `versionCode`/`versionName` come from Gradle properties (defaults `11` / `0.6.1`).

### MainActivity and AssetWebViewClient

- One `<activity .MainActivity>`: `singleTask`, `stateNotNeeded`, `excludeFromRecents`, `resumeWhilePausing`, `directBootAware`, wide `configChanges`, immersive full-screen. Intent filters: `MAIN` + `LAUNCHER` + `LEANBACK_LAUNCHER`, and `MAIN` + `HOME` + `DEFAULT`.
- Black window and black container from the first frame (`Theme.Hy300OS`, splash mark on Android 12+). The WebView is created `INVISIBLE` and revealed by `AssetWebViewClient.onPageCommitVisible` (or a 2.5 s timeout), so boot never flashes white.
- `AssetWebViewClient.shouldInterceptRequest` serves the bundled app from a **virtual https origin**: `https://appassets.androidplatform.net/assets/www/*` maps to APK assets (never `file://`, so ES modules, localStorage and fonts work), and `/_native/icon/<pkg>.png` (96×96) and `/_native/banner/<pkg>.png` (320×180) render app icons on demand into a 2 MB LRU cache that `onTrimMemory` trims. Other origins open in an external `ACTION_VIEW` intent.
- WebView settings: JavaScript and DOM storage on, file/content access off, geolocation off, zoom off, `LOAD_NO_CACHE`, mixed content allowed (the photo wall loads from `http://127.0.0.1:8787`), Safe Browsing and WebView metrics off. `WebView.setWebContentsDebuggingEnabled` is on only in debug builds.
- **Renderer resilience:** `RENDERER_PRIORITY_IMPORTANT` with `setRendererPriorityPolicy(..., true)` lets Android reclaim the renderer when another app is in front. `onRenderProcessGone` drops the dead WebView and rebuilds it immediately or on the next resume (`needsRebuild`). If WebView itself is unusable, a native `TextView` fallback offers to open the stock home.
- **Keys:** BACK and ESC are swallowed on `ACTION_UP` and emitted as `back`; the activity never finishes itself. Unmapped key-downs are logged and emitted as `key` with `keyCode`, `name` and `scanCode` (D-pad, Enter and volume keys pass through). `onNewIntent` with HOME/MAIN emits `home`.
- **Lifecycle:** `onPause` emits `pause`, pauses the WebView and timers; `onResume` resumes them and emits `resume`. Package broadcasts (`PACKAGE_ADDED/REMOVED/CHANGED/REPLACED`) invalidate icon caches and emit `packages-changed`; the default network callback emits `network-changed`; `onTrimMemory` trims icon art, clears cache and emits `trim-memory`.
- **WebView renderer priority:** `setRendererPriorityPolicy(RENDERER_PRIORITY_BOUND, false)` binds the renderer to the launcher process importance even while the WebView is still invisible before its first frame, so the low-memory killer does not kill a renderer mid-rebuild while HY300 OS is loading on the wall; when the launcher is backgrounded the renderer follows the app's background importance and stays reclaimable.
- **Boot:** see [Direct Boot](#boot-home-and-direct-boot) below.

### Bridge classes

| File | Role |
|---|---|
| `NativeBridge.kt` | v1–v4 raw interface (`window.Hy300Native`): device info, app list and icons, launching packages and intents, settings panels, home role (`RoleManager.ROLE_HOME` on Q+, else HOME settings), brightness/volume/keep-screen-on, TV inputs, home apps, memory usage, remote hooks, update hooks |
| `V5Bridge.kt` | Wi-Fi (state, scan, official system panel), Bluetooth (state, discovery, bonding, enable request), audio (volume, mute, test tone, outputs), storage (volumes, usage stats, per-app sizes), system info, runtime permissions and special app-ops; owns the broadcast receivers and caches |
| `PowerBridge.kt` | v6 standby and wake (see [Power](#power-standby-and-wake)) |
| `UpdateManager.kt` + `UpdateCore.kt` | OTA download, verification and install; `UpdateCore` is pure JVM (manifest parsing, URL/SHA validation, SHA-256) so it is host-testable |
| `RemoteServer.kt` + `AndroidRemoteHost.kt` | The remote HTTP server and its device-side host adapter (runs in `:remote`) |
| `RemoteService.kt` + `RemoteProtocol.kt` | Foreground service hosting the remote server in its own `:remote` process, cross-process state store, token store, command forwarding |
| `BootHomeReceiver.kt`, `PowerAdminReceiver.kt`, `WakeActivity.kt` | Boot/update safety net (also starts `RemoteService`), optional device admin, invisible wake activity |

### Permissions and manifest queries

Declared permissions: `INTERNET`, `REQUEST_INSTALL_PACKAGES`, `RECEIVE_BOOT_COMPLETED`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, legacy `BLUETOOTH`/`BLUETOOTH_ADMIN` (maxSdk 30), `CHANGE_WIFI_STATE`, `ACCESS_FINE_LOCATION`, `NEARBY_WIFI_DEVICES` (`neverForLocation`), `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_CONNECT`, `MODIFY_AUDIO_SETTINGS`, `WRITE_SETTINGS`, `PACKAGE_USAGE_STATS`. There is no `QUERY_ALL_PACKAGES`; a `<queries>` block lists the launcher/leanback intents, settings actions, TV input service and the specific vendor packages the shell deep-links to. `network_security_config.xml` forbids cleartext everywhere except `127.0.0.1` and `localhost`.

`REQUEST_INSTALL_PACKAGES` must be declared even though the app only updates itself: PackageInstaller's install prompt refuses to show for an app targeting O+ without it.

## HY300 Remote (`RemoteServer.kt`)

A small HTTP/1.1 server that starts with the launcher on **port 8787** (`0.0.0.0:8787`), written in plain JDK + Kotlin with no libraries, so the entire handler can be tested on a host JVM (`toolkit/remote/test`).

- **Auth:** every request needs the per-install token, accepted as `?t=<token>` or `Authorization: Bearer <token>`, compared in constant time. `RemoteTokens` generates 16 random bytes (32 hex chars) once with `SecureRandom` and keeps it in `SharedPreferences("hy300_remote")` (the same file 0.6.0 used, so existing links keep working). Without the token every route returns `401`.
- **Transport and limits:** an accept thread plus a bounded pool of up to 8 workers; each connection closes after one response (`Connection: close`); header limit 16 KB, read timeout 8 s, command body 64 KB, upload body 12 MB, manifest of allowed MIME types/sniffed image formats; `..`, backslashes, encoded dots/slashes and NUL in paths are rejected; responses carry `X-Content-Type-Options: nosniff` and JSON errors are plain-language.
- **Routes:**

| Route | Purpose |
|---|---|
| `GET /` or `/index.html` | The bundled phone page (`android/app/src/main/assets/remote/index.html`), with a strict CSP and `Referrer-Policy: no-referrer` |
| `GET /assets/*` | Bundled assets under `assets/` (the page inlines its CSS/JS/fonts, so this is rarely used) |
| `GET /api/state` | Device facts, listening port, foreground flag, live power state, non-loopback IPv4 addresses (classified `tailscale` / `wifi` / `network`, tailnet first), tokenized URLs, launchable app list, and the launcher's last reported state (theme, route, favorites, recents, ambient settings, live status) |
| `POST /api/command` | Validates and normalizes one command (see below), then hands it to the launcher WebView or the native power path |
| `POST /api/upload` | Accepts a JPEG, PNG or WebP (≤ 12 MB, type sniffed from magic bytes), stores it in app-private `filesDir/wall/`, prunes to the newest 20 photos, and dispatches `showPhoto` so it appears on the wall |
| `GET /api/wall/<id>` | Serves a stored photo with `Cache-Control: private, max-age=31536000, immutable` and an `ETag` (304 on match) |

- **Commands** (`COMMAND_TYPES`): `launchApp` (package id), `openUrl` (http/https), `setTheme` (`aurora`/`ember`/`mono`), `navigate` (one of `home`, `apps`, `search`, `mirror`, `ambient`, `settings`, `wifi`, `bluetooth`, `sound`, `storage`, plus up to 6 string params), `openAmbient`, `home`, `back`, `announce` (≤ 1000 chars, shown full-wall for 4–120 s), `showPhoto` (photo id; the server rewrites it to the tokenized loopback URL), `setBrightness`, `setVolume` (0–1), `getState`, `dismiss`, `powerOff`, `powerOn`. Unknown types, bad packages/URLs and out-of-range values are rejected with 400.
- **Process model (0.6.1):** the launcher WebView is heavy (Chromium renderer + main process) and Android's low-memory killer reclaims it while YouTube/Netflix is in front on the 1 GB HY300 Pro. `RemoteService` is a foreground service (`foregroundServiceType="specialUse"`, low-importance channel, ongoing notification) in its own `:remote` process with a small footprint (~11 MB PSS) and oom_adj 200, so the HTTP server, token, upload storage, app launching, volume/brightness and power controls survive even when the launcher main process is killed. The launcher persists its last reported state atomically to `filesDir/remote/launcher-state.json`, which the service reads for `/api/state`; `foreground` is derived live from the launcher process importance (`ActivityManager.runningAppProcesses`). Power state is shared through `filesDir/power/state.json`, so both processes agree and the service watchdog restores the screen timeout if the projector wakes by another route.
- **Dispatch:** `powerOff`/`powerOn` run natively in the service through `PowerBridge` without waiting for the WebView. `launchApp`, `openUrl`, `setVolume`, `setBrightness` and `getState` also run natively in the service (brightness writes the system setting and notifies the launcher window if it is alive). Every command that needs the launcher page (`home`, `back`, `navigate`, `openAmbient`, `setTheme`, `announce`, `showPhoto`, `dismiss`) is forwarded as an explicit `ACTION_REMOTE_COMMAND` intent to `MainActivity` (allowed from the service because the app is the HOME/launcher role). `MainActivity` delivers it immediately when resumed with a ready WebView, otherwise queues it (max 16, 30 s TTL) and flushes when JS calls `native.remoteReady()` on mount and on every `resume`; the WebView still evaluates `window.__hy300Remote(cmd)` (with `hy300:remote-command` fallback) in `src/features/remote/commands.ts`, which re-checks the shape and calls the same launcher APIs the UI uses.
- **State publishing:** `RemoteOverlays` calls `startStateReporting()`, which debounces and pushes the launcher state via `native.remotePublishState(json)` (limit 16 KB) on route/theme/favorites/recents/overlay/power changes, on `resume`/`pause` and on `network-changed`. The shell stores it in memory and writes it to `filesDir/remote/launcher-state.json` for the service; `getRemoteInfo()` computes token/urls/running status on demand from the shared token and live `:remote` process check.
- **Loopback photo wall:** the launcher runs on the virtual https asset origin, so it cannot load a relative `/api/wall/` path. Photos pushed from the phone or uploaded by it are shown in the native-rendered photo overlay from `http://127.0.0.1:<port>/api/wall/<id>.<ext>?t=<token>`; that loopback URL is the only cleartext traffic the app permits.
- **Tailscale role:** the server binds all interfaces, so the same URL works on the home Wi-Fi and over a tailnet. `RemoteDevice.addresses()` classifies `tun*`/`tailscale*` interfaces and `100.64.0.0/10` addresses as `tailscale`, `wlan*`/`eth*` as `wifi`, and sorts tailnet first; the launcher's QR codes and the remote page list tailnet links first so a phone on cellular via Tailscale still reaches the projector. Nothing in the app configures Tailscale; it is an ordinary Android VPN, and the projector stays reachable while in standby because Android stays awake.
- **Phone page:** `src/features/remote/web/` is a dependency-free HTML/CSS/JS page (tabs Home, Apps, Push, Look). `node toolkit/remote/build-web.mjs` inlines the CSS, JS, the two local fonts and the touch icon into the single bundled asset `android/app/src/main/assets/remote/index.html`. The page polls `/api/state` every 5 s and calls only its own origin.

## OTA self-update

```mermaid
sequenceDiagram
  autonumber
  participant UI as Software update UI
  participant BR as NativeBridge
  participant UM as UpdateManager
  participant UC as UpdateCore
  participant H as Release host (HTTPS)
  participant PI as PackageInstaller

  UI->>BR: native.checkForUpdate()
  BR->>UM: checkForUpdate()
  UM->>H: GET /latest.json (HTTPS, no-cache, max 64 KB)
  H-->>UM: {versionCode, versionName, apk, url, sha256, size, notes, publishedAt}
  UM->>UC: parseManifest(json, installed versionCode, versionName)
  UC-->>UM: available | up_to_date | error
  UM-->>UI: UpdateCheckResult

  UI->>BR: native.installUpdate(url, sha256)
  BR->>UM: installUpdate(url, sha256)
  UM-->>UI: {started: true} (one install at a time)
  UM->>H: GET signed APK (HTTPS, read timeout 30 s, max 120 MB)
  loop download
    UM-->>UI: update event {stage: "downloading", pct}
  end
  UM->>UC: sha256File(update.apk.part)
  alt SHA-256 matches manifest
    UM->>PI: createSession(MODE_FULL_INSTALL) → write base.apk → commit(PendingIntent)
    PI-->>UM: broadcast to UpdateResultReceiver: STATUS_PENDING_USER_ACTION
    UM->>UM: start the system install prompt (Intent EXTRA_INTENT)
    Note over PI: Android shows its own one-tap confirm dialog
    PI-->>UM: broadcast: STATUS_SUCCESS (or failure code)
    UM-->>UI: update event {stage: "success", versionName, versionCode}
    UM->>UM: relaunch MainActivity after 2.4 s (or start it from a fresh process)
  else mismatch or error
    UM->>UM: delete the partial file
    UM-->>UI: update event {stage: "error", error}
  end
```

- **Manifest:** `https://hy300-os-releases.exe.xyz/latest.json` (`UpdateManager.MANIFEST_URL`, a constant compiled into the shell). Check timeout is 10 s; responses over 64 KB or non-200 are rejected. Required fields: `versionCode` (> 0), `versionName`, `apk`, `url` (must be `https://`), `sha256` (64 hex chars); optional `size`, `notes`, `publishedAt`. A `versionCode` less than or equal to the installed one reports `up_to_date`. Errors get plain-language messages (timeout, HTTP 404 "No update has been published yet", other HTTP, network).
- **Install:** `installUpdate` validates the URL and fingerprint, refuses concurrent installs, downloads to `filesDir/updates/update.apk.part` with a 30 s read timeout and a 120 MB cap, emits `downloading` progress at most every 120 ms, hashes the file with `UpdateCore.sha256File`, and on a mismatch deletes it and reports an error. On success it renames to `update.apk`, emits `installing`, and commits a `PackageInstaller` session (`MODE_FULL_INSTALL`) whose `PendingIntent` targets the manifest-declared, non-exported `UpdateResultReceiver`.
- **System prompt and result:** `STATUS_PENDING_USER_ACTION` carries the system confirm intent; the shell starts it as a new task (this is why `REQUEST_INSTALL_PACKAGES` is declared). `STATUS_SUCCESS` emits `success` and brings the updated launcher to the front after 2.4 s, even if the old process was killed by the update (the receiver then starts `MainActivity` directly). Failure statuses map to plain messages (cancelled, storage, conflict, invalid, incompatible, timeout, blocked).
- **Signing identity:** Android only accepts an in-place update signed by the same key as the installed app. Official builds are signed with the HY300 OS release certificate (`CN=HY300 OS, O=HY300 OS`, certificate SHA-256 `5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73`); `scripts/publish-update.sh` refuses to publish an APK whose certificate SHA-256 does not match the expected fingerprint (`HY300_CERT_SHA256`). If you build with your own key you can install over the hosted build only after uninstalling it, and your own updates must stay on your key. Keys never live in the repository.
- **Always manual:** nothing polls for updates in the background. The user opens Settings → System → Software update and presses Check for updates.
- **Hosting:** the release directory holds `latest.json`, `hy300-os-<version>.apk` (every version kept) and an `index.html` landing page. `scripts/hy300-os-releases-server.py` is a minimal Python static server (GET/HEAD only, allow-listed extensions `.json .apk .html .txt`, no directory listings, no writes) meant to sit behind an HTTPS reverse proxy. `scripts/publish-update.sh` builds the signed release, verifies the signer, writes the manifest, uploads atomically (APK first, manifest last) and verifies the public URLs. See [Updates and self-hosting](updates.md) for the operational guide.

## Boot home and Direct Boot

```mermaid
flowchart TD
  PWR["Projector powers on (before user 0 is unlocked)"] --> BOOT["Android resolves the HOME activity<br/>directBootAware MainActivity is eligible"]
  BOOT --> MA["MainActivity.onCreate: black window, immersive"]
  MA --> Q{"user 0 unlocked?"}
  Q -- "yes" --> UI["startUi()"]
  Q -- "no" --> WAIT["stay black; listen for ACTION_USER_UNLOCKED<br/>(+ 250 ms poll, up to 30 s)"]
  WAIT --> UI
  UI --> P1["power.start()"] --> R["RemoteService.ensureRunning()<br/>foreground :remote starts RemoteServer :8787"] --> WV["createWebView() → load assets/www/index.html"] --> L["system listeners; reveal on first commit"]
  BOOT -.->|firmware started the stock launcher instead| BHR["BootHomeReceiver (BOOT_COMPLETED)<br/>brings HY300 OS to the front once"]
  UPD["In-place update replaced the APK"] --> BHR2["BootHomeReceiver (MY_PACKAGE_REPLACED)<br/>brings HY300 OS to the front once"]
```

- `MainActivity` is `directBootAware`, so during Direct Boot the system can start it as HOME before credential-encrypted storage is available. While locked it shows only the black window; WebView, SharedPreferences (remote token) and the remote server all need unlocked storage, so they start as soon as `ACTION_USER_UNLOCKED` arrives (or when the unlock poll sees the user unlocked, or on window focus after unlock).
- `provision.sh` sets both sides: `cmd package set-home-activity app.hy300.os/.MainActivity` and the `android.app.role.HOME` role holder (Direct Boot resolution picks the role holder). The stock launcher stays installed as a fallback.
- `BootHomeReceiver` is a manifest-declared, non-exported receiver for `BOOT_COMPLETED` (sent after unlock) and `MY_PACKAGE_REPLACED`. It starts `RemoteService` (foreground `:remote` process, sticky, `specialUse` FGS type allowed from boot on Android 14) so the remote is reachable, and if HY300 OS is not already foreground it starts the HOME intent once. It never runs again until the next boot or update, so it never fights the user opening another app. `MainActivity.startUi()`/`onResume()` also call `RemoteService.ensureRunning()` as a safety net.
- `WakeActivity` is non-exported, `noHistory`, `singleTop`, and starts `MainActivity` after 120 ms.

## Power: standby and wake

Bridge v6 implements "Shut off" as **standby**: the lamp and fan go dark while Android, Wi-Fi, Tailscale and HY300 Remote stay alive, so the projector can be woken from the remote or the phone.

```mermaid
flowchart LR
  subgraph Off["Shut off (standby)"]
    A["User confirms Shut off"] --> B{"Settings.System.canWrite?"}
    B -- no --> B1["return reason: no-write<br/>UI offers WRITE_SETTINGS setup"]
    B -- yes --> C["save current SCREEN_OFF_TIMEOUT<br/>set SCREEN_OFF_TIMEOUT = 500 ms"]
    C --> D["platform clamps to config_minimumScreenOffTimeout<br/>(10 s on HY300 Pro) → enters Dreaming"]
    D --> E["vendor hook (persist.screenoff.enable=1)<br/>PrjScreen.set_led_power(3, 0): lamp + fan off"]
    E --> F["watchdog polls persist.screensave.running<br/>every 150 ms"]
  end
  subgraph On["Power on (wake)"]
    G["Phone: POST /api/command powerOn<br/>or on-screen Power on"] --> H["restore saved SCREEN_OFF_TIMEOUT"]
    H --> I["PrjScreen.set_led_power(3, 1)"]
    I --> J["clear persist.screensave.running = 0"]
    J --> K["start WakeActivity<br/>setShowWhenLocked + setTurnScreenOn"]
    K --> L["WakeActivity launches MainActivity and finishes"]
  end
  F --> M["Dreaming ends (any wake route) or 15 s grace expires"]
  M --> N["restore timeout if still 500 ms<br/>emit power-state"]
```

- **Why the screen-timeout path:** `DevicePolicyManager.lockNow()` is a no-op on this firmware because `lockscreen.disabled=1`, and `GLOBAL_ACTION_LOCK_SCREEN` does not start the vendor's nap. Shortening `Settings.System.SCREEN_OFF_TIMEOUT` uses the platform's own idle path: PowerManagerService enters Dreaming, and the firmware's vendor hook (`persist.screenoff.enable=1`) calls `android.os.PrjScreen.set_led_power(3, 0)`, turning the lamp and fan off. The platform clamps the timeout to `config_minimumScreenOffTimeout` (10 s on the HY300 Pro), so the lamp usually goes dark up to ~10 s after the tap.
- **Watchdog and safety:** a 150 ms watchdog reads `persist.screensave.running` (through `android.os.SystemProperties` reflection, falling back to `/system/bin/getprop`). If Dreaming ends by any route (remote button, HDMI source, another wake) or 15 s pass without Dreaming, it restores the saved timeout and clears the standby flag; the saved timeout is only restored if the value is still the 500 ms standby value. If the device rebooted while in standby (elapsed clock reset), `power.start()` restores the timeout immediately so the short value never sticks after a reboot.
- **Wake:** restores the timeout, calls the vendor lamp on (`PrjScreen.set_led_power(3, 1)`), clears `persist.screensave.running`, and starts `WakeActivity`, whose `setShowWhenLocked(true)` + `setTurnScreenOn(true)` is the public API a normal app can use to turn the screen on; it then brings `MainActivity` to the front and finishes. Lamp calls are reflection-based and fail soft on firmware without `android.os.PrjScreen`.
- **Permissions:** standby requires `WRITE_SETTINGS` (granted as an app-op by `provision.sh`'s system-access step, or via the "Modify system settings" screen when the firmware exposes it). `PowerAdminReceiver` is an optional device admin requesting only `force-lock`; it is not required for Shut off.
- **State and events:** `PowerState { state, awake, canShutOff, canWake, method: "standby", canWrite, writeRequestable }`. `ACTION_SCREEN_ON`/`ACTION_SCREEN_OFF` and standby changes emit the `power-state` event. The native shell exposes `powerShutOff`, `powerWake`, `powerRequestWrite`, and the remote handles `powerOff`/`powerOn` natively so it can wake a projector whose WebView is paused.

## Provisioning and the toolkit

`toolkit/` contains the ADB workflow from a Mac or Linux machine (see [toolkit/README.md](../toolkit/README.md) and [Install](install.md)):

- `toolkit/install.sh [HOST[:PORT]]` — builds the signed release APK if missing, runs `provision.sh`, then saves a read-only inventory.
- `adb/provision.sh` — installs the APK (`adb install -r`, handling a key mismatch), grants the system-screen permissions (`NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`) and app-ops (`GET_USAGE_STATS`, `WRITE_SETTINGS`), activates the optional power device admin, sets HY300 OS as both the preferred HOME activity and the HOME role holder, and opens it. Idempotent; `--grants-only` re-applies grants after a fresh install; `--dry-run` prints the plan.
- `adb/inventory.sh` — read-only dump of packages, HOME activities, display, memory, WebView, TV inputs, IR key layout and a classified `summary.txt`.
- `adb/debloat.sh` / `adb/restore.sh` — dry-run by default; disables only allow-listed packages with `pm disable-user --user 0`, never uninstalls, refuses anything in `lists/keep.txt`, and writes a `restore.sh` before changing anything.
- `adb/checks.sh` — on-device cold start, memory, WebView version, Direct Boot home, system grants, power admin/wakefulness, and optional `--keys N` remote key logging.
- `remote/` — browser harnesses and host tests for HY300 Remote.

## Resource budgets

The target is a 1 GB, 720p, Mali-G31 device, so the project sets hard, checkable budgets:

| Budget | Limit | Checked by |
|---|---|---|
| Design canvas | 1280×720 CSS px, scaled; 1080p previews via 1.5× stage scale | `Stage.tsx`, screenshot harnesses |
| Initial JS (shell + home + bridge), gzip | ≤ 120 KB | `wave5-dpad.mjs`, `power-dpad.mjs` |
| Each lazy route chunk, gzip | ≤ 60 KB | `wave5-dpad.mjs` |
| CSS total, gzip | ≤ 30 KB | `wave5-dpad.mjs`, `power-dpad.mjs` |
| Fonts | two local woff2 files, ≤ 80 KB total (currently ~56 KB) | `wave5-dpad.mjs` |
| DOM nodes per screen | ≤ 1500 | wave5/power harnesses and shot scripts |
| External requests | zero in preview; only Open-Meteo (native Weather) and the release host (OTA) in the app | `screenshot.mjs`, shot scripts |
| Total memory (app process + WebView renderer) | ≤ 150 MB PSS target; 180 MB kill switch | `toolkit/adb/checks.sh` |
| Cold start to first paint | ≤ 1.5 s (`am TotalTime` and the shell's `first-paint` log) | `toolkit/adb/checks.sh` |
| Continuous animation | at most one canvas loop per screen, ≤ 20 fps on tier `low`; none on home | `useFrameLoop` in `src/os/perf.ts` |
| Performance tier | `low` is chosen automatically on the projector (`isNative`, ≤ 2 GB or low RAM, ≤ 4 cores) | `src/os/perf.ts` |
| Motion | only `transform`/`opacity`; focus moves never animate; reduced motion steps to the end state | design tokens, harnesses |

`src/os/perf.ts` writes `data-perf="low|high"` and `data-motion="full|reduced"` onto `<html>`, and `useFrameLoop(cb, fps)` pauses whenever `pageActive` is false (app paused or hidden) and renders a single frame under reduced motion. The shell also pauses WebView timers in `onPause`. A native shell without blur or WebGL and with lazy chunks keeps the initial chunk small; if on-device checks ever exceed the 180 MB kill switch, the planned fallback is a lite mode (no canvas, fewer widgets, one font), not a native rewrite.

## Seams and the verification harness

`seams.json` is a machine-readable ownership map left over from the parallel build of the app. It lists seven entries — the `spine` (shell, design system, `src/ui`, `scripts/verify.mjs`, `scripts/screenshot.mjs`) and six feature/shell seams: `home`, `apps`, `mirror`, `ambient`, `settings`, `shell` (Android, toolkit, bridge, device features, `scripts/android-build.sh`) — each with the routes it serves and the paths it owns.

`scripts/verify.mjs --seam <id>` implements that contract:

1. Runs `tsc --noEmit` over the whole app but **fails only on errors in files the seam owns**; errors elsewhere are listed as warnings.
2. Builds the app with Vite into a private directory outside the shared `dist/`, so concurrent work cannot collide.
3. Runs `scripts/screenshot.mjs` for the seam's routes at 1280×720 and 1920×1080 into `--out`.

`scripts/screenshot.mjs` renders the built app exactly like the Android shell does: it serves `<dist>` from `https://appassets.androidplatform.net/assets/www/`, blocks every other request (and exits non-zero if any was attempted), seeds local state for theme/state flags, presses optional keys, and fails on page errors or console errors. Even for a solo contributor these tools are the fastest way to check a change at both target resolutions without a projector.
