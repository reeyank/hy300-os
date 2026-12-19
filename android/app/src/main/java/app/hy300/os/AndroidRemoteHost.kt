package app.hy300.os

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Build
import android.util.Log
import java.io.File
import java.io.InputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom

/**
 * On-device half of HY300 Remote: supplies the server with the install token (generated once, kept in
 * SharedPreferences), APK assets, app-private photo storage, device facts, launchable apps, network addresses and
 * the bridge back into the launcher WebView (MainActivity.dispatchRemoteCommand).
 */
class AndroidRemoteHost(private val activity: MainActivity) : RemoteHost {

    override val token: String by lazy {
        val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getString(KEY_TOKEN, null)
        if (existing != null && existing.length >= 16) {
            existing
        } else {
            val bytes = ByteArray(16)
            SecureRandom().nextBytes(bytes)
            val fresh = bytes.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
            prefs.edit().putString(KEY_TOKEN, fresh).apply()
            fresh
        }
    }

    @Volatile
    private var appsCache: List<Map<String, Any?>>? = null
    @Volatile
    private var appsAt = 0L

    fun invalidateApps() {
        appsCache = null
        appsAt = 0L
    }

    override fun deviceInfo(): Map<String, Any?> {
        val dm = activity.resources.displayMetrics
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

    override fun addresses(): List<Map<String, String>> {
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
        return out.sortedWith(compareBy({ KIND_ORDER.indexOf(it["kind"]).let { i -> if (i < 0) 9 else i } }, { it["ip"] ?: "" }))
    }

    private fun classify(ip: String, iface: String): String {
        val octets = ip.split('.').mapNotNull { it.toIntOrNull() }
        if (iface.startsWith("tun") || iface.startsWith("tailscale")) return "tailscale"
        if (octets.size == 4 && octets[0] == 100 && octets[1] in 64..127) return "tailscale"
        if (iface.startsWith("wlan") || iface.startsWith("wifi") || iface.startsWith("eth")) return "wifi"
        return "network"
    }

    override fun apps(): List<Map<String, Any?>> {
        val cached = appsCache
        if (cached != null && System.currentTimeMillis() - appsAt < APPS_TTL_MS) return cached
        val list = ArrayList<Map<String, Any?>>()
        try {
            val pm = activity.packageManager
            val tv = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER), 0)
            val phone = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            val tvPkgs = tv.map { it.activityInfo.packageName }.toSet()
            val seen = HashSet<String>()
            for (ri in tv + phone) {
                val ai = ri.activityInfo
                val pkg = ai.packageName
                if (pkg == activity.packageName || !seen.add(pkg)) continue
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

    override fun launcherState(): String? = activity.remoteLauncherState()

    override fun openAsset(rel: String): InputStream? = try {
        activity.assets.open(rel)
    } catch (_: Exception) {
        null
    }

    override fun wallDir(): File = File(activity.filesDir, "wall")

    override fun isForeground(): Boolean = activity.isForeground()

    override fun powerState(): Any? = try {
        RemoteJson.parse(activity.power.stateJson())
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "remote: power state unavailable (${e.message})")
        null
    }

    override fun performPower(type: String): DispatchResult {
        val raw = try {
            if (type == "powerOff") activity.power.shutOffJson() else activity.power.wakeJson()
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

    override fun dispatch(commandJson: String): DispatchResult = activity.dispatchRemoteCommand(commandJson)

    override fun log(level: String, message: String) {
        when (level) {
            "e" -> Log.e(MainActivity.TAG, message)
            "w" -> Log.w(MainActivity.TAG, message)
            else -> Log.i(MainActivity.TAG, message)
        }
    }

    companion object {
        private const val PREFS = "hy300_remote"
        private const val KEY_TOKEN = "token"
        private const val APPS_TTL_MS = 15_000L
        private val KIND_ORDER = listOf("tailscale", "wifi", "network")
    }
}
