package app.hy300.os

import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URLDecoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadFactory
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.ConcurrentHashMap

/**
 * HY300 Remote: a tiny HTTP/1.1 server on the projector that serves a self-contained remote web app and a
 * token-protected JSON API (state, commands, photo uploads). Pure JDK + Kotlin so the whole handler can be exercised
 * by a host JVM test (toolkit/remote/test).
 *
 * Design constraints: 1 GB RAM, no third-party libraries, tailnet-only use.
 *  - Binds 0.0.0.0:8787 on a background accept thread; each connection runs on a small bounded pool with socket
 *    timeouts and strict header/body limits; every request closes its connection (no keep-alive to leak).
 *  - Every endpoint requires the per-install token from SharedPreferences (?t=... or Authorization: Bearer ...).
 *  - Commands are validated and normalized here, then handed to the host, which evaluates them in the WebView.
 *  - Photos are stored in app-private storage, served back with an immutable cache header, and pruned to the last 20.
 */
interface RemoteHost {
    val token: String
    /** model, manufacturer, sdk, release, appVersion, displayWidth, displayHeight */
    fun deviceInfo(): Map<String, Any?>
    /** [{ip, kind: "tailscale"|"wifi"|"network", iface}] — non-loopback IPv4, tailnet first */
    fun addresses(): List<Map<String, String>>
    /** [{pkg, label, isSystem, isTv}] — launchable apps on the projector */
    fun apps(): List<Map<String, Any?>>
    /** Last JSON state reported by the launcher WebView, or null before it has reported. */
    fun launcherState(): String?
    /** Open an APK asset, e.g. "remote/index.html" or "remote/assets/icon.svg". */
    fun openAsset(rel: String): InputStream?
    fun wallDir(): File
    fun isForeground(): Boolean
    /** Live projector power state for GET /api/state: {state, awake, canShutOff, canWake, method, canWrite, writeRequestable}. */
    fun powerState(): Any?
    /** Run a native power command ("powerOff" or "powerOn") without waiting for the WebView. */
    fun performPower(type: String): DispatchResult
    /** Deliver a validated command JSON to the launcher. The host decides immediate, queued or bring-to-front. */
    fun dispatch(commandJson: String): DispatchResult
    fun log(level: String, message: String)
}

data class DispatchResult(
    val ok: Boolean,
    val queued: Boolean = false,
    val broughtToFront: Boolean = false,
    val error: String? = null,
)

class RemoteServer(private val host: RemoteHost, private val port: Int = DEFAULT_PORT) {
    private var serverSocket: ServerSocket? = null
    private var executor: ThreadPoolExecutor? = null
    private val running = AtomicBoolean(false)
    private val sockets = ConcurrentHashMap.newKeySet<Socket>()
    private val random = SecureRandom()

    @Volatile
    var boundPort: Int = 0
        private set

    val isRunning: Boolean get() = running.get()

    fun start(): Boolean {
        if (running.get()) return true
        return try {
            val ss = ServerSocket()
            ss.reuseAddress = true
            ss.bind(java.net.InetSocketAddress("0.0.0.0", port), 16)
            serverSocket = ss
            boundPort = ss.localPort
            running.set(true)
            executor = ThreadPoolExecutor(
                0, MAX_WORKERS, 30L, TimeUnit.SECONDS, SynchronousQueue(),
                ThreadFactory { r -> Thread(r, "hy300-remote").apply { isDaemon = true } },
            )
            val t = Thread({ acceptLoop(ss) }, "hy300-remote-accept").apply { isDaemon = true }
            t.start()
            true
        } catch (e: Exception) {
            host.log("e", "remote: could not bind :$port (${e.message})")
            running.set(false)
            false
        }
    }

    fun stop() {
        running.set(false)
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null
        executor?.shutdownNow()
        executor = null
        for (s in sockets) closeQuietly(s)
        sockets.clear()
        boundPort = 0
    }

    /** URLs a phone can open, tailnet first. Each carries the token. */
    fun urls(): List<String> {
        val p = if (boundPort > 0) boundPort else port
        return host.addresses().mapNotNull { a -> a["ip"]?.let { "http://$it:$p/?t=${host.token}" } }
    }

    /** Bridge getRemoteInfo() payload. */
    fun infoJson(): String = RemoteJson.stringify(
        linkedMapOf(
            "port" to (if (boundPort > 0) boundPort else port),
            "token" to host.token,
            "urls" to urls(),
            "running" to isRunning,
            "addresses" to host.addresses(),
        ),
    )

