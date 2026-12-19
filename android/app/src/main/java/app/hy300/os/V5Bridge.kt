package app.hy300.os

import android.Manifest
import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.usage.StorageStatsManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.location.LocationManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.NetworkCapabilities
import android.net.wifi.ScanResult
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import android.os.storage.StorageManager
import android.provider.Settings
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.Inet6Address

/**
 * Bridge v5 (src/os/bridge/types.ts): in-OS system screens — Wi-Fi, Bluetooth, audio, storage, system info,
 * permissions. All state is built as JSON strings for the WebView; nothing here throws across the bridge.
 * Owned by MainActivity (one instance for the activity lifetime) so receivers, scan caches and the test tone
 * survive WebView rebuilds; lifecycle hooks (onPause/onResume/release) come from MainActivity.
 */
class V5Bridge(private val activity: MainActivity) {
    private val pm: PackageManager get() = activity.packageManager
    private val mainHandler = Handler(Looper.getMainLooper())

    // --- Wi-Fi scan cache ---
    private data class WifiNet(
        val ssid: String,
        val bssid: String?,
        val security: String,
        val level: Int,
        val frequency: Int?,
    )

    @Volatile
    private var wifiScanning = false
    @Volatile
    private var wifiLastScanAt: Long? = null
    @Volatile
    private var wifiCache: List<WifiNet> = emptyList()

    // --- Bluetooth discovery / bond state ---
    private data class BtDev(
        val address: String,
        val name: String?,
        val type: String,
        val kind: String,
        val bond: String,
    )

    @Volatile
    private var btScanning = false
    private val discovered = LinkedHashMap<String, BtDev>()
    private val discoveredRefs = HashMap<String, BluetoothDevice>()
    private val bondedRefs = HashMap<String, BluetoothDevice>()
    private var scanReceiver: BroadcastReceiver? = null
    private var bondReceiver: BroadcastReceiver? = null
    private var stateReceiver: BroadcastReceiver? = null
    private var discoveredEmit: Runnable? = null
    @Volatile
    private var lastDiscoveredEmitAt = 0L
    @Volatile
    private var pendingEnableState = false

    private var tone: ToneGenerator? = null
    private val btLock = Any()

    private data class StorageApp(
        val pkg: String,
        val label: String,
        val bytes: Long,
        val data: Long,
        val cache: Long,
        val isSystem: Boolean,
    )

    // ---------------------------------------------------------------- permissions

    private fun hasPermission(perm: String): Boolean =
        activity.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED

