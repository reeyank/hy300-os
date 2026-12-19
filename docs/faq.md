# FAQ

Short answers to the questions people ask before installing HY300 OS on a projector.

## What is HY300 OS?

HY300 OS is a fast, standalone **home screen (launcher) app** for the Magcubic / Alwtniet **HY300 Pro** projector. It installs as one small Android app (`app.hy300.os`, 439,443 bytes — 439 KB) on top of the projector's stock Android 14 firmware, registers as a HOME app, and gives the projector a dark, remote-first interface designed for the HY300 Pro's 1 GB of RAM and 1280×720 panel. The interface is a Vite + React + TypeScript web app bundled inside a tiny Android WebView shell with Kotlin bridges; the full picture is in [Architecture](architecture.md) and [HY300 OS documentation](index.md).

## What HY300 OS is not

- **Not a ROM, firmware flash or custom Android build.** It never flashes a partition, replaces system files, unlocks the bootloader or touches the stock Android installation. Uninstalling it returns the projector to the stock launcher.
- **Not a root tool.** It does not require or use root, and it does not unlock or patch the vendor firmware.
- **Not a replacement for the projector's built-in apps.** ScreenCast/AirPlay, HDMI and USB input, keystone, focus, rotation and the IR remote are all still the projector's own software; HY300 OS links to them and layers its own screens around them.
- **Not a streaming service or an account.** There is no login, no subscription, no cloud and no telemetry.
- **Not a way to bypass the HY300 Pro's hardware or firmware limits.** The lamp, fan, speaker, Wi‑Fi radio, Bluetooth radio and standby behavior are what the vendor firmware provides. HY300 OS works with them through Android's public APIs and the projector's own built-in apps.

## Which projector or device do I need?

HY300 OS is built for and verified on the **Magcubic / Alwtniet HY300 Pro** running **Android 14** (the 2026 firmware with an **Allwinner H726** SoC, Mali‑G31 GPU, 1 GB RAM and a 1280×720 display, build `Projector.20260318.111759`). That is the hardware the interface, remote key map, power controls, screen fit and toolkit lists were tuned for.

The APK itself declares Android 8.0+ (`minSdk 26`, `targetSdk 34`), so it can install on many Android TV boxes and projectors, but **other devices are not officially supported**:

