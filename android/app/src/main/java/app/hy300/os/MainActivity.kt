package app.hy300.os

import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.os.UserManager
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONObject

/**
 * HY300 OS shell: one full-screen WebView serving the bundled web app from assets via a virtual https origin
 * (no file:// so ES modules + localStorage work). Never finishes itself: it is a HOME activity.
 *
 * Boot: black window + black container, the WebView stays INVISIBLE until its first frame commits (no white flash).
 * Memory (1 GB device): the renderer may be killed while another app is in front; we rebuild it on the next resume
 * instead of crashing. If WebView itself is unusable we show a native fallback that can still reach the stock home.
 */
class MainActivity : Activity() {
    private lateinit var root: FrameLayout
    private var webView: WebView? = null
    private var client: AssetWebViewClient? = null
    private var packageReceiver: BroadcastReceiver? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var unlockReceiver: BroadcastReceiver? = null
    private var unlockTicker: Runnable? = null
    private var uiStarted = false
    @Volatile
    private var resumed = false
    private var needsRebuild = false
    private var firstPaintLogged = false

    /** OTA self-update: manifest check + in-place APK install via PackageInstaller (bridge v4). */
    val updates: UpdateManager by lazy { UpdateManager(this) }

    /** Bridge v5: Wi-Fi/Bluetooth/audio/storage/system/permissions state and broadcast receivers. */
    val v5: V5Bridge by lazy { V5Bridge(this) }

    /** Bridge v6: standby (short screen timeout → Dreaming → vendor lamp off) and wake (timeout restore + WakeActivity). */
    val power: PowerBridge by lazy {
        PowerBridge(
            this,
            onEvent = { type, payload -> emit(type, payload) },
            onStandbyChanged = { RemoteService.notifyPowerChanged(this) },
        )
    }

    // HY300 Remote: the HTTP server lives in RemoteService (:remote foreground process). The launcher WebView
    // receives forwarded commands as intents and publishes its state to a file the service reads.
    @Volatile
    private var remoteStateJson: String? = null
    private var brightnessReceiver: BroadcastReceiver? = null
    @Volatile
    private var remoteHandlerReady = false
    private val remoteLock = Any()
    private val pendingRemote = ArrayDeque<PendingRemote>()
    private val mainHandler = Handler(Looper.getMainLooper())

