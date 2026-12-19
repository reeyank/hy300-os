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
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import org.json.JSONObject
import java.lang.reflect.Method
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Bridge v6: projector power controls.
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
 */
class PowerBridge(private val activity: MainActivity) {
    private val pm: PowerManager? get() = activity.getSystemService(PowerManager::class.java)
    private val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val handler = Handler(Looper.getMainLooper())
    private val registered = AtomicBoolean(false)
    private var screenReceiver: BroadcastReceiver? = null
    @Volatile
    private var propUsable = PROP_GET != null
    private val watchdog = object : Runnable {
        override fun run() {
            if (!isStandby()) return
            val elapsed = SystemClock.elapsedRealtime() - prefs.getLong(KEY_STANDBY_AT, 0L)
            val dreaming = screensaverRunning()
            if (dreaming) {
                if (!prefs.getBoolean(KEY_CONFIRMED, false)) {
                    prefs.edit().putBoolean(KEY_CONFIRMED, true).apply()
                    Log.i(TAG, "power: standby active (Dreaming, lamp off)")
                }
            } else if (prefs.getBoolean(KEY_CONFIRMED, false) || elapsed > DREAM_GRACE_MS) {
                Log.i(TAG, "power: standby ended (confirmed=${prefs.getBoolean(KEY_CONFIRMED, false)}, elapsed=${elapsed}ms)")
                restoreTimeoutAndClear()
                activity.emit("power-state", JSONObject(stateJson()))
                return
            }
            if (isStandby()) handler.postDelayed(this, WATCH_MS)
        }
    }

    private fun isInteractive(): Boolean = try {
        pm?.isInteractive ?: true
    } catch (_: Exception) {
        true
    }

    private fun isStandby(): Boolean = prefs.getBoolean(KEY_STANDBY, false)

    private fun canWrite(): Boolean = try {
        Settings.System.canWrite(activity)
    } catch (_: Exception) {
        false
    }

    private fun writeRequestable(): Boolean = try {
        Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:${activity.packageName}")).resolveActivity(activity.packageManager) != null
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
        Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, DEFAULT_TIMEOUT_MS)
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

    private fun restoreTimeoutAndClear() {
        handler.removeCallbacks(watchdog)
        val saved = prefs.getInt(KEY_SAVED_TIMEOUT, DEFAULT_TIMEOUT_MS)
        try {
            if (currentTimeout() == SHUTOFF_TIMEOUT_MS && saved > SHUTOFF_TIMEOUT_MS) {
                Settings.System.putInt(activity.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, saved)
            }
        } catch (e: Exception) {
            Log.w(TAG, "power: could not restore screen timeout (${e.message})")
        }
        prefs.edit().putBoolean(KEY_STANDBY, false).putBoolean(KEY_CONFIRMED, false).putLong(KEY_STANDBY_AT, 0L).apply()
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
    fun shutOffJson(): String {
        if (!canWrite()) {
            Log.w(TAG, "power: shut off refused (WRITE_SETTINGS not allowed)")
            return result(false) {
                put("reason", "no-write")
                put("error", "Power control isn't set up yet.")
            }
        }
        if (isStandby()) return result(true) { put("already", true) }
        val current = currentTimeout()
        if (current > SHUTOFF_TIMEOUT_MS) prefs.edit().putInt(KEY_SAVED_TIMEOUT, current).apply()
        prefs.edit()
            .putBoolean(KEY_STANDBY, true)
            .putBoolean(KEY_CONFIRMED, false)
            .putLong(KEY_STANDBY_AT, SystemClock.elapsedRealtime())
            .apply()
        return try {
            Settings.System.putInt(activity.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, SHUTOFF_TIMEOUT_MS)
            startWatchdog()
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
        if (!sleeping && activity.isForeground()) return result(true) { put("alreadyAwake", true) }
        Log.i(TAG, "power: wake requested (standby=${isStandby()}, interactive=${isInteractive()})")
        restoreTimeoutAndClear()
        lampPower(true)
        clearScreensaverFlag()
        return try {
            activity.runOnUiThread {
                try {
                    activity.startActivity(
                        Intent(activity, WakeActivity::class.java)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                    )
                } catch (e: Exception) {
                    Log.w(TAG, "power: wake failed (${e.javaClass.simpleName}: ${e.message})")
                }
            }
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
            activity.runOnUiThread {
                try {
                    activity.startActivity(
                        Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:${activity.packageName}")),
                    )
                } catch (e: Exception) {
                    Log.w(TAG, "power: settings screen failed (${e.javaClass.simpleName}: ${e.message})")
                }
            }
            result(true)
        } catch (e: Exception) {
            Log.w(TAG, "power: settings screen failed (${e.javaClass.simpleName}: ${e.message})")
            result(false) {
                put("reason", "failed")
                put("error", "Couldn't open the settings screen.")
            }
        }
    }

    fun start() {
        val elapsed = SystemClock.elapsedRealtime()
        val standbyAt = prefs.getLong(KEY_STANDBY_AT, 0L)
        if (isStandby()) {
            if (standbyAt > 0 && elapsed < standbyAt) {
                // Rebooted while in standby: do not let the short timeout stick after boot.
                restoreTimeoutAndClear()
            } else {
                startWatchdog()
            }
        }
        if (!registered.compareAndSet(false, true)) return
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                val on = i.action == Intent.ACTION_SCREEN_ON
                Log.i(TAG, "power: screen ${if (on) "on" else "off"}")
                activity.emit("power-state", JSONObject(stateJson()))
            }
        }
        screenReceiver = receiver
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        try {
            if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            else activity.registerReceiver(receiver, filter)
        } catch (e: Exception) {
            Log.w(TAG, "power: screen receiver failed (${e.message})")
            registered.set(false)
        }
    }

    fun release() {
        handler.removeCallbacks(watchdog)
        val receiver = screenReceiver ?: return
        screenReceiver = null
        registered.set(false)
        runCatching { activity.unregisterReceiver(receiver) }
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
