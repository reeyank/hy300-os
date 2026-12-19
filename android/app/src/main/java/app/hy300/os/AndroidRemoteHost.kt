package app.hy300.os

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import android.view.Display
import java.io.File
import java.io.InputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import kotlin.math.roundToInt

/** Device facts shared by the remote service and the launcher's in-OS QR info. */
object RemoteDevice {
    fun deviceInfo(context: Context): Map<String, Any?> {
        val dm = try {
            if (Build.VERSION.SDK_INT >= 30) {
                val display = context.getSystemService(DisplayManager::class.java)?.getDisplay(Display.DEFAULT_DISPLAY)
                if (display != null) context.createDisplayContext(display).resources.displayMetrics else context.resources.displayMetrics
            } else context.resources.displayMetrics
        } catch (_: Exception) {
            context.resources.displayMetrics
        }
        return linkedMapOf(
            "model" to Build.MODEL,
            "manufacturer" to Build.MANUFACTURER,
            "sdk" to Build.VERSION.SDK_INT,
            "release" to Build.VERSION.RELEASE,
            "appVersion" to BuildConfig.VERSION_NAME,
            "displayWidth" to maxOf(dm.widthPixels, dm.heightPixels),
            "displayHeight" to minOf(dm.widthPixels, dm.heightPixels),
        )
    }

    fun addresses(): List<Map<String, String>> {
        val out = ArrayList<Map<String, String>>()
        val seen = HashSet<String>()
        try {
            for (nif in NetworkInterface.getNetworkInterfaces() ?: return out) {
                if (!nif.isUp || nif.isLoopback) continue
                val iface = nif.name ?: ""
                for (addr in nif.inetAddresses) {
                    if (addr !is Inet4Address || addr.isLoopbackAddress || addr.isLinkLocalAddress) continue
                    val ip = addr.hostAddress ?: continue
                    if (!seen.add(ip)) continue
                    out.add(linkedMapOf("ip" to ip, "kind" to classify(ip, iface), "iface" to iface))
                }
            }
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: address lookup failed (${e.message})")
        }
        val order = listOf("tailscale", "wifi", "network")
        return out.sortedWith(compareBy({ order.indexOf(it["kind"]).let { i -> if (i < 0) 9 else i } }, { it["ip"] ?: "" }))
    }

    private fun classify(ip: String, iface: String): String {
        val octets = ip.split('.').mapNotNull { it.toIntOrNull() }
        if (iface.startsWith("tun") || iface.startsWith("tailscale")) return "tailscale"
        if (octets.size == 4 && octets[0] == 100 && octets[1] in 64..127) return "tailscale"
        if (iface.startsWith("wlan") || iface.startsWith("wifi") || iface.startsWith("eth")) return "wifi"
        return "network"
    }
}

/** Bridge getRemoteInfo() payload, built in the launcher process from shared token + network + service presence. */
object RemoteInfo {
    fun json(context: Context): String {
        val token = RemoteTokens.ensure(context)
        val port = RemoteServer.DEFAULT_PORT
        val addrs = RemoteDevice.addresses()
        val urls = addrs.mapNotNull { a -> a["ip"]?.let { "http://$it:$port/?t=$token" } }
        return RemoteJson.stringify(
            linkedMapOf(
                "port" to port,
                "token" to token,
                "urls" to urls,
                "running" to RemoteService.isRunning(context),
                "addresses" to addrs,
            ),
        )
    }
}

/**
 * On-device half of HY300 Remote, owned by RemoteService in the lightweight :remote foreground process.
 * Commands that need no WebView (launching apps, links, volume, brightness, power) run here; the rest are forwarded
 * to MainActivity as an intent and queued until its WebView reports ready.
 */
class AndroidRemoteHost(private val context: Context, private val power: PowerBridge) : RemoteHost {

    override val token: String get() = RemoteTokens.ensure(context)

    @Volatile
    private var appsCache: List<Map<String, Any?>>? = null
    @Volatile
    private var appsAt = 0L

    fun invalidateApps() {
        appsCache = null
        appsAt = 0L
    }

    override fun deviceInfo(): Map<String, Any?> = RemoteDevice.deviceInfo(context)

    override fun addresses(): List<Map<String, String>> = RemoteDevice.addresses()