    private fun acceptLoop(ss: ServerSocket) {
        while (running.get()) {
            val socket = try {
                ss.accept()
            } catch (e: Exception) {
                if (running.get()) host.log("w", "remote: accept failed (${e.message})")
                break
            }
            if (!running.get()) {
                closeQuietly(socket)
                break
            }
            try {
                executor?.execute { handleSocket(socket) }
            } catch (_: RejectedExecutionException) {
                try {
                    socket.soTimeout = 500
                    val bytes = "{\"ok\":false,\"error\":\"busy\"}".toByteArray(Charsets.UTF_8)
                    socket.getOutputStream().write(responseBytes(503, "Service Unavailable", "application/json", bytes))
                    socket.getOutputStream().flush()
                } catch (_: Exception) {
                }
                closeQuietly(socket)
            } catch (_: Exception) {
                closeQuietly(socket)
            }
        }
    }

    private fun handleSocket(socket: Socket) {
        sockets.add(socket)
        try {
            socket.soTimeout = READ_TIMEOUT_MS
            socket.tcpNoDelay = true
            val input = BufferedInputStream(socket.getInputStream())
            val output = BufferedOutputStream(socket.getOutputStream())
            val req = try {
                readRequest(input, output) ?: return
            } catch (e: HttpError) {
                writeResponse(output, errorJson(e.status, e.reason, e.message ?: "bad request"), ByteArray(0), head = false)
                output.flush()
                return
            }
            val res = try {
                route(req)
            } catch (e: HttpError) {
                errorJson(e.status, e.reason, e.message ?: "bad request")
            } catch (e: Exception) {
                host.log("e", "remote: handler error (${e.javaClass.simpleName}: ${e.message})")
                errorJson(500, "Internal Server Error", "server error")
            }
            val body = if (req.method == "HEAD") ByteArray(0) else res.body
            writeResponse(output, res, body, head = req.method == "HEAD")
            output.flush()
        } catch (_: SocketTimeoutException) {
            host.log("w", "remote: connection timed out")
        } catch (e: Exception) {
            if (running.get()) host.log("w", "remote: connection error (${e.javaClass.simpleName}: ${e.message})")
        } finally {
            sockets.remove(socket)
            closeQuietly(socket)
        }
    }

    // ---------------------------------------------------------------- request parsing

    private class Request(
        val method: String,
        val path: String,
        val query: Map<String, String>,
        val headers: Map<String, String>,
        val body: ByteArray,
    )

    private class HttpError(val status: Int, val reason: String, message: String) : Exception(message)

    private fun readRequest(input: InputStream, output: BufferedOutputStream): Request? {
        val head = ByteArrayOutputStream()
        var matched = 0
        while (true) {
            val b = input.read()
            if (b < 0) return null
            head.write(b)
            if (head.size() > MAX_HEADER_BYTES) throw HttpError(431, "Request Header Fields Too Large", "headers too large")
            matched = when {
                b == '\r'.code && (matched == 0 || matched == 2) -> matched + 1
                b == '\n'.code && (matched == 1 || matched == 3) -> matched + 1
                else -> 0
            }
            if (matched == 4) break
        }
        val text = head.toString("ISO-8859-1")
        val lines = text.split("\r\n")
        if (lines.isEmpty()) throw HttpError(400, "Bad Request", "empty request")
        val parts = lines[0].split(" ")
        if (parts.size != 3 || !parts[2].startsWith("HTTP/1.")) throw HttpError(400, "Bad Request", "bad request line")
        val method = parts[0].uppercase()
        val target = parts[1]
        if (target.length > 4096) throw HttpError(414, "URI Too Long", "uri too long")
        val qIdx = target.indexOf('?')
        val rawPath = if (qIdx >= 0) target.substring(0, qIdx) else target
        val rawQuery = if (qIdx >= 0) target.substring(qIdx + 1) else ""
        if (!rawPath.startsWith("/")) throw HttpError(400, "Bad Request", "bad path")
        val headers = HashMap<String, String>(12)
        for (i in 1 until lines.size) {
            val line = lines[i]
            if (line.isEmpty()) continue
            val c = line.indexOf(':')
            if (c <= 0) throw HttpError(400, "Bad Request", "bad header")
            val key = line.substring(0, c).trim().lowercase()
            val value = line.substring(c + 1).trim()
            if (key == "content-length" && headers.containsKey(key)) throw HttpError(400, "Bad Request", "duplicate length")
            headers[key] = if (headers.containsKey(key)) headers[key] + ", " + value else value
        }
        val te = headers["transfer-encoding"]
        if (te != null && te.isNotEmpty()) throw HttpError(411, "Length Required", "chunked bodies not supported")
        val cl = headers["content-length"]
        val length = if (cl == null) 0 else cl.toLongOrNull() ?: throw HttpError(400, "Bad Request", "bad content-length")
        if (length < 0) throw HttpError(400, "Bad Request", "bad content-length")
        if (length > MAX_BODY_BYTES) throw HttpError(413, "Payload Too Large", "body too large")
        if (method == "POST" && cl == null) throw HttpError(411, "Length Required", "content-length required")
        val expect = headers["expect"]
        if (expect != null && expect.contains("100-continue", ignoreCase = true) && length > 0) {
            output.write("HTTP/1.1 100 Continue\r\n\r\n".toByteArray(Charsets.US_ASCII))
            output.flush()
        }
        val body = if (length > 0) readFully(input, length.toInt()) else ByteArray(0)
        val query = HashMap<String, String>(4)
        if (rawQuery.isNotEmpty()) {
            for (pair in rawQuery.split('&')) {
                if (pair.isEmpty()) continue
                val eq = pair.indexOf('=')
                val k = if (eq >= 0) decode(pair.substring(0, eq)) else decode(pair)
                val v = if (eq >= 0) decode(pair.substring(eq + 1)) else ""
                if (!query.containsKey(k)) query[k] = v
            }
        }
        return Request(method, rawPath, query, headers, body)
    }

