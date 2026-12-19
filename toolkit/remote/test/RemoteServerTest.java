import app.hy300.os.DispatchResult;
import app.hy300.os.RemoteHost;
import app.hy300.os.RemoteJson;
import app.hy300.os.RemoteServer;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Host-JVM test for the real RemoteServer.kt handler (compiled by Gradle; run with toolkit/remote/test/run-host-test.sh).
 * Exercises auth, asset serving, state JSON, command validation/normalization, upload sniffing, the photo ring,
 * wall serving/caching, limits, traversal rejection and clean shutdown over real HTTP on 127.0.0.1.
 */
public class RemoteServerTest {
    static final String TOKEN = "testtoken0123456789abcdef01234567";
    static final String HTML = "<!doctype html><title>HY300 Remote</title><div id=app></div>";
    static final String JS = "console.log('remote');";
    static final byte[] JPEG = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 16, 'J', 'F', 'I', 'F', 0, 0, 1, 2, 3, 4};
    static final byte[] PNG = new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 1, 2, 3};
    static final byte[] WEBP = new byte[]{'R', 'I', 'F', 'F', 20, 0, 0, 0, 'W', 'E', 'B', 'P', 'V', 'P', '8', ' ', 1, 2, 3, 4};

    static int passed = 0;
    static final List<String> failures = new ArrayList<>();

    static void check(boolean cond, String msg) {
        if (cond) {
            passed++;
            System.out.println("  ok   " + msg);
        } else {
            failures.add(msg);
            System.out.println("  FAIL " + msg);
        }
    }

    static class FakeHost implements RemoteHost {
        final File wallDir;
        final List<String> dispatched = new ArrayList<>();
        final List<String> powerCalls = new ArrayList<>();
        volatile DispatchResult next = new DispatchResult(true, false, false, null);
        volatile DispatchResult nextPower = new DispatchResult(true, false, false, null);
        volatile String powerJson = "{\"state\":\"awake\",\"awake\":true,\"canWrite\":true,\"canShutOff\":true,\"canWake\":true,\"method\":\"standby\"}";
        volatile String launcher = "{\"theme\":\"aurora\",\"route\":\"home\",\"deviceName\":\"HY300 Projector\"}";
        volatile boolean foreground = true;
        final List<String> logs = new ArrayList<>();

        FakeHost(File wallDir) {
            this.wallDir = wallDir;
        }

        public String getToken() {
            return TOKEN;
        }

        public Map<String, Object> deviceInfo() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("model", "HY300 Pro");
            m.put("manufacturer", "Magcubic");
            m.put("sdk", 34);
            m.put("release", "14");
            m.put("appVersion", "0.6.1-test");
            return m;
        }

        public List<Map<String, String>> addresses() {
            List<Map<String, String>> out = new ArrayList<>();
            Map<String, String> ts = new LinkedHashMap<>();
            ts.put("ip", "100.64.0.12");
            ts.put("kind", "tailscale");
            ts.put("iface", "tun0");
            out.add(ts);
            Map<String, String> wifi = new LinkedHashMap<>();
            wifi.put("ip", "192.168.1.48");
            wifi.put("kind", "wifi");
            wifi.put("iface", "wlan0");
            out.add(wifi);
            return out;
        }

        public List<Map<String, Object>> apps() {
            List<Map<String, Object>> out = new ArrayList<>();
            Map<String, Object> a = new LinkedHashMap<>();
            a.put("pkg", "com.google.android.youtube.tv");
            a.put("label", "YouTube");
            a.put("isSystem", false);
            a.put("isTv", true);
            out.add(a);
            return out;
        }

        public String launcherState() {
            return launcher;
        }

        public InputStream openAsset(String rel) {
            if (rel.equals("remote/index.html")) return new ByteArrayInputStream(HTML.getBytes(StandardCharsets.UTF_8));
            if (rel.equals("remote/assets/app.js")) return new ByteArrayInputStream(JS.getBytes(StandardCharsets.UTF_8));
            return null;
        }

        public File wallDir() {
            return wallDir;
        }

        public boolean isForeground() {
            return foreground;
        }

        public Object powerState() {
            try {
                return RemoteJson.INSTANCE.parse(powerJson);
            } catch (Exception e) {
                return null;
            }
        }

        public DispatchResult performPower(String type) {
            powerCalls.add(type);
            return nextPower;
        }

        public DispatchResult dispatch(String commandJson) {
            dispatched.add(commandJson);
            return next;
        }

        public void log(String level, String message) {
            logs.add(level + ":" + message);
        }
    }

    static HttpClient client;
    static RemoteServer server;
    static FakeHost host;
    static File tmp;

    static HttpResponse<String> get(String path, String auth) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + server.getBoundPort() + path)).GET().timeout(Duration.ofSeconds(5));
        if (auth != null) b.header("Authorization", auth);
        return client.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    static HttpResponse<String> postJson(String path, String json, String auth) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + server.getBoundPort() + path))
                .POST(HttpRequest.BodyPublishers.ofString(json)).header("Content-Type", "application/json").timeout(Duration.ofSeconds(5));
        if (auth != null) b.header("Authorization", auth);
        return client.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    static HttpResponse<byte[]> postBytes(String path, byte[] body, String contentType, String auth) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + server.getBoundPort() + path))
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).header("Content-Type", contentType).timeout(Duration.ofSeconds(5));
        if (auth != null) b.header("Authorization", auth);
        return client.send(b.build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    static String raw(String request) throws Exception {
        try (Socket s = new Socket("127.0.0.1", server.getBoundPort())) {
            s.setSoTimeout(5000);
            OutputStream out = s.getOutputStream();
            out.write(request.getBytes(StandardCharsets.ISO_8859_1));
            out.flush();
            byte[] buf = new byte[4096];
            StringBuilder sb = new StringBuilder();
            int n;
            while ((n = s.getInputStream().read(buf)) > 0) sb.append(new String(buf, 0, n, StandardCharsets.ISO_8859_1));
            return sb.toString();
        }
    }

    static String field(String json, String key) {
        int i = json.indexOf("\"" + key + "\":");
        if (i < 0) return null;
        int start = i + key.length() + 3;
        char c = json.charAt(start);
        if (c == '"') {
            int end = json.indexOf('"', start + 1);
            return json.substring(start + 1, end);
        }
        int end = start;
        while (end < json.length() && ",}]".indexOf(json.charAt(end)) < 0) end++;
        return json.substring(start, end);
    }

    public static void main(String[] args) throws Exception {
        tmp = Files.createTempDirectory("hy300-remote-test").toFile();
        client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        host = new FakeHost(tmp);
        server = new RemoteServer(host, 0);
        String bearer = "Bearer " + TOKEN;

        System.out.println("start");
        check(server.start(), "server binds an ephemeral port");
        int port = server.getBoundPort();
        check(port > 0 && server.isRunning(), "server reports running on port " + port);
        check(server.start(), "start() is idempotent");

        // ---- auth
        System.out.println("auth");
        HttpResponse<String> r = get("/", null);
        check(r.statusCode() == 401 && r.body().contains("unauthorized"), "GET / without token → 401");
        r = get("/?t=wrong", null);
        check(r.statusCode() == 401, "wrong query token → 401");
        r = get("/", "Bearer wrong");
        check(r.statusCode() == 401, "wrong bearer token → 401");
        r = get("/?t=" + TOKEN, null);
        check(r.statusCode() == 200 && r.headers().firstValue("Content-Type").orElse("").startsWith("text/html"), "GET /?t=token serves the page");
        check(r.body().contains("HY300 Remote"), "page body comes from the bundled asset");
        check(r.headers().firstValue("Content-Security-Policy").orElse("").contains("default-src 'none'"), "page carries a strict CSP");
        check(r.headers().firstValue("Cache-Control").orElse("").equals("no-store"), "page is not cached");
        r = get("/", bearer);
        check(r.statusCode() == 200, "Authorization: Bearer token works");

        // ---- assets + path safety
        System.out.println("assets");
        r = get("/assets/app.js?t=" + TOKEN, null);
        check(r.statusCode() == 200 && r.body().equals(JS) && r.headers().firstValue("Content-Type").orElse("").startsWith("text/javascript"), "/assets/* served with mime type");
        check(get("/assets/missing.js?t=" + TOKEN, null).statusCode() == 404, "missing asset → 404");
        check(get("/assets/../index.html?t=" + TOKEN, null).statusCode() == 400, "path traversal in /assets rejected");
        check(get("/assets/%2e%2e/index.html?t=" + TOKEN, null).statusCode() == 400, "encoded traversal rejected");
        check(get("/etc/passwd?t=" + TOKEN, null).statusCode() == 404, "unknown path → 404");
        check(get("/api/wall/../../etc/passwd?t=" + TOKEN, null).statusCode() == 400, "traversal in wall id rejected");
        check(get("/index.html?t=" + TOKEN, null).statusCode() == 200, "GET /index.html serves the page");

        // ---- state
        System.out.println("state");
        r = get("/api/state", bearer);
        check(r.statusCode() == 200, "GET /api/state → 200");
        String st = r.body();
        check(field(st, "ok").equals("true") && field(st, "running").equals("true") && field(st, "foreground").equals("true"), "state reports ok/running/foreground");
        check(field(st, "model").equals("HY300 Pro"), "state includes device model");
        check(st.contains("\"urls\":[\"http://100.64.0.12:" + port + "/?t=" + TOKEN + "\",\"http://192.168.1.48:" + port + "/?t=" + TOKEN + "\"]"), "state lists tailnet-first URLs with the token");
        check(st.contains("\"kind\":\"tailscale\"") && st.contains("\"kind\":\"wifi\""), "state includes tagged addresses");
        check(st.contains("\"label\":\"YouTube\""), "state includes installed apps");
        check(st.contains("\"launcher\":{") && st.contains("\"route\":\"home\""), "state embeds the launcher-reported state");
        check(st.contains("\"power\":{") && st.contains("\"state\":\"awake\"") && st.contains("\"method\":\"standby\""), "state includes live power {state, method}");
        host.powerJson = "{\"state\":\"asleep\",\"awake\":false,\"canWrite\":true,\"canShutOff\":true,\"canWake\":true,\"method\":\"standby\"}";
        check(get("/api/state?t=" + TOKEN, null).body().contains("\"state\":\"asleep\""), "state reports power asleep live");
        host.powerJson = "{\"state\":\"awake\",\"awake\":true,\"canWrite\":true,\"canShutOff\":true,\"canWake\":true,\"method\":\"standby\"}";
        host.launcher = "not json";
        r = get("/api/state?t=" + TOKEN, null);
        check(r.statusCode() == 200 && r.body().contains("\"launcher\":null"), "malformed launcher state falls back to null");
        host.launcher = "{\"theme\":\"ember\",\"route\":\"settings\"}";
        host.foreground = false;
        check(get("/api/state?t=" + TOKEN, null).body().contains("\"foreground\":false"), "state reports foreground honestly");
        host.foreground = true;

        // ---- commands
        System.out.println("commands");
        host.dispatched.clear();
        r = postJson("/api/command", "{\"type\":\"announce\",\"text\":\"Pizza is here.\"}", bearer);
        check(r.statusCode() == 200 && r.body().contains("\"ok\":true"), "announce → ok");
        check(host.dispatched.size() == 1 && host.dispatched.get(0).equals("{\"type\":\"announce\",\"text\":\"Pizza is here.\"}"), "announce forwarded verbatim to the WebView host");
        host.dispatched.clear();
        postJson("/api/command", "{\"type\":\"launchApp\",\"pkg\":\"com.google.android.youtube.tv\"}", bearer);
        check(host.dispatched.size() == 1 && host.dispatched.get(0).contains("\"pkg\":\"com.google.android.youtube.tv\""), "launchApp forwarded");
        postJson("/api/command", "{\"type\":\"navigate\",\"route\":\"mirror\",\"params\":{\"guide\":\"iphone\",\"bad\":5,\"x\":{\"a\":1}}}", bearer);
        check(host.dispatched.get(1).equals("{\"type\":\"navigate\",\"route\":\"mirror\",\"params\":{\"guide\":\"iphone\"}}"), "navigate keeps only string params");
        postJson("/api/command", "{\"type\":\"setBrightness\",\"v\":1.7}", bearer);
        check(host.dispatched.get(2).equals("{\"type\":\"setBrightness\",\"v\":1}"), "setBrightness clamps to 0..1");
        postJson("/api/command", "{\"type\":\"setVolume\",\"v\":-0.4}", bearer);
        check(host.dispatched.get(3).equals("{\"type\":\"setVolume\",\"v\":0}"), "setVolume clamps to 0..1");
        postJson("/api/command", "{\"type\":\"setTheme\",\"id\":\"ember\"}", bearer);
        check(host.dispatched.get(4).equals("{\"type\":\"setTheme\",\"id\":\"ember\"}"), "setTheme forwarded");
        postJson("/api/command", "{\"type\":\"openUrl\",\"url\":\"https://youtube.com/watch?v=abc\"}", bearer);
        check(host.dispatched.get(5).contains("https://youtube.com/watch?v=abc"), "openUrl forwarded");
        postJson("/api/command", "{\"type\":\"home\"}", bearer);
        check(host.dispatched.get(6).equals("{\"type\":\"home\"}"), "home forwarded");
        host.dispatched.clear();
        host.powerCalls.clear();
        host.nextPower = new DispatchResult(true, false, false, null);
        r = postJson("/api/command", "{\"type\":\"powerOff\"}", bearer);
        check(r.statusCode() == 200 && r.body().contains("\"ok\":true") && r.body().contains("\"type\":\"powerOff\""), "powerOff → ok");
        check(host.powerCalls.size() == 1 && host.powerCalls.get(0).equals("powerOff") && host.dispatched.isEmpty(), "powerOff runs natively, not through the WebView");
        host.nextPower = new DispatchResult(true, false, true, null);
        r = postJson("/api/command", "{\"type\":\"powerOn\"}", bearer);
        check(r.statusCode() == 200 && r.body().contains("\"ok\":true") && host.powerCalls.size() == 2 && host.powerCalls.get(1).equals("powerOn") && host.dispatched.isEmpty(), "powerOn runs natively, not through the WebView");
        check(r.body().contains("\"broughtToFront\":true"), "powerOn response carries broughtToFront");
        host.nextPower = new DispatchResult(false, false, false, "Power control isn't set up yet.");
        r = postJson("/api/command", "{\"type\":\"powerOff\"}", bearer);
        check(r.statusCode() == 200 && r.body().contains("\"ok\":false") && r.body().contains("Power control isn't set up yet."), "power refusal surfaces as ok:false with the plain error");
        host.nextPower = new DispatchResult(true, false, false, null);
        check(postJson("/api/command", "{\"type\":\"powerOff\"}", null).statusCode() == 401, "powerOff without token → 401");
        check(postJson("/api/command", "{bad", bearer).statusCode() == 400, "malformed JSON → 400");
        check(postJson("/api/command", "{\"type\":\"evil\"}", bearer).statusCode() == 400, "unknown command type → 400");
        check(postJson("/api/command", "{\"type\":\"launchApp\"}", bearer).statusCode() == 400, "missing pkg → 400");
        check(postJson("/api/command", "{\"type\":\"launchApp\",\"pkg\":\"../../x\"}", bearer).statusCode() == 400, "bad pkg → 400");
        check(postJson("/api/command", "{\"type\":\"openUrl\",\"url\":\"javascript:alert(1)\"}", bearer).statusCode() == 400, "non-http url → 400");
        check(postJson("/api/command", "{\"type\":\"setTheme\",\"id\":\"purple\"}", bearer).statusCode() == 400, "unknown theme → 400");
        check(postJson("/api/command", "{\"type\":\"navigate\",\"route\":\"evil\"}", bearer).statusCode() == 400, "unknown route → 400");
        check(postJson("/api/command", "{\"type\":\"announce\",\"text\":\"   \"}", bearer).statusCode() == 400, "empty announce → 400");
        StringBuilder big = new StringBuilder("{\"type\":\"announce\",\"text\":\"");
        for (int i = 0; i < 70000; i++) big.append('x');
        big.append("\"}");
        check(postJson("/api/command", big.toString(), bearer).statusCode() == 413, ">64KB command → 413");
        check(postJson("/api/command", "{\"type\":\"home\"}", null).statusCode() == 401, "command without token → 401");

        host.next = new DispatchResult(false, false, false, "launcher unavailable");
        r = postJson("/api/command", "{\"type\":\"home\"}", bearer);
        check(r.statusCode() == 200 && r.body().contains("\"ok\":false") && r.body().contains("launcher unavailable"), "host refusal surfaces as ok:false with the error");
        host.next = new DispatchResult(true, true, true, null);
        r = postJson("/api/command", "{\"type\":\"home\"}", bearer);
        check(r.body().contains("\"queued\":true") && r.body().contains("\"broughtToFront\":true"), "queued + bring-to-front result passes through");
        host.next = new DispatchResult(true, false, false, null);

        // ---- upload + wall + ring
        System.out.println("upload + wall");
        host.dispatched.clear();
        HttpResponse<byte[]> up = postBytes("/api/upload", JPEG, "image/jpeg", bearer);
        check(up.statusCode() == 200, "JPEG upload → 200");
        String upBody = new String(up.body(), StandardCharsets.UTF_8);
        String id = field(upBody, "id");
        String url = field(upBody, "url");
        check(field(upBody, "ok").equals("true") && id != null && url.equals("/api/wall/" + id), "upload returns {ok, url:/api/wall/<id>}");
        check(field(upBody, "ext").equals("jpg"), "extension from magic bytes");
        String uploadShow = "{\"type\":\"showPhoto\",\"id\":\"" + id + "\",\"url\":\"http://127.0.0.1:" + port + "/api/wall/" + id + ".jpg?t=" + TOKEN + "\"}";
        check(host.dispatched.size() == 1 && host.dispatched.get(0).equals(uploadShow), "upload dispatches the normalized loopback showPhoto command (got " + host.dispatched.get(0) + ")");
        File onDisk = new File(tmp, id + ".jpg");
        check(onDisk.isFile() && onDisk.length() == JPEG.length, "photo saved in app-private wall dir");

        r = get("/api/wall/" + id + "?t=" + TOKEN, null);
        check(r.statusCode() == 200 && r.headers().firstValue("Content-Type").orElse("").equals("image/jpeg"), "GET /api/wall/<id> serves image/jpeg");
        check(r.headers().firstValue("Cache-Control").orElse("").contains("immutable"), "wall photo is cached immutably");
        HttpResponse<byte[]> wall = client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/wall/" + id + "?t=" + TOKEN)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        check(Arrays.equals(wall.body(), JPEG), "raw wall bytes match");
        String etag = wall.headers().firstValue("ETag").orElse("");
        check(etag.equals("\"" + id + "\""), "wall photo has an ETag");
        HttpResponse<String> cached = client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/wall/" + id + "?t=" + TOKEN)).header("If-None-Match", etag).GET().build(), HttpResponse.BodyHandlers.ofString());
        check(cached.statusCode() == 304, "If-None-Match → 304");
        check(get("/api/wall/" + id + ".jpg?t=" + TOKEN, null).statusCode() == 200, "wall URL with extension also resolves");
        check(get("/api/wall/doesnotexist?t=" + TOKEN, null).statusCode() == 404, "missing wall photo → 404");

        host.dispatched.clear();
        postJson("/api/command", "{\"type\":\"showPhoto\",\"url\":\"/api/wall/" + id + "\"}", bearer);
        String wantShow = "{\"type\":\"showPhoto\",\"id\":\"" + id + "\",\"url\":\"http://127.0.0.1:" + port + "/api/wall/" + id + ".jpg?t=" + TOKEN + "\"}";
        check(host.dispatched.get(0).equals(wantShow), "showPhoto normalizes the id to the projector's own loopback URL (got " + host.dispatched.get(0) + ")");
        check(postJson("/api/command", "{\"type\":\"showPhoto\",\"url\":\"/api/wall/nope123\"}", bearer).statusCode() == 400, "showPhoto for a missing photo → 400");
        host.dispatched.clear();
        postJson("/api/command", "{\"type\":\"showPhoto\",\"url\":\"/api/wall/" + id + ".jpg\"}", bearer);
        check(host.dispatched.size() == 1 && host.dispatched.get(0).equals(wantShow), "showPhoto accepts /api/wall/<id>.jpg and normalizes it");
        host.dispatched.clear();
        postJson("/api/command", "{\"type\":\"showPhoto\",\"url\":\"http://127.0.0.1:" + port + "/api/wall/" + id + ".jpg?t=" + TOKEN + "\"}", bearer);
        check(host.dispatched.size() == 1 && host.dispatched.get(0).equals(wantShow), "showPhoto accepts the absolute loopback URL");
        host.dispatched.clear();
        postJson("/api/command", "{\"type\":\"showPhoto\",\"id\":\"" + id + "\"}", bearer);
        check(host.dispatched.size() == 1 && host.dispatched.get(0).equals(wantShow), "showPhoto accepts a bare id");

        check(postBytes("/api/upload", PNG, "image/png", bearer).statusCode() == 200, "PNG upload accepted");
        check(field(new String(postBytes("/api/upload", WEBP, "image/webp", bearer).body(), StandardCharsets.UTF_8), "ext").equals("webp"), "WebP upload accepted");
        check(postBytes("/api/upload", JPEG, "image/gif", bearer).statusCode() == 415, "content-type image/gif → 415");
        check(postBytes("/api/upload", "hello".getBytes(StandardCharsets.UTF_8), "image/jpeg", bearer).statusCode() == 415, "non-image bytes with image/jpeg type → 415");
        check(postBytes("/api/upload", new byte[0], "image/jpeg", bearer).statusCode() == 400, "empty upload → 400");
        check(postBytes("/api/upload", JPEG, "image/jpeg", null).statusCode() == 401, "upload without token → 401");
        String rawBig = raw("POST /api/upload?t=" + TOKEN + " HTTP/1.1\r\nHost: x\r\nContent-Type: image/jpeg\r\nContent-Length: 13631488\r\n\r\n");
        check(rawBig.startsWith("HTTP/1.1 413"), "Content-Length over 12 MB → 413 before reading");

        // ring: 23 uploads total → only the newest 20 remain
        host.dispatched.clear();
        for (int i = 0; i < 23; i++) {
            byte[] img = new byte[JPEG.length + 1];
            System.arraycopy(JPEG, 0, img, 0, JPEG.length);
            img[JPEG.length] = (byte) i;
            check(postBytes("/api/upload", img, "image/jpeg", bearer).statusCode() == 200, "ring upload " + (i + 1));
            Thread.sleep(4);
        }
        File[] files = tmp.listFiles((d, name) -> name.endsWith(".jpg") || name.endsWith(".png") || name.endsWith(".webp") || name.endsWith(".tmp"));
        int jpg = 0;
        for (File f : files != null ? files : new File[0]) if (!f.getName().endsWith(".tmp")) jpg++;
        check(jpg == 20, "photo ring keeps the newest 20 (found " + jpg + ")");
        check(!onDisk.exists(), "the oldest upload was pruned");
        check(host.dispatched.size() == 23 && host.dispatched.get(22).contains("showPhoto"), "every upload dispatches showPhoto");

        // ---- protocol + methods
        System.out.println("protocol");
        String bad = raw("GET / HTTP/1.1\r\nHost: x\r\nBroken\r\n\r\n");
        check(bad.startsWith("HTTP/1.1 400"), "malformed header → 400");
        String longHeader = raw("GET /?t=" + TOKEN + " HTTP/1.1\r\nHost: x\r\nX-Pad: " + "a".repeat(17000) + "\r\n\r\n");
        check(longHeader.startsWith("HTTP/1.1 431"), "oversized headers → 431");
        String noLen = raw("POST /api/command HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer " + TOKEN + "\r\n\r\n");
        check(noLen.startsWith("HTTP/1.1 411"), "POST without Content-Length → 411");
        String chunked = raw("POST /api/command?t=" + TOKEN + " HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n");
        check(chunked.startsWith("HTTP/1.1 411"), "chunked body rejected");
        r = client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/?t=" + TOKEN)).DELETE().build(), HttpResponse.BodyHandlers.ofString());
        check(r.statusCode() == 405 && r.headers().firstValue("Allow").orElse("").contains("POST"), "DELETE → 405 with Allow");
        r = client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/?t=" + TOKEN)).method("HEAD", HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.ofString());
        check(r.statusCode() == 200 && r.body().isEmpty() && r.headers().firstValue("Content-Length").orElse("").equals(String.valueOf(HTML.getBytes(StandardCharsets.UTF_8).length)), "HEAD returns headers only");
        String expect = raw("POST /api/command?t=" + TOKEN + " HTTP/1.1\r\nHost: x\r\nExpect: 100-continue\r\nContent-Type: application/json\r\nContent-Length: 15\r\n\r\n{\"type\":\"home\"}");
        check(expect.startsWith("HTTP/1.1 100 Continue") && expect.contains("HTTP/1.1 200 OK"), "Expect: 100-continue handled (" + expect.replace("\r\n", " | ").substring(0, Math.min(90, expect.length())) + ")");
        check(raw("POST /api/nope?t=" + TOKEN + " HTTP/1.1\r\nHost: x\r\nContent-Length: 0\r\n\r\n").startsWith("HTTP/1.1 404"), "unknown POST path → 404");

        // ---- concurrency
        System.out.println("concurrency");
        ExecutorService pool = Executors.newFixedThreadPool(6);
        List<Future<Integer>> futures = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            futures.add(pool.submit((Callable<Integer>) () -> get("/api/state?t=" + TOKEN, null).statusCode()));
        }
        boolean allOk = true;
        for (Future<Integer> f : futures) allOk &= f.get() == 200;
        pool.shutdown();
        check(allOk, "6 concurrent requests all succeed");

        // ---- shutdown
        System.out.println("shutdown");
        server.stop();
        check(!server.isRunning(), "stop() flips running to false");
        boolean refused;
        try (Socket s = new Socket("127.0.0.1", port)) {
            refused = false;
        } catch (Exception e) {
            refused = true;
        }
        check(refused, "port is closed after stop()");
        check(server.start(), "server can restart");
        check(get("/api/state?t=" + TOKEN, null).statusCode() == 200, "restarted server serves state");
        server.stop();

        // cleanup tmp
        for (File f : tmp.listFiles() != null ? tmp.listFiles() : new File[0]) f.delete();
        tmp.delete();

        System.out.println();
        System.out.println(passed + " passed, " + failures.size() + " failed");
        if (!failures.isEmpty()) {
            for (String f : failures) System.out.println("  FAILED: " + f);
            System.exit(1);
        }
        System.exit(0);
    }
}