    override fun apps(): List<Map<String, Any?>> {
        val cached = appsCache
        if (cached != null && System.currentTimeMillis() - appsAt < APPS_TTL_MS) return cached
        val list = ArrayList<Map<String, Any?>>()
        try {
            val pm = context.packageManager
            val tv = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER), 0)
            val phone = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            val tvPkgs = tv.map { it.activityInfo.packageName }.toSet()
            val seen = HashSet<String>()
            for (ri in tv + phone) {
                val ai = ri.activityInfo
                val pkg = ai.packageName
                if (pkg == context.packageName || !seen.add(pkg)) continue
                val label = try {
                    ri.loadLabel(pm).toString().trim()
                } catch (_: Exception) {
                    pkg
                }
                if (label.isEmpty()) continue
                val app: ApplicationInfo = ai.applicationInfo
                list.add(
                    linkedMapOf(
                        "pkg" to pkg,
                        "label" to label,
                        "isSystem" to ((app.flags and ApplicationInfo.FLAG_SYSTEM) != 0),
                        "isTv" to (pkg in tvPkgs),
                    ),
                )
            }
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: app list failed (${e.message})")
        }
        val sorted = list.sortedBy { (it["label"] as? String)?.lowercase() ?: "" }
        appsCache = sorted
        appsAt = System.currentTimeMillis()
        return sorted
    }

    override fun launcherState(): String? = RemoteStateStore.readLauncherState(context)

    override fun openAsset(rel: String): InputStream? = try {
        context.assets.open(rel)
    } catch (_: Exception) {
        null
    }

    override fun wallDir(): File = File(context.filesDir, "wall")

    override fun isForeground(): Boolean = LauncherPresence.isForeground(context)

    override fun powerState(): Any? = try {
        RemoteJson.parse(power.stateJson())
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "remote: power state unavailable (${e.message})")
        null
    }

    override fun performPower(type: String): DispatchResult {
        val raw = try {
            if (type == "powerOff") power.shutOffJson() else power.wakeJson()
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: power $type failed (${e.javaClass.simpleName}: ${e.message})")
            return DispatchResult(false, error = "power unavailable")
        }
        return try {
            @Suppress("UNCHECKED_CAST")
            val m = RemoteJson.parse(raw) as? Map<String, Any?>
            if (m == null) return DispatchResult(false, error = "power unavailable")
            if (m["ok"] == true) DispatchResult(true, broughtToFront = type == "powerOn")
            else DispatchResult(false, error = (m["error"] as? String) ?: "power unavailable")
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: power $type result unreadable (${e.message})")
            DispatchResult(false, error = "power unavailable")
        }
    }

    override fun dispatch(commandJson: String): DispatchResult {
        val cmd = try {
            RemoteJson.parse(commandJson) as? Map<*, *>
        } catch (_: Exception) {
            null
        } ?: return DispatchResult(false, error = "bad command")
        val type = cmd["type"] as? String
        when (type) {
            "launchApp" -> {
                val pkg = cmd["pkg"] as? String
                if (pkg != null) {
                    val pm = context.packageManager
                    val intent = pm.getLeanbackLaunchIntentForPackage(pkg) ?: pm.getLaunchIntentForPackage(pkg)
                    if (intent != null && RemoteIntents.start(context, intent)) return DispatchResult(true)
                }
                // Not launchable from here: hand it to the launcher so it can explain on the wall.
            }
            "openUrl" -> {
                val url = cmd["url"] as? String
                if (url != null) {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    if (intent.resolveActivity(context.packageManager) != null && RemoteIntents.start(context, intent)) {
                        return DispatchResult(true)
                    }
                }
            }
            "setVolume" -> {
                val v = (cmd["v"] as? Number)?.toDouble()
                if (v != null) {
                    try {
                        val am = context.getSystemService(AudioManager::class.java)
                        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                        am.setStreamVolume(AudioManager.STREAM_MUSIC, (v.coerceIn(0.0, 1.0) * max).roundToInt(), 0)
                        return DispatchResult(true)
                    } catch (e: Exception) {
                        Log.w(MainActivity.TAG, "remote: volume failed (${e.javaClass.simpleName}: ${e.message})")
                    }
                }
            }
            "setBrightness" -> {
                val v = (cmd["v"] as? Number)?.toDouble()
                if (v != null && Settings.System.canWrite(context)) {
                    try {
                        val clamped = v.coerceIn(0.02, 1.0)
                        Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, (clamped * 255).roundToInt())
                        context.sendBroadcast(
                            Intent(RemoteProtocol.ACTION_BRIGHTNESS)
                                .setPackage(context.packageName)
                                .putExtra(RemoteProtocol.EXTRA_BRIGHTNESS, clamped.toFloat()),
                        )
                        return DispatchResult(true)
                    } catch (e: Exception) {
                        Log.w(MainActivity.TAG, "remote: brightness failed (${e.javaClass.simpleName}: ${e.message})")
                    }
                }
            }
            "getState" -> return DispatchResult(true)
            "dismiss" -> if (!LauncherPresence.isForeground(context)) return DispatchResult(true)
        }
        return RemoteIntents.forwardToLauncher(context, commandJson)
    }

    override fun log(level: String, message: String) {
        when (level) {
            "e" -> Log.e(MainActivity.TAG, message)
            "w" -> Log.w(MainActivity.TAG, message)
            else -> Log.i(MainActivity.TAG, message)
        }
    }

    companion object {
        private const val APPS_TTL_MS = 15_000L
    }
}