    private fun readFully(input: InputStream, length: Int): ByteArray {
        val out = ByteArray(length)
        var off = 0
        while (off < length) {
            val n = input.read(out, off, length - off)
            if (n < 0) throw HttpError(400, "Bad Request", "body shorter than content-length")
            off += n
        }
        return out
    }

    private fun decode(s: String): String = try {
        URLDecoder.decode(s, "UTF-8")
    } catch (_: Exception) {
        s
    }

    // ---------------------------------------------------------------- routing

    private class Response(
        val status: Int,
        val reason: String,
        val contentType: String?,
        val body: ByteArray,
        val headers: List<Pair<String, String>> = emptyList(),
    )

    private fun route(req: Request): Response {
        if (!authorized(req)) {
            return json(401, linkedMapOf("ok" to false, "error" to "unauthorized"), listOf("WWW-Authenticate" to "Bearer"))
        }
        val path = req.path
        if (path.contains("..") || path.contains("\\") || path.contains("%2e", true) || path.contains("%2f", true) || path.contains('\u0000')) {
            throw HttpError(400, "Bad Request", "bad path")
        }
        return when (req.method) {
            "GET", "HEAD" -> routeGet(req, path)
            "POST" -> routePost(req, path)
            else -> json(405, linkedMapOf("ok" to false, "error" to "method not allowed"), listOf("Allow" to "GET, HEAD, POST"))
        }
    }

    private fun authorized(req: Request): Boolean {
        val bearer = req.headers["authorization"]?.let { h ->
            if (h.length > 7 && h.regionMatches(0, "Bearer ", 0, 7, ignoreCase = true)) h.substring(7).trim() else null
        }
        val provided = bearer ?: req.query["t"]
        if (provided.isNullOrEmpty()) return false
        val a = provided.toByteArray(Charsets.UTF_8)
        val b = host.token.toByteArray(Charsets.UTF_8)
        return MessageDigest.isEqual(a, b)
    }

    private fun routeGet(req: Request, path: String): Response {
        return when {
            path == "/" || path == "/index.html" -> {
                val bytes = readAsset("remote/index.html")
                    ?: throw HttpError(404, "Not Found", "remote page missing")
                Response(
                    200, "OK", "text/html; charset=utf-8", bytes,
                    listOf(
                        "Cache-Control" to "no-store",
                        "Content-Security-Policy" to CSP,
                        "Referrer-Policy" to "no-referrer",
                    ),
                )
            }
            path.startsWith("/assets/") -> {
                val rel = path.removePrefix("/").also { if (it.contains("//")) throw HttpError(400, "Bad Request", "bad asset path") }
                if (!ASSET_PATH.matches(rel)) throw HttpError(400, "Bad Request", "bad asset path")
                val bytes = readAsset("remote/$rel") ?: throw HttpError(404, "Not Found", "asset not found")
                Response(200, "OK", mimeFor(rel), bytes, listOf("Cache-Control" to "private, max-age=3600"))
            }
            path == "/api/state" -> Response(
                200, "OK", "application/json; charset=utf-8", stateJson().toByteArray(Charsets.UTF_8),
                listOf("Cache-Control" to "no-store"),
            )
            path.startsWith("/api/wall/") -> wallResponse(req, path.removePrefix("/api/wall/"))
            else -> throw HttpError(404, "Not Found", "not found")
        }
    }

