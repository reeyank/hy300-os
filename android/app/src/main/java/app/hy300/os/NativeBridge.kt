package app.hy300.os

import android.app.ActivityManager
import android.app.role.RoleManager
import android.bluetooth.BluetoothManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.tv.TvInputInfo
import android.media.tv.TvInputManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Debug
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import android.util.Log
import android.view.WindowManager
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import kotlin.math.roundToInt

/**
 * window.Hy300Native — contract in src/os/bridge/types.ts (BRIDGE_VERSION 5). Structured values are JSON strings.
 * v2 adds listTvInputs, listHomeApps, openStockHome, getMemoryUsage and IntentSpec.flags.
 * v3 adds HY300 Remote: getRemoteInfo, remotePublishState, remoteReady.
 * v4 adds OTA self-update: checkForUpdate, installUpdate (+ 'update' native events).
 * v5 adds in-OS system screens: Wi-Fi, Bluetooth, audio, storage, system info, permissions (delegated to V5Bridge).
 * v6 adds projector power controls: getPowerState, powerShutOff, powerWake, powerRequestWrite (+ 'power-state').
 * Methods run on the WebView's JavaBridge thread; UI work hops to the main thread.
 */
class NativeBridge(private val activity: MainActivity) {
    private val pm: PackageManager get() = activity.packageManager
    private val v5: V5Bridge get() = activity.v5

