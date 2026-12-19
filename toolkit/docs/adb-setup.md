# Connect the HY300 Pro to your computer (ADB)

HY300 OS is installed over ADB, Android's developer connection, from a Mac or Linux machine. You do this once. After
that the projector runs on its own.

What to expect on the HY300 Pro:

- Its Wi-Fi IP address is shown on the projector under **Settings > Network** (usually something like `192.168.x.x`).
  Many units also advertise a casting name such as `HY300PRO-xxxx` to AirPlay/Miracast.
- ADB is usually off out of the box: port 5555 is closed and no wireless-debugging service is advertised until you
  turn debugging on.
- On some units the USB-C port is power-only. Use the **USB-A** port on the projector with a USB-A to USB-C data
  cable for a wired ADB connection.

## 1. Turn on Developer options

1. On the projector, open **Settings**, then **About** (some builds call it **System info**).
2. Select **Build number** (on Magcubic builds it can be **Model**) and press OK on the remote 7 to 10 times, until it says you are a developer.
3. Go back. **Developer options** is now in Settings, usually under **System** or **Other settings**.

## 2. Turn on debugging

In Developer options, turn on:

- **ADB debugging** (sometimes **USB debugging**). This is the main switch.
- **Wireless debugging**, if your build shows it.

Note: on Magcubic builds, **USB debugging** switches the projector's USB-A port into device mode. USB drives, mice and keyboards stop working on that port until you turn it off again.

## 3. Connect

If `adb` is not on your `PATH`, use the full path to Android platform-tools, for example
`~/Library/Android/sdk/platform-tools/adb` on macOS or `$ANDROID_HOME/platform-tools/adb` on Linux.

### Option A: Wi-Fi (no cable)

1. Find the projector's IP address under **Settings > Network** (for example `192.168.x.x`). Open
   **Developer options > Wireless debugging** on the projector. It shows an IP address and port, for example
   `192.168.x.x:37123`.
2. If it offers **Pair device with pairing code**, select it and run on your computer, with the pairing port and
   6-digit code it shows:

   ```bash
   adb pair 192.168.x.x:<pairing-port> <code>
   ```

3. Then install, using the port from the main Wireless debugging screen:

   ```bash
   bash toolkit/install.sh 192.168.x.x:<port>
   ```

Older units accept a plain `adb connect 192.168.x.x:5555`. The 2026 H726 units require the pairing step, and some ship
without a pairing screen at all. If you have no pairing screen, use the cable.

### Option B: USB data cable

1. Use a **USB-A to USB-C data cable** (not a charge-only cable). Plug the USB-A end into the projector's USB-A port and the USB-C end into your computer.
2. Turn on **USB debugging** (step 2).
3. Run:

   ```bash
   adb devices
   ```

   The projector shows a prompt. Tick **Always allow from this computer**, then press OK. Run the command again; it should list the projector as `device`.
4. Install:

   ```bash
   bash toolkit/install.sh
   ```

When you're done, turn **USB debugging** off so the USB port works for drives again.

## 4. What install.sh does

From the repo root:

1. Builds the signed release APK if it isn't built yet.
2. Installs HY300 OS and makes it the home screen. The original launcher stays installed.
3. Saves a read-only inventory of the projector's apps under `toolkit/out/`.

It never disables or removes anything. To go back to the original home screen at any time:

```bash
bash toolkit/adb/restore.sh --stock-home
```

For the full setup guide, see [docs/install.md](../../docs/install.md).

## 5. Security clean-up (recommended)

Public teardowns of the HY300 Pro firmware (2026 H726 build and the earlier H713 build) found preinstalled malware: an app that installs other apps silently, plus a vendor updater that can put it back. These apps are not needed for any built-in feature.

```bash
bash toolkit/adb/debloat.sh            # shows the plan, changes nothing
bash toolkit/adb/debloat.sh --apply    # disables the listed apps (never uninstalls)
bash toolkit/adb/restore.sh            # undoes the last clean-up
```

The clean-up refuses to touch ScreenCast, HDMI input, keystone and focus, Wi-Fi, Bluetooth, sound, the remote, WebView, Settings, Play Store, YouTube, Netflix and the original launcher.

## Troubleshooting

| What you see | What to do |
|---|---|
| `unauthorized` in `adb devices` | Accept the prompt on the projector and tick Always allow. |
| `failed to connect` over Wi-Fi | Check Wireless debugging is on and use the port it shows, not 5555. Pair first if it offers pairing. |
| `CERTIFICATE_UNKNOWN` or a TLS error | This build needs pairing but has no pairing screen. Use the USB cable. |
| Nothing appears over USB | Use a data cable in the projector's USB-A port, and turn on USB debugging. |
| HOME still opens the old launcher | Press HOME, choose HY300 OS, then Always. Or run `bash toolkit/install.sh` again. |
