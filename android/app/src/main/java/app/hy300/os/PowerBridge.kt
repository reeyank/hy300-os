package app.hy300.os

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.lang.reflect.Method
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Bridge v6: projector power controls, usable from both the launcher process and the :remote service.
 *
 * "Shut off" is standby: HY300 OS temporarily sets Settings.System.SCREEN_OFF_TIMEOUT to a short value, so the
 * platform's normal idle path enters Dreaming (or sleep on stock builds). On this firmware the vendor
 * PowerManagerService hook (persist.screenoff.enable=1) calls PrjScreen.set_led_power(3, 0) when Dreaming starts:
 * the lamp and fan go dark while Android, Wi-Fi, Tailscale and the HY300 Remote server stay alive.
 * (DevicePolicyManager.lockNow() is a no-op here because lockscreen.disabled=1, and GLOBAL_ACTION_LOCK_SCREEN
 * does not start the nap.)
 *
 * A watchdog watches persist.screensave.running (1 while Dreaming) and restores the original timeout as soon as the
 * projector wakes by any route, so the short timeout never lingers. "Power on" restores the timeout and starts
 * WakeActivity with setTurnScreenOn(true) + setShowWhenLocked(true), the public API a normal app can use to wake.
 *
 * State lives in filesDir/power/state.json (atomic writes) instead of per-process SharedPreferences so the remote
 * service and the launcher always agree, even while the launcher process is dead.
 */
