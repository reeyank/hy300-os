# Install HY300 OS on the HY300 Pro

HY300 OS installs as one small Android app (`app.hy300.os`) on top of the projector's stock Android 14 firmware and becomes the home screen. You do this once from a computer over ADB; after that the projector runs on its own, updates itself over Wi-Fi, and every built-in feature — ScreenCast/AirPlay, HDMI and USB input, keystone and focus, Wi‑Fi, Bluetooth and the speaker — keeps working. The stock launcher is never removed or disabled.

There are two ways to get the app:

- **Hosted release** (no build tools needed): download the signed APK from the release server or GitHub Releases and install it over ADB.
- **From source**: clone the repo, let the toolkit build and sign the APK, then install it. See [Build from source](build.md) for the toolchain.

Either way, this page walks you from a stock projector to HY300 OS as the home screen.

> **Upgrading from 0.5.0 or earlier?** Those builds used an older package id and signing key, so HY300 OS 0.6.1 is a fresh install that cannot update them in place. Uninstall the old app first from Android's app list (**Settings → System → Advanced → Android app list**) — that removes its settings, favorites and remote token — then follow the steps below and run first-time setup again. Updating from 0.6.0 is in place through Settings → System → Software update and keeps your settings, favorites and remote link.

## What you need

- A **Magcubic / Alwtniet HY300 Pro** running Android 14 (the 2026 Allwinner H726 firmware is what HY300 OS is built and verified on). Other Android boxes may work; see the [FAQ](faq.md).
- The projector connected to your **Wi‑Fi**.
- A **computer** (macOS or Linux; on Windows use WSL) with **ADB**, from Android platform-tools. Install them with Android Studio or `brew install --cask android-platform-tools`, or download platform-tools from Google.
- The **APK** (from the hosted release, below), or a checkout of this repo plus the toolchain in [Build from source](build.md).
- **Optional:** a **USB-A to USB-C data cable** (not charge-only) for a wired ADB connection. Plug the USB-A end into the projector's USB-A port; the projector's own USB-C port is power-only.

The toolkit scripts look for `adb` on your `PATH` first, then `~/Library/Android/sdk/platform-tools/adb`, then `$ANDROID_HOME/platform-tools/adb`. You can always point them at a specific binary with `ADB=/path/to/adb bash toolkit/...`.

## Get the APK

The current release is **HY300 OS v0.6.1 (versionCode 11)**, 439 KB (439,443 bytes).

- **Hosted release server:** landing page <https://hy300.reeyan.md/> (the same server also answers at `hy300-os-releases.exe.xyz`)
  - Manifest: <https://hy300-os-releases.exe.xyz/latest.json>
  - v0.6.1 APK: <https://hy300-os-releases.exe.xyz/hy300-os-0.6.1.apk>
- **GitHub Releases:** <https://github.com/reeyank/hy300-os/releases> — each release carries its signed APK and notes.

The manifest's `apk` and `url` fields always name the newest file, so you can script the download if you like:

```bash
curl -fsS https://hy300-os-releases.exe.xyz/latest.json
# → {"versionCode": 11, "versionName": "0.6.1", "apk": "hy300-os-0.6.1.apk",
#    "url": "https://hy300-os-releases.exe.xyz/hy300-os-0.6.1.apk",
#    "sha256": "dcd7e091a8109f5ea544f9f580bc0f6725193abe2bb45e417ee170394141867f",
#    "size": 439443, "publishedAt": "2026-12-19T20:19:12Z", "notes": "..."}
```

To check a download yourself, compare its SHA-256 with the manifest's `sha256`:

```bash
shasum -a 256 hy300-os-0.6.1.apk     # macOS
sha256sum hy300-os-0.6.1.apk         # Linux
```

Both should print `dcd7e091a8109f5ea544f9f580bc0f6725193abe2bb45e417ee170394141867f`. The hosted APK is signed with the HY300 OS release certificate (`CN=HY300 OS, O=HY300 OS`, certificate SHA-256 `5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73`). Updates install in place only when they are signed with that same key.

## 1. Enable debugging on the projector

The stock HY300 Pro firmware hides the developer settings from the normal Settings app. Open them with **Activity Launcher**:

