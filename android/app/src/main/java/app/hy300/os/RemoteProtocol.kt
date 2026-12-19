package app.hy300.os

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.Process
import android.util.Log
import java.io.File
import java.security.SecureRandom

/** Shared intent actions and cross-process state helpers for HY300 Remote (launcher process ↔ :remote service). */
object RemoteProtocol {
    const val ACTION_COMMAND = "app.hy300.os.action.REMOTE_COMMAND"
    const val EXTRA_COMMAND = "command"
    const val ACTION_BRIGHTNESS = "app.hy300.os.action.WINDOW_BRIGHTNESS"
    const val EXTRA_BRIGHTNESS = "brightness"
    const val ACTION_POWER_CHANGED = "app.hy300.os.action.POWER_CHANGED"
    const val REMOTE_DIR = "remote"
    const val LAUNCHER_STATE_FILE = "launcher-state.json"
    const val MAX_STATE_CHARS = 16_384
}

/** Per-install remote token, kept in the same SharedPreferences file as 0.6.0 so existing links keep working. */
object RemoteTokens {
    private const val PREFS = "hy300_remote"
    private const val KEY_TOKEN = "token"

    fun ensure(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getString(KEY_TOKEN, null)
        if (existing != null && existing.length >= 16) return existing
        val bytes = ByteArray(16)
        SecureRandom().nextBytes(bytes)
        val fresh = bytes.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
        prefs.edit().putString(KEY_TOKEN, fresh).commit()
        return fresh
    }
}

/** Last launcher state reported by the WebView, written by the launcher process and read by the remote process. */
object RemoteStateStore {
    private fun file(context: Context): File = File(File(context.filesDir, RemoteProtocol.REMOTE_DIR), RemoteProtocol.LAUNCHER_STATE_FILE)

    fun writeLauncherState(context: Context, json: String) {
        if (json.length > RemoteProtocol.MAX_STATE_CHARS || !json.startsWith("{")) return
        try {
            val dir = File(context.filesDir, RemoteProtocol.REMOTE_DIR)
            if (!dir.isDirectory && !dir.mkdirs()) return
            val target = file(context)
            val tmp = File(dir, "${RemoteProtocol.LAUNCHER_STATE_FILE}.tmp.${Process.myPid()}")
            tmp.writeText(json)
            if (!tmp.renameTo(target)) {
                target.writeText(json)
                tmp.delete()
            }
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: could not persist launcher state (${e.message})")
        }
    }

    fun readLauncherState(context: Context): String? {
        return try {
            val f = file(context)
            if (!f.isFile) return null
            val text = f.readText()
            if (text.length > RemoteProtocol.MAX_STATE_CHARS || !text.startsWith("{")) null else text
        } catch (_: Exception) {
            null
        }
    }
}

/** Whether the launcher UI process is on the wall, checked from any process of the app. */
object LauncherPresence {
    fun isForeground(context: Context): Boolean {
        return try {
            val am = context.getSystemService(ActivityManager::class.java) ?: return false
            val own = am.runningAppProcesses?.firstOrNull { it.processName == context.packageName } ?: return false
            own.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
        } catch (_: Exception) {
            false
        }
    }
}

/** Starts activities from the service or hands a command to the launcher activity. */
object RemoteIntents {
    fun start(context: Context, intent: Intent): Boolean {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(intent)
            true
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: activity start failed (${e.javaClass.simpleName}: ${e.message})")
            false
        }
    }

    fun forwardToLauncher(context: Context, commandJson: String): DispatchResult {
        val intent = Intent(context, MainActivity::class.java).apply {
            action = RemoteProtocol.ACTION_COMMAND
            putExtra(RemoteProtocol.EXTRA_COMMAND, commandJson)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return try {
            context.startActivity(intent)
            DispatchResult(true, queued = true, broughtToFront = true)
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: could not bring launcher to front (${e.javaClass.simpleName}: ${e.message})")
            DispatchResult(false, error = "launcher unavailable")
        }
    }
}
