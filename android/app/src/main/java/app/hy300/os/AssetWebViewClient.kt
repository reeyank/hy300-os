package app.hy300.os

import android.content.ComponentCallbacks2
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.net.Uri
import android.util.Log
import android.util.LruCache
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

/**
 * Serves the bundled app at https://appassets.androidplatform.net/assets/www/ (same scheme the screenshot script
 * emulates) and app art at /_native/icon/<pkg>.png and /_native/banner/<pkg>.png. Other origins open externally.
 * App art is rendered once into a small LRU of PNG bytes that onTrimMemory empties.
 */
class AssetWebViewClient(private val activity: MainActivity) : WebViewClient() {
    private val art = object : LruCache<String, ByteArray>(ART_CACHE_BYTES) {
        override fun sizeOf(key: String, value: ByteArray) = value.size
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val url = request.url
        if (url.host != HOST) return null
        val path = url.path ?: return notFound()
        if (path.contains("..")) return notFound()
        return try {
            when {
                path.startsWith("/assets/www/") -> {
                    val rel = path.removePrefix("/assets/").let { if (it.endsWith("/")) it + "index.html" else it }
                    val text = rel.endsWith(".html") || rel.endsWith(".js") || rel.endsWith(".css") || rel.endsWith(".json") || rel.endsWith(".svg")
                    WebResourceResponse(mime(rel), if (text) "utf-8" else null, activity.assets.open(rel))
                }
                path.startsWith("/_native/icon/") -> png(path) { pkg -> activity.packageManager.getApplicationIcon(pkg) }
                path.startsWith("/_native/banner/") -> png(path) { pkg ->
                    val pm = activity.packageManager
                    pm.getLeanbackLaunchIntentForPackage(pkg)?.let { pm.getActivityBanner(it) } ?: pm.getApplicationBanner(pkg)
                }
                else -> notFound()
            }
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "asset miss $path: ${e.message}")
            notFound()
        }
    }

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (request.url.host == HOST) return false
        try {
            activity.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "no handler for ${request.url}")
        }
        return true
    }

    override fun onPageCommitVisible(view: WebView, url: String) {
        activity.revealWebView("commit")
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        activity.onRendererGone(detail.didCrash())
        return true
    }

    /** Drop cached app art under memory pressure (it is cheap to re-render on demand). */
    fun trimArt(level: Int) {
        when {
            level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND || level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
                level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> art.evictAll()
            level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> art.trimToSize(ART_CACHE_BYTES / 4)
        }
    }

    /** A package was installed/updated/removed: its icon may have changed. */
    fun forgetArt(pkg: String?) {
        if (pkg == null) return
        art.remove("/_native/icon/$pkg.png")
        art.remove("/_native/banner/$pkg.png")
    }

    private fun png(path: String, load: (String) -> Drawable?): WebResourceResponse {
        val pkg = Uri.decode(path.substringAfterLast('/').removeSuffix(".png"))
        val bytes = art.get(path) ?: run {
            val d = load(pkg) ?: return notFound()
            val banner = path.contains("/banner/")
            val w = if (banner) 320 else 96
            val h = if (banner) 180 else 96
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            d.setBounds(0, 0, w, h)
            d.draw(Canvas(bmp))
            val out = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            bmp.recycle()
            out.toByteArray().also { art.put(path, it) }
        }
        return WebResourceResponse("image/png", null, ByteArrayInputStream(bytes)).apply {
            responseHeaders = mapOf("Cache-Control" to "max-age=86400")
        }
    }

    private fun notFound() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private fun mime(p: String) = when (p.substringAfterLast('.')) {
        "html" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "woff2" -> "font/woff2"
        "woff" -> "font/woff"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "avif" -> "image/avif"
        "svg" -> "image/svg+xml"
        "json", "webmanifest" -> "application/json"
        "ico" -> "image/x-icon"
        else -> "application/octet-stream"
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val START_URL = "https://$HOST/assets/www/index.html"
        const val NATIVE_PREFIX = "https://$HOST/_native"
        private const val ART_CACHE_BYTES = 2 * 1024 * 1024
    }
}