1. On the projector, open **Activity Launcher** (if it is not in your app list, install it from the Play Store on the projector or sideload it). If your firmware exposes Developer options normally, you can instead open **Settings → About**, select **Build number** (or **Model**) and press OK 7–10 times.
2. In Activity Launcher, open the hidden **Development** screen (the developer-options activity). You can also reach it from the stock Settings route described in [toolkit/docs/adb-setup.md](../toolkit/docs/adb-setup.md).
3. Set the two switches the toolkit needs:
   - **ADB debug: ON.**
   - **Wireless debugging: ON** (so you can connect over Wi‑Fi without a cable).
   - **USB debug: leave OFF.** On the HY300 Pro, turning USB debug on switches the USB-A port into device mode: USB drives, mice, keyboards and dongles plugged into the projector stop working until you turn it back off. Only turn it on temporarily if you are installing over a USB data cable, and switch it off again when you are done.

The projector's IP address is shown on the projector (stock **Settings → Wi‑Fi/Network** or the Wireless debugging screen itself), for example `192.168.1.50`. Use your own address anywhere this guide shows `192.168.1.50`.

> A reboot turns wireless debugging off and the port changes. If ADB stops connecting later, go back to **Activity Launcher → Development** and turn **Wireless debugging** on again, then use the new port. **USB debug** stays off.

## 2. Connect from your computer

### Over Wi‑Fi (no cable)

1. Open **Activity Launcher → Development → Wireless debugging** on the projector. It shows the projector's address and a port, for example `192.168.1.50:37123`.
2. If the screen offers **Pair device with pairing code**, choose it and pair first, using the pairing port and 6-digit code it shows:

   ```bash
   adb pair 192.168.1.50:37123 123456
   ```

3. Then connect using the address and port on the main Wireless debugging screen:

   ```bash
   adb connect 192.168.1.50:37123
   adb devices
   ```

   Some units (including the 2026 H726 firmware once ADB debug is on) also accept the classic port: `adb connect 192.168.1.50:5555`. If one port refuses, try the port shown on the Wireless debugging screen.

   `adb devices` should list the projector as `device`. If it says `unauthorized`, accept the prompt on the projector with the remote.

### Over a USB data cable

1. Plug a **USB-A to USB-C data cable** into the projector's USB-A port and your computer's USB-C port. Charge-only cables and the projector's USB-C power port will not work.
2. Turn **USB debug ON** temporarily in **Activity Launcher → Development**.
3. Run `adb devices`. The projector shows a prompt; tick **Always allow from this computer** and press OK. Run `adb devices` again — it should list the projector as `device`.
4. After installing, turn **USB debug OFF** again so USB drives, mice and keyboards work on the projector's USB-A port.