    private fun wallResponse(req: Request, rawId: String): Response {
        val id = if (rawId.endsWith(".jpg") || rawId.endsWith(".jpeg") || rawId.endsWith(".png") || rawId.endsWith(".webp")) {
            rawId.substringBeforeLast('.')
        } else rawId
        if (!WALL_ID.matches(id)) throw HttpError(400, "Bad Request", "bad photo id")
        val dir = host.wallDir()
        var file: File? = null
        var type: String? = null
        for ((ext, mime) in WALL_TYPES) {
            val f = File(dir, "$id.$ext")
            if (f.isFile) {
                file = f
                type = mime
                break
            }
        }
        val f = file ?: throw HttpError(404, "Not Found", "photo not found")
        val etag = "\"$id\""
        val headers = listOf(
            "Cache-Control" to "private, max-age=31536000, immutable",
            "ETag" to etag,
        )
        if (req.headers["if-none-match"] == etag) {
            return Response(304, "Not Modified", null, ByteArray(0), headers)
        }
        return Response(200, "OK", type, f.readBytes(), headers)
    }

    private fun routePost(req: Request, path: String): Response {
        return when (path) {
            "/api/command" -> commandResponse(req)
            "/api/upload" -> uploadResponse(req)
            else -> throw HttpError(404, "Not Found", "not found")
        }
    }

    private fun commandResponse(req: Request): Response {
        if (req.body.size > MAX_COMMAND_BYTES) throw HttpError(413, "Payload Too Large", "command too large")
        val raw = try {
            String(req.body, Charsets.UTF_8)
        } catch (_: Exception) {
            throw HttpError(400, "Bad Request", "bad body")
        }
        val parsed = try {
            RemoteJson.parse(raw)
        } catch (_: Exception) {
            throw HttpError(400, "Bad Request", "body must be JSON")
        }
        @Suppress("UNCHECKED_CAST")
        val obj = (parsed as? Map<String, Any?>) ?: throw HttpError(400, "Bad Request", "body must be a JSON object")
        val cmd = try {
            validateCommand(obj)
        } catch (e: IllegalArgumentException) {
            throw HttpError(400, "Bad Request", e.message ?: "bad command")
        }
        val json = RemoteJson.stringify(cmd)
        val cmdType = cmd["type"] as? String ?: "unknown"
        val result = if (cmdType == "powerOff" || cmdType == "powerOn") host.performPower(cmdType) else host.dispatch(json)
        if (!result.ok) {
            host.log("w", "remote: command $cmdType refused (${result.error ?: "launcher unavailable"})")
            return json(200, linkedMapOf("ok" to false, "error" to (result.error ?: "launcher unavailable")))
        }
        host.log("i", "remote: command $cmdType ok${if (result.queued) " (queued)" else ""}${if (result.broughtToFront) " (brought to front)" else ""}")
        val out = linkedMapOf<String, Any?>("ok" to true, "type" to cmd["type"])
        if (result.queued) out["queued"] = true
        if (result.broughtToFront) out["broughtToFront"] = true
        return json(200, out)
    }

