# Using HY300 OS

HY300 OS is the home screen for the HY300 Pro. It is built for the remote's D-pad and tuned for the projector's 1 GB of RAM: big words, a true black wall, a solid lamp-white focus plate you can see from the couch, and one colored plane for the projector's own voice. That design is called **Throw**, and it comes in three lights: **Signal**, **Tungsten** and **Daylight**.

This guide covers everything the launcher does. If you have not installed HY300 OS yet, start with [Install](install.md).

## Remote and D-pad controls

Everything works with the projector's IR remote. Focus is always the lamp-white plate.

| Remote button | What it does |
|---|---|
| **Up / Down / Left / Right** | Move focus between rows, columns and panes. On sliders and choice rows, Left/Right change the value. On the Home screen, Left/Right cross between the Signal plane and your app list. |
| **OK** (center) | Open the focused row, press the focused button, or drop a lifted favorite. |
| **Back** | Close a sheet, close an overlay, step back one screen, or go up a level. In Calibrate it returns to Settings. On a lifted favorite it cancels the reorder. |
| **Home** | Always come back to HY300 OS Home (and close overlays). |
| **Menu** | Open or close **Quick settings** from anywhere. On a Home favorite it lifts the row to rearrange it; on an app in Apps it opens the app menu; on the Focus timer widget it changes the timer length; on a favorite row in Settings it opens the move/remove dialog. |
| **Volume +/-** | Change the projector's volume. These go straight to Android and work everywhere, including inside the Sound screen. |
| **Power** | The projector's hardware power key. HY300 OS is your home screen when it wakes. |

A USB or Bluetooth keyboard works too: arrows move focus, Enter selects, Esc is Back, `q` opens Quick settings, `/` opens Search, and you can type directly into text fields.

Built-in ScreenCast and input-switch keys on the remote are handled by the projector's own firmware and keep working as before.

## First run: onboarding

The first time HY300 OS opens (and whenever you choose **Settings → System → Run setup again**), it walks through a four-screen setup, with the first three counted ("1 of 3", "2 of 3", "3 of 3") and a final "That's it." page:

1. **Welcome** — a greeting and four corner marks on the black wall. Continue, or Skip setup to go straight to Home.
2. **Pick the light for this room** — move across **Signal**, **Tungsten** and **Daylight** to try each theme live on the wall. Press OK or **Use …** to continue. You can change the light any time in Settings → Personalize or Quick settings.
3. **Make HY300 OS the home screen** — **Set as home** asks Android to give HY300 OS the HOME role, then continues automatically; **Not now** continues without changing it. If HY300 OS is already home, the screen just says so.
4. **That's it.** — **Go to Home** finishes and marks setup complete.

The greeting uses the app's default name until you change it in **Settings → Personalize → Your name**. The ambience, theme and Home screen all use that profile.

## Home

Home is split in two halves on the black wall.

### Left: the Signal plane

The projector's own voice: its name and free storage at the top, a large clock, the date, one widget slot, then the projector controls pinned at the bottom.

- **Head** — the projector name (from Settings → Personalize) and free space, for example "5.2 GB free".
- **Clock and date** — large, in the current theme; 24-hour format is optional in Settings → Display.
- **Widget slot** — shows the last widget you turned on in **Settings → Home → Widgets**. Out of the box that is **Mirroring**, which reads "Mirror your iPhone" with your projector name so you know what to pick in Control Center; OK opens the built-in ScreenCast, or the Wi‑Fi screen if the projector is offline. The slot is empty if you turn every Home widget off. The **Today** widget stays out of Home because the plane already shows the date and time.
- **Controls** — each row shows live state in words and opens the thing that owns it:
  - **ScreenCast** ("AirPlay on" or "Needs Wi-Fi") — opens the projector's built-in ScreenCast app.
  - **Input** ("HDMI, USB") — opens the projector's input switcher.
  - **Focus & keystone** — opens the projector's built-in focus/keystone controls.
  - **Wi‑Fi** — shows the connected network name (or "Offline") and opens HY300 OS's own [Wi‑Fi screen](#wifi).
  - **Bluetooth** — shows "Off", "On" or the number of connected devices and opens HY300 OS's own [Bluetooth screen](#bluetooth).
  - **Remote** ("Scan to connect") — opens the big QR overlay for [HY300 Remote](remote.md).

### Right: your apps

A greeting that changes with the time of day, then your list:

- **Favorites** — big words with how recently each was used ("Just now", "12 min ago", "Yesterday", "Tuesday"…). The most recently used favorite takes focus when you open Home. If a favorite is not installed, it is marked **Not installed** and opens the Play Store.
- **Recents** — up to two other apps you opened that are not already favorites join the bottom of the list.
- **All apps** — the last row, with a count of installed apps. Opens the Apps screen.

**Rearranging favorites from Home:** focus a favorite and press **Menu** to lift it (it gets the Signal plate). Move it with **Up/Down**, then **OK** or **Menu** to drop it. **Back** puts it back where it was. A hint at the bottom reads "Move … with up and down. OK to drop." Pressing **Menu** on a recent adds it to favorites.

Default favorites are YouTube, Netflix, Prime Video, Disney+, Spotify and Plex; you can reorder, add or remove them on Home or in **Settings → Home → Favorites**, and **Restore default favorites** brings the list back.

### Dock

On Home, Apps, Search, Mirror and Settings, a quiet word dock sits at the bottom right: **Home**, **Apps**, **Search**, **Mirror**, **Settings**. The current screen is lit.

## Apps

**Apps** is a word index of everything installed, not a tile wall.

- **Left rail:** **Search**, then categories with counts — **All apps**, **Watch**, **Listen**, **Play**, **Tools**, **System** — and **Get more** for catalog apps from the Play Store that are not installed. Moving focus onto a category opens it.
- **Right side:** YouTube and Netflix come first as larger rows when they are installed; then each category as a grid of app words with flat brand marks and the software's own icon or banner for unknown apps. The **Not installed** group appears at the bottom of All apps and opens the Play Store.
- **OK** on an app opens it (or opens its Play Store page if it is not installed).
- **Menu** on an app opens a sheet: **Open** (or **Get from Play Store**), **Add to Home** / **Remove from Home**, and, for installed apps, **App details** — facts like version and size, plus **Uninstall**, which hands off to Android's own delete confirmation.

## Search

**Search** (from the dock, the Apps rail, or `Settings` search) finds apps, projector features, places in HY300 OS, settings, themes and Play Store apps, and can hand the query to the web.

- Type with the on-screen D-pad keyboard: a–z and 0–9, then **Space**, **Delete** and **Clear**. **Backspace** on a physical keyboard also deletes; a physical keyboard types directly. **OK** on a result opens it.
- Results are grouped in this order: **Apps**, **Projector**, **In HY300 OS**, **Settings**, **Themes**, **Get from Play Store**, **Search elsewhere**.
- The query survives leaving Search: open an app, come back with Back, and the same results are waiting.
- Try words like `wifi`, `bluetooth`, `sound`, `storage`, `keystone`, `airplay`, `mirror`, `weather`, `ambient`, `Tungsten` or the name of an app. Theme results apply the theme as soon as you press OK.

## Mirror and ScreenCast

**Mirror** is the hub for casting a phone, tablet or computer to the projector.

- The Signal plane shows the projector name to choose on your sender device ("On your phone or laptop, choose *Name*"). Phones may also list it as `HY300PRO` and a number — that is this projector too.
- **Open ScreenCast** launches the projector's built-in ScreenCast receiver (AirPlay, Miracast and DLNA are handled by the stock app; nothing is replaced). If the projector is offline, the hub shows **Not on Wi-Fi** and offers **Open Wi-Fi**. If no receiver app exists on the unit, it offers a free receiver from the Play Store instead.
- **Wi‑Fi connection** opens HY300 OS's Wi‑Fi screen so you can join the same network; the foot of the plane shows the current Wi‑Fi name (or Ethernet) and IP address.
- **Help for each device** lists four step-by-step guides: **iPhone & iPad** (AirPlay), **Mac** (AirPlay), **Android** (Smart View or Cast — Pixel phones skip Miracast; the ScreenCast screen can show a sender-app QR), and **Windows PC** (Miracast, `Win + K`). Each guide has four steps with a small illustration, a practical tip, and a QR code that opens the platform's official help page on your phone. Step 2 pre-fills your Wi‑Fi name and the projector name. Move onto a step to highlight it; **Open ScreenCast** is always one press to the left; the tabs switch between the four guides.

Mirroring needs the sender and the projector on the **same Wi‑Fi**. The projector's AirPlay name is set inside the ScreenCast app itself, not in HY300 OS.

## Ambient