If neither path works, see [Troubleshooting](troubleshooting.md#adb).

## 3. Install HY300 OS

### Option A — the provisioning script (recommended)

The toolkit's provisioning script installs the APK, grants the system permissions HY300 OS's in-OS screens use, makes it the home screen (both the preferred HOME activity and the Android HOME role), and opens it. It is safe to re-run.

From the repo root, with the downloaded APK and your projector's address:

```bash
bash toolkit/adb/provision.sh --ip 192.168.1.50 --apk ~/Downloads/hy300-os-0.6.1.apk
```

Over a USB cable, omit `--ip`:

```bash
bash toolkit/adb/provision.sh --apk ~/Downloads/hy300-os-0.6.1.apk
```

Useful flags:

| Flag | Effect |
|---|---|
| `--apk PATH` | APK to install. Without it the script uses `.out/apk/hy300-os-release.apk`, then `.out/apk/hy300-os-debug.apk`. |
| `--ip HOST[:PORT]` | Connect over Wi‑Fi before doing anything. `PORT` defaults to 5555, then the script tries mDNS discovery of the wireless-debugging port on that host. |
| `-s SERIAL` | Pick one device when several are attached (also `ANDROID_SERIAL`). |
| `--dry-run` | Print every step and change nothing. |
| `-y`, `--yes` | Do not prompt for confirmation. |
| `--no-system-access` | Skip the permission/appop grants below. |
| `--grants-only` | Only run the permission/appop grants. No install, no home change. Works without an APK. |
| `--no-home` | Install only; leave the current home screen alone. |
| `--no-power` | Skip the optional device-admin step. |
| `--build` | Build the release APK first (`scripts/android-build.sh release`) — for source checkouts. |
| `--write-settings` | Kept for compatibility; `WRITE_SETTINGS` is already part of the default grants. |

What `provision.sh` does, in order:

1. **Saves the current home screen** (as `previous-home.txt` under `toolkit/out/provision-<time>/`) so `restore.sh --stock-home` knows what to put back.
2. **Installs the APK in place** with `adb install -r`. If an older HY300 OS on the projector was signed with a different key (for example a debug build), Android refuses with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`; the script offers to uninstall only `app.hy300.os` (which resets its settings) and install this one.
3. **Grants system access (on by default) — six grants:**
   - Runtime permissions `NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT` — used by the in-OS Wi‑Fi and Bluetooth screens.
   - App-ops `GET_USAGE_STATS` (per-app sizes in Storage) and `WRITE_SETTINGS` (brightness persistence and Shut off standby).

   Each grant is best-effort and prints `Granted`, `Already granted` or `Skipped`; a missing grant never fails the script, and the affected screen offers an Allow row when you open it.
4. **Turns on the optional power device admin** (`app.hy300.os/.PowerAdminReceiver`, force-lock only). In HY300 OS 0.6.1 this is optional — Shut off and Power on use the `WRITE_SETTINGS` grant, not the admin. Skip it with `--no-power`.
5. **Makes HY300 OS the home screen:** sets the preferred HOME activity with `cmd package set-home-activity app.hy300.os/.MainActivity`, then makes sure the Android **HOME role** is held by `app.hy300.os` (`cmd role add-role-holder --user 0 android.app.role.HOME app.hy300.os`). The role holder matters at boot: Direct Boot resolves HOME before the user unlocks, and the boot-home fix relies on both. The stock launcher stays installed and enabled as fallback.
6. **Opens HY300 OS** so the first-run setup appears on the wall.

A dry run first is a good habit:

```bash
bash toolkit/adb/provision.sh --ip 192.168.1.50 --apk ~/Downloads/hy300-os-0.6.1.apk --dry-run
```

### Option B — manual install with `adb install -r`

If you prefer to do it by hand, install the APK and make it home:

```bash
adb install -r hy300-os-0.6.1.apk
adb shell cmd package set-home-activity app.hy300.os/.MainActivity
adb shell cmd role add-role-holder --user 0 android.app.role.HOME app.hy300.os
```

Then grant the six system-access permissions so Wi‑Fi scanning, Bluetooth, app sizes, brightness persistence and Shut off work:

```bash
bash toolkit/adb/provision.sh --grants-only
```

`--grants-only` does exactly the grants step; it does not install, set home, or change the role. If HOME looks wrong later, run the two `adb shell` commands again, or re-run `provision.sh` with `--apk`.

### One command for source checkouts

If you have the repo and the build toolchain, `toolkit/install.sh` bundles the whole path:

```bash
bash toolkit/install.sh 192.168.1.50        # Wi-Fi; append :PORT if the projector uses one
bash toolkit/install.sh                     # USB data cable
```

It builds the release APK if `.out/apk/hy300-os-release.apk` is missing, runs `provision.sh`, and then saves a read-only inventory under `toolkit/out/`. There is no need to rebuild if you already have the hosted APK: copy it to `.out/apk/hy300-os-release.apk` first (or just use `provision.sh --apk`).

## 4. Check the install

With ADB still connected, run the on-device checks:

```bash
bash toolkit/adb/checks.sh --ip 192.168.1.50
bash toolkit/adb/checks.sh --ip 192.168.1.50 --keys 20
```

`checks.sh` only restarts HY300 OS; it changes no settings. It writes `toolkit/out/checks-<time>/results.md` (override the folder with `HY300_TOOLKIT_OUT=`) and checks:

- **WebView version** — HY300 OS needs Chrome 80+; the projector's WebView is reported.
- **Cold start** — restarts HY300 OS `--runs` times (default 3) and records `am TotalTime` plus the shell's `first-paint` log line.
- **Memory** — app process PSS plus all WebView renderer processes; the target is 150 MB and the kill switch is 180 MB (the script exits 1 over 180 MB).
- **System access** — all six grants from step 3 (`NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, `GET_USAGE_STATS`, `WRITE_SETTINGS`).
- **Boot home (Direct Boot)** — HOME resolves to HY300 OS and the HOME role holder is `app.hy300.os`.
- **Power control** — whether the optional device admin is active, and the current wakefulness.
- **Remote keys** (with `--keys N`) — listens for N seconds while you press every button on the remote and logs the keycodes HY300 OS does not handle itself, so unmapped buttons can be added.