    private class PendingRemote(val json: String, val at: Long)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = this
        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        setContentView(root)
        enterImmersive()
        acceptRemoteIntent(intent)
        if (isUserUnlocked()) startUi() else waitForUserUnlock()
    }

    private fun isUserUnlocked(): Boolean =
        getSystemService(UserManager::class.java)?.isUserUnlocked ?: true

    /**
     * The system resolves and starts the default HOME activity during Direct Boot, before user 0 is unlocked.
     * While locked, only the black window is shown: WebView, SharedPreferences (remote token) and the remote
     * server all need credential-encrypted storage, so initialize them as soon as USER_UNLOCKED arrives.
     */
    private fun waitForUserUnlock() {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                if (isUserUnlocked()) {
                    clearUnlockReceiver()
                    startUi()
                }
            }
        }
        unlockReceiver = receiver
        val filter = IntentFilter(Intent.ACTION_USER_UNLOCKED)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(receiver, filter)
        val waitStart = SystemClock.elapsedRealtime()
        val ticker = object : Runnable {
            override fun run() {
                if (uiStarted || isDestroyed) return
                if (isUserUnlocked()) {
                    clearUnlockReceiver()
                    startUi()
                } else if (SystemClock.elapsedRealtime() - waitStart < UNLOCK_WAIT_MS) {
                    mainHandler.postDelayed(this, 250)
                }
            }
        }
        unlockTicker = ticker
        mainHandler.postDelayed(ticker, 250)
        if (isUserUnlocked()) {
            clearUnlockReceiver()
            startUi()
        }
    }

    private fun clearUnlockReceiver() {
        unlockReceiver?.let { runCatching { unregisterReceiver(it) } }
        unlockReceiver = null
        unlockTicker?.let { mainHandler.removeCallbacks(it) }
        unlockTicker = null
    }

    private fun startUi() {
        if (uiStarted || isFinishing || isDestroyed) return
        uiStarted = true
        clearUnlockReceiver()
        power.start()
        RemoteTokens.ensure(this)
        RemoteService.ensureRunning(this)
        createWebView()
        registerSystemListeners()
        if (resumed) resumeUi()
    }

    private fun resumeUi() {
        if (needsRebuild) {
            needsRebuild = false
            createWebView()
        }
        webView?.let {
            it.onResume()
            it.resumeTimers()
        }
        v5.onResume()
        emit("resume")
    }

    /** Remote info for the in-OS QR/connect sheet; the server itself runs in the :remote process. */
    fun remoteInfoJson(): String = RemoteInfo.json(this)

    /** True while the launcher activity is resumed (visible and not finishing). */
    fun isForeground(): Boolean = resumed && !isFinishing

    /** Last state the launcher WebView reported (theme, route, favorites, ...). */
    fun remoteLauncherState(): String? = remoteStateJson

    fun publishRemoteState(json: String): Boolean {
        if (json.length > MAX_REMOTE_STATE_CHARS || !json.startsWith("{")) return false
        remoteStateJson = json
        RemoteStateStore.writeLauncherState(this, json)
        return true
    }

    /** Called by JS once window.__hy300Remote is installed (and again on every resume). */
    fun markRemoteReady() {
        mainHandler.post {
            remoteHandlerReady = true
            flushPendingRemote()
        }
    }

    /** Queue a command forwarded by RemoteService until the WebView is ready (also covers a cold start). */
    private fun acceptRemoteIntent(intent: Intent?) {
        if (intent?.action != RemoteProtocol.ACTION_COMMAND) return
        val json = intent.getStringExtra(RemoteProtocol.EXTRA_COMMAND) ?: return
        enqueueRemote(json)
    }

    /** Deliver a command now when the launcher is on the wall, otherwise keep it for the next remoteReady(). */
    private fun routeRemoteCommand(json: String) {
        if (resumed && webView != null && remoteHandlerReady) mainHandler.post { deliverRemoteCommand(json) }
        else enqueueRemote(json)
    }

    private fun enqueueRemote(json: String) {
        synchronized(remoteLock) {
            pendingRemote.addLast(PendingRemote(json, System.currentTimeMillis()))
            while (pendingRemote.size > MAX_PENDING_REMOTE) pendingRemote.removeFirst()
        }
    }

    private fun flushPendingRemote() {
        if (!resumed || webView == null || !remoteHandlerReady) return
        val now = System.currentTimeMillis()
        val batch = ArrayList<String>()
        synchronized(remoteLock) {
            while (pendingRemote.isNotEmpty()) {
                val p = pendingRemote.removeFirst()
                if (now - p.at <= REMOTE_TTL_MS) batch.add(p.json)
            }
        }
        for (json in batch) deliverRemoteCommand(json)
    }

    private fun deliverRemoteCommand(json: String) {
        val wv = webView ?: return
        // window.__hy300Remote(c) is the primary path; the CustomEvent is the fallback if the handler is not up yet.
        val js = "(function(c){try{if(typeof window.__hy300Remote==='function'){window.__hy300Remote(c);return;}" +
            "window.dispatchEvent(new CustomEvent('hy300:remote-command',{detail:c}));}catch(e){}})($json)"
        wv.evaluateJavascript(js, null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        val wv = try {
            WebView(this)
        } catch (e: Exception) {
            Log.e(TAG, "WebView unavailable", e)
            showFallback()
            return
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val c = AssetWebViewClient(this)
        wv.apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.INVISIBLE
            isFocusable = true
            isFocusableInTouchMode = true
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setGeolocationEnabled(false)
            settings.setSupportZoom(false)
            settings.builtInZoomControls = false
            settings.displayZoomControls = false
            settings.textZoom = 100
            settings.offscreenPreRaster = false
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            settings.safeBrowsingEnabled = false
            // The photo wall loads from the projector's own loopback server (http://127.0.0.1:8787).
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            // Bound to the launcher process importance even while the WebView is still invisible before its first
            // frame: LMK must not kill a renderer mid-rebuild while HY300 OS is on the wall (1 GB device), yet the
            // renderer stays reclaimable as soon as the launcher is backgrounded behind YouTube/Netflix.
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_BOUND, false)
            webViewClient = c
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                    Log.d(TAG, "js: ${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                    return true
                }
            }
            addJavascriptInterface(NativeBridge(this@MainActivity), "Hy300Native")
        }
        root.removeAllViews()
        root.addView(wv, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        webView = wv
        client = c
        remoteHandlerReady = false
        // Safety net: reveal even if the commit callback never arrives.
        wv.postDelayed({ revealWebView("timeout") }, REVEAL_TIMEOUT_MS)
        wv.loadUrl(AssetWebViewClient.START_URL)
        wv.requestFocus()
    }

    /** Called by AssetWebViewClient once the first frame of the page is ready to draw. */
    fun revealWebView(reason: String) {
        val wv = webView ?: return
        if (wv.visibility == View.VISIBLE) return
        wv.visibility = View.VISIBLE
        if (!firstPaintLogged) {
            firstPaintLogged = true
            val ms = SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()
            Log.i(TAG, "first-paint ${ms}ms ($reason)")
        }
    }

    /** The renderer died (OOM kill while backgrounded, or a crash). Drop the dead WebView and rebuild. */
    fun onRendererGone(crashed: Boolean) {
        Log.w(TAG, "renderer gone (crashed=$crashed), rebuilding ${if (resumed) "now" else "on resume"}")
        val dead = webView
        webView = null
        client = null
        remoteHandlerReady = false
        root.removeAllViews()
        dead?.destroy()
        if (resumed) createWebView() else needsRebuild = true
    }

    private fun showFallback() {
        webView = null
        root.removeAllViews()
        val tv = TextView(this).apply {
            text = "HY300 OS needs Android System WebView.\n\nPress OK to open the projector's original home."
            setTextColor(Color.rgb(0xF6, 0xF4, 0xF1))
            textSize = 22f
            gravity = Gravity.CENTER
            isFocusable = true
            setOnClickListener { openStockHome() }
        }
        root.addView(tv, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        tv.requestFocus()
    }

    /** Launch the first HOME activity that is not ours (the stock launcher), else Android settings. */
    fun openStockHome(): Boolean {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val other = packageManager.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY)
            .map { it.activityInfo }
            .firstOrNull { it.packageName != packageName && !it.name.endsWith("FallbackHome") }
        val intent = if (other != null) Intent(home).setClassName(other.packageName, other.name)
        else Intent(android.provider.Settings.ACTION_SETTINGS)
        return try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (e: Exception) {
            Log.w(TAG, "no stock home", e)
            false
        }
    }

    /** Push an event into JS: window.__hy300NativeEvent(type, json). Safe from any thread. */
    fun emit(type: String, payload: JSONObject? = null) {
        val arg = payload?.let { JSONObject.quote(it.toString()) } ?: "undefined"
        runOnUiThread {
            webView?.evaluateJavascript("window.__hy300NativeEvent&&window.__hy300NativeEvent('$type',$arg)", null)
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (webView == null) return super.dispatchKeyEvent(event)
        val code = event.keyCode
        if (code == KeyEvent.KEYCODE_BACK || code == KeyEvent.KEYCODE_ESCAPE) {
            if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) emit("back")
            return true
        }
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0 && code !in PASSTHROUGH_KEYS) {
            val name = KeyEvent.keyCodeToString(code)
            Log.i(TAG, "key $code $name scan=${event.scanCode}")
            emit("key", JSONObject().put("keyCode", code).put("name", name).put("scanCode", event.scanCode))
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.action == RemoteProtocol.ACTION_COMMAND) {
            intent.getStringExtra(RemoteProtocol.EXTRA_COMMAND)?.let { routeRemoteCommand(it) }
            return
        }
        if (intent.hasCategory(Intent.CATEGORY_HOME) || intent.action == Intent.ACTION_MAIN) emit("home")
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        enterImmersive()
        if (!RemoteService.isRunning(this)) RemoteService.ensureRunning(this)
        syncWindowBrightness()
        if (!uiStarted) {
            if (isUserUnlocked()) {
                clearUnlockReceiver()
                startUi()
            }
            return
        }
        resumeUi()
    }

    override fun onPause() {
        resumed = false
        if (uiStarted) v5.onPause()
        // Deliver 'pause' before timers stop so JS can stop its loops; then the launcher idles at ~0 CPU.
        webView?.let { wv ->
            wv.evaluateJavascript("window.__hy300NativeEvent&&window.__hy300NativeEvent('pause')", null)
            wv.onPause()
            wv.pauseTimers()
        }
        super.onPause()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        client?.trimArt(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) webView?.clearCache(false)
        emit("trim-memory", JSONObject().put("level", level))
    }

    @Deprecated("Deprecated in Java")
    override fun onLowMemory() {
        super.onLowMemory()
        onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            enterImmersive()
            if (!uiStarted && isUserUnlocked()) {
                clearUnlockReceiver()
                startUi()
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (uiStarted) v5.onRequestPermissionsResult(requestCode)
    }

    override fun onDestroy() {
        clearUnlockReceiver()
        if (uiStarted) {
            v5.release()
            power.release()
        }
        remoteHandlerReady = false
        synchronized(remoteLock) { pendingRemote.clear() }
        packageReceiver?.let { runCatching { unregisterReceiver(it) } }
        brightnessReceiver?.let { runCatching { unregisterReceiver(it) } }
        brightnessReceiver = null
        networkCallback?.let { cb -> runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(cb) } }
        webView?.let {
            root.removeView(it)
            it.destroy()
        }
        webView = null
        if (current === this) current = null
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    private fun enterImmersive() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
        }
    }

    private fun registerSystemListeners() {
        packageReceiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                client?.forgetArt(i.data?.schemeSpecificPart)
                emit("packages-changed")
            }
        }
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED)
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_CHANGED)
            addAction(Intent.ACTION_PACKAGE_REPLACED)
            addDataScheme("package")
        }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(packageReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(packageReceiver, filter)

        networkCallback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) = emit("network-changed")
            override fun onLost(network: Network) = emit("network-changed")
        }
        try {
            getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(networkCallback!!)
        } catch (e: Exception) {
            Log.w(TAG, "network callback failed", e)
        }

        brightnessReceiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                if (i.action != RemoteProtocol.ACTION_BRIGHTNESS) return
                val v = i.getFloatExtra(RemoteProtocol.EXTRA_BRIGHTNESS, -1f)
                if (v >= 0f) applyWindowBrightness(v)
            }
        }
        val brightnessFilter = IntentFilter(RemoteProtocol.ACTION_BRIGHTNESS)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(brightnessReceiver, brightnessFilter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(brightnessReceiver, brightnessFilter)
    }

    private fun applyWindowBrightness(value: Float) {
        runOnUiThread {
            try {
                val lp = window.attributes
                lp.screenBrightness = value.coerceIn(0.02f, 1f)
                window.attributes = lp
            } catch (_: Exception) {
            }
        }
    }

    /** Remote brightness changes write the system setting while the launcher may be backgrounded; match on resume. */
    private fun syncWindowBrightness() {
        try {
            if (!Settings.System.canWrite(this)) return
            val level = Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS, -1)
            if (level in 0..255) {
                val desired = (level / 255f).coerceIn(0.02f, 1f)
                if (kotlin.math.abs(window.attributes.screenBrightness - desired) > 0.01f) {
                    val lp = window.attributes
                    lp.screenBrightness = desired
                    window.attributes = lp
                }
            }
        } catch (_: Exception) {
        }
    }

    companion object {
        const val TAG = "Hy300OS"
        /** Live launcher instance for the PackageInstaller result receiver (null in a fresh process). */
        @Volatile
        var current: MainActivity? = null
        private const val UNLOCK_WAIT_MS = 30_000L
        private const val REVEAL_TIMEOUT_MS = 2500L
        private const val MAX_PENDING_REMOTE = 16
        private const val REMOTE_TTL_MS = 30_000L
        private const val MAX_REMOTE_STATE_CHARS = 16_384
        private val PASSTHROUGH_KEYS = setOf(
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT,
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER,
            KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE,
        )
    }
}