class PowerBridge(
    private val context: Context,
    private val onEvent: ((String, JSONObject) -> Unit)? = null,
    private val onStandbyChanged: (() -> Unit)? = null,
) {
    private val pm: PowerManager? get() = context.getSystemService(PowerManager::class.java)
    private val handler = Handler(Looper.getMainLooper())
    private val registered = AtomicBoolean(false)
    private var screenReceiver: BroadcastReceiver? = null
    @Volatile
    private var propUsable = PROP_GET != null
    private val watchdog = object : Runnable {
        override fun run() {
            if (!isStandby()) return
            val st = readState()
            val elapsed = SystemClock.elapsedRealtime() - st.standbyAt
            val dreaming = screensaverRunning()
            if (dreaming) {
                if (!st.confirmed) {
                    writeState(st.copy(confirmed = true))
                    Log.i(TAG, "power: standby active (Dreaming, lamp off)")
                }
            } else if (st.confirmed || elapsed > DREAM_GRACE_MS) {
                Log.i(TAG, "power: standby ended (confirmed=${st.confirmed}, elapsed=${elapsed}ms)")
                restoreTimeoutAndClear()
                onEvent?.invoke("power-state", JSONObject(stateJson()))
                return
            }
            if (isStandby()) handler.postDelayed(this, WATCH_MS)
        }
    }

    private data class PowerState(val standby: Boolean, val confirmed: Boolean, val standbyAt: Long, val savedTimeout: Int)

    private val stateFile: File get() = File(File(context.filesDir, "power"), "state.json")

    @Synchronized
    private fun readState(): PowerState {
        val f = stateFile
        if (f.isFile) {
            try {
                val o = JSONObject(f.readText())
                return PowerState(
                    o.optBoolean("standby", false),
                    o.optBoolean("confirmed", false),
                    o.optLong("standbyAt", 0L),
                    o.optInt("savedTimeout", DEFAULT_TIMEOUT_MS),
                )
            } catch (_: Exception) {
            }
        }
        // First run after 0.6.0: carry over the legacy SharedPreferences file once.
        try {
            val legacy = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            if (legacy.contains(KEY_STANDBY)) {
                return PowerState(
                    legacy.getBoolean(KEY_STANDBY, false),
                    legacy.getBoolean(KEY_CONFIRMED, false),
                    legacy.getLong(KEY_STANDBY_AT, 0L),
                    legacy.getInt(KEY_SAVED_TIMEOUT, DEFAULT_TIMEOUT_MS),
                )
            }
        } catch (_: Exception) {
        }
        return PowerState(false, false, 0L, DEFAULT_TIMEOUT_MS)
    }

    @Synchronized
    private fun writeState(s: PowerState) {
        try {
            val dir = stateFile.parentFile ?: return
            if (!dir.isDirectory && !dir.mkdirs()) return
            val json = JSONObject()
                .put("standby", s.standby)
                .put("confirmed", s.confirmed)
                .put("standbyAt", s.standbyAt)
                .put("savedTimeout", s.savedTimeout)
                .toString()
            val tmp = File(dir, "state.json.tmp.${Process.myPid()}")
            tmp.writeText(json)
            if (!tmp.renameTo(stateFile)) {
                stateFile.writeText(json)
                tmp.delete()
            }
        } catch (e: Exception) {
            Log.w(TAG, "power: could not persist state (${e.message})")
        }
    }

    private fun isInteractive(): Boolean = try {
        pm?.isInteractive ?: true
    } catch (_: Exception) {
        true
    }

    private fun isStandby(): Boolean = readState().standby

    private fun canWrite(): Boolean = try {
        Settings.System.canWrite(context)
    } catch (_: Exception) {
        false
    }

    private fun writeRequestable(): Boolean = try {
        Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:${context.packageName}")).resolveActivity(context.packageManager) != null
    } catch (_: Exception) {
        false
    }

    private fun screensaverRunning(): Boolean {
        if (propUsable) {
            try {
                val v = PROP_GET?.invoke(null, "persist.screensave.running", "0") as? String
                if (v != null) return v == "1"
            } catch (e: Throwable) {
                propUsable = false
                Log.w(TAG, "power: SystemProperties reflection unavailable, using getprop (${e.javaClass.simpleName})")
            }
        }
        return try {
            val p = ProcessBuilder("/system/bin/getprop", "persist.screensave.running").redirectErrorStream(true).start()
            val out = p.inputStream.bufferedReader().use { it.readLine() }?.trim()
            p.waitFor()
            out == "1"
        } catch (_: Exception) {
            false
        }
    }

    private fun currentTimeout(): Int = try {
        Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, DEFAULT_TIMEOUT_MS)
    } catch (_: Exception) {
        DEFAULT_TIMEOUT_MS
    }

    private fun startWatchdog() {
        handler.removeCallbacks(watchdog)
        handler.postDelayed(watchdog, WATCH_MS)
    }

    /** Turn the vendor lamp/fan back on through the same framework call PhoneWindowManager uses on key wake. */
    private fun lampPower(on: Boolean): Boolean {
        return try {
            val cls = Class.forName("android.os.PrjScreen")
            val m = cls.getMethod("set_led_power", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
            val ok = m.invoke(null, 3, if (on) 1 else 0) as? Boolean ?: false
            Log.i(TAG, "power: PrjScreen.set_led_power(3, ${if (on) 1 else 0}) → $ok")
            ok
        } catch (e: Throwable) {
            Log.w(TAG, "power: vendor lamp ${if (on) "on" else "off"} failed (${e.javaClass.simpleName}: ${e.message})")
            false
        }
    }

    private fun clearScreensaverFlag() {
        try {
            PROP_SET?.invoke(null, "persist.screensave.running", "0")
        } catch (e: Throwable) {
            Log.w(TAG, "power: could not clear screensave.running (${e.javaClass.simpleName})")
        }
    }

    @Synchronized
    private fun restoreTimeoutAndClear() {
        handler.removeCallbacks(watchdog)
        val st = readState()
        val saved = if (st.savedTimeout > SHUTOFF_TIMEOUT_MS) st.savedTimeout else DEFAULT_TIMEOUT_MS
        try {
            if (currentTimeout() == SHUTOFF_TIMEOUT_MS && saved > SHUTOFF_TIMEOUT_MS) {
                Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, saved)
            }
        } catch (e: Exception) {
            Log.w(TAG, "power: could not restore screen timeout (${e.message})")
        }
        if (st.standby) {
            writeState(st.copy(standby = false, confirmed = false, standbyAt = 0L))
            onStandbyChanged?.invoke()
        }
    }

    fun stateJson(): String {
        val standby = isStandby()
        val awake = isInteractive() && !standby
        val write = canWrite()
        return JSONObject()
            .put("state", if (awake) "awake" else "asleep")
            .put("awake", awake)
            .put("canShutOff", write)
            .put("canWake", true)
            .put("method", "standby")
            .put("canWrite", write)
            .put("writeRequestable", writeRequestable())
            .toString()
    }

    private fun result(ok: Boolean, extra: JSONObject.() -> Unit = {}): String =
        JSONObject().put("ok", ok).apply(extra).put("state", JSONObject(stateJson())).toString()

    /** Standby by shortening the screen timeout so the platform enters Dreaming and the vendor hook turns the lamp off. */
    @Synchronized
    fun shutOffJson(): String {
        if (!canWrite()) {
            Log.w(TAG, "power: shut off refused (WRITE_SETTINGS not allowed)")
            return result(false) {
                put("reason", "no-write")
                put("error", "Power control isn't set up yet.")
            }
        }
        val st = readState()
        if (st.standby) return result(true) { put("already", true) }
        val current = currentTimeout()
        val saved = if (current > SHUTOFF_TIMEOUT_MS) current else st.savedTimeout
        writeState(PowerState(true, false, SystemClock.elapsedRealtime(), saved))
        return try {
            Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, SHUTOFF_TIMEOUT_MS)
            startWatchdog()
            onStandbyChanged?.invoke()
            Log.i(TAG, "power: shut off requested (standby via ${SHUTOFF_TIMEOUT_MS}ms screen timeout)")
            result(true)
        } catch (e: Exception) {
            restoreTimeoutAndClear()
            Log.w(TAG, "power: shut off failed (${e.javaClass.simpleName}: ${e.message})")
            result(false) {
                put("reason", "failed")
                put("error", "The projector didn't go to standby.")
            }
        }
    }

    /** Restore the timeout (which wakes a vendor Dreaming nap) and bring HY300 OS back with WakeActivity. */
    fun wakeJson(): String {
        val sleeping = isStandby() || !isInteractive()
        if (!sleeping && LauncherPresence.isForeground(context)) return result(true) { put("alreadyAwake", true) }
        Log.i(TAG, "power: wake requested (standby=${isStandby()}, interactive=${isInteractive()})")
        restoreTimeoutAndClear()
        lampPower(true)
        clearScreensaverFlag()
        return try {
            context.startActivity(
                Intent(context, WakeActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            )
            result(true)
        } catch (e: Exception) {
            Log.w(TAG, "power: wake failed (${e.javaClass.simpleName}: ${e.message})")
            result(false) {
                put("reason", "failed")
                put("error", "The projector didn't wake.")
            }
        }
    }

    /** Open Android's Modify system settings screen for HY300 OS when WRITE_SETTINGS was not provisioned. */
    fun requestWriteJson(): String {
        if (canWrite()) return result(true) { put("allowed", true) }
        if (!writeRequestable()) {
            Log.w(TAG, "power: no Modify system settings screen on this firmware")
            return result(false) {
                put("reason", "no-prompt")
                put("error", "This projector doesn't show the system-settings permission screen. Run the installer's provisioning script instead.")
            }
        }
        return try {
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            result(true)
        } catch (e: Exception) {
            Log.w(TAG, "power: settings screen failed (${e.javaClass.simpleName}: ${e.message})")
            result(false) {
                put("reason", "failed")
                put("error", "Couldn't open the settings screen.")
            }
        }
    }

    /** Arm the watchdog if standby is active (or a reboot happened while flagged). Idempotent. */
    fun start() {
        val st = readState()
        if (st.standby) {
            if (st.standbyAt > 0 && SystemClock.elapsedRealtime() < st.standbyAt) {
                // Rebooted while in standby: do not let the short timeout stick after boot.
                restoreTimeoutAndClear()
            } else {
                startWatchdog()
            }
        }
        val emit = onEvent ?: return
        if (!registered.compareAndSet(false, true)) return
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                val on = i.action == Intent.ACTION_SCREEN_ON
                Log.i(TAG, "power: screen ${if (on) "on" else "off"}")
                emit("power-state", JSONObject(stateJson()))
            }
        }
        screenReceiver = receiver
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        try {
            if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            else context.registerReceiver(receiver, filter)
        } catch (e: Exception) {
            Log.w(TAG, "power: screen receiver failed (${e.message})")
            registered.set(false)
            screenReceiver = null
        }
    }

    fun release() {
        handler.removeCallbacks(watchdog)
        val receiver = screenReceiver ?: return
        screenReceiver = null
        registered.set(false)
        runCatching { context.unregisterReceiver(receiver) }
    }

    companion object {
        private const val TAG = MainActivity.TAG
        private const val PREFS = "power"
        private const val KEY_STANDBY = "standby"
        private const val KEY_CONFIRMED = "confirmed"
        private const val KEY_STANDBY_AT = "standby_at"
        private const val KEY_SAVED_TIMEOUT = "saved_timeout"
        private const val SHUTOFF_TIMEOUT_MS = 500
        private const val DEFAULT_TIMEOUT_MS = 1200000
        private const val WATCH_MS = 150L
        // PowerManagerService clamps SCREEN_OFF_TIMEOUT to config_minimumScreenOffTimeout (10 s on this firmware),
        // so the nap starts up to ~10 s after the 500 ms setting write. Give it 15 s before aborting.
        private const val DREAM_GRACE_MS = 15000L
        private val PROP_GET: Method? = try {
            Class.forName("android.os.SystemProperties").getMethod("get", String::class.java, String::class.java)
        } catch (_: Throwable) {
            null
        }
        private val PROP_SET: Method? = try {
            Class.forName("android.os.SystemProperties").getMethod("set", String::class.java, String::class.java)
        } catch (_: Throwable) {
            null
        }
    }
}
