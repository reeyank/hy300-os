package app.hy300.os

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

/**
 * OTA self-update (bridge v4).
 *
 * checkForUpdate() fetches latest.json over HTTPS from the release host, compares its versionCode with the
 * installed package, and returns a JSON result to JS.
 *
 * installUpdate(url, sha256) downloads the signed APK on a background thread, verifies its SHA-256 against the
 * manifest, then hands it to PackageInstaller as an in-place update of app.hy300.os. Progress and results are
 * pushed to JS as native events: window.__hy300NativeEvent('update', {stage, pct?, error?, versionName?}).
 * The APK is signed with the same release key as the installed build, so Android accepts it as an update with no
 * new permissions (Android shows its own one-tap confirm dialog, which we open from STATUS_PENDING_USER_ACTION).
 */
class UpdateManager(private val activity: MainActivity) {
    private val pool = Executors.newCachedThreadPool { r -> Thread(r, "hy300-update").apply { isDaemon = true } }

    /** Blocking manifest check. Called from the WebView JavaBridge thread; network runs on a worker thread. */
    fun checkForUpdate(): String {
        val (code, name) = readVersion(activity.applicationContext)
        var task: java.util.concurrent.Future<String>? = null
        return try {
            task = pool.submit<String> { fetchManifest() }
            val body = task.get(TIMEOUT_MS + 3_000L, TimeUnit.MILLISECONDS)
            UpdateCore.parseManifest(body, code, name).toString()
        } catch (e: Exception) {
            val cause = unwrap(e)
            Log.w(MainActivity.TAG, "update: check failed (${cause.javaClass.simpleName}: ${cause.message})")
            JSONObject()
                .put("status", "error")
                .put("current", JSONObject().put("versionCode", code).put("versionName", name))
                .put("error", checkErrorMessage(cause))
                .toString()
        }
    }

    /**
     * Starts download + verify + install on a background thread. Returns {"started":true} or
     * {"started":false,"error":"..."} immediately; progress and the final outcome arrive as 'update' events.
     */
    fun installUpdate(url: String, sha256: String): String {
        val cleanUrl = url.trim()
        val cleanSha = sha256.trim().lowercase()
        if (!UpdateCore.isValidUpdateUrl(cleanUrl)) {
            return JSONObject().put("started", false).put("error", "That update link isn't valid.").toString()
        }
        if (!UpdateCore.isSha256Hex(cleanSha)) {
            return JSONObject().put("started", false).put("error", "That update is missing its fingerprint. Nothing was installed.").toString()
        }
        if (!installing.compareAndSet(false, true)) {
            return JSONObject().put("started", false).put("error", "An update is already installing.").toString()
        }
        pool.execute {
            try {
                downloadAndCommit(cleanUrl, cleanSha)
            } catch (e: Exception) {
                Log.w(MainActivity.TAG, "update: install failed (${e.javaClass.simpleName}: ${e.message})")
                fail("The update couldn't be installed. Nothing was changed.")
            }
        }
        return JSONObject().put("started", true).toString()
    }