You can also check things directly:

```bash
adb shell dumpsys package app.hy300.os | head -30
# → versionName=0.6.1, versionCode=11, package app.hy300.os

adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -1
# → app.hy300.os/.MainActivity

adb shell cmd role get-role-holders --user 0 android.app.role.HOME
# → app.hy300.os
```

For a read-only inventory of the projector's packages, launcher activities, HDMI inputs, WebView, memory and IR key layout (useful before optional cleanup), run `bash toolkit/adb/inventory.sh --ip 192.168.1.50`. It writes `toolkit/out/inventory-<time>/`, including a `summary.txt` that marks vendor packages as protected, security-list or bloat-list. It changes nothing on the projector.

## 5. First boot and onboarding

The first time HY300 OS opens, it runs a short, full-screen setup you drive with the remote's arrows and **OK** (Back goes to the previous step). The three counted screens are followed by a final "That's it." page:

1. **Welcome** — "Hi, …" with four corner marks, so you can turn the focus wheel on the side of the projector until they look crisp. **Continue**, or **Skip setup** to jump straight to Home.
2. **Pick the light for this room** — move across the three themes, **Signal**, **Tungsten** and **Daylight**, to try each on the wall (focusing a card applies it live). **Use …** continues.
3. **Make HY300 OS the home screen** — press **Set as home** (or **Not now**). If the provisioning script already made it home, this step just says "HY300 OS is the home screen." and **Continue**.
4. **That's it.** — a reminder that **Menu** on the remote opens brightness, volume, input and theme from anywhere. **Go to Home** finishes.

The setup screen greets you with the app's default name, "Friend", until you change it. Open **Settings → Personalize → Your name** to set your own; **Projector name** sets the name shown on Home, in Mirror and in HY300 Remote.

After setup, press **HOME** on the remote — HY300 OS should stay in front. Then power-cycle the projector once to confirm boot-home: you should see a black HY300 OS splash for about four seconds during Direct Boot, then HY300 OS Home on its own, with the stock Magcubic launcher never showing. There is no need to press HOME after power-on.

