#!/usr/bin/env python3
"""Minimal static server for the HY300 OS OTA release directory.

Serves latest.json, versioned APKs and a tiny index.html on 0.0.0.0:8000 (the exe.dev VM HTTPS proxy
forwards https://<vm>.exe.xyz/ here). No auth, no writes, no directory listings, no secrets.
Installed on the VM by scripts/publish-update.sh as /usr/local/bin/hy300-os-releases-server.py.
"""
import http.server
import os
import sys
from functools import partial

ROOT = os.environ.get("HY300_RELEASES_DIR", "/srv/hy300-os-releases")
ALLOWED = {".json", ".apk", ".html", ".txt"}
TYPES = {
    ".json": "application/json; charset=utf-8",
    ".apk": "application/vnd.android.package-archive",
    ".html": "text/html; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = "hy300-os-releases"
    sys_version = ""

    def _rel(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        return "/index.html" if path in ("", "/") else path

    def _allowed(self):
        rel = self._rel()
        if rel == "/index.html":
            return True
        name = os.path.basename(rel)
        if not name or name.startswith(".") or "/" in rel.strip("/"):
            return False
        return os.path.splitext(name)[1].lower() in ALLOWED

    def do_GET(self):
        if not self._allowed():
            self.send_error(404, "Not found")
            return
        super().do_GET()

    def do_HEAD(self):
        if not self._allowed():
            self.send_error(404, "Not found")
            return
        super().do_HEAD()

    def guess_type(self, path):
        ext = os.path.splitext(path)[1].lower()
        return TYPES.get(ext) or super().guess_type(path)

    def end_headers(self):
        rel = self._rel()
        if rel.endswith(".apk"):
            self.send_header("Cache-Control", "public, max-age=300")
        else:
            self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404, "Not found")
        return None


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    os.makedirs(ROOT, exist_ok=True)
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(("0.0.0.0", port), partial(Handler, directory=ROOT))
    print(f"hy300-os-releases: serving {ROOT} on 0.0.0.0:{port}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