    @JavascriptInterface
    fun getInfo(): String {
        val mem = ActivityManager.MemoryInfo().also { activity.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        val dm = activity.resources.displayMetrics
        return JSONObject()
            .put("platform", "android")
            .put("bridgeVersion", BRIDGE_VERSION)
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("release", Build.VERSION.RELEASE)
            .put("manufacturer", Build.MANUFACTURER)
            .put("model", Build.MODEL)
            .put("displayWidth", maxOf(dm.widthPixels, dm.heightPixels))
            .put("displayHeight", minOf(dm.widthPixels, dm.heightPixels))
            .put("totalRamBytes", mem.totalMem)
            .toString()
    }

    @JavascriptInterface
    fun listApps(): String {
        val seen = LinkedHashMap<String, JSONObject>()
        val tv = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER), 0)
        val phone = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
        val tvPkgs = tv.map { it.activityInfo.packageName }.toSet()
        for (ri in tv + phone) {
            val ai = ri.activityInfo
            val pkg = ai.packageName
            if (pkg == activity.packageName || seen.containsKey(pkg)) continue
            val app = ai.applicationInfo
            val hasBanner = ai.banner != 0 || app.banner != 0
            seen[pkg] = JSONObject()
                .put("pkg", pkg)
                .put("label", ri.loadLabel(pm).toString())
                .put("iconUrl", "${AssetWebViewClient.NATIVE_PREFIX}/icon/$pkg.png")
                .apply { if (hasBanner) put("bannerUrl", "${AssetWebViewClient.NATIVE_PREFIX}/banner/$pkg.png") }
                .put("isSystem", (app.flags and ApplicationInfo.FLAG_SYSTEM) != 0)
                .put("isTv", pkg in tvPkgs)
                .apply {
                    try {
                        val pi = pm.getPackageInfo(pkg, 0)
                        put("versionName", pi.versionName ?: "")
                        put("installedAt", pi.firstInstallTime)
                    } catch (_: Exception) {}
                }
        }
        return JSONArray(seen.values).toString()
    }

    @JavascriptInterface
    fun launchApp(pkg: String): Boolean {
        val intent = pm.getLeanbackLaunchIntentForPackage(pkg) ?: pm.getLaunchIntentForPackage(pkg) ?: return false
        return start(intent)
    }

    @JavascriptInterface
    fun launchIntent(json: String): Boolean = parseIntent(json)?.let { start(it) } ?: false

    @JavascriptInterface
    fun canLaunch(json: String): Boolean = parseIntent(json)?.let { launchable(it) } ?: false

    @JavascriptInterface
    fun openUrl(url: String): Boolean = start(Intent(Intent.ACTION_VIEW, Uri.parse(url)))

    @JavascriptInterface
    fun openSettings(panel: String): Boolean {
        val action = when (panel) {
            "wifi" -> Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "display" -> Settings.ACTION_DISPLAY_SETTINGS
            "sound" -> Settings.ACTION_SOUND_SETTINGS
            "apps" -> Settings.ACTION_APPLICATION_SETTINGS
            "storage" -> Settings.ACTION_INTERNAL_STORAGE_SETTINGS
            "date" -> Settings.ACTION_DATE_SETTINGS
            "locale" -> Settings.ACTION_LOCALE_SETTINGS
            "about" -> Settings.ACTION_DEVICE_INFO_SETTINGS
            "developer" -> Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS
            "home" -> Settings.ACTION_HOME_SETTINGS
            "cast" -> Settings.ACTION_CAST_SETTINGS
            "input" -> "android.settings.INPUT_SOURCE_SETTINGS"
            else -> null
        }
        if (action != null && start(Intent(action))) return true
        // Allwinner/Hotack firmwares hide TV Settings from the launcher and may ignore the generic action, so
        // prefer its explicit entry point for "main" and as the last resort.
        val tvSettings = Intent().setClassName(TV_SETTINGS_PKG, "$TV_SETTINGS_PKG.MainSettings")
        return start(tvSettings) || start(Intent(Settings.ACTION_SETTINGS))
    }

    @JavascriptInterface
    fun openWifiSettings(): Boolean = openSettings("wifi")

    @JavascriptInterface
    fun setHome(): Boolean {
        if (isDefaultHome()) return true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val rm = activity.getSystemService(RoleManager::class.java)
            if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_HOME) && !rm.isRoleHeld(RoleManager.ROLE_HOME)) {
                activity.runOnUiThread {
                    try {
                        activity.startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_HOME), 7)
                    } catch (e: Exception) {
                        start(Intent(Settings.ACTION_HOME_SETTINGS))
                    }
                }
                return true
            }
        }
        return start(Intent(Settings.ACTION_HOME_SETTINGS))
    }

    @JavascriptInterface
    fun isDefaultHome(): Boolean {
        val ri = pm.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)
        return ri?.activityInfo?.packageName == activity.packageName
    }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun getStatus(): String {
        val cm = activity.getSystemService(ConnectivityManager::class.java)
        val net = cm.activeNetwork
        val caps = net?.let { cm.getNetworkCapabilities(it) }
        val type = when {
            caps == null -> "none"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            else -> "other"
        }
        val network = JSONObject().put("connected", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true).put("type", type)
        net?.let { cm.getLinkProperties(it) }?.linkAddresses?.firstOrNull { it.address is Inet4Address }?.let { network.put("ip", it.address.hostAddress) }
        if (type == "wifi") {
            try {
                val wm = activity.applicationContext.getSystemService(WifiManager::class.java)
                val info = wm.connectionInfo
                network.put("signal", WifiManager.calculateSignalLevel(info.rssi, 5))
                val ssid = info.ssid?.trim('"')
                if (!ssid.isNullOrEmpty() && ssid != "<unknown ssid>") network.put("ssid", ssid)
            } catch (_: Exception) {}
        }

        val bt = try {
            val adapter = activity.getSystemService(BluetoothManager::class.java)?.adapter
            if (adapter == null) JSONObject.NULL else JSONObject().put("enabled", adapter.isEnabled).put("connectedDevices", 0)
        } catch (_: Exception) { JSONObject.NULL }

        val am = activity.getSystemService(AudioManager::class.java)
        val volume = JSONObject()
            .put("level", am.getStreamVolume(AudioManager.STREAM_MUSIC))
            .put("max", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
            .put("muted", am.isStreamMute(AudioManager.STREAM_MUSIC))

        val winB = activity.window.attributes.screenBrightness
        val brightness: Any = if (winB >= 0) winB.toDouble() else try {
            Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS) / 255.0
        } catch (_: Exception) { JSONObject.NULL }

        val fs = StatFs(Environment.getDataDirectory().path)
        val mem = ActivityManager.MemoryInfo().also { activity.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }

        return JSONObject()
            .put("time", System.currentTimeMillis())
            .put("network", network)
            .put("bluetooth", bt)
            .put("volume", volume)
            .put("brightness", brightness)
            .put("storage", JSONObject().put("freeBytes", fs.availableBytes).put("totalBytes", fs.totalBytes))
            .put("memory", JSONObject().put("availBytes", mem.availMem).put("totalBytes", mem.totalMem).put("lowMemory", mem.lowMemory))
            .put("isDefaultHome", isDefaultHome())
            .toString()
    }

    @JavascriptInterface
    fun setBrightness(value: Double): Boolean {
        val v = value.coerceIn(0.02, 1.0)
        activity.runOnUiThread {
            val lp = activity.window.attributes
            lp.screenBrightness = v.toFloat()
            activity.window.attributes = lp
        }
        if (Settings.System.canWrite(activity)) {
            try {
                Settings.System.putInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, (v * 255).roundToInt())
            } catch (_: Exception) {}
        }
        return true
    }

    @JavascriptInterface
    fun setVolume(value: Double): Boolean {
        val am = activity.getSystemService(AudioManager::class.java)
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        am.setStreamVolume(AudioManager.STREAM_MUSIC, (value.coerceIn(0.0, 1.0) * max).roundToInt(), 0)
        return true
    }

    @JavascriptInterface
    fun setKeepScreenOn(on: Boolean) {
        activity.runOnUiThread {
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    /** v3: HY300 Remote server info ({port, token, urls, running, addresses}). */
    @JavascriptInterface
    fun getRemoteInfo(): String = activity.remoteInfoJson()

    /** v3: launcher-reported state the remote server exposes at GET /api/state. */
    @JavascriptInterface
    fun remotePublishState(json: String): Boolean = activity.publishRemoteState(json)

    /** v3: the remote command handler is installed (or the app resumed): flush queued remote commands. */
    @JavascriptInterface
    fun remoteReady() {
        activity.markRemoteReady()
    }

    /** v4: check the release manifest for a newer build. JSON UpdateCheckResult. */
    @JavascriptInterface
    fun checkForUpdate(): String = activity.updates.checkForUpdate()

    /** v4: download, verify and install an update in place. JSON {started, error?}; progress arrives as 'update' events. */
    @JavascriptInterface
    fun installUpdate(url: String, sha256: String): String = activity.updates.installUpdate(url, sha256)

    // --- v5: in-OS system screens (V5Bridge) ---

    @JavascriptInterface
    fun getWifiState(): String = v5.getWifiState()

    @JavascriptInterface
    fun scanWifi(): String = v5.scanWifi()

    @JavascriptInterface
    fun openWifiPanel(): String = v5.openWifiPanel()

    @JavascriptInterface
    fun getBluetoothState(): String = v5.getBluetoothState()

    @JavascriptInterface
    fun scanBluetooth(): String = v5.scanBluetooth()

    @JavascriptInterface
    fun stopBluetoothScan() {
        v5.stopBluetoothScan()
    }

    @JavascriptInterface
    fun pairBluetooth(address: String): String = v5.pairBluetooth(address)

    @JavascriptInterface
    fun requestBluetoothEnable(): String = v5.requestBluetoothEnable()

    @JavascriptInterface
    fun openBluetoothSettings(): Boolean = v5.openBluetoothSettings()

    @JavascriptInterface
    fun getAudioState(): String = v5.getAudioState()

    @JavascriptInterface
    fun setAudioMuted(muted: Boolean): Boolean = v5.setAudioMuted(muted)

    @JavascriptInterface
    fun playTestSound(): Boolean = v5.playTestSound()

    @JavascriptInterface
    fun getStorageState(): String = v5.getStorageState()

    @JavascriptInterface
    fun getSystemInfo(): String = v5.getSystemInfo()

    @JavascriptInterface
    fun getPermissionState(): String = v5.getPermissionState()

    @JavascriptInterface
    fun requestPermission(which: String): Boolean = v5.requestPermission(which)

    @JavascriptInterface
    fun getPowerState(): String = activity.power.stateJson()

    @JavascriptInterface
    fun powerShutOff(): String = activity.power.shutOffJson()

    @JavascriptInterface
    fun powerWake(): String = activity.power.wakeJson()

    @JavascriptInterface
    fun powerRequestWrite(): String = activity.power.requestWriteJson()

    @JavascriptInterface
    fun log(level: String, message: String) {
        when (level) {
            "error" -> Log.e(MainActivity.TAG, message)
            "warn" -> Log.w(MainActivity.TAG, message)
            else -> Log.i(MainActivity.TAG, message)
        }
    }

    /** Starts an activity if one resolves AND we may launch it (exported, no permission we lack). */
    private fun start(intent: Intent): Boolean {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val info = intent.resolveActivityInfo(pm, 0) ?: return false
        if (info.packageName != activity.packageName) {
            if (!info.exported) return false
            val perm = info.permission
            if (perm != null && activity.checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) return false
            if (!info.enabled || !info.applicationInfo.enabled) return false
        }
        activity.runOnUiThread {
            try {
                activity.startActivity(intent)
            } catch (e: ActivityNotFoundException) {
                Log.w(MainActivity.TAG, "launch failed: $intent")
            } catch (e: SecurityException) {
                Log.w(MainActivity.TAG, "launch denied: $intent")
            }
        }
        return true
    }

    /** Would start() accept this intent? */
    private fun launchable(intent: Intent): Boolean {
        val info = intent.resolveActivityInfo(pm, 0) ?: return false
        if (info.packageName == activity.packageName) return true
        val perm = info.permission
        return info.exported && info.enabled && info.applicationInfo.enabled &&
            (perm == null || activity.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED)
    }

    /** TV inputs (HDMI etc.) registered by the vendor's TvInputService, with live connection state. */
    @JavascriptInterface
    fun listTvInputs(): String {
        val out = JSONArray()
        try {
            val tim = activity.getSystemService(Context.TV_INPUT_SERVICE) as? TvInputManager ?: return "[]"
            for (info in tim.tvInputList) {
                val type = when (info.type) {
                    TvInputInfo.TYPE_HDMI -> "hdmi"
                    TvInputInfo.TYPE_COMPOSITE -> "composite"
                    TvInputInfo.TYPE_COMPONENT -> "component"
                    TvInputInfo.TYPE_TUNER -> "tuner"
                    TvInputInfo.TYPE_VGA -> "vga"
                    else -> "other"
                }
                val state = when (tim.getInputState(info.id)) {
                    TvInputManager.INPUT_STATE_CONNECTED -> "connected"
                    TvInputManager.INPUT_STATE_CONNECTED_STANDBY -> "standby"
                    TvInputManager.INPUT_STATE_DISCONNECTED -> "disconnected"
                    else -> "unknown"
                }
                val port = HDMI_PORT.find(info.id)?.groupValues?.get(1)?.toIntOrNull()
                out.put(JSONObject()
                    .put("id", info.id)
                    .put("label", info.loadLabel(activity).toString())
                    .put("type", type)
                    .put("state", state)
                    .put("pkg", info.serviceInfo.packageName)
                    .put("isPassthrough", info.isPassthroughInput)
                    .apply { if (port != null) put("port", port) })
            }
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "tv inputs unavailable: ${e.message}")
        }
        return out.toString()
    }

    /** HOME activities other than HY300 OS (the stock launcher), minus the Settings FallbackHome stubs. */
    @JavascriptInterface
    fun listHomeApps(): String {
        val out = JSONArray()
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        for (ri in pm.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY)) {
            val ai = ri.activityInfo
            if (ai.packageName == activity.packageName || ai.name.endsWith("FallbackHome")) continue
            out.put(JSONObject().put("pkg", ai.packageName).put("cls", ai.name).put("label", ri.loadLabel(pm).toString()))
        }
        return out.toString()
    }

    @JavascriptInterface
    fun openStockHome(): Boolean = activity.openStockHome()

    /** Our own process memory (the WebView renderer is a separate sandboxed process, measured via ADB). */
    @JavascriptInterface
    fun getMemoryUsage(): String {
        val am = activity.getSystemService(ActivityManager::class.java)
        val sys = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val me = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }
        return JSONObject()
            .put("appPssKb", me.totalPss)
            .put("javaHeapKb", me.getMemoryStat("summary.java-heap")?.toIntOrNull() ?: JSONObject.NULL)
            .put("nativeHeapKb", me.getMemoryStat("summary.native-heap")?.toIntOrNull() ?: JSONObject.NULL)
            .put("availBytes", sys.availMem)
            .put("totalBytes", sys.totalMem)
            .put("thresholdBytes", sys.threshold)
            .put("lowMemory", sys.lowMemory)
            .put("isLowRamDevice", am.isLowRamDevice)
            .put("memoryClassMb", am.memoryClass)
            .toString()
    }

    private fun parseIntent(json: String): Intent? = try {
        val o = JSONObject(json)
        Intent().apply {
            o.optString("action").takeIf { it.isNotEmpty() }?.let { action = it }
            val pkg = o.optString("pkg").takeIf { it.isNotEmpty() }
            val cls = o.optString("cls").takeIf { it.isNotEmpty() }
            if (pkg != null && cls != null) setClassName(pkg, cls) else if (pkg != null) setPackage(pkg)
            o.optString("data").takeIf { it.isNotEmpty() }?.let { data = Uri.parse(it) }
            o.optJSONArray("categories")?.let { for (i in 0 until it.length()) addCategory(it.getString(i)) }
            if (o.has("flags")) addFlags(o.optInt("flags"))
            o.optJSONObject("extras")?.let { ex ->
                ex.keys().forEach { k ->
                    when (val v = ex.get(k)) {
                        is Boolean -> putExtra(k, v)
                        is Int -> putExtra(k, v)
                        is Long -> putExtra(k, v)
                        is Double -> putExtra(k, v)
                        else -> putExtra(k, v.toString())
                    }
                }
            }
            if (action == null && component == null && `package` != null) {
                pm.getLaunchIntentForPackage(`package`!!)?.let { return it }
            }
        }
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "bad intent json: $json")
        null
    }

    companion object {
        const val BRIDGE_VERSION = 6
        private const val TV_SETTINGS_PKG = "com.android.tv.settings"
        private val HDMI_PORT = Regex("(?:HW|HDMI)(\\d+)", RegexOption.IGNORE_CASE)
    }
}