    /** Validates and normalizes a remote command. Throws IllegalArgumentException with a plain message. */
    private fun validateCommand(input: Map<String, Any?>): Map<String, Any?> {
        val type = input["type"] as? String ?: throw IllegalArgumentException("missing command type")
        if (type !in COMMAND_TYPES) throw IllegalArgumentException("unknown command: $type")
        val out = linkedMapOf<String, Any?>("type" to type)
        when (type) {
            "launchApp" -> {
                val pkg = (input["pkg"] as? String)?.trim() ?: throw IllegalArgumentException("missing app package")
                if (pkg.length > 160 || !PKG.matches(pkg)) throw IllegalArgumentException("bad app package")
                out["pkg"] = pkg
            }
            "openUrl" -> {
                val url = (input["url"] as? String)?.trim() ?: throw IllegalArgumentException("missing url")
                if (url.length > 2048 || !(url.startsWith("https://") || url.startsWith("http://"))) {
                    throw IllegalArgumentException("url must start with http:// or https://")
                }
                out["url"] = url
            }
            "setTheme" -> {
                val id = input["id"] as? String ?: throw IllegalArgumentException("missing theme")
                if (id !in THEME_IDS) throw IllegalArgumentException("unknown theme")
                out["id"] = id
            }
            "navigate" -> {
                val route = input["route"] as? String ?: throw IllegalArgumentException("missing route")
                if (route !in ROUTES) throw IllegalArgumentException("unknown route")
                out["route"] = route
                val params = input["params"]
                if (params is Map<*, *>) {
                    val clean = linkedMapOf<String, String>()
                    for ((k, v) in params) {
                        val ks = k as? String ?: continue
                        val vs = v as? String ?: continue
                        if (ks.length in 1..32 && vs.length <= 120 && clean.size < 6) clean[ks] = vs
                    }
                    if (clean.isNotEmpty()) out["params"] = clean
                }
            }
            "announce" -> {
                val text = ((input["text"] as? String) ?: "").trim()
                if (text.isEmpty()) throw IllegalArgumentException("missing text")
                if (text.length > MAX_ANNOUNCE_CHARS) throw IllegalArgumentException("text is too long")
                out["text"] = text
            }
            "showPhoto" -> {
                var rawId: String? = null
                val url = (input["url"] as? String)?.let { stripLocalPrefix(it) }
                if (url != null) {
                    if (url.startsWith("/api/wall/")) rawId = url.removePrefix("/api/wall/") else if (WALL_ID.matches(stripWallExt(url))) rawId = url
                }
                if (rawId == null) rawId = (input["id"] as? String)
                val id = rawId?.let { stripWallExt(it) }
                if (id == null || !WALL_ID.matches(id)) throw IllegalArgumentException("missing photo id")
                val ext = WALL_TYPES.map { it.first }.firstOrNull { File(host.wallDir(), "$id.$it").isFile }
                    ?: throw IllegalArgumentException("photo not found")
                val localPort = if (boundPort > 0) boundPort else port
                out["id"] = id
                out["url"] = "http://127.0.0.1:$localPort/api/wall/$id.$ext?t=${host.token}"
            }
            "setBrightness", "setVolume" -> {
                val v = (input["v"] as? Number)?.toDouble() ?: throw IllegalArgumentException("missing value")
                if (v.isNaN()) throw IllegalArgumentException("bad value")
                out["v"] = v.coerceIn(0.0, 1.0)
            }
            "getState", "home", "back", "openAmbient", "dismiss", "powerOff", "powerOn" -> {}
        }
        return out
    }

    private fun stripWallExt(id: String): String {
        val lower = id.lowercase()
        for ((ext, _) in WALL_TYPES) {
            if (lower.endsWith(".$ext")) return id.substring(0, id.length - ext.length - 1)
        }
        if (lower.endsWith(".jpeg")) return id.substring(0, id.length - 5)
        return id
    }

    /** Accepts /api/wall/<id>, http://127.0.0.1:8787/api/wall/<id>?... and bare ids. */
    private fun stripLocalPrefix(url: String): String {
        val noQuery = url.substringBefore('?')
        return when {
            noQuery.startsWith("/api/wall/") -> noQuery
            noQuery.startsWith("http://127.0.0.1:") || noQuery.startsWith("http://localhost:") -> {
                val slash = noQuery.indexOf('/', 8)
                if (slash > 0) noQuery.substring(slash) else noQuery
            }
            else -> noQuery
        }
    }

    private fun uploadResponse(req: Request): Response {
        val ctype = (req.headers["content-type"] ?: "").substringBefore(';').trim().lowercase()
        if (ctype !in UPLOAD_TYPES) throw HttpError(415, "Unsupported Media Type", "send a JPEG, PNG or WebP image")
        val body = req.body
        if (body.isEmpty()) throw HttpError(400, "Bad Request", "empty body")
        if (body.size > MAX_UPLOAD_BYTES) throw HttpError(413, "Payload Too Large", "photo is larger than 12 MB")
        val ext = sniffImage(body) ?: throw HttpError(415, "Unsupported Media Type", "that file is not a JPEG, PNG or WebP image")
        val dir = host.wallDir()
        if (!dir.isDirectory && !dir.mkdirs()) throw IOException("cannot create wall directory")
        var id: String
        var file: File
        do {
            id = java.lang.Long.toString(System.currentTimeMillis(), 36) + "-" + Integer.toString(random.nextInt(0x10000) or 0x10000, 16).padStart(4, '0')
            file = File(dir, "$id.$ext")
        } while (file.exists())
        val tmp = File(dir, "$id.tmp")
        tmp.writeBytes(body)
        if (!tmp.renameTo(file)) {
            tmp.delete()
            file.writeBytes(body)
        }
        pruneWall(dir)
        val localPort = if (boundPort > 0) boundPort else port
        val url = "/api/wall/$id"
        // Dispatch the same normalized command /api/command produces: the launcher WebView runs on the asset
        // origin, so the photo overlay can only load the projector's loopback URL, not a relative /api/wall path.
        val show = validateCommand(linkedMapOf("type" to "showPhoto", "id" to id))
        val result = host.dispatch(RemoteJson.stringify(show))
        host.log("i", "remote: upload $id.$ext (${body.size} bytes) shown=${result.ok}${if (result.queued) " (queued)" else ""}")
        val out = linkedMapOf<String, Any?>(
            "ok" to true,
            "url" to url,
            "id" to id,
            "ext" to ext,
            "size" to body.size,
            "absoluteUrl" to "http://127.0.0.1:$localPort$url.$ext?t=${host.token}",
            "shown" to result.ok,
        )
        if (!result.ok) out["shownError"] = result.error ?: "launcher unavailable"
        if (result.queued) out["queued"] = true
        return json(200, out)
    }

