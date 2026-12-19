import app.hy300.os.UpdateCore;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import org.json.JSONObject;

/** Host-JVM test for UpdateCore (manifest parsing, URL/fingerprint validation, SHA-256). */
public class UpdateCoreTest {
    private static int checks = 0;
    private static int failures = 0;

    private static void ok(boolean cond, String msg) {
        checks++;
        if (cond) {
            System.out.println("  \u2713 " + msg);
        } else {
            failures++;
            System.out.println("  \u2717 " + msg);
        }
    }

    private static String manifest(String code, String name, String url, String sha, String size) {
        return "{\"versionCode\":" + code + ",\"versionName\":\"" + name + "\",\"apk\":\"hy300-os-" + name + ".apk\","
                + "\"url\":\"" + url + "\",\"sha256\":\"" + sha + "\",\"size\":" + size
                + ",\"publishedAt\":\"2026-12-19T05:30:00Z\",\"notes\":\"  Small fixes and a calmer Remote.  \"}";
    }

    public static void main(String[] args) throws Exception {
        UpdateCore core = UpdateCore.INSTANCE;
        String goodSha = "3f6c0d1a9b7e4c25a8d1f0e6b9c47a2d8e5f1b3c6d9a0e2f4b7c8d1a3e5f7b9c";
        String goodUrl = "https://hy300-os-releases.exe.xyz/hy300-os-0.3.1.apk";

        // SHA-256
        ok(core.sha256Hex("abc".getBytes(StandardCharsets.UTF_8)).equals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"), "sha256Hex(\"abc\") matches NIST vector");
        Path tmp = Files.createTempFile("hy300-update-test", ".apk");
        try {
            Files.write(tmp, "abc".getBytes(StandardCharsets.UTF_8));
            ok(core.sha256File(tmp.toFile()).equals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"), "sha256File matches NIST vector");
            Files.write(tmp, new byte[70000]);
            ok(core.sha256File(tmp.toFile()).length() == 64, "sha256File handles multi-buffer files");
        } finally {
            Files.deleteIfExists(tmp);
        }

        // URL + fingerprint validation
        ok(core.isValidUpdateUrl(goodUrl), "https APK URL accepted");
        ok(!core.isValidUpdateUrl("http://hy300-os-releases.exe.xyz/hy300-os-0.3.1.apk"), "plain http APK URL rejected");
        ok(!core.isValidUpdateUrl("ftp://example.com/a.apk"), "ftp URL rejected");
        ok(!core.isValidUpdateUrl(""), "empty URL rejected");
        ok(!core.isValidUpdateUrl("https://example.com/a b.apk"), "URL with whitespace rejected");
        char[] longTail = new char[2100];
        Arrays.fill(longTail, 'a');
        ok(!core.isValidUpdateUrl("https://example.com/" + new String(longTail)), "overlong URL rejected");
        ok(core.isSha256Hex(goodSha), "lowercase 64-hex fingerprint accepted");
        ok(core.isSha256Hex(goodSha.toUpperCase()), "uppercase 64-hex fingerprint accepted");
        ok(!core.isSha256Hex(goodSha.substring(1)), "63-hex fingerprint rejected");
        ok(!core.isSha256Hex("z".repeat(64)), "non-hex fingerprint rejected");

        // available
        JSONObject r = core.parseManifest(manifest("4", "0.3.1", goodUrl, goodSha.toUpperCase(), "381440"), 3, "0.3.0");
        ok(r.getString("status").equals("available"), "newer manifest -> available");
        ok(r.getJSONObject("current").getInt("versionCode") == 3 && r.getJSONObject("current").getString("versionName").equals("0.3.0"), "current version echoed");
        JSONObject latest = r.getJSONObject("latest");
        ok(latest.getInt("versionCode") == 4 && latest.getString("versionName").equals("0.3.1"), "latest version fields parsed");
        ok(latest.getString("url").equals(goodUrl), "latest url parsed");
        ok(latest.getString("sha256").equals(goodSha), "latest sha256 normalised to lowercase");
        ok(latest.getLong("size") == 381440L, "latest size parsed");
        ok(latest.getString("notes").equals("Small fixes and a calmer Remote."), "notes trimmed");
        ok(!r.has("error"), "no error key when available");

        // up_to_date (same or older, or current newer)
        JSONObject same = core.parseManifest(manifest("3", "0.3.0", goodUrl, goodSha, "383209"), 3, "0.3.0");
        ok(same.getString("status").equals("up_to_date"), "same versionCode -> up_to_date");
        ok(!same.has("latest") && !same.has("error"), "up_to_date omits latest and error");
        ok(core.parseManifest(manifest("2", "0.2.0", goodUrl, goodSha, "371008"), 3, "0.3.0").getString("status").equals("up_to_date"), "older versionCode -> up_to_date");
        ok(core.parseManifest(manifest("4", "0.3.1", goodUrl, goodSha, "1"), 0, "0.0.1").getString("status").equals("available"), "fresh install (code 0) sees updates");

        // missing size
        JSONObject noSize = core.parseManifest("{\"versionCode\":4,\"versionName\":\"0.3.1\",\"apk\":\"a.apk\",\"url\":\"" + goodUrl + "\",\"sha256\":\"" + goodSha + "\",\"notes\":\"x\"}", 3, "0.3.0");
        ok(noSize.getString("status").equals("available") && noSize.getJSONObject("latest").getLong("size") == 0L, "missing size -> available with size 0");

        JSONObject noNotes = core.parseManifest("{\"versionCode\":4,\"versionName\":\"0.3.1\",\"apk\":\"a.apk\",\"url\":\"" + goodUrl + "\",\"sha256\":\"" + goodSha + "\"}", 3, "0.3.0");
        ok(noNotes.getString("status").equals("available") && noNotes.getJSONObject("latest").getString("notes").isEmpty(), "missing notes -> available with empty notes");

        // malformed / hostile manifests -> plain error with current version
        String[] bad = {
            "not json",
            "",
            manifest("0", "0.3.1", goodUrl, goodSha, "100"),
            manifest("-2", "0.3.1", goodUrl, goodSha, "100"),
            manifest("4", "", goodUrl, goodSha, "100"),
            manifest("4", "0.3.1", "http://hy300-os-releases.exe.xyz/a.apk", goodSha, "100"),
            manifest("4", "0.3.1", "file:///sdcard/a.apk", goodSha, "100"),
            manifest("4", "0.3.1", goodUrl, "abc", "100"),
            "{}",
        };
        for (int i = 0; i < bad.length; i++) {
            JSONObject e = core.parseManifest(bad[i], 3, "0.3.0");
            boolean okErr = e.getString("status").equals("error") && e.has("error") && e.getJSONObject("current").getInt("versionCode") == 3
                    && e.getJSONObject("current").getString("versionName").equals("0.3.0") && !e.has("latest");
            ok(okErr, "invalid manifest #" + (i + 1) + " -> plain error with current version");
        }

        // real published manifest, when supplied
        if (args.length > 0) {
            String real = Files.readString(Path.of(args[0]));
            JSONObject fromV2 = core.parseManifest(real, 2, "0.2.0");
            ok(fromV2.getString("status").equals("available"), "published latest.json: v0.2.0 (code 2) sees " + fromV2.optJSONObject("latest"));
            JSONObject fromV3 = core.parseManifest(real, 3, "0.3.0");
            ok(fromV3.getString("status").equals("up_to_date") || fromV3.getJSONObject("latest").getInt("versionCode") > 3, "published latest.json: v0.3.0 parsed cleanly (status " + fromV3.getString("status") + ")");
            ok(core.isValidUpdateUrl(fromV2.getJSONObject("latest").getString("url")), "published latest.json: APK URL is https");
            ok(core.isSha256Hex(fromV2.getJSONObject("latest").getString("sha256")), "published latest.json: sha256 is 64 hex");
        }

        System.out.println((failures == 0 ? "UpdateCoreTest: all " + checks + " checks passed" : "UpdateCoreTest: " + failures + " of " + checks + " checks FAILED"));
        System.exit(failures == 0 ? 0 : 1);
    }
}
