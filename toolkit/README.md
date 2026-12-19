# HY300 OS toolkit

Scripts that install HY300 OS on the HY300 Pro and keep its firmware tidy, over ADB from a Mac or Linux machine.
First-time connection: [docs/adb-setup.md](docs/adb-setup.md).

Full guides live in the repo's `docs/` folder: [install](../docs/install.md) · [build](../docs/build.md) ·
[updates](../docs/updates.md) · [HY300 Remote](../docs/remote.md) · [architecture](../docs/architecture.md) ·
[troubleshooting](../docs/troubleshooting.md).

## One command

```bash
bash toolkit/install.sh 192.168.1.150     # Wi-Fi (or HOST:PORT from Wireless debugging)
bash toolkit/install.sh                   # USB data cable
```

## Scripts

| Script | Changes the projector? | What it does |
|---|---|---|
| `adb/inventory.sh` | No | Saves packages, HOME activities, HDMI inputs, WebView, memory, IR key layout and a `summary.txt` that marks each vendor package as protected, security-list or bloat-list. |
| `adb/provision.sh` | Installs HY300 OS, sets home, enables system screens | Installs the APK (`--build` builds it), grants the Wave 5 system-access permissions by default (`NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, appops `GET_USAGE_STATS` + `WRITE_SETTINGS`; skip with `--no-system-access`, re-run alone with `--grants-only`), then runs `cmd package set-home-activity app.hy300.os/.MainActivity` (falls back to the HOME role) and activates HY300 OS as a device admin (`dpm set-active-admin app.hy300.os/.PowerAdminReceiver`, force-lock only; optional and not required for Shut off, which uses the `WRITE_SETTINGS` grant above; skip with `--no-power`). Records the stock home first. Idempotent; `--dry-run` prints the steps. |
| `adb/debloat.sh` | Only with `--apply` | Dry run by default. Disables (`pm disable-user --user 0`) packages from an allow-list, writes `toolkit/out/debloat-<time>/restore.sh` before touching anything. Profiles: `security` (default), `bloat`, `all`. |
| `adb/restore.sh` | Re-enables / resets home | Undoes the latest run, a given run, `--all` allow-listed packages, `--stock-home`, or `--remove-hy300`. Never disables anything. |
| `adb/checks.sh` | Restarts HY300 OS only | Cold start (am TotalTime and the shell's `first-paint` log), memory (app + WebView renderer vs the 150 MB target and 180 MB kill switch), WebView version, power control admin + WRITE_SETTINGS + wakefulness, and `--keys N` to log every remote button. |

Common flags: `--ip HOST[:PORT]`, `-s SERIAL`, `-y`. ADB is found via `$ADB`, then `adb` on `PATH`, then
`~/Library/Android/sdk/platform-tools/adb`, then `$ANDROID_HOME/platform-tools/adb` (override with `ADB=`). Run output
lands in `toolkit/out/` (gitignored; override with `HY300_TOOLKIT_OUT=`).

The `toolkit/remote/` scripts are browser harnesses for the HY300 Remote phone page: `preview.mjs` runs a local
mock projector server, `build-web.mjs` bundles the page into `android/app/src/main/assets/remote/index.html`, and
`shots.mjs` / `audit-buttons.mjs` / `launcher-check.mjs` drive it with Playwright. They need no personal paths or
fixtures; pass `REMOTE_SAMPLE_PHOTO=/path/to/photo.jpg` for the photo-push checks. See [docs/remote.md](../docs/remote.md).

## Lists

- `adb/lists/keep.txt`: protected. Exact names and `~regex` patterns for everything that powers a built-in feature: ScreenCast (com.htc.samescreen, com.android.toofifi, com.mphotool.*, Miracast), HDMI/USB input (com.softwinner.awlivetv, awsource, vis), keystone and focus (com.htc.magcubicos, com.hysd.vafocus, com.htc.htcsettings, com.softwinner.tcorrection), the remote, Wi-Fi/BT, audio, WebView, Settings, Play Store, YouTube, Netflix, stock launchers and HY300 OS. debloat.sh refuses these even if a list names them.
- `adb/lists/debloat-security.txt`: firmware malware and the updaters that reinstall it.
- `adb/lists/debloat-bloat.txt`: opt-in extras (memory cleaner, factory test apps, office suite, Allwinner OTA).

## Ground rules

- Never uninstall. Never disable a built-in feature. Every change has a restore script.
- After enabling or disabling, wait about 15 seconds before a reboot (the scripts `sync` for you); Android saves package state lazily.
- Package ids come from public teardowns of the same firmware family until `inventory.sh` runs on your projector. If your unit lists different packages, update `src/os/device/features.ts` and the lists from that inventory.

## Release signing

`bash scripts/android-build.sh init-signing` creates `~/.config/hy300-os/signing/hy300-os-release.p12` and
`keystore.properties` (mode 600, random 64-hex-char password), outside the repo. Override the folder with
`HY300_SIGN_DIR=/path`. Gradle finds it automatically (or via `HY300_SIGNING=/path/keystore.properties`, or a
gitignored `android/keystore.properties`). Back that folder up: without it, a future build cannot update an installed
HY300 OS in place. For OTA publishing, see [docs/updates.md](../docs/updates.md) and `scripts/publish-update.sh`.

## Sources

Vendor package ids, the HDMI intent and the malware list come from these public write-ups (not yet confirmed on every unit; verify with `inventory.sh` before applying):

- battleof3/magcubic-h726-cleanup (2026 HY300 Pro, Allwinner H726, Android 14, build Projector.20260318.111759)
- cmos486/magcubic-hy300-pro-h726-debloat (H726 com.hy.* variant, build Projector.20260817.160250)
- cleanyourtv device reports for Hotack/Allwinner H713 projectors (HY300 / HY320 / L018)