    private fun wifiPermissions(): Pair<Boolean, Boolean> {
        val nearby = if (Build.VERSION.SDK_INT >= 33) hasPermission(Manifest.permission.NEARBY_WIFI_DEVICES) else true
        val fine = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)
        return nearby to fine
    }

    private fun bluetoothPermissions(): Pair<Boolean, Boolean> {
        if (Build.VERSION.SDK_INT < 31) return true to true
        return hasPermission(Manifest.permission.BLUETOOTH_CONNECT) to hasPermission(Manifest.permission.BLUETOOTH_SCAN)
    }

    private fun locationEnabled(): Boolean = try {
        if (Build.VERSION.SDK_INT >= 28) {
            activity.getSystemService(LocationManager::class.java)?.isLocationEnabled ?: false
        } else {
            Settings.Secure.getInt(activity.contentResolver, Settings.Secure.LOCATION_MODE, 0) != 0
        }
    } catch (_: Exception) {
        false
    }

    private fun usageStatsAllowed(): Boolean = try {
        val aom = activity.getSystemService(AppOpsManager::class.java) ?: return false
        @Suppress("DEPRECATION")
        val mode = aom.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), activity.packageName)
        mode == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) {
        false
    }

    private fun permissionState(): JSONObject {
        val (nearby, fine) = wifiPermissions()
        val (connect, scan) = bluetoothPermissions()
        return JSONObject()
            .put("nearbyWifi", nearby)
            .put("fineLocation", fine)
            .put("locationEnabled", locationEnabled())
            .put("bluetoothScan", scan)
            .put("bluetoothConnect", connect)
            .put("writeSettings", Settings.System.canWrite(activity))
            .put("usageStats", usageStatsAllowed())
    }

    fun getPermissionState(): String = permissionState().toString()

    fun requestPermission(which: String): Boolean {
        val candidates: List<String> = when (which) {
            "wifi" -> buildList {
                if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.NEARBY_WIFI_DEVICES)
                add(Manifest.permission.ACCESS_FINE_LOCATION)
            }
            "bluetooth" -> if (Build.VERSION.SDK_INT >= 31) {
                listOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
            } else {
                emptyList()
            }
            else -> return false
        }
        val declared = try {
            pm.getPackageInfo(activity.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.toSet() ?: emptySet()
        } catch (_: Exception) {
            emptySet()
        }
        val missing = candidates.filter { it in declared && !hasPermission(it) }
        if (missing.isEmpty()) {
            emitPermissionResult(which, true)
            return true
        }
        val code = if (which == "wifi") REQ_WIFI else REQ_BT
        activity.runOnUiThread {
            try {
                activity.requestPermissions(missing.toTypedArray(), code)
            } catch (e: Exception) {
                Log.w(MainActivity.TAG, "wv5: requestPermissions failed ($which): ${e.message}")
                emitPermissionResult(which, false)
            }
        }
        return true
    }

    fun onRequestPermissionsResult(requestCode: Int) {
        val which = when (requestCode) {
            REQ_WIFI -> "wifi"
            REQ_BT -> "bluetooth"
            else -> return
        }
        val state = permissionState()
        val granted = if (which == "wifi") {
            state.optBoolean("nearbyWifi") && state.optBoolean("fineLocation")
        } else {
            state.optBoolean("bluetoothScan") && state.optBoolean("bluetoothConnect")
        }
        activity.emit(
            "permission-result",
            JSONObject().put("which", which).put("granted", granted).put("state", state),
        )
    }

    private fun emitPermissionResult(which: String, granted: Boolean) {
        activity.emit(
            "permission-result",
            JSONObject().put("which", which).put("granted", granted).put("state", permissionState()),
        )
    }

    // ---------------------------------------------------------------- Wi-Fi

    private fun wifiManager(): WifiManager? = activity.getSystemService(WifiManager::class.java)

    @Suppress("DEPRECATION")
    private fun isWifiEnabled(wm: WifiManager): Boolean = try {
        wm.isWifiEnabled
    } catch (_: Exception) {
        false
    }

    private fun parseSecurity(capabilities: String?): String {
        val c = capabilities?.uppercase() ?: return "open"
        return when {
            c.contains("SAE") || c.contains("WPA3") ->
                if (c.contains("RSN") || c.contains("WPA2") || c.contains("PSK")) "wpa2/wpa3" else "wpa3"
            c.contains("WPA2") || c.contains("RSN") -> "wpa2"
            c.contains("WPA") -> "wpa"
            c.contains("WEP") -> "wep"
            else -> "open"
        }
    }

    private fun securityFromWifiInfo(info: WifiInfo): String = try {
        if (Build.VERSION.SDK_INT >= 31) {
            when (info.currentSecurityType) {
                WifiInfo.SECURITY_TYPE_OPEN -> "open"
                WifiInfo.SECURITY_TYPE_WEP -> "wep"
                WifiInfo.SECURITY_TYPE_PSK -> "wpa2"
                WifiInfo.SECURITY_TYPE_SAE -> "wpa3"
                WifiInfo.SECURITY_TYPE_EAP_WPA3_ENTERPRISE, WifiInfo.SECURITY_TYPE_EAP_WPA3_ENTERPRISE_192_BIT -> "wpa2/wpa3"
                WifiInfo.SECURITY_TYPE_EAP -> "wpa2"
                WifiInfo.SECURITY_TYPE_OWE -> "open"
                else -> "unknown"
            }
        } else {
            "unknown"
        }
    } catch (_: Exception) {
        "unknown"
    }

    private fun readScanResults(wm: WifiManager): List<WifiNet> {
        val raw: List<ScanResult> = try {
            wm.scanResults ?: emptyList()
        } catch (_: Exception) {
            return emptyList()
        }
        val best = LinkedHashMap<String, WifiNet>()
        for (r in raw) {
            val ssid = r.SSID?.trim('"') ?: continue
            if (ssid.isEmpty() || ssid == "<unknown ssid>") continue
            val level = WifiManager.calculateSignalLevel(r.level, 5)
            val net = WifiNet(
                ssid = ssid,
                bssid = r.BSSID,
                security = parseSecurity(r.capabilities),
                level = level,
                frequency = r.frequency.takeIf { it > 0 },
            )
            val existing = best[ssid]
            if (existing == null || net.level > existing.level) best[ssid] = net
        }
        return best.values.sortedWith(compareByDescending<WifiNet> { it.level }.thenBy { it.ssid.lowercase() })
    }

    private fun wifiNetJson(n: WifiNet, connectedSsid: String?): JSONObject = JSONObject().apply {
        put("ssid", n.ssid)
        n.bssid?.takeIf { it.isNotEmpty() && it != "02:00:00:00:00:00" }?.let { put("bssid", it) }
        put("security", n.security)
        put("level", n.level)
        n.frequency?.let { put("frequency", it) }
        if (connectedSsid != null && n.ssid == connectedSsid) put("connected", true)
    }

    private fun connectivitySnapshot(out: JSONObject) {
        val cm = activity.getSystemService(ConnectivityManager::class.java)
        val net = cm?.activeNetwork
        val caps = net?.let { cm.getNetworkCapabilities(it) }
        var type = "none"
        var connected = false
        if (caps != null) {
            type = when {
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
                else -> "other"
            }
            connected = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        }
        out.put("type", type)
        out.put("connected", connected)
        if (caps != null) out.put("validated", caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
        val lp: LinkProperties? = net?.let { cm?.getLinkProperties(it) }
        if (lp != null) {
            lp.linkAddresses.firstOrNull { it.address is Inet4Address }?.address?.hostAddress?.let { out.put("ip", it) }
            lp.linkAddresses.firstOrNull { it.address is Inet6Address }?.address?.hostAddress?.let { out.put("ipv6", it) }
            lp.routes.firstOrNull { it.isDefaultRoute && it.gateway is Inet4Address }?.gateway?.hostAddress
                ?.let { out.put("gateway", it) }
            val dns = lp.dnsServers.mapNotNull { it.hostAddress }.filter { it.isNotEmpty() }
            if (dns.isNotEmpty()) out.put("dns", JSONArray(dns))
        }
    }

    @Suppress("DEPRECATION")
    fun getWifiState(): String {
        return try {
        val out = JSONObject()
        val wm = wifiManager()
        val (nearby, fine) = wifiPermissions()
        val loc = locationEnabled()
        if (wm == null) {
            out.put("supported", false)
                .put("enabled", false)
                .put("type", "none")
                .put("connected", false)
                .put("scanning", false)
                .put("lastScanAt", wifiLastScanAt ?: JSONObject.NULL)
                .put("results", JSONArray())
                .put("permissions", JSONObject().put("nearbyWifi", false).put("fineLocation", fine)
                    .put("locationEnabled", loc).put("canScan", false))
                .put("error", "unavailable")
            return out.toString()
        }
        val enabled = isWifiEnabled(wm)
        val canScan = nearby && fine
        out.put("supported", true).put("enabled", enabled)
        connectivitySnapshot(out)
        if (canScan) {
            val cm = activity.getSystemService(ConnectivityManager::class.java)
            val caps = cm?.activeNetwork?.let { cm.getNetworkCapabilities(it) }
            var info: WifiInfo? = null
            if (Build.VERSION.SDK_INT >= 29) {
                info = try { caps?.transportInfo as? WifiInfo } catch (_: Exception) { null }
            }
            if (info == null) info = try { wm.connectionInfo } catch (_: Exception) { null }
            var ssid: String? = null
            if (info != null) {
                val rawSsid = info.ssid?.trim('"')
                if (!rawSsid.isNullOrEmpty() && rawSsid != "<unknown ssid>") {
                    ssid = rawSsid
                    out.put("ssid", rawSsid)
                }
                val bssid = info.bssid
                if (!bssid.isNullOrEmpty() && bssid != "02:00:00:00:00:00") out.put("bssid", bssid)
                try {
                    out.put("signal", WifiManager.calculateSignalLevel(info.rssi, 5))
                } catch (_: Exception) {}
                if (info.frequency > 0) out.put("frequency", info.frequency)
                if (info.linkSpeed > 0) out.put("linkSpeedMbps", info.linkSpeed)
                val sec = securityFromWifiInfo(info)
                if (sec != "unknown") out.put("security", sec)
            }
            if (!enabled) {
                wifiCache = emptyList()
            } else if (wifiCache.isEmpty()) {
                wifiCache = readScanResults(wm)
            }
            val results = JSONArray()
            val connectedSsid = ssid
            val merged = ArrayList<WifiNet>()
            if (connectedSsid != null) {
                val known = wifiCache.firstOrNull { it.ssid == connectedSsid }
                if (known != null) {
                    merged.add(known)
                } else {
                    val sec = (if (info != null) securityFromWifiInfo(info) else "unknown").let { if (it == "unknown") "unknown" else it }
                    merged.add(
                        WifiNet(
                            ssid = connectedSsid,
                            bssid = out.optString("bssid").takeIf { it.isNotEmpty() },
                            security = sec,
                            level = out.optInt("signal", 0),
                            frequency = out.optInt("frequency", 0).takeIf { it > 0 },
                        ),
                    )
                }
            }
            for (n in wifiCache) if (n.ssid != connectedSsid) merged.add(n)
            for (n in merged) results.put(wifiNetJson(n, connectedSsid))
            out.put("results", results)
            out.put("scanning", wifiScanning)
            if (wifiLastScanAt != null && wifiLastScanAt!! > 0) out.put("lastScanAt", wifiLastScanAt!!)
            out.put("permissions", JSONObject().put("nearbyWifi", nearby).put("fineLocation", fine)
                .put("locationEnabled", loc).put("canScan", true))
            if (!enabled) out.put("error", "off")
        } else {
            out.put("results", JSONArray())
            out.put("scanning", wifiScanning)
            if (wifiLastScanAt != null && wifiLastScanAt!! > 0) out.put("lastScanAt", wifiLastScanAt!!)
            out.put("permissions", JSONObject().put("nearbyWifi", nearby).put("fineLocation", fine)
                .put("locationEnabled", loc).put("canScan", false))
            out.put("error", if (!enabled) "off" else "permission")
        }
        out.toString()
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: getWifiState failed: ${e.message}")
        JSONObject()
            .put("supported", false).put("enabled", false).put("type", "none").put("connected", false)
            .put("scanning", false).put("results", JSONArray())
            .put("permissions", JSONObject().put("nearbyWifi", false).put("fineLocation", false)
                .put("locationEnabled", false).put("canScan", false))
            .put("error", "unavailable").toString()
        }
    }

    @Suppress("DEPRECATION")
    fun scanWifi(): String = try {
        val wm = wifiManager()
        val (nearby, fine) = wifiPermissions()
        if (wm == null) {
            JSONObject().put("ok", false).put("reason", "error").toString()
        } else if (!nearby || !fine) {
            JSONObject().put("ok", false).put("reason", "permission").toString()
        } else if (!isWifiEnabled(wm)) {
            JSONObject().put("ok", false).put("reason", "off").toString()
        } else if (wifiScanning) {
            JSONObject().put("ok", false).put("reason", "busy").toString()
        } else if (!wm.startScan()) {
            JSONObject().put("ok", false).put("reason", "throttled").toString()
        } else {
            wifiScanning = true
            activity.emit("wifi-scan", JSONObject().put("scanning", true).put("results", JSONArray()))
            finishWifiScan(wm, false)
            JSONObject().put("ok", true).toString()
        }
    } catch (e: SecurityException) {
        JSONObject().put("ok", false).put("reason", "permission").toString()
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: scanWifi failed: ${e.message}")
        JSONObject().put("ok", false).put("reason", "error").toString()
    }

    private fun finishWifiScan(wm: WifiManager, retry: Boolean) {
        mainHandler.postDelayed({
            val results = readScanResults(wm)
            if (results.isEmpty() && !retry && wifiScanning) {
                finishWifiScan(wm, true)
                return@postDelayed
            }
            wifiCache = results
            wifiScanning = false
            val at = System.currentTimeMillis()
            wifiLastScanAt = at
            val arr = JSONArray()
            for (n in results) arr.put(wifiNetJson(n, null))
            activity.emit(
                "wifi-scan",
                JSONObject().put("scanning", false).put("results", arr).put("at", at),
            )
        }, if (retry) 5000L else 2200L)
    }

    fun openWifiPanel(): String {
        val candidates = listOf(
            "android.settings.panel.action.INTERNET_CONNECTIVITY" to "internet",
            "android.settings.panel.action.WIFI" to "wifi",
            "android.settings.WIFI_ADD_NETWORKS" to "add-network",
            Settings.ACTION_WIFI_SETTINGS to "settings",
        )
        for ((action, kind) in candidates) {
            val intent = Intent(action)
            if (launchResolved(intent)) {
                Log.i(MainActivity.TAG, "wv5: panel $kind")
                return JSONObject().put("ok", true).put("panel", kind).toString()
            }
        }
        Log.i(MainActivity.TAG, "wv5: panel none")
        return JSONObject().put("ok", false).put("panel", "none").toString()
    }

    // ---------------------------------------------------------------- Bluetooth

    private fun bluetoothAdapter(): BluetoothAdapter? = try {
        activity.getSystemService(BluetoothManager::class.java)?.adapter
    } catch (_: Exception) {
        null
    }

    private fun adapterEnabled(adapter: BluetoothAdapter?): Boolean? = try {
        adapter?.isEnabled
    } catch (_: Exception) {
        null
    }

    private fun btKind(device: BluetoothDevice): String {
        var kind = "other"
        try {
            val cls = device.bluetoothClass
            val major = cls?.majorDeviceClass
            val dc = cls?.deviceClass
            when (major) {
                BluetoothClass.Device.Major.AUDIO_VIDEO -> kind = when (dc) {
                    BluetoothClass.Device.AUDIO_VIDEO_HEADPHONES,
                    BluetoothClass.Device.AUDIO_VIDEO_WEARABLE_HEADSET,
                    BluetoothClass.Device.AUDIO_VIDEO_HANDSFREE -> "headphones"
                    BluetoothClass.Device.AUDIO_VIDEO_LOUDSPEAKER,
                    BluetoothClass.Device.AUDIO_VIDEO_HIFI_AUDIO,
                    BluetoothClass.Device.AUDIO_VIDEO_PORTABLE_AUDIO,
                    BluetoothClass.Device.AUDIO_VIDEO_VIDEO_DISPLAY_AND_LOUDSPEAKER -> "speaker"
                    BluetoothClass.Device.AUDIO_VIDEO_CAR_AUDIO -> "car"
                    else -> "speaker"
                }
                BluetoothClass.Device.Major.COMPUTER -> kind = "computer"
                BluetoothClass.Device.Major.PHONE -> kind = "phone"
                BluetoothClass.Device.Major.PERIPHERAL -> kind = when (dc) {
                    BluetoothClass.Device.PERIPHERAL_KEYBOARD -> "keyboard"
                    BluetoothClass.Device.PERIPHERAL_POINTING -> "mouse"
                    BluetoothClass.Device.PERIPHERAL_KEYBOARD_POINTING -> "keyboard"
                    else -> "other"
                }
                BluetoothClass.Device.Major.WEARABLE -> kind = "wearable"
                BluetoothClass.Device.Major.IMAGING -> kind = "other"
                else -> kind = "other"
            }
        } catch (_: Exception) {}
        if (kind == "other") {
            val n = try { device.name?.lowercase() ?: "" } catch (_: Exception) { "" }
            kind = when {
                n.contains("remote") -> "remote"
                n.contains("controller") || n.contains("gamepad") || n.contains("xbox") || n.contains("dualsense") ||
                    n.contains("dualshock") || n.contains("joy") -> "controller"
                n.contains("speaker") || n.contains("soundbar") || n.contains("jbl") || n.contains("bose") ||
                    n.contains("soundcore") -> "speaker"
                n.contains("headphone") || n.contains("buds") || n.contains("airpods") || n.contains("headset") -> "headphones"
                n.contains("phone") || n.contains("pixel") || n.contains("iphone") -> "phone"
                n.contains("keyboard") -> "keyboard"
                n.contains("mouse") -> "mouse"
                n.contains("tv") -> "tv"
                n.contains("car") -> "car"
                n.contains("watch") -> "wearable"
                n.contains("mac") || n.contains("laptop") || n.contains("pc") -> "computer"
                else -> "other"
            }
        }
        return kind
    }

    private fun btDevFromDevice(device: BluetoothDevice, bondOverride: String? = null): BtDev? {
        val address = try { device.address } catch (_: Exception) { null }
        if (address.isNullOrEmpty() || address == "02:00:00:00:00:00") return null
        val name = try { device.name?.takeIf { it.isNotBlank() } } catch (_: Exception) { null }
        val type = try {
            if (device.type == BluetoothDevice.DEVICE_TYPE_LE) "le" else "classic"
        } catch (_: Exception) {
            "classic"
        }
        val bond = bondOverride ?: try {
            when (device.bondState) {
                BluetoothDevice.BOND_BONDED -> "bonded"
                BluetoothDevice.BOND_BONDING -> "bonding"
                else -> "none"
            }
        } catch (_: Exception) {
            "none"
        }
        return BtDev(address = address, name = name, type = type, kind = btKind(device), bond = bond)
    }

    private fun btDevJson(d: BtDev): JSONObject = JSONObject().apply {
        put("address", d.address)
        d.name?.let { put("name", it) }
        put("type", d.type)
        put("kind", d.kind)
        put("bond", d.bond)
        put("connected", JSONObject.NULL)
    }

    private fun bluetoothStateJson(): JSONObject {
        val out = JSONObject()
        val adapter = bluetoothAdapter()
        val (connect, scan) = bluetoothPermissions()
        val perms = JSONObject().put("connect", connect).put("scan", scan)
        if (adapter == null) {
            return out.put("supported", false).put("enabled", JSONObject.NULL).put("scanning", false)
                .put("permissions", perms).put("bonded", JSONArray()).put("discovered", JSONArray())
                .put("error", "unavailable")
        }
        out.put("supported", true)
        if (!connect) {
            return out.put("enabled", JSONObject.NULL).put("scanning", false).put("permissions", perms)
                .put("bonded", JSONArray()).put("discovered", JSONArray()).put("error", "permission")
        }
        val enabled = adapterEnabled(adapter)
        out.put("enabled", enabled ?: JSONObject.NULL)
        try { adapter.name?.takeIf { it.isNotBlank() }?.let { out.put("adapterName", it) } } catch (_: Exception) {}
        val bonded = JSONArray()
        bondedRefs.clear()
        try {
            for (d in adapter.bondedDevices ?: emptySet()) {
                val dev = btDevFromDevice(d) ?: continue
                bondedRefs[dev.address] = d
                bonded.put(btDevJson(dev))
            }
        } catch (_: Exception) {}
        val discoveredJson = JSONArray()
        for (d in discoveredSnapshot()) {
            if (bondedRefs.containsKey(d.address)) continue
            discoveredJson.put(btDevJson(d))
        }
        out.put("bonded", bonded)
        out.put("discovered", discoveredJson)
        out.put("scanning", btScanning)
        out.put("permissions", perms)
        if (enabled == false) out.put("error", "off")
        return out
    }

    fun getBluetoothState(): String = try {
        bluetoothStateJson().toString()
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: getBluetoothState failed: ${e.message}")
        JSONObject().put("supported", false).put("enabled", JSONObject.NULL).put("scanning", false)
            .put("permissions", JSONObject().put("connect", false).put("scan", false))
            .put("bonded", JSONArray()).put("discovered", JSONArray()).put("error", "unavailable").toString()
    }

    private fun registerExported(receiver: BroadcastReceiver, filter: IntentFilter) {
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            @Suppress("UnsupportedRegisterReceiverFlags")
            activity.registerReceiver(receiver, filter)
        }
    }

    private fun ensureScanReceiver() {
        if (scanReceiver != null) return
        val r = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                when (intent.action) {
                    BluetoothDevice.ACTION_FOUND -> {
                        val device: BluetoothDevice? = if (Build.VERSION.SDK_INT >= 33) {
                            intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
                        } else {
                            @Suppress("DEPRECATION")
                            intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                        }
                        if (device != null) onDeviceFound(device)
                    }
                    BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> onDiscoveryFinished()
                }
            }
        }
        val filter = IntentFilter().apply {
            addAction(BluetoothDevice.ACTION_FOUND)
            addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED)
        }
        try {
            registerExported(r, filter)
            scanReceiver = r
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "wv5: scan receiver failed: ${e.message}")
        }
    }

    private fun onDeviceFound(device: BluetoothDevice) {
        val dev = btDevFromDevice(device) ?: return
        if (dev.bond == "bonded") return
        synchronized(btLock) {
            if (discovered.containsKey(dev.address)) return
            discovered[dev.address] = dev
            discoveredRefs[dev.address] = device
        }
        emitDiscoveredThrottled()
    }

    private fun discoveredSnapshot(): List<BtDev> = synchronized(btLock) { discovered.values.toList() }

    private fun discoveredJson(): JSONArray {
        val arr = JSONArray()
        for (d in discoveredSnapshot()) arr.put(btDevJson(d))
        return arr
    }

    private fun emitDiscoveredThrottled() {
        val now = SystemClock.elapsedRealtime()
        val wait = 750L - (now - lastDiscoveredEmitAt)
        if (wait <= 0L) {
            discoveredEmit?.let { mainHandler.removeCallbacks(it) }
            discoveredEmit = null
            lastDiscoveredEmitAt = now
            activity.emit(
                "bluetooth-scan",
                JSONObject().put("scanning", true).put("devices", discoveredJson()),
            )
        } else if (discoveredEmit == null) {
            val r = Runnable {
                discoveredEmit = null
                if (!btScanning) return@Runnable
                lastDiscoveredEmitAt = SystemClock.elapsedRealtime()
                activity.emit(
                    "bluetooth-scan",
                    JSONObject().put("scanning", true).put("devices", discoveredJson()),
                )
            }
            discoveredEmit = r
            mainHandler.postDelayed(r, wait)
        }
    }

    private fun onDiscoveryFinished() {
        discoveredEmit?.let { mainHandler.removeCallbacks(it) }
        discoveredEmit = null
        btScanning = false
        unregisterReceiver(scanReceiver)
        scanReceiver = null
        activity.emit(
            "bluetooth-scan",
            JSONObject().put("scanning", false).put("devices", discoveredJson()),
        )
    }

    private fun unregisterReceiver(r: BroadcastReceiver?) {
        if (r == null) return
        try {
            activity.unregisterReceiver(r)
        } catch (_: Exception) {}
    }

    private fun ensureBondReceiver() {
        if (bondReceiver != null) return
        val r = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.action != BluetoothDevice.ACTION_BOND_STATE_CHANGED) return
                val device: BluetoothDevice = if (Build.VERSION.SDK_INT >= 33) {
                    intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                } ?: return
                val address = try { device.address } catch (_: Exception) { null } ?: return
                if (address == "02:00:00:00:00:00") return
                val bondState = intent.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.BOND_NONE)
                val state = when (bondState) {
                    BluetoothDevice.BOND_BONDING -> "bonding"
                    BluetoothDevice.BOND_BONDED -> "bonded"
                    else -> "none"
                }
                val name = try { device.name?.takeIf { it.isNotBlank() } } catch (_: Exception) { null }
                val payload = JSONObject().put("address", address).put("state", state)
                if (name != null) payload.put("name", name)
                if (state == "bonded") {
                    synchronized(btLock) {
                        discovered.remove(address)
                        discoveredRefs.remove(address)
                        bondedRefs[address] = device
                    }
                }
                activity.emit("bluetooth-bond", payload)
            }
        }
        val filter = IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED)
        try {
            registerExported(r, filter)
            bondReceiver = r
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "wv5: bond receiver failed: ${e.message}")
        }
    }

    private fun ensureStateReceiver() {
        if (stateReceiver != null) return
        val r = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.action != BluetoothAdapter.ACTION_STATE_CHANGED) return
                val adapter = bluetoothAdapter()
                val supported = adapter != null
                val enabled: Any = if (adapter == null) JSONObject.NULL else adapterEnabled(adapter) ?: JSONObject.NULL
                activity.emit(
                    "bluetooth-state",
                    JSONObject().put("supported", supported).put("enabled", enabled),
                )
            }
        }
        val filter = IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED)
        try {
            registerExported(r, filter)
            stateReceiver = r
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "wv5: state receiver failed: ${e.message}")
        }
    }

    @Suppress("DEPRECATION")
    fun scanBluetooth(): String = try {
        val adapter = bluetoothAdapter()
        val (connect, scanPerm) = bluetoothPermissions()
        when {
            adapter == null -> JSONObject().put("ok", false).put("reason", "unavailable").toString()
            !connect || !scanPerm -> JSONObject().put("ok", false).put("reason", "permission").toString()
            adapterEnabled(adapter) != true -> JSONObject().put("ok", false).put("reason", "off").toString()
            btScanning -> JSONObject().put("ok", true).toString()
            else -> {
                synchronized(btLock) {
                    discovered.clear()
                    discoveredRefs.clear()
                }
                ensureBondReceiver()
                ensureStateReceiver()
                ensureScanReceiver()
                if (!adapter.startDiscovery()) {
                    unregisterReceiver(scanReceiver)
                    scanReceiver = null
                    JSONObject().put("ok", false).put("reason", "error").toString()
                } else {
                    btScanning = true
                    lastDiscoveredEmitAt = 0L
                    activity.emit(
                        "bluetooth-scan",
                        JSONObject().put("scanning", true).put("devices", JSONArray()),
                    )
                    JSONObject().put("ok", true).toString()
                }
            }
        }
    } catch (e: SecurityException) {
        JSONObject().put("ok", false).put("reason", "permission").toString()
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: scanBluetooth failed: ${e.message}")
        JSONObject().put("ok", false).put("reason", "error").toString()
    }

    @Suppress("DEPRECATION")
    fun stopBluetoothScan() {
        try { bluetoothAdapter()?.cancelDiscovery() } catch (_: Exception) {}
        discoveredEmit?.let { mainHandler.removeCallbacks(it) }
        discoveredEmit = null
        unregisterReceiver(scanReceiver)
        scanReceiver = null
        if (btScanning) {
            btScanning = false
            activity.emit(
                "bluetooth-scan",
                JSONObject().put("scanning", false).put("devices", discoveredJson()),
            )
        }
    }

    fun pairBluetooth(address: String): String = try {
        val adapter = bluetoothAdapter()
        val (connect, _) = bluetoothPermissions()
        when {
            adapter == null -> JSONObject().put("ok", false).put("reason", "fail").toString()
            !connect -> JSONObject().put("ok", false).put("reason", "permission").toString()
            adapterEnabled(adapter) != true -> JSONObject().put("ok", false).put("reason", "off").toString()
            else -> {
                var device: BluetoothDevice? = synchronized(btLock) { discoveredRefs[address] }
                if (device == null) {
                    try {
                        device = adapter.bondedDevices?.firstOrNull {
                            try { it.address == address } catch (_: Exception) { false }
                        }
                    } catch (_: Exception) {}
                }
                if (device == null) {
                    JSONObject().put("ok", false).put("reason", "not-found").toString()
                } else {
                    val bonded = try { device.bondState == BluetoothDevice.BOND_BONDED } catch (_: Exception) { false }
                    if (bonded) {
                        JSONObject().put("ok", false).put("reason", "bonded").toString()
                    } else {
                        ensureBondReceiver()
                        ensureStateReceiver()
                        val started = try { device.createBond() } catch (e: SecurityException) {
                            return JSONObject().put("ok", false).put("reason", "permission").toString()
                        }
                        if (started) JSONObject().put("ok", true).toString()
                        else JSONObject().put("ok", false).put("reason", "fail").toString()
                    }
                }
            }
        }
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: pairBluetooth failed: ${e.message}")
        JSONObject().put("ok", false).put("reason", "fail").toString()
    }

    fun requestBluetoothEnable(): String = try {
        val adapter = bluetoothAdapter()
        when {
            adapter == null -> JSONObject().put("ok", false).put("reason", "unavailable").toString()
            adapterEnabled(adapter) == true -> JSONObject().put("ok", false).put("reason", "already-on").toString()
            else -> {
                ensureStateReceiver()
                val intent = Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)
                if (launchResolved(intent)) {
                    pendingEnableState = true
                    JSONObject().put("ok", true).toString()
                } else {
                    JSONObject().put("ok", false).put("reason", "unavailable").toString()
                }
            }
        }
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: requestBluetoothEnable failed: ${e.message}")
        JSONObject().put("ok", false).put("reason", "unavailable").toString()
    }

    fun openBluetoothSettings(): Boolean {
        if (launchResolved(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))) return true
        val tv = Intent().setClassName(TV_SETTINGS_PKG, "$TV_SETTINGS_PKG.MainSettings")
        return launchResolved(tv) || launchResolved(Intent(Settings.ACTION_SETTINGS))
    }

    // ---------------------------------------------------------------- audio

    private fun audioTypeName(type: Int): String = when (type) {
        AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "builtin_speaker"
        AudioDeviceInfo.TYPE_HDMI, AudioDeviceInfo.TYPE_HDMI_ARC, AudioDeviceInfo.TYPE_HDMI_EARC -> "hdmi"
        AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "bluetooth"
        AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_ACCESSORY, AudioDeviceInfo.TYPE_USB_HEADSET -> "usb"
        AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET,
        AudioDeviceInfo.TYPE_LINE_ANALOG, AudioDeviceInfo.TYPE_LINE_DIGITAL, AudioDeviceInfo.TYPE_AUX_LINE -> "line"
        AudioDeviceInfo.TYPE_BLE_SPEAKER, AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_BROADCAST -> "ble_speaker"
        else -> "other"
    }

    fun getAudioState(): String = try {
        val am = activity.getSystemService(AudioManager::class.java)
        if (am == null) {
            JSONObject().put("volume", JSONObject().put("level", 0).put("max", 0).put("muted", false))
                .put("volumeFixed", false).put("outputs", JSONArray()).put("currentOutputId", JSONObject.NULL)
                .put("error", "unavailable").toString()
        } else {
            val volume = JSONObject()
                .put("level", am.getStreamVolume(AudioManager.STREAM_MUSIC))
                .put("max", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
                .put("muted", try { am.isStreamMute(AudioManager.STREAM_MUSIC) } catch (_: Exception) { false })
            val activeIds = HashSet<Int>()
            if (Build.VERSION.SDK_INT >= 33) {
                try {
                    val attrs = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                    am.getAudioDevicesForAttributes(attrs)?.forEach { activeIds.add(it.id) }
                } catch (_: Exception) {}
            }
            val outputs = JSONArray()
            var currentId: Int? = null
            try {
                for (d in am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                    val active = activeIds.contains(d.id)
                    if (active && currentId == null) currentId = d.id
                    val name = try { d.productName?.toString()?.takeIf { it.isNotBlank() } } catch (_: Exception) { null }
                    outputs.put(
                        JSONObject()
                            .put("id", d.id)
                            .put("name", name ?: audioTypeName(d.type))
                            .put("type", audioTypeName(d.type))
                            .put("active", active),
                    )
                }
            } catch (_: Exception) {}
            JSONObject()
                .put("volume", volume)
                .put("volumeFixed", try { am.isVolumeFixed } catch (_: Exception) { false })
                .put("outputs", outputs)
                .put("currentOutputId", currentId ?: JSONObject.NULL)
                .toString()
        }
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: getAudioState failed: ${e.message}")
        JSONObject().put("volume", JSONObject().put("level", 0).put("max", 0).put("muted", false))
            .put("volumeFixed", false).put("outputs", JSONArray()).put("currentOutputId", JSONObject.NULL)
            .put("error", "unavailable").toString()
    }

    fun setAudioMuted(muted: Boolean): Boolean = try {
        val am = activity.getSystemService(AudioManager::class.java) ?: return false
        am.adjustStreamVolume(
            AudioManager.STREAM_MUSIC,
            if (muted) AudioManager.ADJUST_MUTE else AudioManager.ADJUST_UNMUTE,
            0,
        )
        am.isStreamMute(AudioManager.STREAM_MUSIC)
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: setAudioMuted failed: ${e.message}")
        false
    }

    fun playTestSound(): Boolean {
        return try {
            val tg = ToneGenerator(AudioManager.STREAM_MUSIC, 80)
            tone = tg
            tg.startTone(ToneGenerator.TONE_PROP_BEEP, 700)
            mainHandler.postDelayed({
                try { tg.release() } catch (_: Exception) {}
                if (tone === tg) tone = null
            }, 900L)
            true
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "wv5: playTestSound failed: ${e.message}")
            false
        }
    }

    // ---------------------------------------------------------------- storage

    private fun stateWord(state: String?): String = when (state) {
        Environment.MEDIA_MOUNTED -> "mounted"
        Environment.MEDIA_UNMOUNTED -> "unmounted"
        Environment.MEDIA_REMOVED -> "removed"
        Environment.MEDIA_CHECKING -> "checking"
        Environment.MEDIA_BAD_REMOVAL, Environment.MEDIA_UNMOUNTABLE -> "bad"
        Environment.MEDIA_EJECTING -> "ejecting"
        else -> "unknown"
    }

    private fun storageUnavailable(): String = JSONObject()
        .put("internal", JSONObject().put("totalBytes", 0).put("freeBytes", 0).put("usedBytes", 0))
        .put("volumes", JSONArray())
        .put("usageStats", false)
        .put("apps", JSONArray())
        .put("error", "unavailable").toString()

    fun getStorageState(): String = try {
        val sm = activity.getSystemService(StorageManager::class.java) ?: return storageUnavailable()
        val out = JSONObject()
        val fs = StatFs(Environment.getDataDirectory().path)
        val total = fs.totalBytes
        val free = fs.availableBytes
        out.put(
            "internal",
            JSONObject().put("totalBytes", total).put("freeBytes", free).put("usedBytes", (total - free).coerceAtLeast(0)),
        )
        val volumes = JSONArray()
        var idx = 0
        for (sv in sm.storageVolumes) {
            idx++
            val uuid = try { sv.uuid } catch (_: Exception) { null }
            val id = when {
                !uuid.isNullOrEmpty() -> uuid
                sv.isPrimary -> "primary"
                else -> "removable-$idx"
            }
            val desc = try { sv.getDescription(activity) } catch (_: Exception) { null }
            var volTotal: Long? = null
            var volFree: Long? = null
            if (Build.VERSION.SDK_INT >= 30) {
                try {
                    val dir = sv.directory
                    if (dir != null) {
                        val vfs = StatFs(dir.path)
                        volTotal = vfs.totalBytes
                        volFree = vfs.availableBytes
                    }
                } catch (_: Exception) {}
            }
            volumes.put(
                JSONObject()
                    .put("id", id)
                    .put("name", desc?.takeIf { it.isNotBlank() } ?: id)
                    .put("removable", sv.isRemovable)
                    .put("primary", sv.isPrimary)
                    .put("state", stateWord(sv.state))
                    .put("totalBytes", volTotal ?: JSONObject.NULL)
                    .put("freeBytes", volFree ?: JSONObject.NULL),
            )
        }
        out.put("volumes", volumes)

        val usageAllowed = usageStatsAllowed()
        out.put("usageStats", usageAllowed)
        val apps = JSONArray()
        if (usageAllowed) {
            val ssm = activity.getSystemService(StorageStatsManager::class.java)
            if (ssm != null) {
                val seen = LinkedHashMap<String, Pair<String, Boolean>>()
                val tv = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER), 0)
                val phone = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                for (ri in tv + phone) {
                    val ai = ri.activityInfo
                    val pkg = ai.packageName
                    if (pkg == activity.packageName || seen.containsKey(pkg)) continue
                    val label = try { ri.loadLabel(pm).toString() } catch (_: Exception) { pkg }
                    val isSystem = (ai.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                    seen[pkg] = label to isSystem
                }
                val rows = ArrayList<StorageApp>()
                for ((pkg, meta) in seen) {
                    try {
                        val stats = ssm.queryStatsForPackage(StorageManager.UUID_DEFAULT, pkg, Process.myUserHandle())
                        val b = stats.appBytes + stats.dataBytes + stats.cacheBytes
                        rows.add(StorageApp(pkg, meta.first, b, stats.dataBytes, stats.cacheBytes, meta.second))
                    } catch (_: Exception) {
                        // package removed or stats unavailable for this uid/package: skip
                    }
                }
                rows.sortByDescending { it.bytes }
                for (row in rows.take(20)) {
                    apps.put(
                        JSONObject()
                            .put("pkg", row.pkg)
                            .put("label", row.label)
                            .put("bytes", row.bytes)
                            .put("dataBytes", row.data)
                            .put("cacheBytes", row.cache)
                            .put("isSystem", row.isSystem),
                    )
                }
                out.put("appCount", rows.size)
            }
        }
        out.put("apps", apps)
        out.toString()
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: getStorageState failed: ${e.message}")
        storageUnavailable()
    }

    // ---------------------------------------------------------------- system info

    @Suppress("DEPRECATION")
    fun getSystemInfo(): String = try {
        val out = JSONObject()
        out.put("manufacturer", Build.MANUFACTURER ?: "")
        out.put("model", Build.MODEL ?: "")
        out.put("brand", Build.BRAND ?: "")
        out.put("device", Build.DEVICE ?: "")
        out.put("hardware", Build.HARDWARE ?: "")
        out.put("androidRelease", Build.VERSION.RELEASE ?: "")
        out.put("sdkInt", Build.VERSION.SDK_INT)
        Build.VERSION.SECURITY_PATCH?.takeIf { it.isNotBlank() }?.let { out.put("securityPatch", it) }
        Build.DISPLAY?.takeIf { it.isNotBlank() }?.let { out.put("buildId", it) }
        Build.FINGERPRINT?.takeIf { it.isNotBlank() }?.let { out.put("fingerprint", it) }
        System.getProperty("os.version")?.takeIf { it.isNotBlank() }?.let { out.put("kernelVersion", it) }
        Build.SUPPORTED_ABIS?.firstOrNull()?.let { out.put("abi", it) }
        out.put("uptimeMs", SystemClock.elapsedRealtime())
        out.put("hy300Version", BuildConfig.VERSION_NAME)
        out.put("hy300VersionCode", BuildConfig.VERSION_CODE)
        out.put("bridgeVersion", NativeBridge.BRIDGE_VERSION)

        val dm = activity.resources.displayMetrics
        out.put("displayWidth", dm.widthPixels)
        out.put("displayHeight", dm.heightPixels)
        out.put("densityDpi", dm.densityDpi)
        val refresh = try {
            if (Build.VERSION.SDK_INT >= 30) activity.display?.refreshRate
            else activity.windowManager.defaultDisplay?.refreshRate
        } catch (_: Exception) { null }
        if (refresh != null && refresh > 0f) out.put("refreshRate", refresh.toDouble())

        val am = activity.getSystemService(ActivityManager::class.java)
        val mem = ActivityManager.MemoryInfo()
        if (am != null) am.getMemoryInfo(mem)
        out.put("totalRamBytes", mem.totalMem)
        out.put("availRamBytes", mem.availMem)
        val fs = StatFs(Environment.getDataDirectory().path)
        out.put("storageTotalBytes", fs.totalBytes)
        out.put("storageFreeBytes", fs.availableBytes)

        val (nearby, fine) = wifiPermissions()
        if (nearby && fine) {
            try {
                val wm = wifiManager()
                val info = wm?.connectionInfo
                val rawSsid = info?.ssid?.trim('"')
                if (!rawSsid.isNullOrEmpty() && rawSsid != "<unknown ssid>") out.put("wifiSsid", rawSsid)
            } catch (_: Exception) {}
        }
        try {
            val cm = activity.getSystemService(ConnectivityManager::class.java)
            val net = cm?.activeNetwork
            val lp = net?.let { cm?.getLinkProperties(it) }
            lp?.linkAddresses?.firstOrNull { it.address is Inet4Address }?.address?.hostAddress?.let { out.put("ip", it) }
        } catch (_: Exception) {}
        val (connect, _) = bluetoothPermissions()
        if (connect) {
            try {
                val adapter = bluetoothAdapter()
                adapter?.name?.takeIf { it.isNotBlank() }?.let { out.put("bluetoothName", it) }
            } catch (_: Exception) {}
        }
        out.toString()
    } catch (e: Exception) {
        Log.w(MainActivity.TAG, "wv5: getSystemInfo failed: ${e.message}")
        JSONObject()
            .put("manufacturer", "").put("model", "").put("androidRelease", "").put("sdkInt", 0)
            .put("uptimeMs", 0).put("hy300Version", "").put("hy300VersionCode", 0)
            .put("bridgeVersion", NativeBridge.BRIDGE_VERSION).put("displayWidth", 0).put("displayHeight", 0)
            .put("densityDpi", 0).put("totalRamBytes", 0).put("storageTotalBytes", 0).put("storageFreeBytes", 0)
            .toString()
    }

    // ---------------------------------------------------------------- lifecycle

    fun onPause() {
        try { bluetoothAdapter()?.cancelDiscovery() } catch (_: Exception) {}
        discoveredEmit?.let { mainHandler.removeCallbacks(it) }
        discoveredEmit = null
        unregisterReceiver(scanReceiver)
        scanReceiver = null
        unregisterReceiver(bondReceiver)
        bondReceiver = null
        unregisterReceiver(stateReceiver)
        stateReceiver = null
        if (btScanning) {
            btScanning = false
            activity.emit(
                "bluetooth-scan",
                JSONObject().put("scanning", false).put("devices", discoveredJson()),
            )
        }
    }

    fun onResume() {
        if (pendingEnableState) {
            pendingEnableState = false
            val adapter = bluetoothAdapter()
            val supported = adapter != null
            val enabled: Any = if (adapter == null) JSONObject.NULL else adapterEnabled(adapter) ?: JSONObject.NULL
            activity.emit(
                "bluetooth-state",
                JSONObject().put("supported", supported).put("enabled", enabled),
            )
        }
    }

    fun release() {
        onPause()
        try {
            tone?.release()
        } catch (_: Exception) {}
        tone = null
        mainHandler.removeCallbacksAndMessages(null)
    }

    // ---------------------------------------------------------------- launch helper

    /** Start an activity if it resolves AND we may launch it (same rules as NativeBridge.start). */
    private fun launchResolved(intent: Intent): Boolean {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val info = try {
            intent.resolveActivityInfo(pm, 0)
        } catch (_: Exception) {
            null
        } ?: return false
        if (info.packageName != activity.packageName) {
            if (!info.exported) return false
            val perm = info.permission
            if (perm != null && activity.checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) return false
            if (!info.enabled || !info.applicationInfo.enabled) return false
        }
        activity.runOnUiThread {
            try {
                activity.startActivity(intent)
            } catch (e: Exception) {
                Log.w(MainActivity.TAG, "wv5: launch failed: $intent (${e.message})")
            }
        }
        return true
    }

    companion object {
        private const val REQ_WIFI = 0x5A01
        private const val REQ_BT = 0x5A02
        private const val TV_SETTINGS_PKG = "com.android.tv.settings"
    }
}