    private fun fetchManifest(): String {
        val conn = (URL(MANIFEST_URL).openConnection() as HttpsURLConnection).apply {
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            instanceFollowRedirects = true
            useCaches = false
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cache-Control", "no-cache")
            setRequestProperty("User-Agent", "Hy300OS/" + BuildConfig.VERSION_NAME)
        }
        try {
            val status = conn.responseCode
            if (status != HttpURLConnection.HTTP_OK) throw HttpStatusException(status)
            val bytes = conn.inputStream.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(4096)
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    if (out.size() > UpdateCore.MAX_MANIFEST_BYTES) throw IllegalStateException("manifest too large")
                }
                out.toByteArray()
            }
            return String(bytes, Charsets.UTF_8)
        } finally {
            conn.disconnect()
        }
    }

    private fun downloadAndCommit(url: String, expectedSha: String) {
        val ctx = activity.applicationContext
        val dir = File(ctx.filesDir, "updates").apply { mkdirs() }
        val tmp = File(dir, "update.apk.part")
        val apk = File(dir, "update.apk")
        tmp.delete()
        apk.delete()
        emitPct(0)

        val conn = (URL(url).openConnection() as HttpsURLConnection).apply {
            connectTimeout = TIMEOUT_MS
            readTimeout = DOWNLOAD_READ_TIMEOUT_MS
            instanceFollowRedirects = true
            useCaches = false
            setRequestProperty("Cache-Control", "no-cache")
            setRequestProperty("User-Agent", "Hy300OS/" + BuildConfig.VERSION_NAME)
        }
        var done = 0L
        var total = -1L
        var lastEmitted = 0
        try {
            val status = conn.responseCode
            if (status != HttpURLConnection.HTTP_OK) {
                fail("The update couldn't be downloaded (server said $status). Try again.")
                return
            }
            total = conn.contentLengthLong
            if (total > MAX_APK_BYTES) {
                fail("That update is larger than HY300 OS expects. Nothing was installed.")
                return
            }
            var lastAt = SystemClock.elapsedRealtime()
            conn.inputStream.use { input ->
                FileOutputStream(tmp).use { out ->
                    val buf = ByteArray(32 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        if (done > MAX_APK_BYTES) {
                            fail("That update is larger than HY300 OS expects. Nothing was installed.")
                            tmp.delete()
                            return
                        }
                        if (total > 0) {
                            val pct = ((done * 100) / total).toInt().coerceIn(0, 100)
                            val now = SystemClock.elapsedRealtime()
                            if (pct != lastEmitted && (pct >= 100 || now - lastAt >= PROGRESS_INTERVAL_MS)) {
                                lastEmitted = pct
                                lastAt = now
                                emitPct(pct)
                            }
                        }
                    }
                    out.flush()
                    try {
                        out.fd.sync()
                    } catch (_: Exception) {
                    }
                }
            }
            if (total > 0 && done != total) {
                tmp.delete()
                fail("The update download was cut off. Try again.")
                return
            }
        } catch (e: Exception) {
            tmp.delete()
            Log.w(MainActivity.TAG, "update: download failed (${e.javaClass.simpleName}: ${e.message})")
            fail("The update couldn't be downloaded. Check the projector's Wi-Fi and try again.")
            return
        } finally {
            conn.disconnect()
        }
        if (lastEmitted < 100) emitPct(100)
        if (done == 0L || !tmp.isFile) {
            tmp.delete()
            fail("The update download was empty. Try again.")
            return
        }

        val actual = try {
            UpdateCore.sha256File(tmp)
        } catch (e: Exception) {
            tmp.delete()
            Log.w(MainActivity.TAG, "update: hash failed (${e.message})")
            fail("The update couldn't be checked. Nothing was installed.")
            return
        }
        if (!actual.equals(expectedSha, ignoreCase = true)) {
            tmp.delete()
            Log.w(MainActivity.TAG, "update: sha256 mismatch (expected $expectedSha, got $actual)")
            fail("The update file didn't match its fingerprint. Nothing was installed. Try again.")
            return
        }
        apk.delete()
        if (!tmp.renameTo(apk)) {
            if (apk.exists()) apk.delete()
            if (!tmp.renameTo(apk)) {
                tmp.delete()
                fail("The update couldn't be saved. Check the projector's free space.")
                return
            }
        }
        emit(JSONObject().put("stage", "installing"))
        commitApk(apk)
    }

    private fun commitApk(apk: File) {
        val ctx = activity.applicationContext
        try {
            val installer = ctx.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setSize(apk.length())
            }
            val sessionId = installer.createSession(params)
            installer.openSession(sessionId).use { session ->
                apk.inputStream().use { input ->
                    session.openWrite("base.apk", 0, apk.length()).use { out ->
                        input.copyTo(out, 32 * 1024)
                        out.flush()
                        session.fsync(out)
                    }
                }
                val resultIntent = Intent(ctx, UpdateResultReceiver::class.java).setAction(ACTION_INSTALL_RESULT)
                val flags = pendingIntentFlags()
                val pending = android.app.PendingIntent.getBroadcast(ctx, REQUEST_CODE, resultIntent, flags)
                session.commit(pending.intentSender)
            }
            Log.i(MainActivity.TAG, "update: committed session $sessionId (${apk.length()} bytes) to PackageInstaller")
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "update: commit failed (${e.javaClass.simpleName}: ${e.message})")
            fail("The update couldn't be installed. Nothing was changed.")
        }
    }

    private fun pendingIntentFlags(): Int {
        var flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags = flags or android.app.PendingIntent.FLAG_MUTABLE
        return flags
    }

    private fun emitPct(pct: Int) {
        emit(JSONObject().put("stage", "downloading").put("pct", pct.coerceIn(0, 100)))
    }

    private fun emit(payload: JSONObject) {
        activity.emit("update", payload)
    }

    private fun fail(message: String, code: Int? = null) {
        installing.set(false)
        val payload = JSONObject().put("stage", "error").put("error", message)
        if (code != null) payload.put("code", code)
        emit(payload)
    }

    private class HttpStatusException(val status: Int) : Exception("HTTP $status")

    companion object {
        const val MANIFEST_URL = "https://hy300-os-releases.exe.xyz/latest.json"
        const val ACTION_INSTALL_RESULT = "app.hy300.os.action.UPDATE_INSTALL_RESULT"
        private const val TIMEOUT_MS = 10_000
        private const val DOWNLOAD_READ_TIMEOUT_MS = 30_000
        private const val PROGRESS_INTERVAL_MS = 120L
        private const val MAX_APK_BYTES = 120L * 1024 * 1024
        private const val REQUEST_CODE = 4401
        private const val RELAUNCH_DELAY_MS = 2400L
        private val installing = AtomicBoolean(false)
        private val mainHandler = Handler(Looper.getMainLooper())

        fun readVersion(context: Context): Pair<Int, String> {
            return try {
                val info = context.packageManager.getPackageInfo(context.packageName, 0)
                @Suppress("DEPRECATION")
                val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toInt() else info.versionCode
                code to (info.versionName ?: BuildConfig.VERSION_NAME)
            } catch (e: Exception) {
                Log.w(MainActivity.TAG, "update: readVersion fell back to BuildConfig (${e.message})")
                BuildConfig.VERSION_CODE to BuildConfig.VERSION_NAME
            }
        }

        private fun unwrap(e: Throwable): Throwable {
            var t = e
            while ((t is ExecutionException || t is java.lang.reflect.UndeclaredThrowableException) && t.cause != null) {
                t = t.cause!!
            }
            return t
        }

        private fun checkErrorMessage(cause: Throwable): String = when {
            cause is TimeoutException -> "The update server took too long to answer. Try again."
            cause is HttpStatusException && cause.status == 404 -> "No update has been published yet."
            cause is HttpStatusException -> "The update server isn't responding right now. Try again in a bit."
            else -> "Couldn't reach the update server. Check the projector's Wi-Fi and try again."
        }

        private fun failureMessage(status: Int): String = when (status) {
            PackageInstaller.STATUS_FAILURE_ABORTED -> "Update cancelled. Nothing was changed."
            PackageInstaller.STATUS_FAILURE_STORAGE -> "Not enough free space to install the update."
            PackageInstaller.STATUS_FAILURE_CONFLICT -> "The update couldn't replace the installed HY300 OS. Try again."
            PackageInstaller.STATUS_FAILURE_INVALID -> "The update file isn't a valid HY300 OS build. Nothing was changed."
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "This update isn't compatible with this projector."
            PackageInstaller.STATUS_FAILURE_TIMEOUT -> "The install timed out. Try again."
            PackageInstaller.STATUS_FAILURE_BLOCKED -> "Android blocked the install. Try again from HY300 OS."
            else -> "The update didn't install (code $status). Try again."
        }

        /**
         * Handles the PackageInstaller commit broadcast. Runs even when the update killed the old process, in
         * which case the receiver starts the updated launcher instead of pushing an event into a dead WebView.
         */
        fun onInstallResult(context: Context, intent: Intent) {
            val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
            val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
            val app = context.applicationContext
            val activity = MainActivity.current
            when (status) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    if (confirm == null) {
                        installing.set(false)
                        activity?.emit("update", JSONObject().put("stage", "error").put("error", "Android couldn't show the install prompt. Try again."))
                        return
                    }
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    try {
                        app.startActivity(confirm)
                        Log.i(MainActivity.TAG, "update: system install prompt opened")
                    } catch (e: Exception) {
                        installing.set(false)
                        Log.w(MainActivity.TAG, "update: could not open install prompt (${e.message})")
                        activity?.emit("update", JSONObject().put("stage", "error").put("error", "Android couldn't show the install prompt. Try again."))
                    }
                }
                PackageInstaller.STATUS_SUCCESS -> {
                    installing.set(false)
                    val (code, name) = readVersion(app)
                    Log.i(MainActivity.TAG, "update: installed $name ($code)")
                    if (activity != null) {
                        activity.emit("update", JSONObject().put("stage", "success").put("versionName", name).put("versionCode", code))
                        mainHandler.postDelayed({
                            val live = MainActivity.current
                            if (live != null && !live.isFinishing && !live.isDestroyed) {
                                try {
                                    live.startActivity(
                                        Intent(live, MainActivity::class.java).addFlags(
                                            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP,
                                        ),
                                    )
                                } catch (e: Exception) {
                                    Log.w(MainActivity.TAG, "update: relaunch failed (${e.message})")
                                }
                            }
                        }, RELAUNCH_DELAY_MS)
                    } else {
                        try {
                            app.startActivity(
                                Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT),
                            )
                        } catch (e: Exception) {
                            Log.w(MainActivity.TAG, "update: could not start updated launcher (${e.message})")
                        }
                    }
                }
                else -> {
                    installing.set(false)
                    val plain = failureMessage(status)
                    Log.w(MainActivity.TAG, "update: PackageInstaller failed status=$status (${message ?: ""})")
                    activity?.emit(
                        "update",
                        JSONObject().put("stage", "error").put("error", plain).put("code", status),
                    )
                }
            }
        }
    }
}

/** Manifest-declared receiver for the PackageInstaller commit PendingIntent (kept when R8 shrinks). */
class UpdateResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        UpdateManager.onInstallResult(context, intent)
    }
}