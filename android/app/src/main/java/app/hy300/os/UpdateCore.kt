package app.hy300.os

import org.json.JSONObject
import java.io.File
import java.net.URL
import java.security.MessageDigest

/**
 * Pure update logic (manifest parsing, URL/fingerprint checks, SHA-256) with no Android dependencies,
 * so it can be exercised on a host JVM as well as on the projector.
 */
object UpdateCore {
    const val MAX_MANIFEST_BYTES = 64 * 1024
    private const val MAX_URL_CHARS = 2048
    private val SHA256_RE = Regex("^[0-9a-fA-F]{64}$")
    private val HEX = "0123456789abcdef".toCharArray()

    fun isSha256Hex(value: String): Boolean = SHA256_RE.matches(value)

    /** Only HTTPS links are accepted for the APK. */
    fun isValidUpdateUrl(raw: String): Boolean {
        val url = raw.trim()
        if (url.isEmpty() || url.length > MAX_URL_CHARS || url.any { it.isWhitespace() }) return false
        return try {
            val parsed = URL(url)
            parsed.protocol.equals("https", ignoreCase = true) && !parsed.host.isNullOrEmpty()
        } catch (_: Exception) {
            false
        }
    }

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        val out = CharArray(digest.size * 2)
        for (i in digest.indices) {
            val v = digest[i].toInt() and 0xFF
            out[i * 2] = HEX[v ushr 4]
            out[i * 2 + 1] = HEX[v and 0x0F]
        }
        return String(out)
    }

    fun sha256File(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(16 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                if (n > 0) md.update(buf, 0, n)
            }
        }
        val digest = md.digest()
        val out = CharArray(digest.size * 2)
        for (i in digest.indices) {
            val v = digest[i].toInt() and 0xFF
            out[i * 2] = HEX[v ushr 4]
            out[i * 2 + 1] = HEX[v and 0x0F]
        }
        return String(out)
    }

    /**
     * Turn a latest.json body into the bridge result:
     * {status:"available"|"up_to_date"|"error", current:{versionCode, versionName}, latest?:{...}, error?}
     */
    fun parseManifest(json: String, currentCode: Int, currentName: String): JSONObject {
        val current = JSONObject().put("versionCode", currentCode).put("versionName", currentName)
        fun error(message: String): JSONObject =
            JSONObject().put("status", "error").put("current", current).put("error", message)
        return try {
            val o = JSONObject(json)
            val code = o.optInt("versionCode", -1)
            val name = o.optString("versionName", "").trim()
            val apk = o.optString("apk", "").trim()
            val url = o.optString("url", "").trim()
            val sha256 = o.optString("sha256", "").trim()
            val size = o.optLong("size", 0L)
            val notes = o.optString("notes", "").trim()
            if (code <= 0 || name.isEmpty() || apk.isEmpty() || !isValidUpdateUrl(url) || !isSha256Hex(sha256)) {
                return error("The update server sent something HY300 OS didn't understand.")
            }
            if (code <= currentCode) {
                JSONObject().put("status", "up_to_date").put("current", current)
            } else {
                val latest = JSONObject()
                    .put("versionCode", code)
                    .put("versionName", name)
                    .put("notes", notes)
                    .put("size", if (size > 0) size else 0L)
                    .put("url", url)
                    .put("sha256", sha256.lowercase())
                JSONObject().put("status", "available").put("current", current).put("latest", latest)
            }
        } catch (_: Exception) {
            error("The update server sent something HY300 OS didn't understand.")
        }
    }
}