- The built-in feature links (ScreenCast, HDMI/USB input, keystone/focus, files) try a list of known vendor packages, then label matching, then stock Android panels. On a different box they may resolve to different apps or not exist, and the UI degrades to a plain message.
- In-OS power controls (Shut off / Power on), the vendor wake path and the debloat lists are specific to this HY300 Pro firmware. Shut off uses a workaround for this firmware's disabled lock screen and its vendor lamp-off hook; on another device it may do nothing or behave differently. Do not assume it works.
- The toolkit's package lists come from public teardowns of the HY300 Pro family (`com.htc.*` and `com.hy.*` H726 variants, plus older H713 builds). Always run `bash toolkit/adb/inventory.sh` first on your unit and use `--list FILE` for `debloat.sh` instead of applying the defaults blindly.
- Other projectors in the same family (HY300 variants, H713 boxes) may mostly work with different package ids; see [Customization](customization.md#adapt-to-another-projector-or-android-tv-box) for how to adapt the feature map and lists.

If you have a different projector or TV box, treat this repository as a working reference launcher you can adapt, not a supported download.

## Does it keep the projector's built-in features?

**Yes.** That is the core design rule: HY300 OS is a layer on top of stock Android, not a replacement.

- **ScreenCast / AirPlay / Miracast / DLNA** — the projector's built-in ScreenCast receiver is still installed and opens from the Home plane's **ScreenCast** control, Quick settings, Settings → Projector, and the Mirror hub's **Open ScreenCast**.
- **HDMI and USB input** — the built-in input switcher opens from **Input** on Home, Quick settings, Settings → Projector → **HDMI and USB**, and Search.
- **Keystone, focus, flip and rotation** — the built-in controls open from **Focus & keystone** on Home, Quick settings and Settings → Projector. HY300 OS also has its own **Calibrate picture** test patterns and **Fit to wall** overscan for its own interface.
- **Wi‑Fi, Bluetooth, sound and the speaker** — HY300 OS has its own in-OS Wi‑Fi, Bluetooth, Sound and Storage screens for facts, scanning and devices, and opens Android's official panel or dialog only for the final step Android reserves for the system (joining or toggling Wi‑Fi, enabling or pairing Bluetooth, uninstalling an app).
- **The IR remote, Play Store, YouTube, Netflix, the stock file manager and the stock Settings app** — all remain installed and reachable. The stock Settings app is behind **Settings → System → Advanced** for rare system settings; **Home** always brings HY300 OS back.
- **The original launcher** — never removed or disabled. It stays installed as a fallback. You can switch back to it at any time with **Settings → System → Advanced → Open the original launcher**, or `bash toolkit/adb/restore.sh --stock-home`.

The optional cleanup (`toolkit/adb/debloat.sh`) is the only thing that disables anything, it only disables allow-listed firmware malware/bloat, it never uninstalls, and it refuses to touch anything on [`toolkit/adb/lists/keep.txt`](../toolkit/adb/lists/keep.txt), which protects every built-in feature listed above.

## Do I need root?

**No.** Installing HY300 OS needs only ADB (Android's debugging connection) once, from a computer, to sideload the APK and run the provisioning script. ADB is a standard developer feature; you do not root the projector, unlock a bootloader or modify the system partition. The optional debloat step also only uses ordinary `pm disable-user` over ADB, and every change is reversible.

After installation, ADB is not needed at all: updates happen inside HY300 OS over Wi‑Fi. Turning ADB debugging off when you are done is recommended.

## What is the difference between standby (Shut off) and a full shutdown?

**Shut off** in HY300 OS (Settings → System → Power, Quick settings, or HY300 Remote) puts the projector into **standby**:

- The lamp and fan turn off after about **10 seconds** (Android enforces a 10-second minimum screen-off timeout, then the vendor lamp-off hook runs; expect 10–13 seconds).
- The CPU, Wi‑Fi, Tailscale (if installed) and HY300 Remote **stay on**. That is what lets you wake the projector from your phone, from Quick settings, from Settings, or with the physical remote.
- **Power on** restores the original screen-off timeout, turns the lamp back on and brings HY300 OS Home back to the front.
- Because the electronics stay awake, the projector still draws some power and stays on your network while "off". It is a nap, not a disconnect from the wall.

A **full shutdown** is the physical kind: the remote's hardware power key (as your unit handles it) or unplugging the projector. The next time it powers on, HY300 OS comes up as the home screen on its own after a black splash of about four seconds during Android's Direct Boot; you do not need to press Home. The projector's built-in features and apps behave exactly as they do on stock firmware after a cold boot.

Do not confuse either with **Ambient** mode: Ambient is a quiet screensaver (a dim clock, a slow projector beam or film stills) that appears after 10 minutes of idle by default. The lamp stays on in Ambient. Any button returns you to where you were. You can set Ambient to never start in Settings → Ambient.

## Is it private? Does it work offline?

HY300 OS is designed to be local-first and quiet:

- **No accounts, no cloud, no analytics, no telemetry.** There is no HY300 OS server collecting usage. The launcher's interface — pages, fonts, icons, the remote page — is bundled inside the APK. The WebView is configured to opt out of metrics uploads and Safe Browsing lookups, and the app sets `allowBackup="false"`.
- **Works offline.** Opening and using the launcher, browsing your apps, launching installed apps, switching themes, using the Remote on your local Wi‑Fi, casting on local Wi‑Fi and reading uploaded wall photos need no internet. Only these features make network requests:
  - **Weather widget** — when you turn it on in Settings → Home → Widgets, the app asks Open-Meteo (no API key, no account) to look up the city set in **Weather place** and fetch its forecast, about every 20 minutes. It does not run in the browser preview or when you are not using the Weather widget.
  - **Software update** — when you press **Check for updates** (or install an update), the app fetches the release manifest and APK from the release server over HTTPS. Checks are manual only; there is no background polling.
  - **HY300 Remote** — your browser talks to the projector's own server on port 8787 over your LAN or your Tailscale tailnet. The remote page itself loads nothing from the internet and sends a strict Content-Security-Policy. If you install Tailscale, Tailscale handles its own network traffic.
  - **Links you open** — choosing a link or a Play Store app opens it in the normal app or browser, just as on stock Android.
- **Permissions are scoped to the features.** The manifest requests internet and network state; Wi‑Fi/Bluetooth and nearby-devices permissions (used for the in-OS system screens — Android also requires Location permission for Wi‑Fi scanning); notification-free storage usage access (`PACKAGE_USAGE_STATS`) for per-app sizes; `WRITE_SETTINGS` for brightness and standby; `REQUEST_INSTALL_PACKAGES` for self-updates; and `RECEIVE_BOOT_COMPLETED` for the boot-home safety net. It does not request contacts, camera, microphone, SMS, call logs or broad `QUERY_ALL_PACKAGES` visibility.
- **Remote photos** stay in app-private storage on the projector, are pruned to the newest 20, and the app only displays photos from its own loopback server. The remote token is generated locally with a secure random generator and never leaves the projector except in the link you choose to open or scan.
- **Keep the remote link private.** The token in the URL is the only thing protecting the remote on your network. See [HY300 Remote](remote.md#security-notes).

## Can I rename it, fork it or build my own version?

**Yes.** HY300 OS is MIT-licensed open source, and the UI copy, app label, package id, themes, defaults and release details are all editable in the repo. The product name matches both the projector it is built for and the repository (`hy300-os`); if you fork it, you can keep the name or change it.

- **Small personal changes** — your name, projector name, theme, favorites, widgets, Ambient settings and Weather place — don't need any code at all: they are in Settings and in onboarding.
- **Rebranding a fork** — change the app label (`android/app/src/main/res/values/strings.xml`), the package/application id (in `android/app/build.gradle.kts` and the Kotlin package paths), the launch icon, the default profile, the themes and the copy. Remember that changing the application id makes it a separate app that installs alongside the original and cannot update over it; changing the signing key has the same effect unless you uninstall first. The release server, manifest URL and signing key are yours to change as well. Start with [Customization](customization.md) and [Build from source](build.md).
- **The hosted release** has its landing page at <https://hy300.reeyan.md/> and serves the author's signed APK and manifest from `https://hy300-os-releases.exe.xyz` (the same server); you cannot publish your own builds there. To ship updates to your own users, sign with your own key, set your own manifest URL in the app, and host `latest.json` + versioned APKs on your own HTTPS server — see [Updates and self-hosting](updates.md#self-hosting-updates).
- **License:** MIT. You can use, copy, modify, merge, publish, distribute, sublicense and sell copies, as long as you keep the copyright and license notice and provide no warranty. See [LICENSE](../LICENSE).

## Is it free? What does it cost to run?

HY300 OS is free and open source under the MIT license. There is no paid tier. You provide the projector and a computer with ADB for the one-time install. Optional pieces cost nothing on a personal scale: Tailscale for remote access away from home has a free personal plan, and updates work without any server you pay for if you use the hosted release. If you publish your own builds, you pay only for whatever small HTTPS host you choose to run; the included release server is one tiny Python file that runs on a small VM behind a TLS proxy.

## Does it need Tailscale or an internet connection?

- **Internet:** no for the launcher itself. Yes for in-app software updates, the Weather widget, and streaming apps. See [Is it private? Does it work offline?](#is-it-private-does-it-work-offline).
- **Tailscale:** optional and only for **HY300 Remote away from home**. On the same Wi‑Fi, the HY300 Remote web app works with no Tailscale at all. The projector's screen mirroring (AirPlay, Miracast, DLNA) always needs the sender and the projector on the same Wi‑Fi; it does not go over Tailscale. Setup is in [HY300 Remote](remote.md#anywhere-with-tailscale-optional).

## How do updates work? Can I go back to an older version?

Open **Settings → System → Software update → Check for updates**. When a newer release is on the release server, HY300 OS downloads it over HTTPS, verifies its SHA-256 against the manifest, and hands it to Android. Android shows its own one-tap confirmation prompt (it opens with **Cancel** focused: press **Left**, then **OK**), installs the new version in place, and HY300 OS reopens on the new version with your settings, favorites, grants and remote token intact. The full flow and how to publish or self-host are in [Updates and self-hosting](updates.md).

There is no in-app downgrade button: Android does not accept a lower versionCode as an in-place update, and HY300 OS only offers manifests with a higher versionCode. If a new build has a problem, the normal fix is a newer fixed build. If you need to reinstall an older known-good APK yourself, older versioned APKs remain on the hosted server; you can install one over ADB, uninstalling first if Android refuses the downgrade (which resets app data). Details are in [Rollback and reinstalling a previous APK](updates.md#rollback-and-reinstalling-a-previous-apk).

## Will my projector keep updating in place if I use the hosted APK?

Yes, as long as the installed app and the hosted APK are both signed with the same release key and share the package id `app.hy300.os`. That is the case for the hosted APK and GitHub Releases. HY300 OS 0.6.0 introduced a new package (`app.hy300.os`) with a new signing key: builds up to 0.5.0 used an older package id, so they cannot update to 0.6.x in place — uninstall the old app once from Android's app list, install 0.6.1, and from then on updates install in place. If you build your own APK with your own signing key (or a debug build), it cannot install over the hosted app — and the hosted app cannot install over yours — until you uninstall `app.hy300.os` first or change the application id for a fork. Back up your own release key if you publish your own builds; losing it blocks future in-place updates.

## Does it replace the stock launcher or disable anything?

No. Making HY300 OS the home screen sets it as the preferred HOME activity and the HOME role holder; the stock launcher stays installed and enabled as a fallback. The toolkit never uninstalls packages and never disables a built-in feature. The only thing that disables packages is the optional, dry-run-first `debloat.sh --apply`, which only touches its allow-lists, refuses everything in `keep.txt`, and writes a restore script before changing anything. `restore.sh --stock-home` puts the original launcher back; `--remove-hy300` also uninstalls `app.hy300.os` only.

## What happens to my settings and the remote link?

Settings (favorites, theme, name, projector name, widgets, Ambient, Display, Weather place), the remote token, grants and the optional device admin survive in-place updates (`adb install -r` and in-app OTA). They stay until you uninstall HY300 OS or clear its app data. Clearing app data resets the launcher to first-run setup and creates a new HY300 Remote token, so previously saved remote links and Shortcuts stop working until you rescan **Settings → Remote**. The same goes for reinstalling the app. See [Resetting app data and uninstalling](troubleshooting.md#resetting-app-data-and-uninstalling).

## Why does the update screen mention Android's prompt every time? Can I skip it?

No. Android requires a user to confirm every app install or update through its own PackageInstaller dialog, even for an app updating itself. HY300 OS prepares and verifies the update, then Android shows "Do you want to update this app?" with **Cancel** focused — press **Left** to move to **Update**, then **OK**. That is the one tap (two button presses) per update; it is by design and not a bug.

## Something is wrong. Where do I look?

- [Troubleshooting](troubleshooting.md) covers ADB, USB ports, the home screen and boot, `WRITE_SETTINGS` and brightness, Shut off and Power on, HY300 Remote, updates and signing errors, device admin, cleanup, display and performance.
- If you never read another line: **never read `/sys/class/prj/bl_duty`** on the projector — it reboots the HY300 Pro.
- For bugs and feature requests, open an issue on [GitHub](https://github.com/reeyank/hy300-os/issues); contribution guidance is in [CONTRIBUTING.md](../CONTRIBUTING.md), and security reports should follow [SECURITY.md](../SECURITY.md) instead of a public issue.

## See also

- [Install](install.md) — from stock projector to HY300 OS as home.
- [Using HY300 OS](guide.md) — every screen, control and setting.
- [HY300 Remote](remote.md) — phone and laptop control, API and security.
- [Updates and self-hosting](updates.md) — updates, signing, publishing and rollback.
- [Troubleshooting](troubleshooting.md) — fixes and warnings.
- [Documentation home](index.md) · [Build from source](build.md) · [Customization](customization.md) · [Architecture](architecture.md)