    private fun sniffImage(b: ByteArray): String? {
        if (b.size >= 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte()) return "jpg"
        if (b.size >= 8 && b[0] == 0x89.toByte() && b[1] == 0x50.toByte() && b[2] == 0x4E.toByte() && b[3] == 0x47.toByte() &&
            b[4] == 0x0D.toByte() && b[5] == 0x0A.toByte() && b[6] == 0x1A.toByte() && b[7] == 0x0A.toByte()
        ) return "png"
        if (b.size >= 12 && b[0] == 'R'.code.toByte() && b[1] == 'I'.code.toByte() && b[2] == 'F'.code.toByte() && b[3] == 'F'.code.toByte() &&
            b[8] == 'W'.code.toByte() && b[9] == 'E'.code.toByte() && b[10] == 'B'.code.toByte() && b[11] == 'P'.code.toByte()
        ) return "webp"
        return null
    }

    private fun pruneWall(dir: File, keep: Int = MAX_WALL_PHOTOS) {
        val files = dir.listFiles { f ->
            f.isFile && WALL_FILE.matches(f.name)
        } ?: return
        if (files.size <= keep) return
        val sorted = files.sortedWith(compareByDescending<File> { it.lastModified() }.thenByDescending { it.name })
        for (old in sorted.drop(keep)) {
            try {
                old.delete()
            } catch (_: Exception) {
            }
        }
    }

    private fun readAsset(rel: String): ByteArray? {
        val stream = host.openAsset(rel) ?: return null
        return try {
            stream.use { it.readBytes() }
        } catch (_: Exception) {
            null
        }
    }

    /** /api/state: device + addresses + apps + the launcher's last reported state. Honest about what is missing. */
    fun stateJson(): String {
        val p = if (boundPort > 0) boundPort else port
        val addrs = host.addresses()
        val launcherRaw = host.launcherState()
        val launcher: Any? = if (launcherRaw != null) {
            try {
                val v = RemoteJson.parse(launcherRaw)
                if (v is Map<*, *>) v else null
            } catch (_: Exception) {
                null
            }
        } else null
        val state = linkedMapOf<String, Any?>(
            "ok" to true,
            "port" to p,
            "running" to isRunning,
            "foreground" to host.isForeground(),
            "power" to host.powerState(),
            "time" to System.currentTimeMillis(),
            "device" to host.deviceInfo(),
            "addresses" to addrs,
            "urls" to addrs.mapNotNull { a -> a["ip"]?.let { "http://$it:$p/?t=${host.token}" } },
            "apps" to host.apps(),
            "launcher" to launcher,
        )
        return RemoteJson.stringify(state)
    }

    // ---------------------------------------------------------------- response writing

    private fun json(status: Int, payload: Map<String, Any?>, headers: List<Pair<String, String>> = emptyList()): Response =
        Response(status, reasonFor(status), "application/json; charset=utf-8", RemoteJson.stringify(payload).toByteArray(Charsets.UTF_8), headers)

    private fun errorJson(status: Int, reason: String, message: String): Response =
        Response(status, reason, "application/json; charset=utf-8", RemoteJson.stringify(linkedMapOf("ok" to false, "error" to message)).toByteArray(Charsets.UTF_8))

    private fun responseBytes(status: Int, reason: String, contentType: String?, body: ByteArray, headers: List<Pair<String, String>> = emptyList()): ByteArray {
        val sb = StringBuilder(256)
        sb.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
        if (contentType != null) sb.append("Content-Type: ").append(contentType).append("\r\n")
        sb.append("Content-Length: ").append(body.size).append("\r\n")
        sb.append("X-Content-Type-Options: nosniff\r\n")
        sb.append("Connection: close\r\n")
        for ((k, v) in headers) sb.append(k).append(": ").append(v).append("\r\n")
        sb.append("\r\n")
        val headBytes = sb.toString().toByteArray(Charsets.ISO_8859_1)
        return headBytes + body
    }

