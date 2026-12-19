# Troubleshooting

Most problems with HY300 OS have a plain cause. This page starts with the one warning that matters most, then goes through the common issues in the order you are likely to hit them: ADB, USB ports, the home screen, permissions, power, the remote, updates, and cleanup.

> **Never read `/sys/class/prj/bl_duty` on the projector.** Reading that vendor file reboots the HY300 Pro and can drop your session or interrupt a setup step. Do not `cat` it, copy it, or include it in a diagnostic script. More in [Vendor sysfs](#never-read-sysclassprjbl_duty) below.

## ADB

The HY300 Pro hides its developer screen in the stock firmware, and Android's debugging settings do not always behave the way the toolkit docs for other phones assume.

| Symptom | Cause and fix |
|---|---|
| `failed to connect` or connection refused over Wi‑Fi, especially after a reboot | Wireless debugging turns off on reboot, and the port changes each time. On the projector open **Activity Launcher → Development**, turn **Wireless debugging** (and **ADB debug**) on again, then connect with the new address and port shown on the screen. Check that **USB debug** is off, and that you are using the projector's current IP from the projector's network screen. |
| `adb connect` refused on port `5555` | Use the port shown on the Wireless debugging screen instead: `adb connect 192.168.1.50:<port>`. Some units, including the 2026 H726 firmware once ADB debug is on, accept the classic `adb connect 192.168.1.50:5555`. Others require pairing and will not accept a plain connect on 5555. |
| The Wireless debugging screen offers **Pair device with pairing code** | Run `adb pair 192.168.1.50:<pairing-port> <6-digit-code>` first, then `adb connect 192.168.1.50:<port>` using the port from the main Wireless debugging screen. Pairing ports and connection ports are different. |
| `CERTIFICATE_UNKNOWN`, a TLS error, or pairing is required but the build shows no pairing screen | Some 2026 H726 units have no pairing screen. Use the USB data cable instead: see the next row. |
| No projector appears over USB | Use a **USB-A to USB-C data cable**, not a charge-only cable, with the USB-A end in the projector's USB-A port. Turn **USB debug ON** temporarily in **Activity Launcher → Development**, reconnect, and run `adb devices`. The projector should show a prompt; tick **Always allow from this computer** and press OK. **Turn USB debug OFF afterwards** so USB drives and dongles work on the USB-A port again. |
| `unauthorized` in `adb devices` | Accept the debugging prompt on the projector and tick **Always allow from this computer**. If the prompt never appears, unplug and replug the cable (or toggle **USB debug** off and on), then run `adb devices` again. |
| `adb: command not found` or "adb not found" from a toolkit script | Install Android platform-tools. The scripts look for `adb` on `PATH`, then `~/Library/Android/sdk/platform-tools/adb`, then `$ANDROID_HOME/platform-tools/adb`. Override with `ADB=/path/to/adb bash toolkit/...`. |
| "Several devices attached" | Pass `-s SERIAL` (for example `-s 192.168.1.50:37123`) or set `ANDROID_SERIAL`. `adb devices` lists the serials. |
| `--ip` cannot find the device by mDNS | Pass the full `HOST:PORT` shown on the Wireless debugging screen, e.g. `--ip 192.168.1.50:37123`, instead of just the IP. Make sure platform-tools is up to date. |
| Connection works, then drops when the projector sleeps or reboots | Expected. Wireless debugging does not survive a reboot, and sleep can interrupt the session. Re-enable it and reconnect, or use the USB data cable for long tasks. |

Wi‑Fi debugging needs the projector and your computer on the same network, and guest or hotel Wi‑Fi with client isolation blocks device-to-device connections. The USB cable is the reliable fallback. **Do not port-forward ADB (5555 or wireless-debugging ports)**, and when you are done installing, turn **ADB debug**, **Wireless debugging** and **USB debug** off in **Activity Launcher → Development**.

## USB-A devices stop working

If USB flash drives, keyboards, mice or wireless dongles stop responding on the projector's USB-A port — especially right after you used ADB — the cause is almost always **USB debug**.

On Magcubic builds, turning **USB debug** on switches the USB-A port into device mode so a computer can see the projector. That disables its host mode, so nothing plugged into it works. Fix:

1. On the projector open **Activity Launcher → Development**.
2. Turn **USB debug OFF**. Leave **ADB debug** and **Wireless debugging** as you like; they do not affect the USB-A port.
3. Unplug and replug the drive, mouse or dongle. It should work again.

If a drive still does not appear, check **Settings → System → Storage** to see whether it is listed under **USB drives**, and use **Open Files** to open it. For a device that needs power, make sure the projector is not the limiting USB power source.

## HOME role and boot home

HY300 OS is a normal HOME app layered over the stock launcher. The stock Magcubic launcher is never removed or disabled — it stays installed as a fallback — so Android always has two home apps. Making HY300 OS home means two things: it is the preferred HOME activity, and it holds the Android **HOME role**.

### Pressing HOME goes to the stock launcher

- Press **HOME** on the remote. If Android shows "Choose a home app", pick **HY300 OS** and **Always**.
- Or open **Settings → System** on HY300 OS and press **Set as home** in the home panel.
- From a computer with ADB, re-assert both:

  ```bash
  adb shell cmd package set-home-activity app.hy300.os/.MainActivity
  adb shell cmd role add-role-holder --user 0 android.app.role.HOME app.hy300.os
  ```

  You can also re-run provisioning with `--apk` (see [Install](install.md#3-install-hy300-os)). Note that `provision.sh --grants-only` only grants permissions; it does not change the home screen or role.

### The stock launcher showed once at boot, then HY300 OS appeared after HOME

Current builds (HY300 OS 0.6.1) fix the Direct Boot timing issue: the HY300 Pro resolves its HOME activity about four seconds before Android unlocks user storage (`USER_UNLOCKED`), and an app that is not Direct Boot aware is skipped for the vendor launcher instead. It is fixed in three places:

- `MainActivity` is `directBootAware`: during Direct Boot it shows a black splash window, makes no credential-encrypted/WebView calls, and starts the remote server and WebView as soon as `ACTION_USER_UNLOCKED` arrives.
- `BootHomeReceiver` (not exported) is a safety net for `BOOT_COMPLETED` and `MY_PACKAGE_REPLACED`: once after boot or an in-place update, if HY300 OS is not already in front, it brings the home activity forward. It never fires again until the next boot or update, so it cannot fight an app you opened.
- `provision.sh` sets the preferred HOME activity **and** the HOME role holder; `checks.sh` checks both in its **Boot home (Direct Boot)** section.

Expected power-on sequence: a black HY300 OS splash for about four seconds, then HY300 OS Home appears on its own; the stock Magcubic launcher never shows, and HY300 Remote comes up by itself.

If the stock launcher still appears on boot:

1. Update to the current release (Settings → System → Software update, or `adb install -r`).
2. Re-check the role holder and home activity:

   ```bash
   adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -1
   # should end in app.hy300.os/.MainActivity

   adb shell cmd role get-role-holders --user 0 android.app.role.HOME
   # should be app.hy300.os
   ```

   If either is wrong, run the two `cmd` commands above (or re-run `provision.sh` with `--apk`), wait a few seconds, and reboot.
3. Confirm HY300 OS is Direct Boot aware: `adb shell dumpsys package app.hy300.os | grep -i direct` should mention Direct Boot.
4. Run `bash toolkit/adb/checks.sh`. Its **Boot home (Direct Boot)** section prints PASS when HOME resolves to HY300 OS and the role holder is `app.hy300.os`, otherwise CHECK and tells you to run `provision.sh`.
5. Look at the boot log: `adb logcat -d -s Hy300OS | grep "boot:"`. `boot: brought HY300 OS home to the front` means the receiver fallback worked; `Background activity launch blocked` points to an Android background-activity-launch restriction, and a reboot after fixing the role usually clears it.

If the resolution lands on HY300 OS but the role is still held by another package, the boot path can still start the stock launcher; re-asserting the role with `cmd role add-role-holder` is the fix.

## WRITE_SETTINGS and brightness

`WRITE_SETTINGS` ("Allow system settings access") is a special app-op that Android grants to apps whose manifest declares it. HY300 OS uses it for two things: persisting the **brightness** slider, and shortening the screen-off timeout so **Shut off** can enter standby. It is part of the default six-grant step in `provision.sh`.

| Symptom | Fix |
|---|---|
| Brightness changes but does not stick, or resets after leaving the screen | Grant the app-op: `bash toolkit/adb/provision.sh --grants-only`. Check with `adb shell appops get app.hy300.os WRITE_SETTINGS` — it should report `allow`. |
| Shut off opens the **Turn on power control** sheet, or the Power row says **Needs setup** | Same fix: `bash toolkit/adb/provision.sh --grants-only`. The setup sheet tries to open Android's "Allow system settings access" screen if the firmware offers it; on this TV firmware that screen may not exist, so run the provisioning script from your computer. |
| `provision.sh` prints `Skipped WRITE_SETTINGS (not declared or refused)` | Make sure you are on HY300 OS 0.6.1 — it declares `WRITE_SETTINGS` in the manifest, so the provisioning script can grant it. |
| Grants were fine, then stopped after a reinstall or "Clear storage" | `pm grant` and app-op grants survive **in-place** updates (`adb install -r` and in-app OTA), but a fresh install or clearing app data can drop them. Run `bash toolkit/adb/provision.sh --grants-only` once. |

The same `--grants-only` command also checks `NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT` and `GET_USAGE_STATS`. Missing ones show up as an **Allow** row on the Wi‑Fi/Bluetooth screens or "App sizes aren't available yet" in Storage, and `checks.sh` lists each grant as granted or not. Each grant is best-effort and does not fail the script.

## Power: Shut off and Power on

**Shut off** puts the projector in **standby**, not a full power cut. The lamp and fan turn off after about 10 seconds while the CPU, Wi‑Fi, Tailscale and HY300 Remote stay alive, so you can wake it from your phone, Quick settings, Settings or the physical remote.

| Symptom | What is happening and what to do |
|---|---|
| It takes about 10 seconds (sometimes 10–13) for the lamp to go off | Expected. This firmware ignores Android's usual sleep calls, so Shut off shortens `SCREEN_OFF_TIMEOUT` to 500 ms. Android clamps that to its 10-second minimum, enters Dreaming, and the vendor lamp-off hook then turns off the lamp and fan. "Going to standby…" is shown immediately; the wall goes dark a few seconds later. |
| Nothing happens after 15 seconds / the lamp stays on | The standby watchdog aborts after 15 seconds if Dreaming never starts and restores the original timeout, so nothing is left broken. Check that `WRITE_SETTINGS` is granted (above), make sure the projector is awake, and try again. A reboot and retry clears a stuck state. |
| Shut off row says **Needs setup**, or nothing happens when confirming | `WRITE_SETTINGS` is missing. Run `bash toolkit/adb/provision.sh --grants-only`, then try again. |
| The screen is on but the remote says **Asleep** | The plane shows the launcher's last reported state. Send **Power on** (or the remote **Wake** key, or press a remote key on the projector) to bring the lamp and Home back, and the state catches up. |
| The projector will not wake from the remote page | Check the device can reach the projector (same Wi‑Fi or Tailscale — see [Remote](#remote)). The remote server stays up in standby, so wake uses the same path as any other command. **Power on** in Quick settings, Settings → System → Power, and the physical remote's power key are the other ways to wake it. |
| **Power on** says "Already on" | The projector is awake. The Power on button sends nothing in that state and just explains it is already on. |
| **Shut off** says the projector is already asleep | The launcher already knows the projector is in standby. Use **Power on** / **Wake** instead. |
| The buttons say **Not available** or a toast says "Update HY300 OS to control power here." | You are on a build older than HY300 OS 0.6.0. Update first; power controls need the bridge and vendor wake support in 0.6.0. |
| After waking, you are not on Home, or the lamp is off but the projector responds | **Power on** restores the original screen-off timeout (20 minutes on the tested HY300 Pro), turns the lamp back on, clears the standby flag and opens Home. If the lamp stays dark after the projector responds, send **Power on** again or press the physical remote's power key. |
| You need a full power-off | Standby keeps the CPU, Wi‑Fi and remote server running, so it still draws a little power and stays on the network. For a full power-off, use the physical remote's power key (as your unit allows) or unplug the projector. On the next boot HY300 OS comes home by itself after a few seconds. |

The **optional device admin** is not required for any of this in HY300 OS 0.6.1. See [Device admin](#device-admin-optional) below.

## Remote

| Symptom | Fix |
|---|---|
| The page will not load at all (`http` keeps spinning, "Projector offline") | Make sure the phone or laptop is on the **same Wi‑Fi** as the projector and you used the **Same Wi‑Fi** link (`192.168.x.x`), or that both devices are connected to **Tailscale** on the same account and you used the `100.x` link. Some guest networks block device-to-device traffic; switch networks or use Tailscale. Confirm the projector running HY300 OS with **Settings → Remote** showing "Remote is running" and "Port 8787". |
| "Remote is off" on the projector | The remote server starts with the launcher and stops with it. Start HY300 OS again (press Home on the remote, or reopen the app). If it repeatedly fails to bind port 8787, make sure only one HY300 OS instance is running — press Home, or over ADB `adb shell am force-stop app.hy300.os` and then press Home again. |
| "This link is no longer valid" or HTTP `401 unauthorized` | The token no longer matches. This happens after HY300 OS's app data is cleared or the app is reinstalled, which creates a new token. Open **Settings → Remote** on the projector, rescan the QR code (or copy the new link) and update any bookmarks, Shortcuts or Home Screen icons. |
| The page says the projector is offline but the projector is on | The server is only reachable while HY300 OS is running and on a network. Check the projector's Wi‑Fi or Tailscale from Settings → Network/Remote, press **Refresh remote links** on Settings → Remote, and check that you are on the same network. If another app was in front, commands queue and HY300 OS is brought forward; the launcher must be able to start. |
| Tailscale link is missing from Settings → Remote | Install Tailscale on the projector, sign in, keep it connected (unrestricted battery / Always-on VPN if offered), then press **Refresh remote links** on Settings → Remote. Check the Tailscale admin console that the projector shows Connected and has a `100.x` address. |
| The remote loses the projector after some time | Firmware battery management may stop Tailscale on the 1 GB projector. Set Tailscale to **Unrestricted / Don't optimize** and enable **Always-on VPN** for it if Android offers it; open Tailscale once on the projector if the admin console shows it was last seen long ago. |
| The remote says **Projector offline. Retrying.** after opening YouTube, Netflix or another app | On builds before 0.6.1 the remote server lived inside the launcher process, which Android's low-memory killer could reclaim on the 1 GB projector while another app was in front. Update to HY300 OS 0.6.1: the remote server now runs in its own lightweight foreground process (`:remote`) and stays online; if it is still unreachable, check the projector's Wi‑Fi/Tailscale and that the full link with `?t=` is correct. |
| Photo will not upload from an iPhone | The server accepts JPEG, PNG and WebP up to 12 MB. If the picker returns a HEIC the phone's browser cannot decode, or the native picker misbehaves in Safari/standalone mode, try a JPEG, use the **Choose another photo** slot, or convert the image in a Shortcut first. Real-iPhone HEIC picking is the one path verified only in emulation; see [HY300 Remote](remote.md#known-limits). |
| An announcement or photo will not go away | Press any remote key or **Back** on the projector remote, or tap **Back** on the remote page. Announcements close on their own after 20 seconds while the launcher is in front; if HY300 OS was backgrounded, the timer pauses and the announcement closes when you return. |
| Shortcuts / curl fail even though the page loads | Use `http://<ip>:8787` as the base without the trailing `/?t=`, send the token as `Authorization: Bearer <token>` (or `?t=<token>`), send JSON with `Content-Type: application/json` for `/api/command`, and raw image bytes with `Content-Type: image/jpeg|png|webp` for `/api/upload`. Check the status code in the reply: 400 means bad command/JSON, 401 wrong token, 413 too large, 415 not an image. |
| Remote works at home but not away from home | That is expected without Tailscale. AirPlay and ScreenCast also stay local to Wi‑Fi. To control the projector away from home, install Tailscale on both the projector and your phone/laptop and sign in to the same tailnet, as in [HY300 Remote](remote.md#anywhere-with-tailscale-optional). |

Never port-forward port 8787 on your router. The remote is plain HTTP and the token is the only credential; keep it on your LAN or inside Tailscale.

## Software update and OTA

| Symptom | Fix |
|---|---|
| "Couldn't check for updates" / "Couldn't reach the update server" | The projector needs internet access over Wi‑Fi (Tailscale is not required, but the projector still needs a real internet route). Check Wi‑Fi on the projector, try loading a YouTube video or another network request, and rule out a router firewall/blocking DNS. The manifest fetch times out after 10 seconds; press **Try again**. If the hosted server itself is down, the installed build keeps working — try again later. |
| **Version X is ready** never appears | The manifest's `versionCode` must be higher than the installed app's. Only higher versionCodes are offered; there is no staged rollout or channel. Check `<manifest-url>` in a browser or `curl` and confirm `versionCode`, `versionName` and `sha256` look right. |
| The Android "Do you want to update this app?" prompt never appears, or the screen seems stuck after Install update | Make sure you are on HY300 OS 0.6.1: it declares `REQUEST_INSTALL_PACKAGES`, so Android shows the prompt. On current builds the prompt opens with **Cancel** focused: press **Left** to move to **Update**, then **OK**. If it still does not show, check that you are looking at the projector's screen (not the phone remote), and use `adb install -r` with the downloaded APK as a fallback. |
| "The update file didn't match its fingerprint. Nothing was installed." | The downloaded file's SHA-256 did not match the manifest. Nothing changed. Press **Try again** for a fresh download. If it repeats, the file on the server is corrupt or the manifest's `sha256` is wrong — republish the release on the server. |
| "That update is larger than HY300 OS expects" or "…missing its fingerprint" | The APK exceeded the updater's 120 MB cap, or the manifest has an invalid `sha256` (it must be 64 hex characters). Fix the manifest/APK and republish. |
| "The update server sent something HY300 OS didn't understand." | The manifest JSON is malformed or fails validation: `versionCode` must be an integer above 0, `apk` and `versionName` non-empty, `url` a valid `https://` URL, `sha256` 64 hex characters. Manifests over 64 KB are rejected. |
| Install fails with an installer error | Press **Try again**. Make sure the projector has free storage. As a fallback, download the same versioned APK on a computer and run `adb install -r hy300-os-<version>.apk`; an in-place ADB install keeps data, settings and grants. |
| The update installed but the in-app "Updated to X. Restarting…" line was never shown | Expected on the device: Android replaces the running app process during an in-place update, so you see the system prompt, about a second or two of black, and then the launcher reopens on the new version. That line is visible in the browser preview only. |
| The projector fails to start after an update | Reboot it; if it still fails, reinstall the previous known-good APK over ADB (see [Rollback and reinstalling a previous APK](updates.md#rollback-and-reinstalling-a-previous-apk)) and report the problem with the build's version number and logcat output. |

### Build and signing errors

| Message / symptom | Fix |
|---|---|
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` from `provision.sh` or `adb install -r` | The APK you are installing is signed with a different key than the HY300 OS already on the projector (for example a debug build, or a fork signed with your own key). Use the same release key, or uninstall `app.hy300.os` first (its settings and remote token reset) and install again. `provision.sh` offers to do this for you. **Moving from a pre-0.6 build?** Those builds used an older package id and signing key, so they install alongside HY300 OS rather than updating it — uninstall the old app from the Android app list (its settings and remote token reset), then install HY300 OS 0.6.1 and run provisioning. |
| Gradle warns "no keystore.properties found, signing release with the DEBUG key" | You are building a release without a release keystore. Run `bash scripts/android-build.sh init-signing` (or set `HY300_SIGNING` / `android/keystore.properties`). A debug-signed APK is fine for local testing only; it cannot replace a release install in place. |
| `publish-update.sh`: "APK signer is not the HY300 OS release key … Refusing to publish" | The built APK's signing certificate SHA-256 does not match `HY300_CERT_SHA256`. For the hosted server that should be the HY300 OS fingerprint; for your own keys set `HY300_CERT_SHA256` to the digest printed by `"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --print-certs .out/apk/hy300-os-release.apk`. |
| `No JDK 17 found` / Gradle fails to start a JVM | Install JDK 17 (for example `brew install openjdk@17` or your package manager's `openjdk-17-jdk`) and set `JAVA_HOME` if it is not in a standard location. |
| `No Android SDK with platforms;android-34 found` / `build-tools 34.0.0 not found` | Install Android SDK package `platforms;android-34` and `build-tools;34.0.0` and set `ANDROID_HOME` to the SDK root. |
| `Could not read version from the APK` | `aapt2` was missing or failed; check `ANDROID_HOME/build-tools/34.0.0/aapt2`. Building without bumping `versionCode` is not a `publish-update.sh` error by itself, but the release host must not already have a same-or-higher version, and the projector will not take a lower versionCode. |
| `Public HEAD failed`, `Public APK size mismatch`, or `Public latest.json field … mismatch` | The files uploaded to the server are not what you just built, or the public URL is wrong. Check `HY300_PUBLIC_BASE`, DNS/TLS, reverse-proxy caching, and that the upload finished. Re-run `publish-update.sh`; an old or partial upload is never a valid release. |
| `shasum: command not found` | Install Perl's `shasum` (part of `Digest::SHA` / perl-core on most Linux distributions) or run the script on macOS/WSL where it exists. |
| A source build cannot find the web build, or Gradle says `No web build at …` | Run the build through `scripts/android-build.sh release` rather than calling Gradle alone; it builds the Vite app into `HY300_WEB_OUT` (default `.out/web-android`) and passes `-PwebDist` to Gradle. Make sure `npm install` has been run. |
| You changed the app's package name or version and updates stopped working | In-place updates require the same application id (`app.hy300.os`) and the same signing key. Bump `versionCode` for every release; if you change the application id, it becomes a separate app and cannot update over an existing install. This is also why 0.5.0 cannot update to 0.6.0 (`app.hy300.os`) in place: it is a separate package with an older signing key, so uninstall the old app and install 0.6.1 fresh. See [Customization](customization.md). |
| You lost the release keystore | Existing installs cannot update in place anymore; you must uninstall/reinstall with a new key or publish under a new application id. Keep a backup of `~/.config/hy300-os/signing/` (or your `HY300_SIGN_DIR`). |

Note that Android shows its own confirmation prompt on every update — that is expected, not an error. Cancel is focused; press **Left** to move to **Update**, then **OK**.

## Device admin (optional)

HY300 OS declares an optional device-admin receiver, `app.hy300.os/.PowerAdminReceiver`. It exists for a force-lock capability from earlier builds. In **HY300 OS 0.6.1 it is not required**: Shut off uses the `WRITE_SETTINGS` grant, and the Power UI does not check for the admin.

- `provision.sh` activates it by default (so earlier-style setups stay consistent). Skip that step with `--no-power`.
- `checks.sh` reports it in its **Power control** section as active or not active. "NOT active" is informational on HY300 OS 0.6.1 — it does not mean Shut off is broken. If Shut off fails, check `WRITE_SETTINGS` instead.
- To remove it: `adb shell dpm remove-active-admin app.hy300.os/.PowerAdminReceiver`. It is also removed when you uninstall HY300 OS. You can re-enable it later by re-running `provision.sh` without `--no-power`.
- The admin's only policy is force-lock; on this projector's firmware the lock screen is disabled, so it has no day-to-day effect. It does not give HY300 OS any other device-admin powers.

Rollback remains simple: removing the admin never uninstalls the app, and uninstalling the app removes the admin.

## Never read `/sys/class/prj/bl_duty`

**Do not read `/sys/class/prj/bl_duty`.** On the HY300 Pro this vendor sysfs file is tied to the lamp/display driver in a way that reboots the projector when read. Reading it with `cat`, `adb shell cat`, a file manager, a script or a monitor can drop your Wi‑Fi/ADB session mid-work and trigger an unexpected reboot.

- Treat the whole `/sys/class/prj/` vendor tree (and `/sys/class/backlight/tv/` internals) as off-limits for casual debugging. Use HY300 OS's own screens, the HY300 Remote `/api/state` power fields, and Android's `dumpsys`/`getprop` output instead.
- If you copied a command from a forum or script that reads `bl_duty`, remove that line. No troubleshooting step in this repo requires it.
- A reboot because of this drops wireless debugging and changes its port; you will need to re-enable **Wireless debugging** from **Activity Launcher → Development** (and keep **USB debug** off) before ADB works again.
- After an unexpected reboot, HY300 OS should still come back to Home on its own after the few-second Direct Boot splash. If it does not, see [HOME role and boot home](#home-role-and-boot-home).

## Resetting app data and uninstalling

Clearing HY300 OS's storage resets the launcher without removing it:

```bash
adb shell pm clear app.hy300.os
```

Or on the projector: **Settings → System → Advanced → Android app list → HY300 OS → Storage → Clear storage** (wording varies slightly in the stock Android app list). After clearing:

- Favorites, theme, names, ambient/display settings, widgets, saved recent apps and the Weather cache return to defaults, and the first-run onboarding appears on next launch.
- **The remote token is regenerated.** Every previously saved HY300 Remote link and Shortcut returns 401 until you rescan **Settings → Remote** and update them.
- In-place installs keep permissions, but a full storage clear can reset app-op grants. Run `bash toolkit/adb/provision.sh --grants-only` once afterwards so the Wi‑Fi/Bluetooth screens, brightness, Shut off and per-app sizes keep working.
- The HOME role and preferred home activity are unaffected by clearing data; press Home and HY300 OS comes back.

To uninstall completely:

```bash
adb uninstall app.hy300.os
```

Or use `bash toolkit/adb/restore.sh --stock-home` to return to the original launcher and `bash toolkit/adb/restore.sh --remove-hy300` to do both (it asks before uninstalling only `app.hy300.os`). Uninstalling removes the app's settings, favorites, remote token, uploaded wall photos and the optional device admin with it. The stock launcher and all built-in projector features are left in place.

- **Uninstalling the previous app (0.5.0 or earlier):** uninstall it from Android's app list under **Settings → System → Advanced → Android app list**. It is a separate package from HY300 OS 0.6.x; removing it also removes its optional device admin and remote token.

## Debloat and restore

| Symptom | Fix |
|---|---|
| A built-in app is missing after running `debloat.sh --apply` | Undo the last run with `bash toolkit/adb/restore.sh`. To re-enable **every** allow-listed package that is disabled, including if the run logs were deleted, use `bash toolkit/adb/restore.sh --all`. Then wait about 15 seconds before rebooting; the script syncs for you. |
| `debloat.sh` printed `PROTECTED, skipped` | Expected. The script refuses to touch anything matching [`toolkit/adb/lists/keep.txt`](../toolkit/adb/lists/keep.txt): ScreenCast/AirPlay/Miracast/DLNA, HDMI and USB input, keystone/focus/rotation, the remote, Wi‑Fi, Bluetooth, audio, WebView, Settings, Play Store, YouTube, Netflix, the stock launcher and HY300 OS. |
| `debloat.sh` says "not on this unit" | The package id is not installed on your firmware variant; nothing to do. The lists combine public teardowns across the HY300 Pro family (`com.htc.*` and `com.hy.*` variants), so many entries will be absent on any one unit. Run `inventory.sh` first and use `--list FILE` if your unit differs. |
| Packages re-enabled or a disabled app is back after an update | Vendor updaters can restore packages if left enabled. The default `security` profile includes the vendor OTA channels for that reason; avoid re-enabling those unless you want vendor firmware updates. Restore never disables anything, and `--apply` only disables; nothing in the toolkit uninstalls packages. |
| You rebooted right after applying and some packages are back | Android saves package state lazily. `debloat.sh --apply` waits 15 seconds and syncs before returning; if you rebooted during that window, re-run the dry run and apply again. |
| You want to test without changing anything | `debloat.sh` is a dry run by default (`--dry-run` is explicit too). Read the plan, then add `--apply`. `provision.sh --dry-run` prints its steps without changing anything. |

## Picture, brightness and display

| Symptom | Fix |
|---|---|
| Edges of the HY300 OS interface are cut off | Open **Settings → Display → Fit to wall** (or Settings → Projector → Fit to wall) and press Left/Right until all four corner marks are visible. This shrinks the HY300 OS interface by up to 8%; it does not resize movies or other apps. |
| The picture is tilted sideways or keystoned | Up-down tilt is corrected automatically; for a sideways tilt use four-corner correction in the projector's own **Focus & keystone** app (Home plane, Quick settings, or Settings → Projector). |
| Text is blurry or soft | Turn the focus wheel on the side of the projector while looking at **Settings → Projector → Calibrate picture → Focus & sharpness**; adjust until the small line pairs stop shimmering. |
| The brightness slider moves but the backlight does not change or does not persist | See [WRITE_SETTINGS and brightness](#write_settings-and-brightness). Without the grant the value cannot be written to system settings. |
| The screen goes dark or dim on its own while watching the Home screen | Ambient mode starts after the idle timeout (default 10 minutes). Press any button to come back, and set **Settings → Ambient → Start after → Never** if you do not want it. Ambient never starts while another app is in front. |
| Colors look wrong or near-blacks are crushed | Use **Calibrate picture → Greyscale steps** and **Color bars** to check the panel; the patterns are static and full-screen. |

## Wi‑Fi and Bluetooth

| Symptom | Fix |
|---|---|
| The nearby Wi‑Fi list is empty or network names do not appear | Grant Wi‑Fi access: run `bash toolkit/adb/provision.sh --grants-only`, or press **Allow Wi‑Fi access** on the Wi‑Fi screen. Wi‑Fi scanning on Android 14 requires Location and Nearby devices permission; if the list says networks refresh every couple of minutes, Android is throttling scans — wait or press **Scan again**. If Wi‑Fi is off, use **Wi‑Fi controls** to turn it on, then come back. |
| Pressing a network or Wi‑Fi controls opens Android's panel instead of joining directly | Expected. Android does not allow third-party apps to join, forget or toggle Wi‑Fi; the in-OS screen opens the official Android Wi‑Fi panel for that one step, and refreshes when you return. |
| The Wi‑Fi panel will not open | Open **Settings → System → Advanced → Android settings** as a fallback. Make sure the stock Settings app was not disabled (the toolkit's keep list protects it). |
| **Find devices** in Bluetooth shows nothing, or scanning never finishes | Make sure you are on HY300 OS 0.6.1, which includes the Bluetooth scanning fix. Also confirm `BLUETOOTH_SCAN` and `BLUETOOTH_CONNECT` are granted (`provision.sh --grants-only`) and press **Allow Bluetooth access** if the row is shown. Put the speaker, remote or controller in pairing mode, keep it close, and press **Find devices** again; scanning stops by itself when done. |
| A nearby device shows as "Unknown device" | Some devices do not advertise a name; that is the device, not a bug. You can still select it to pair. |
| I cannot turn Bluetooth off or unpair a device from the HY300 OS screen | Android 14 does not allow apps to disable the Bluetooth radio or remove bonds. Use the clearly labelled **Bluetooth settings** row on the Bluetooth screen (or in a paired device's sheet) — it opens Android's Bluetooth settings, and Back returns to HY300 OS. |
| Bluetooth keeps turning on/off or pairing does not finish | Finish pairing in Android's own pairing dialog (PIN/passkey). If the Bluetooth enable dialog does not appear, use the **Bluetooth settings** row. Turning Bluetooth on in the Audio/Bluetooth flow requires the enable permission dialog; accept it. |

## Performance, memory and keys

| Symptom | Fix |
|---|---|
| The interface feels slow or ambient scenes stutter | In **Settings → Display → Motion & performance**, set **Performance** to **Light** (and **Reduce motion** to **On** if you want no transitions). Close unused apps. The HY300 Pro has 1 GB of RAM; the projector is tuned for the Light tier. Check actual memory with `bash toolkit/adb/checks.sh` — the target is 150 MB total (app plus WebView renderers) and the kill switch is 180 MB. Heavy vendor bloat is a common cause; the opt-in **bloat** profile in `debloat.sh` can disable some extras reversibly. |
| Cold start is slow after installing or after an update | The first launch after install or an update rebuilds caches and is slower than steady state. Measure with `checks.sh --runs 3`; the results file records `am TotalTime` and the shell's `first-paint` line for each run. |
| A remote button does nothing, or you want to map a new button | Run `bash toolkit/adb/checks.sh --keys 20` and press every button on the remote during the 20 seconds. The script logs the keycodes and IR scancodes that reached HY300 OS unhandled into `toolkit/out/checks-<time>/results.md`, which is what to use when adding a mapping. |
| A key press is "swallowed" once in Ambient | Expected: the first button press wakes you back to where you were; press it again if you meant to act on that screen. |
| The remote's Home button does not return to HY300 OS | See [HOME role and boot home](#home-role-and-boot-home). If the stock launcher has focus, press Home again or use the system's home-app picker. |

## See also

- [Install](install.md) — ADB setup, provisioning flags, checks and restore commands.
- [Using HY300 OS](guide.md) — what each screen and button does.
- [HY300 Remote](remote.md) — link, token, Tailscale, API and known limits.
- [Updates and self-hosting](updates.md) — the update flow, manifest format, signing and self-hosting.
- [FAQ](faq.md) — project scope, other projectors, privacy and forks.