If the stock launcher ever appears instead, see [HOME still shows the stock launcher](troubleshooting.md#home-role-and-boot-home).

## 6. Optional: reversible firmware cleanup

Public teardowns of the 2026 HY300 Pro firmware and the earlier H713 family report preinstalled apps that install other apps silently, a vendor updater that can put them back, and a setuid backdoor. None of them powers a built-in feature. The toolkit can disable the identified packages — reversibly, and only after a dry run you approve.

Always start with the dry run; it prints the plan and changes nothing:

```bash
bash toolkit/adb/debloat.sh --ip 192.168.1.50                 # default: security profile
bash toolkit/adb/debloat.sh --ip 192.168.1.50 --profile bloat # optional extras
bash toolkit/adb/debloat.sh --ip 192.168.1.50 --profile all   # both lists
```

- **`security`** (the default) covers the firmware malware, silent installers and the vendor update channels that can reinstall them — nine package ids in total. Packages that are not on your unit are skipped.
- **`bloat`** is opt-in: six vendor extras such as the memory cleaner, factory test apps and the office suite. One entry (`com.softwinner.update`, Allwinner's OTA updater) is worth reading before you include it.
- You can also pass `--list FILE` with your own package list, and `-y` to skip confirmation.

When the plan looks right, apply it:

```bash
bash toolkit/adb/debloat.sh --ip 192.168.1.50 --apply
```

Rules the script enforces:

- It only disables (`pm disable-user --user 0`). It **never uninstalls**.
- It refuses to touch anything in [`toolkit/adb/lists/keep.txt`](../toolkit/adb/lists/keep.txt), even if a list names it: ScreenCast/AirPlay/Miracast/DLNA, HDMI and USB input, keystone/focus/rotation, the IR remote, Wi‑Fi, Bluetooth, audio, WebView, Settings, Play Store, YouTube, Netflix, the stock launcher and HY300 OS.
- Before changing anything, it writes a restore script to `toolkit/out/debloat-<time>/restore.sh`.
- It lets Android save the change (waits 15 seconds and runs `sync`), so wait about 15 seconds before rebooting.

To undo it, see **Uninstall and restore** below. More reference in [toolkit/README.md](../toolkit/README.md).

## 7. Optional: HY300 Remote

Nothing else is needed on the projector: the HY300 Remote web app is built into HY300 OS and runs on port 8787. On the same Wi‑Fi, open **Settings → Remote** on the projector and scan the QR code with an iPhone or open the link on a laptop. For control from anywhere, install Tailscale on the projector and your phone. Full setup, features, API and security notes are in [HY300 Remote](remote.md).

## Uninstall and restore

Nothing the toolkit does is one-way, and the stock launcher is always still installed. Run these from the repo root; add `--ip 192.168.1.50` for a Wi‑Fi connection, or `-s SERIAL` to pick a device.

| What you want | Command |
|---|---|
| Re-enable what the latest cleanup run disabled | `bash toolkit/adb/restore.sh` |
| Re-enable what a specific run disabled | `bash toolkit/adb/restore.sh toolkit/out/debloat-<time>` (or pass its `restore.sh`) |
| Re-enable every disabled allow-listed package | `bash toolkit/adb/restore.sh --all` |
| Make the original launcher the home screen again | `bash toolkit/adb/restore.sh --stock-home` |
| Restore the stock home **and** uninstall HY300 OS | `bash toolkit/adb/restore.sh --remove-hy300` |
| Etiquette after any package change | Wait about 15 seconds before rebooting (Android saves package state lazily) |

`restore.sh` never disables or removes anything; only `--remove-hy300` uninstalls, and only `app.hy300.os`. It also syncs and reminds you to wait about 15 seconds before a reboot.

Other useful clean-up steps:

- **Uninstall HY300 OS only:** `adb uninstall app.hy300.os` (or `restore.sh --remove-hy300` to switch the home screen back first). Its settings, favorites and remote token are removed with it.
- **Reset app data without uninstalling:** clear HY300 OS storage from Android's app list (**Settings → System → Advanced → Android app list**, or `adb shell pm clear app.hy300.os`). You get the first-run setup again, and the remote token is regenerated (old remote links stop working). Re-run `bash toolkit/adb/provision.sh --grants-only` afterwards so the in-OS system screens keep working.
- **Remove the optional device admin:** `adb shell dpm remove-active-admin app.hy300.os/.PowerAdminReceiver`, or uninstall the app. Shut off and Power on keep working; the admin is force-lock only and optional in HY300 OS 0.6.1.
- **Turn ADB back off:** on the projector open **Activity Launcher → Development** and switch **Wireless debugging** and **ADB debug** off (and **USB debug** off, so the USB-A port is back in host mode).
- **If you build and sign releases yourself:** back up `~/.config/hy300-os/signing/`. Losing the release key prevents future builds from updating an installed HY300 OS in place; see [Updates and self-hosting](updates.md).

## Next steps

- [Using HY300 OS](guide.md) — Home, apps, search, Mirror, ambient, calibration, widgets, quick settings, all settings screens, power and the remote key map.
- [HY300 Remote](remote.md) — control the projector from your phone or laptop.
- [Updates and self-hosting](updates.md) — how in-app updates work and how to publish your own builds.
- [Troubleshooting](troubleshooting.md) — ADB, HOME, WRITE_SETTINGS, power, remote and OTA fixes.
- [FAQ](faq.md) — what HY300 OS is and isn't, other projectors, privacy, forks and the license.