    private fun writeResponse(output: BufferedOutputStream, res: Response, body: ByteArray, head: Boolean) {
        val sb = StringBuilder(256)
        sb.append("HTTP/1.1 ").append(res.status).append(' ').append(res.reason).append("\r\n")
        if (res.contentType != null) sb.append("Content-Type: ").append(res.contentType).append("\r\n")
        if (res.status != 304) sb.append("Content-Length: ").append(res.body.size).append("\r\n")
        sb.append("X-Content-Type-Options: nosniff\r\n")
        sb.append("Connection: close\r\n")
        for ((k, v) in res.headers) sb.append(k).append(": ").append(v).append("\r\n")
        sb.append("\r\n")
        output.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
        if (!head && body.isNotEmpty()) output.write(body)
    }

    private fun reasonFor(status: Int): String = when (status) {
        200 -> "OK"
        304 -> "Not Modified"
        400 -> "Bad Request"
        401 -> "Unauthorized"
        404 -> "Not Found"
        405 -> "Method Not Allowed"
        413 -> "Payload Too Large"
        415 -> "Unsupported Media Type"
        else -> "Error"
    }

    private fun closeQuietly(s: Socket) {
        try {
            s.close()
        } catch (_: Exception) {
        }
    }

    private fun mimeFor(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
        "html" -> "text/html; charset=utf-8"
        "js", "mjs" -> "text/javascript; charset=utf-8"
        "css" -> "text/css; charset=utf-8"
        "json" -> "application/json; charset=utf-8"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "woff2" -> "font/woff2"
        "ico" -> "image/x-icon"
        "txt" -> "text/plain; charset=utf-8"
        else -> "application/octet-stream"
    }

    companion object {
        const val DEFAULT_PORT = 8787
        const val MAX_WALL_PHOTOS = 20
        const val MAX_UPLOAD_BYTES = 12 * 1024 * 1024
        const val MAX_COMMAND_BYTES = 64 * 1024
        const val MAX_ANNOUNCE_CHARS = 1000
        private const val MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 4096
        private const val MAX_HEADER_BYTES = 16 * 1024
        private const val READ_TIMEOUT_MS = 8000
        private const val MAX_WORKERS = 8

        val COMMAND_TYPES = setOf(
            "launchApp", "openUrl", "setTheme", "navigate", "openAmbient", "home", "back",
            "announce", "showPhoto", "setBrightness", "setVolume", "getState", "dismiss",
            "powerOff", "powerOn",
        )
        private val THEME_IDS = setOf("aurora", "ember", "mono")
        private val ROUTES = setOf("home", "apps", "search", "mirror", "ambient", "settings", "wifi", "bluetooth", "sound", "storage")
        private val PKG = Regex("^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$")
        private val WALL_ID = Regex("^[a-z0-9][a-z0-9-]{2,39}$")
        private val WALL_FILE = Regex("^[a-z0-9][a-z0-9-]{2,39}\\.(jpg|png|webp)$")
        private val ASSET_PATH = Regex("^assets/[A-Za-z0-9._/-]{1,120}$")
        private val WALL_TYPES = listOf("jpg" to "image/jpeg", "png" to "image/png", "webp" to "image/webp")
        private val UPLOAD_TYPES = setOf("image/jpeg", "image/jpg", "image/png", "image/webp")
        private const val CSP = "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; font-src 'self' data:"
    }
}

/**
 * Minimal JSON reader/writer so the remote server core needs nothing beyond the Kotlin stdlib and the JDK
 * (org.json is an Android stub on the host JVM). Handles the request/response shapes this server uses.
 */
object RemoteJson {
    fun parse(text: String): Any? {
        val p = Parser(text)
        val v = p.value(0)
        p.skipWs()
        if (p.i != text.length) throw IllegalArgumentException("trailing characters")
        return v
    }

    fun stringify(value: Any?): String = StringBuilder().also { write(it, value) }.toString()

