package app.hy300.os

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log

/**
 * Always-on HY300 Remote server in its own lightweight :remote foreground process.
 *
 * The launcher WebView is heavy (Chromium renderer + process, ~140 MB on a 1 GB device); Android's low-memory killer
 * reclaims it while YouTube/Netflix is in front. Keeping the HTTP server, power controls and native command handling
 * here (foreground service, oom_adj ~200, no WebView) means the remote stays reachable and can bring HY300 OS back
 * even after the launcher process was killed. Commands that need the WebView are forwarded as an intent to
 * MainActivity and flushed when its JS reports ready.
 */
class RemoteService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var server: RemoteServer? = null
    private var host: AndroidRemoteHost? = null
    private var startAttempts = 0
    private var powerReceiver: BroadcastReceiver? = null
    private val power: PowerBridge by lazy { PowerBridge(this) }

    override fun onCreate() {
        super.onCreate()
        ensureForeground()
        RemoteTokens.ensure(this)
        startServer()
        power.start()
        registerPowerReceiver()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureForeground()
        RemoteTokens.ensure(this)
        startServer()
        power.start()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        server?.stop()
        server = null
        host = null
        power.release()
        powerReceiver?.let { runCatching { unregisterReceiver(it) } }
        powerReceiver = null
        super.onDestroy()
    }

    private fun ensureForeground() {
        try {
            val nm = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(CHANNEL_ID, "HY300 Remote", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Keeps HY300 Remote reachable while another app is open."
                setShowBadge(false)
                setSound(null, null)
                enableVibration(false)
                enableLights(false)
                lockscreenVisibility = Notification.VISIBILITY_SECRET
            }
            nm.createNotificationChannel(channel)
            val builder = Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_remote)
                .setContentTitle("HY300 Remote")
                .setContentText("Online on this projector")
                .setOngoing(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setVisibility(Notification.VISIBILITY_SECRET)
            if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
            val notification = builder.build()
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: foreground service start failed (${e.javaClass.simpleName}: ${e.message})")
        }
    }

    private fun startServer() {
        if (server?.isRunning == true) return
        try {
            val h = host ?: AndroidRemoteHost(applicationContext, power).also { host = it }
            val s = server ?: RemoteServer(h).also { server = it }
            if (s.start()) {
                startAttempts = 0
                Log.i(MainActivity.TAG, "remote: listening on 0.0.0.0:${s.boundPort}")
                val urls = s.urls()
                if (urls.isEmpty()) {
                    Log.i(MainActivity.TAG, "remote: no IPv4 address yet; open http://<projector-ip>:${s.boundPort}/?t=${h.token}")
                } else {
                    urls.forEach { Log.i(MainActivity.TAG, "remote: open $it") }
                }
            } else if (startAttempts < MAX_START_ATTEMPTS) {
                startAttempts++
                Log.w(MainActivity.TAG, "remote: server did not start; retrying ($startAttempts)")
                handler.postDelayed({ if (server?.isRunning != true) startServer() }, RETRY_MS)
            }
        } catch (e: Exception) {
            Log.e(MainActivity.TAG, "remote: server start failed (${e.javaClass.simpleName}: ${e.message})")
        }
    }

    private fun registerPowerReceiver() {
        if (powerReceiver != null) return
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                if (i.action == RemoteProtocol.ACTION_POWER_CHANGED) power.start()
            }
        }
        powerReceiver = receiver
        val filter = IntentFilter(RemoteProtocol.ACTION_POWER_CHANGED)
        try {
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            else registerReceiver(receiver, filter)
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "remote: power receiver failed (${e.message})")
            powerReceiver = null
        }
    }

    companion object {
        private const val CHANNEL_ID = "hy300_remote_service"
        private const val NOTIFICATION_ID = 8787
        private const val MAX_START_ATTEMPTS = 10
        private const val RETRY_MS = 1500L

        fun ensureRunning(context: Context) {
            val intent = Intent(context, RemoteService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
            } catch (e: Exception) {
                Log.w(MainActivity.TAG, "remote: could not start service (${e.javaClass.simpleName}: ${e.message})")
            }
        }

        fun notifyPowerChanged(context: Context) {
            try {
                context.sendBroadcast(Intent(RemoteProtocol.ACTION_POWER_CHANGED).setPackage(context.packageName))
            } catch (_: Exception) {
            }
        }

        fun isRunning(context: Context): Boolean {
            return try {
                val am = context.getSystemService(ActivityManager::class.java) ?: return false
                val name = context.packageName + ":remote"
                am.runningAppProcesses?.any { it.processName == name } == true
            } catch (_: Exception) {
                false
            }
        }
    }
}