Ambient is the quiet screen that appears on the wall when the remote sits still. Any button returns you to exactly where you were. It never starts while another app is in front, and it is paused on the onboarding and ambient screens themselves.

Open **Settings → Ambient** to configure it:

- **Start after** — **Never**, **5**, **10**, **15**, **30** or **60** minutes without a button press. Default: 10 minutes.
- **Style** — three looks, each previewed in the picker:
  - **Clock** (default) — the time, large and dim, with the date on black. `The time, large and dim, on black.`
  - **Projector light** — dust drifting through a beam of light, with the time, date and "To mirror, choose *Projector name*".
  - **Film stills** — quiet widescreen scenes, a new one every 40 seconds, with the time.
- **Preview ambient now** — jumps straight into ambient; press any button to come back.

Every lit block drifts slowly to avoid burn-in, and a small hint "Press any button to go back" shows for the first five seconds. Ambient respects **Reduce motion**: with motion reduced, the drift steps in place without travelling.

Ambient is a screensaver, not standby: the lamp stays on. To turn the lamp off, use [Shut off](#power-shut-off-and-power-on).

## Calibrate picture

Open **Settings → Projector → Calibrate picture** (or the system shortcut `#/calibrate` in a browser preview). Four static test patterns sit on the black wall, with a quiet control bar at the bottom:

1. **Focus & sharpness** — turn the focus wheel on the side of the projector until the small line pairs stop shimmering.
2. **Alignment grid** — make the outer frame sit square on the wall; everything outside the safe box may be cut off.
3. **Greyscale steps** — each near-black patch should look a little lighter than the one before it.
4. **Color bars** — every bar should be flat and clean; the gray patch is a neutral reference for skin tones.

Move **Left/Right** between the pattern names to switch patterns live; **Up/Down** also cycles through the patterns. OK on **Done** or **Back** returns to Settings with focus back on the Calibrate row. The patterns are static — there is no animation, so they work the same under reduced motion.

For the projector's own keystone, four-corner correction, flip and rotation, use **Focus & keystone** on Home, Quick settings, or Settings → Projector. For overscan on the HY300 OS interface only, use **Fit to wall** in Settings → Display.

## Widgets

The Home plane has one widget slot under the clock. Choose it in **Settings → Home → Widgets**: "The last one you turn on shows on Home" — turning a widget on moves it to the front of the list and into the slot. **Mirroring** is on out of the box. The full list:

| Widget | What it shows and does |
|---|---|
| **Today** | The date and time; OK starts the ambient clock. Kept off Home because the plane already shows both. |
| **Mirroring** | "Mirror your iPhone" with your projector name — the name to pick in Screen Mirroring; OK opens ScreenCast (or Wi‑Fi when offline). |
| **Up next** | What you opened most recently, one press away; OK resumes it. |
| **Storage** | Free space, or "Memory is low" / "Storage is low" when things are tight; OK opens Settings → System. |
| **Weather** | Now, today's high and low, and a short sky description for the city set in **Weather place**; updates every 20 minutes (needs internet). While loading or offline it says so in plain words. |
| **Focus timer** | A wall countdown. Shows 25 min at rest; **OK** starts it full-screen on the Signal plane; **Menu** cycles 15, 25 and 50 minutes; **Back** stops and returns focus. At zero it shows "Time's up" — any key closes it. It pauses while HY300 OS is in the background. |

The **Weather place** row (Settings → Home) opens a text editor with suggestions (New York, San Francisco, London, Mumbai, Tokyo) or lets you type any city. Weather uses Open-Meteo (no API key) and only fetches inside the native app; nothing is requested in the browser preview.

## Quick settings (Menu key)

Press **Menu** on the remote (or `q` on a keyboard) from any HY300 OS screen to slide in the Quick settings panel on the right. Press Menu again, or Back, to close it.

From top to bottom:

- **Brightness** slider (Left/Right). Persisting brightness needs the `WRITE_SETTINGS` grant; see [Troubleshooting](troubleshooting.md#write_settings-and-brightness).
- **Volume** slider (Left/Right).
- **Input** — opens the projector's HDMI/USB input switcher.
- **Focus & keystone** — opens the projector's built-in focus/keystone controls.
- **Wi‑Fi** — shows the connected network or "Offline" and opens the in-OS Wi‑Fi screen.
- **ScreenCast** — opens the built-in ScreenCast receiver.
- **HY300 Remote** ("Show QR") — opens the big QR overlay for your phone.
- **Shut off** and **Power on** — the two power keys.
- **Theme** — three swatches for Signal, Tungsten and Daylight with the current name; OK switches the light immediately.
- **All settings** — closes the panel and opens Settings.

## Settings

Settings is a two-pane screen: a rail of eight sections on the left and the selected section on the right. **Up/Down** moves down the rail and updates the pane; **Right** (or OK) enters the pane; **Back** returns to the rail, then leaves Settings. The sections are:

### Personalize

*The light this projector throws, and the names it uses.*

- **Theme** — three cards with live previews: **Signal** ("Projector blue on black"), **Tungsten** ("Warm light for late nights") and **Daylight** ("No color, only light"). The active one is marked **In use**.
- **Your name** — used once, in the Home greeting. Edit it on the on-screen D-pad keyboard (suggestions optional; OK types a letter, Space, Delete, Clear and Save are keys, or type directly on a USB/Bluetooth keyboard).
- **Projector name** — shown on Home and in Mirror, and as the device name in HY300 Remote. Suggestions include "*Your name*'s Projector", "*Your name*'s Cinema", Living Room, Bedroom and Movie Night, or type your own. The AirPlay name itself is set inside the ScreenCast app.

### Display

*Fit the picture to your wall and tune how lively things feel.*

- **Brightness** — slider; the same backlight value as Quick settings.
- **Picture fit → Fit to wall** — shrinks the HY300 OS interface (0–8%) to compensate for projector overscan or keystone cropping. While the row is focused, four corner marks appear on the wall: "Use ◀ ▶ until all four corner marks are visible". It shows the current value as **Full** or a percentage (−2%, −4%, …). It only resizes HY300 OS, not your movies.
- **Picture facts** — screen resolution, density (dpi) and refresh rate.
- **Motion & performance** — shows whether it is "Running in Light/Rich mode" and whether motion is reduced.
  - **Reduce motion** — **Auto** (follow the system setting), **On** ("No transitions, and a still ambient screen") or **Off**.
  - **Performance** — **Auto** ("Picks what this projector runs best"), **Light** ("Fastest. Ambient scenes run lighter") or **Rich** ("Fuller ambient scenes. Needs more power").
- **Clock & units** — **24-hour clock** (with a live sample) and **Temperature** for weather on Home and Ambient: **°F** or **°C**.

### Home

*The apps listed on Home, and what sits under the clock.*

- **Favorites** — the ordered list with numbers. OK (or Menu) opens a dialog to **Move up**, **Move down**, **Remove from Home** or **Done**. **Add an app** opens a grid of every installed app not already on Home; picking one appends it to the end. **Restore default favorites** resets the list to YouTube, Netflix, Prime Video, Disney+, Spotify and Plex.
- **Weather → Weather place** — the city for the Weather widget (with suggestions and free text entry). Default: New York.
- **Widgets** — toggles for Today, Mirroring, Up next, Storage, Weather and Focus timer, each with a one-line description. The last one you turn on appears on Home.
- **Restore default favorites** — at the bottom of the section.

### Ambient

Described under [Ambient](#ambient): **Start after**, **Style** (Clock, Projector light, Film stills), and **Preview ambient now**.

### Projector

*The projector's own controls. Each one opens the built-in app, so nothing you rely on goes away.*

- **Focus & keystone** — straighten the picture, flip for a ceiling mount, or rotate it (opens the built-in projector controls).
- **HDMI and USB** — switch to a console, laptop or USB drive (opens the built-in input switcher).
- **ScreenCast** — let an iPhone, Mac or Android phone mirror to the wall (opens the built-in receiver).
- **Calibrate picture** — the four test patterns above.
- **Getting a sharp, square picture** — three short tips: turn the focus wheel until text looks crisp; up-down tilt is corrected automatically, sideways angles need four-corner correction in Focus & keystone; edges cut off? shrink the picture with Fit to wall.
- **More** — **Fit to wall** (jumps to Display's overscan row), **Sound** (opens the in-OS Sound screen), **Files** (opens the vendor file manager to play videos and photos from a USB drive).

Each built-in row shows what it resolves to, for example "Opens ScreenCast" or "Opens Android settings".

### Network

Shows the current network at a glance: name or "Not connected", "Phones on this network can cast to *Projector name*" when online, **Signal** (No signal / Weak / Fair / Good / Strong), **IP address**, and **Bluetooth** state. Rows:

- **Wi‑Fi networks** — current network name → opens the in-OS [Wi‑Fi screen](#wifi).
- **Bluetooth devices** — On/Off/Unknown → opens the in-OS [Bluetooth screen](#bluetooth).
- **Sound** — volume, test tone and audio output → opens the in-OS [Sound screen](#sound).
- **Projector name** — jumps to Personalize's projector name row.

### Remote

Control the projector from an iPhone or laptop — on the same Wi‑Fi at home, or over Tailscale from anywhere.

- **Show big QR to scan** — opens the full-screen QR overlay; "Point your iPhone camera at the code on the wall."
- **Status** — "Remote is running" (with "Port 8787"), "Remote is off", or "Checking the remote"; the status refreshes while the section is open.
- **QR and links** — a QR code for the primary link plus every link with its full `?t=…` token: the **Tailscale** link first, tagged "Works anywhere", then the **Same Wi‑Fi** link, tagged "On the same Wi‑Fi". A note explains Tailscale setup.
- **Tailscale setup** — opens the Tailscale Android download page on the projector; **Refresh remote links** re-checks after joining Wi‑Fi or Tailscale.
- If there is no address yet, the screen tells you to connect the projector to Wi‑Fi or sign in to Tailscale and refresh. If the remote server is off, it says to start HY300 OS again — the server starts with the launcher.

Full details are in [HY300 Remote](remote.md).

### System

- **Home panel** — "HY300 OS is your home screen. The Home button brings you here. The original launcher is still installed." If it is not home, the panel says "Make HY300 OS your home screen" with a **Set as home** button that asks Android for the HOME role.
- **About this projector** — a grid of live facts: **Model**, **Hardware**, **Android**, **HY300 OS** (version), **Screen**, **Build**, **Uptime**, **Storage** (free, with a meter) and **Memory** (free of total, with a meter). Below it:
  - **Storage** — free space summary → opens the in-OS [Storage screen](#storage).
  - **All details** — a sheet with the full list: Model, Hardware, Android with SDK, Security patch, Build, Kernel, ABI, Uptime, HY300 OS version (versionCode) — on 0.6.1 that reads `0.6.1 (11)` — **Bridge version** (`6`), Screen, Memory, Storage, Wi‑Fi, IP address, Bluetooth name and Fingerprint. **Done** closes it.
- **Power** — **Shut off** and **Power on**; see [Power](#power-shut-off-and-power-on).
- **Software update** — shows "HY300 OS *version*" with a plain status line ("Updates install right here over Wi‑Fi. No cable or computer needed."), **Check for updates**, and when a newer build exists, **Install update** with the notes and size. See [Updates and self-hosting](updates.md).
- **Apps and setup** — **Installed apps** ("See every app and remove one") opens the Apps screen; **Run setup again** restarts onboarding ("Theme and home screen, in four steps"); **Advanced** opens a troubleshooting-only sheet described below.

## In-OS system screens

These full-screen screens use the same Throw design as the rest of HY300 OS and replace the stock Android settings pages for everyday use. Where Android forbids a third-party app from doing the final step — turning Wi‑Fi on or joining a network, enabling or pairing Bluetooth, uninstalling an app — HY300 OS opens the **smallest official Android panel or dialog** for that one step and refreshes when you come back. That is deliberate: the OS owns those radios and prompts, and HY300 OS works with Android rather than around it.

### Wi‑Fi

Reachable from the Home plane, Quick settings, Settings → Network, Search, and Mirror.

- **Left plane:** the current network name (or "Wi‑Fi is off", "Not connected", "Ethernet"), then **IP address**, **Signal**, **Security** and **Speed** when connected. Actions: **Wi‑Fi controls** ("Turn on, join, forget"), **Scan again**, and, if a permission is missing, **Allow Wi‑Fi access** (asks for Nearby devices and Location).
- **Right side:** **Networks nearby** from a live scan, with signal and security on each row. Press OK on a network — or on **Wi‑Fi controls** — to open Android's own Wi‑Fi panel/dialog and turn Wi‑Fi on, join, forget or switch networks. You come right back here and the facts refresh.
- **Why the panel?** Android 14 does not let third-party apps turn Wi‑Fi on or off, add or forget networks directly. The same reason is why scanning needs Location permission.
- **Scanning:** the list refreshes automatically when it is stale; Android throttles scans, so you may see "Networks refresh every couple of minutes." A **Scan again** row is available when the permission is granted.
- If permissions are missing and the list is empty, the screen says HY300 OS can't see network names yet and offers the Allow row or Wi‑Fi controls.

### Bluetooth

Reachable from the Home plane, Settings → Network, the Sound screen's **Bluetooth speakers** row, Search and Mirror.

- **Left plane:** hero **On** (with "N devices paired" or "No devices paired yet"), **Off** ("Turn it on to pair a speaker, keyboard or controller."), **Permission needed** or **Not available**. Actions:
  - **Turn on Bluetooth** — opens Android's confirm dialog to enable the radio.
  - **Find devices** / **Scanning…** — discovers nearby devices; devices appear on the right and scanning stops by itself when done. Pressing it while scanning stops the scan.
  - **Allow Bluetooth access** — requests Nearby devices permission.
  - **Bluetooth settings** ("Turn off, unpair") — opens Android's Bluetooth settings. Android only lets apps turn Bluetooth off or unpair in system settings; Back brings you straight back here.
- **Right side:** **Devices** — paired devices first (with kind and "Connected" when active), then nearby devices with "nearby" or "Pairing…". OK on a nearby device starts pairing through Android's own pairing dialog (PIN/passkey handled by Android); when it finishes, the device moves to paired. OK on a paired device opens a small facts sheet (Kind, Type Classic or Bluetooth LE, State, Address, a **Bluetooth settings** row to unpair/turn off, and Done).
- If no new devices are found, the status says so and suggests putting your speaker in pairing mode and trying again. Unnamed devices may appear as "Unknown device".

### Sound

Reachable from Settings → Network, Settings → Projector → More, Search and the Sound shortcut.

- **Left plane:** a **Volume** slider (Left/Right) for media volume, a **Mute** toggle, **Play a test tone** ("Checks where sound comes out"), and **Bluetooth speakers** ("Pair in Bluetooth") → Bluetooth screen.
- If the projector reports fixed TV volume, the screen says "This projector reports fixed volume. The remote's volume keys still work." instead of pretending the slider does something.
- **Right side:** **Outputs** — a read-only list of audio outputs reported by the projector, with **In use** on the active one and a plain description. Apps cannot switch outputs on Android, so this list is facts only; Bluetooth audio goes through pairing in Bluetooth, and the physical remote's volume keys always work.
- On the tested HY300 Pro the built-in speaker reports itself as an ADT‑3 output, volume goes to 100%, and the test tone plays through it.

### Storage

Reachable from Settings → System → Storage (and the Storage widget opens System).

- **Left plane:** internal storage free space (for example "2.6 GB free of 4.7 GB"), a used meter, and a warning if it is almost full ("Almost full. Remove an app to free space."). Actions: **Open Files** (opens the vendor file manager to play videos and photos from a USB drive) and **All apps** (opens the Apps screen).
- **Right side:** **Apps using space** — the top 20 apps by size. Per-app sizes need the `GET_USAGE_STATS` app op; if it is missing, the screen says "App sizes aren't available yet. Run the HY300 installer to turn them on." **USB drives** are listed below when a USB drive is plugged in; OK opens the drive in the file manager. If a USB drive isn't ready you get a plain toast.
- OK on an app opens HY300 OS's own app details sheet: name, version, size, installed state and **Uninstall**. Uninstall hands off to Android's `ACTION_DELETE` confirmation dialog; **Done** closes the sheet.

### What still opens Android's own panels — and why

HY300 OS replaces the everyday settings screens, not Android's authority over hardware. These are the only places the stock Android UI appears:

| Step | Opens | Why |
|---|---|---|
| Turning Wi‑Fi on, joining, forgetting or switching networks | Android's Wi‑Fi panel or network dialog | Android 14 forbids third-party apps from changing Wi‑Fi state or adding/forgetting networks; scanning also needs Location. |
| Enabling Bluetooth | Android's Bluetooth enable dialog | Apps cannot turn the Bluetooth radio on themselves on Android 14. |
| Pairing a device | Android's pairing dialog | PIN/passkey entry is owned by the system Bluetooth stack. |
| Turning Bluetooth off, unpairing | Android's Bluetooth settings (the clearly labelled **Bluetooth settings** row) | Apps cannot disable the radio or remove bonds on Android 14. |
| Uninstalling an app | Android's uninstall confirmation dialog | Only the package installer may remove apps. |
| Ringtones/date/language/accounts and other deep system settings | **Settings → System → Advanced → Android settings** | The escape hatch for the rare system setting HY300 OS doesn't wrap. |

Everything else — Wi‑Fi facts and scanning, Bluetooth device lists and discovery, volume, mute, test tone, storage usage, app details, brightness, power and updates — is drawn and driven by HY300 OS itself.

### Advanced (hidden escape hatch)

At the bottom of **Settings → System → Apps and setup** is a quiet **Advanced** row ("Original launcher and Android system settings"). It opens a sheet labelled "Troubleshooting only. These leave HY300 OS." with four rows:

- **Open the original launcher** ("Press Home to come back to HY300 OS")
- **Android settings** ("Date, language, accounts")
- **Android home settings** ("Home app choices")
- **Android app list** ("System app controls")

Use these only for troubleshooting or a system setting HY300 OS does not cover. The stock Android panels are also where the stock Settings app lives; **Home** always brings HY300 OS back.

## Themes and personalization

HY300 OS's design is called **Throw**: the wall stays true black, words are lit in warm lamp white, focus is a solid lamp-white plate, and one colored Signal plane carries the projector's own voice. A theme changes the **lamp temperature** and the **Signal plane**; the wall stays black and focus is always the lamp.

| Theme | Tagline | Character |
|---|---|---|
| **Signal** | Projector blue on black | The default. A deep Signal blue plane (`#1D2EBD`) with warm lamp-white text. |
| **Tungsten** | Warm light for late nights | A warm amber-brown plane with softer, warmer lamp whites — easier on the eyes in a dark room. |
| **Daylight** | No color, only light | Neutral graphite plane with pure light text; no color at all. |

Switch themes from **Settings → Personalize** (live preview cards), from **Quick settings** (three swatches), during **onboarding**, by searching for `Signal`, `Tungsten` or `Daylight`, or from the **Light** cards in [HY300 Remote](remote.md).

Other personalization lives in:

- **Your name** and **Projector name** — Settings → Personalize.
- **Favorites** — Home (Menu to lift/reorder), the Apps menu (Add to Home / Remove from Home), or Settings → Home.
- **Weather place**, **Temperature unit**, **24-hour clock** — Settings → Home and Settings → Display.
- **Widgets** — Settings → Home → Widgets.
- **Ambient style and timing** — Settings → Ambient.
- **Theme, Display fit, Reduce motion, Performance** — Settings → Personalize and Display.

## Power: Shut off and Power on

HY300 OS has real power controls. You can find them in **Settings → System → Power**, as the **Shut off / Power on** pair in **Quick settings**, and in **HY300 Remote** (Power section and the **Wake** key).

### Shut off (standby)

**Shut off** asks for confirmation first: a sheet says "Shut off the projector? The lamp goes dark and the projector goes to standby. Wi-Fi stays on, so you can power it back on from the remote or your iPhone." Focus starts on **Cancel**; press **Right** to move to the red **Shut off** button and **OK** to confirm. HY300 OS returns to Home, shows "Going to standby…", and the lamp and fan turn off after about **10 seconds** (expect 10–13 seconds).

What actually happens: this firmware ignores Android's usual sleep APIs, so HY300 OS uses the projector's own screen-off path. It shortens Android's screen-off timeout to 500 ms; Android clamps that to its 10-second minimum, then enters Dreaming and the vendor lamp-off hook turns off the lamp and fan. The CPU, Wi‑Fi and HY300 Remote **stay alive**, so the projector is still reachable while the wall is dark. A watchdog restores the normal timeout if the projector is woken another way in the meantime, or aborts after 15 seconds if standby never starts.

If **WRITE_SETTINGS** is missing, the Shut off row instead opens a **Turn on power control** setup sheet explaining the permission; see [Troubleshooting](troubleshooting.md#write_settings-and-brightness) to grant it from your computer.

### Power on (wake)

**Power on** wakes the projector from standby: it restores the original screen-off timeout (20 minutes on the tested unit), explicitly turns the lamp back on, clears the standby flag, and brings HY300 OS Home back to the front. You can wake it from:

- **Settings → System → Power → Power on**
- **Quick settings → Power on**
- **HY300 Remote** — the **Wake** key on the Asleep plane, or **Power on** in the Power section
- the **physical remote** — its power/wake key wakes the hardware; HY300 OS returns to Home

### What the buttons say

| State | Shut off row | Power on row |
|---|---|---|
| Awake | "Lamp off, projector in standby. Wi-Fi stays on for the remote." → confirm sheet | "Already on. The projector is awake." (value: **Already on**); pressing it just says the projector is already on. |
| Asleep | "The projector is asleep. Power on to wake it." (value: **Asleep**); pressing it says it is already asleep. | "Wake the projector from standby." (value: **Wake**); pressing it wakes the projector. |
| Old build without power | "Not available on this build." (value: **Not available**); pressing it suggests updating. | Same. |

**Device admin is optional.** Shut off uses only the `WRITE_SETTINGS` grant. The `PowerAdminReceiver` is still present and `provision.sh` turns it on unless you pass `--no-power`, but the UI does not require it. Remove it any time with `adb shell dpm remove-active-admin app.hy300.os/.PowerAdminReceiver`.

## Software update

**Settings → System → Software update** updates HY300 OS in place over Wi‑Fi — no cable, computer or ADB. Press **Check for updates**; when a newer version is available, the screen shows its notes, size and **Install update**. After you press OK, Android shows its own confirmation prompt ("Do you want to update this app?"), which opens with **Cancel** focused: press **Left** to move to **Update**, then **OK**. The launcher restarts on the new version and keeps your settings, favorites and grants.

The full flow, release manifest format, signing requirements, publishing scripts and self-hosting are in [Updates and self-hosting](updates.md).

## Reduced motion and performance

- **Reduce motion** (Settings → Display → Motion & performance): **Auto** follows the system's animation setting, **On** removes transitions and keeps the ambient screen still, **Off** keeps all motion. Under reduced motion, screens switch without transitions, ambient content steps instead of drifting, and progress in Software update is plain words with no spinner or bar animation anyway.
- **Performance** (Auto / Light / Rich): **Light** is the fastest tier — ambient scenes draw with fewer effects — and **Rich** enables fuller ambient scenes on more capable hardware. The section shows which tier is running ("Running in Light mode" on a 1 GB HY300 Pro in Auto).
- HY300 OS uses words for status and progress instead of spinners, banners or animated bars; every screen is D-pad first and works without touch.

## Known limitations

- **AirPlay / ScreenCast mirroring stays local Wi‑Fi.** Only HY300 Remote (and Tailscale's own file send) works over a tailnet; multicast does not cross it.
- **Shut off is standby, not a power cut.** The lamp and fan go off after about 10 seconds, but the CPU, Wi‑Fi and remote stay up, so the projector still uses a little power and remains on the network. For a full power-off, use the physical remote's power key or unplug the projector; the next boot lands on HY300 OS Home automatically.
- **Standby wake over Tailscale** works the same way as over LAN because the remote server stays up in standby, but wake has been verified over the home LAN; test it on your own tailnet if you rely on it.
- **Android's confirmation prompts are still Android's.** Wi‑Fi controls, Bluetooth enable/pair, app uninstall and the update install prompt are the official system UI, because Android does not allow a third-party home app to perform those steps silently.
- **Some vendor behaviors are fixed by the firmware.** The projector's AirPlay name lives inside ScreenCast; the built-in receiver is kept even though teardowns flag it for screen capture and logging — it is what powers AirPlay, and you can choose another receiver later if you prefer.
- **The launcher is designed for this hardware.** It is tuned for the HY300 Pro's 1 GB of RAM and 1280×720 panel and verified on the 2026 H726 Android 14 firmware. Other devices may work with changes; see the [FAQ](faq.md).
- **A reboot turns wireless ADB off and can change its port.** Re-enable Wireless debugging from **Activity Launcher → Development** when you need ADB again.
- **Never read `/sys/class/prj/bl_duty` on the projector** — reading that vendor file reboots the HY300 Pro. Use HY300 OS's screens or HY300 Remote instead.

## Where to go next

- [HY300 Remote](remote.md) — phone and laptop control, features, API and security.
- [Updates and self-hosting](updates.md) — in-app updates, the hosted release server and publishing your own builds.
- [Troubleshooting](troubleshooting.md) — fixes for ADB, HOME, brightness, power, remote and OTA issues.
- [FAQ](faq.md) — project scope, other projectors, privacy, forks and license.
- [Build from source](build.md) and [Customization](customization.md) — build the app, change themes and defaults, or target another device.