    private fun write(sb: StringBuilder, v: Any?) {
        when (v) {
            null -> sb.append("null")
            is Boolean -> sb.append(if (v) "true" else "false")
            is Int, is Long -> sb.append(v.toString())
            is Double -> if (v.isNaN() || v.isInfinite()) sb.append("null") else if (v == Math.floor(v) && Math.abs(v) < 1e15) sb.append(v.toLong().toString()) else sb.append(v.toString())
            is Float -> write(sb, v.toDouble())
            is Number -> sb.append(v.toString())
            is String -> writeString(sb, v)
            is Map<*, *> -> {
                sb.append('{')
                var first = true
                for ((k, value) in v) {
                    if (!first) sb.append(',')
                    first = false
                    writeString(sb, k.toString())
                    sb.append(':')
                    write(sb, value)
                }
                sb.append('}')
            }
            is Iterable<*> -> {
                sb.append('[')
                var first = true
                for (item in v) {
                    if (!first) sb.append(',')
                    first = false
                    write(sb, item)
                }
                sb.append(']')
            }
            is Array<*> -> write(sb, v.toList())
            else -> writeString(sb, v.toString())
        }
    }

    private fun writeString(sb: StringBuilder, s: String) {
        sb.append('"')
        for (ch in s) {
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                else -> if (ch < ' ') sb.append("\\u").append(ch.code.toString(16).padStart(4, '0')) else sb.append(ch)
            }
        }
        sb.append('"')
    }

    private class Parser(val s: String) {
        var i = 0

        fun skipWs() {
            while (i < s.length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++
        }

        fun value(depth: Int): Any? {
            if (depth > 12) throw IllegalArgumentException("too deep")
            skipWs()
            if (i >= s.length) throw IllegalArgumentException("unexpected end")
            return when (val c = s[i]) {
                '{' -> obj(depth + 1)
                '[' -> arr(depth + 1)
                '"' -> str()
                't' -> literal("true", true)
                'f' -> literal("false", false)
                'n' -> literal("null", null)
                else -> if (c == '-' || c in '0'..'9') num() else throw IllegalArgumentException("unexpected character")
            }
        }

        private fun literal(word: String, v: Any?): Any? {
            if (!s.startsWith(word, i)) throw IllegalArgumentException("bad literal")
            i += word.length
            return v
        }

        private fun obj(depth: Int): Map<String, Any?> {
            val out = LinkedHashMap<String, Any?>()
            i++
            skipWs()
            if (i < s.length && s[i] == '}') {
                i++
                return out
            }
            while (true) {
                skipWs()
                if (i >= s.length || s[i] != '"') throw IllegalArgumentException("expected key")
                val k = str()
                skipWs()
                if (i >= s.length || s[i] != ':') throw IllegalArgumentException("expected colon")
                i++
                out[k] = value(depth)
                skipWs()
                if (i >= s.length) throw IllegalArgumentException("unterminated object")
                when (s[i]) {
                    ',' -> i++
                    '}' -> {
                        i++
                        return out
                    }
                    else -> throw IllegalArgumentException("expected comma")
                }
            }
        }

        private fun arr(depth: Int): List<Any?> {
            val out = ArrayList<Any?>()
            i++
            skipWs()
            if (i < s.length && s[i] == ']') {
                i++
                return out
            }
            while (true) {
                out.add(value(depth))
                skipWs()
                if (i >= s.length) throw IllegalArgumentException("unterminated array")
                when (s[i]) {
                    ',' -> i++
                    ']' -> {
                        i++
                        return out
                    }
                    else -> throw IllegalArgumentException("expected comma")
                }
            }
        }

        private fun str(): String {
            i++
            val sb = StringBuilder()
            while (i < s.length) {
                val c = s[i++]
                when (c) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        if (i >= s.length) throw IllegalArgumentException("bad escape")
                        when (val e = s[i++]) {
                            '"', '\\', '/' -> sb.append(e)
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'u' -> {
                                if (i + 4 > s.length) throw IllegalArgumentException("bad unicode")
                                val hex = s.substring(i, i + 4)
                                sb.append(hex.toInt(16).toChar())
                                i += 4
                            }
                            else -> throw IllegalArgumentException("bad escape")
                        }
                    }
                    else -> sb.append(c)
                }
            }
            throw IllegalArgumentException("unterminated string")
        }

        private fun num(): Number {
            val start = i
            if (s[i] == '-') i++
            while (i < s.length && s[i] in '0'..'9') i++
            var isDouble = false
            if (i < s.length && s[i] == '.') {
                isDouble = true
                i++
                while (i < s.length && s[i] in '0'..'9') i++
            }
            if (i < s.length && (s[i] == 'e' || s[i] == 'E')) {
                isDouble = true
                i++
                if (i < s.length && (s[i] == '+' || s[i] == '-')) i++
                while (i < s.length && s[i] in '0'..'9') i++
            }
            val raw = s.substring(start, i)
            return if (isDouble) raw.toDouble() else raw.toLongOrNull() ?: raw.toDouble()
        }
    }
}
