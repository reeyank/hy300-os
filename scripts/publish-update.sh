#!/usr/bin/env bash
# Publish a signed HY300 OS release for in-app OTA updates (Settings → System → Software update).
#
#   bash scripts/publish-update.sh --notes "Faster Home and a calmer Remote."      # build, publish, verify
#   bash scripts/publish-update.sh --skip-build --notes "..."                    # reuse .out/apk/hy300-os-release.apk
#   bash scripts/publish-update.sh --dry-run --notes "..."                       # local manifest only, no upload
#   bash scripts/publish-update.sh --notes-file CHANGELOG.md                     # notes from a file
#
# What it does:
#   1. Builds the signed release APK (through $HEAVY_SH when set) unless --skip-build.
#   2. Reads versionCode/versionName from the APK and checks it is signed with the expected release key.
#   3. Computes size + SHA-256, writes latest.json and a versioned copy hy300-os-<version>.apk.
#   4. Uploads to the release server (atomic temp-then-mv; manifest last).
#   5. Verifies the public URLs with plain curl (HEAD 200, size, sha256, manifest fields).
#   6. Optionally copies the APK to $HY300_DRIVE/releases/hy300-os-release.apk when HY300_DRIVE is set
#      (unless --no-drive).
#
# Defaults target the public HY300 OS release server (VM hy300-os-releases on exe.dev). To self-host:
#   HY300_VM          SSH destination / VM name (default: hy300-os-releases)
#   HY300_PUBLIC_BASE public URL serving the files (default: https://hy300-os-releases.exe.xyz)
#   HY300_REMOTE_DIR  server directory (default: /srv/hy300-os-releases)
#   HY300_SSH_MODE    "exe-dev" (default: ssh exe.dev ssh <vm>) or "direct" (ssh <vm>)
#   HY300_SSH_HOST    host used in exe-dev mode (default: exe.dev)
#   HY300_REMOTE_USER account that owns the server files and runs the service (default: exedev)
#   HY300_CERT_SHA256 expected APK signing certificate SHA-256; set this to your own key's fingerprint
#                      when self-hosting (apksigner verify --print-certs .out/apk/hy300-os-release.apk)
#   HY300_DRIVE       optional folder containing releases/hy300-os-release.apk for a local copy
#   HY300_PUBLISH_WORK staging folder for the manifest and APK copy (default: .out/publish)
#   HEAVY_SH           optional executable wrapper script used for the release build
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VM="${HY300_VM:-hy300-os-releases}"
REMOTE_DIR="${HY300_REMOTE_DIR:-/srv/hy300-os-releases}"
REMOTE_USER="${HY300_REMOTE_USER:-exedev}"
PUBLIC_BASE="${HY300_PUBLIC_BASE:-https://hy300-os-releases.exe.xyz}"
SSH_MODE="${HY300_SSH_MODE:-exe-dev}"
SSH_HOST="${HY300_SSH_HOST:-exe.dev}"
DRIVE_DIR="${HY300_DRIVE:-}"
EXPECTED_CERT="${HY300_CERT_SHA256:-5461e558d23780730236169b9b91dfb75abf622832dca829078a984d4eb0ac73}"
HEAVY="${HEAVY_SH:-}"
WORK="${HY300_PUBLISH_WORK:-$ROOT/.out/publish}"

NOTES=""; NOTES_FILE=""; DRY_RUN=0; SKIP_BUILD=0; NO_DRIVE=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --notes) NOTES="${2:-}"; shift 2 ;;
    --notes=*) NOTES="${1#*=}"; shift ;;
    --notes-file) NOTES_FILE="${2:-}"; shift 2 ;;
    --notes-file=*) NOTES_FILE="${1#*=}"; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    --no-drive) NO_DRIVE=1; shift ;;
    -h|--help) awk 'NR>1 && /^#/ {sub(/^# ?/, ""); print; next} NR>1 {exit}' "$0"; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
done

# exe.dev VMs: `ssh exe.dev ssh <vm> '<cmd>'` always works without known_hosts setup.
# Other servers: set HY300_SSH_MODE=direct and HY300_VM=user@host (or a ~/.ssh/config host).
ssh_vm() {
  if [[ "$SSH_MODE" == "direct" ]]; then
    ssh -o BatchMode=yes -o ConnectTimeout=20 "$VM" "$1"
  else
    ssh -o BatchMode=yes -o ConnectTimeout=20 "$SSH_HOST" ssh "$VM" "$1"
  fi
}

# ---------- Android tools ----------
if [[ -z "${JAVA_HOME:-}" ]]; then
  for c in /opt/homebrew/opt/openjdk@17 /opt/homebrew/opt/openjdk@21 /usr/local/opt/openjdk@17 /usr/lib/jvm/java-17-openjdk-amd64 /usr/lib/jvm/java-17-openjdk-arm64; do
    [[ -x "$c/bin/java" ]] && export JAVA_HOME="$c" && break
  done
fi
[[ -n "${JAVA_HOME:-}" ]] || { echo "No JDK 17 found (brew install openjdk@17)" >&2; exit 1; }
export PATH="$JAVA_HOME/bin:$PATH"
if [[ -z "${ANDROID_HOME:-}" ]]; then
  for c in "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do
    [[ -d "$c/build-tools/34.0.0" ]] && export ANDROID_HOME="$c" && break
  done
fi
BT="${ANDROID_HOME:-}/build-tools/34.0.0"
[[ -x "$BT/aapt2" && -x "$BT/apksigner" ]] || { echo "Android build-tools 34.0.0 not found (set ANDROID_HOME)" >&2; exit 1; }

# ---------- 1. build ----------
if [[ "$SKIP_BUILD" == "0" ]]; then
  echo "▸ building signed release APK"
  if [[ -x "$HEAVY" ]]; then "$HEAVY" bash "$ROOT/scripts/android-build.sh" release; else bash "$ROOT/scripts/android-build.sh" release; fi
fi
APK_BUILT="$ROOT/.out/apk/hy300-os-release.apk"
[[ -f "$APK_BUILT" ]] || { echo "No release APK at $APK_BUILT — run without --skip-build first." >&2; exit 1; }

# ---------- 2. version + signing ----------
BADGING="$("$BT/aapt2" dump badging "$APK_BUILT" | head -1)"
VERSION_CODE="$(printf '%s' "$BADGING" | sed -E "s/.*versionCode='([0-9]+)'.*/\1/")"
VERSION_NAME="$(printf '%s' "$BADGING" | sed -E "s/.*versionName='([^']+)'.*/\1/")"
[[ "$VERSION_CODE" =~ ^[0-9]+$ && -n "$VERSION_NAME" && "$VERSION_NAME" != "$BADGING" ]] || { echo "Could not read version from APK" >&2; exit 1; }
APK_NAME="hy300-os-${VERSION_NAME}.apk"
APK_URL="${PUBLIC_BASE}/${APK_NAME}"

CERTS="$("$BT/apksigner" verify --print-certs "$APK_BUILT")"
CERT_SHA="$(printf '%s\n' "$CERTS" | sed -n -E 's/^Signer #1 certificate SHA-256 digest: ([0-9a-fA-F]+)$/\1/p' | head -1 | tr 'A-Z' 'a-z')"
CERT_DN="$(printf '%s\n' "$CERTS" | sed -n -E 's/^Signer #1 certificate DN: (.*)$/\1/p' | head -1)"
if [[ "$CERT_SHA" != "$EXPECTED_CERT" ]]; then
  echo "APK signer is not the HY300 OS release key (got ${CERT_SHA:-none}: ${CERT_DN:-unknown})" >&2
  echo "Refusing to publish: an update must be signed with the same key as the installed app." >&2
  exit 1
fi

# ---------- 3. notes, size, sha256, manifest ----------
if [[ -n "$NOTES_FILE" ]]; then
  [[ -f "$NOTES_FILE" ]] || { echo "Notes file not found: $NOTES_FILE" >&2; exit 1; }
  NOTES="$(cat "$NOTES_FILE")"
elif [[ -z "$NOTES" && -f "$ROOT/CHANGELOG.md" ]]; then
  NOTES="$(awk -v v="$VERSION_NAME" 'index($0, v) {found=1; next} found && /^#/ {exit} found && NF {print}' "$ROOT/CHANGELOG.md" | head -8)"
fi
[[ -n "$NOTES" ]] || NOTES="HY300 OS ${VERSION_NAME}."
SIZE="$(stat -f %z "$APK_BUILT" 2>/dev/null || stat -c %s "$APK_BUILT")"
SHA256="$(shasum -a 256 "$APK_BUILT" | awk '{print $1}')"
PUBLISHED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

mkdir -p "$WORK"
LOCAL_APK="$WORK/$APK_NAME"
cp -f "$APK_BUILT" "$LOCAL_APK"
python3 - "$WORK/latest.json" "$VERSION_CODE" "$VERSION_NAME" "$APK_NAME" "$APK_URL" "$SHA256" "$SIZE" "$PUBLISHED_AT" "$NOTES" <<'PY'
import json, sys
out, code, name, apk, url, sha, size, at, notes = sys.argv[1:10]
manifest = {
    "versionCode": int(code),
    "versionName": name,
    "apk": apk,
    "url": url,
    "sha256": sha,
    "size": int(size),
    "publishedAt": at,
    "notes": " ".join(notes.split()),
}
with open(out, "w") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY

echo "▸ HY300 OS ${VERSION_NAME} (versionCode ${VERSION_CODE}) · ${SIZE} bytes · sha256 ${SHA256}"
cat "$WORK/latest.json"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "▸ dry run: nothing uploaded. Local files in $WORK"
  echo "  would publish ${PUBLIC_BASE}/${APK_NAME} and ${PUBLIC_BASE}/latest.json"
  exit 0
fi

# ---------- 4. upload (atomic; manifest last) ----------
if ! ssh_vm "systemctl is-active --quiet hy300-os-releases" >/dev/null 2>&1; then
  echo "▸ installing the release server on ${VM}"
  ssh_vm "sudo mkdir -p '${REMOTE_DIR}' && sudo chown -R '${REMOTE_USER}:${REMOTE_USER}' '${REMOTE_DIR}'"
  ssh_vm "sudo tee /usr/local/bin/hy300-os-releases-server.py >/dev/null && sudo chmod 755 /usr/local/bin/hy300-os-releases-server.py" < "$ROOT/scripts/hy300-os-releases-server.py"
  ssh_vm "sudo tee /etc/systemd/system/hy300-os-releases.service >/dev/null" <<UNIT
[Unit]
Description=HY300 OS OTA releases static server
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/python3 /usr/local/bin/hy300-os-releases-server.py 8000
Restart=always
RestartSec=2
User=${REMOTE_USER}
Group=${REMOTE_USER}
WorkingDirectory=${REMOTE_DIR}
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadOnlyPaths=${REMOTE_DIR}
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
  ssh_vm "sudo systemctl daemon-reload && sudo systemctl enable --now hy300-os-releases && sudo systemctl restart hy300-os-releases"
  ssh_vm "test -f '${REMOTE_DIR}/index.html' || cat > '${REMOTE_DIR}/index.html'" < "$ROOT/scripts/hy300-os-releases-index.html"
fi
ssh_vm "test -f '${REMOTE_DIR}/index.html' || cat > '${REMOTE_DIR}/index.html'" < "$ROOT/scripts/hy300-os-releases-index.html" || true

STAGE="${REMOTE_DIR}/.staging"
echo "▸ uploading to ${VM}:${REMOTE_DIR}"
ssh_vm "mkdir -p '${STAGE}' && rm -f '${STAGE}'/*.tmp.*"
ssh_vm "cat > '${STAGE}/${APK_NAME}.tmp.$$'" < "$LOCAL_APK"
ssh_vm "mv -f '${STAGE}/${APK_NAME}.tmp.$$' '${REMOTE_DIR}/${APK_NAME}'"
ssh_vm "cat > '${STAGE}/latest.json.tmp.$$'" < "$WORK/latest.json"
ssh_vm "mv -f '${STAGE}/latest.json.tmp.$$' '${REMOTE_DIR}/latest.json'"

# ---------- 5. verify the public URLs (no auth, plain curl) ----------
echo "▸ verifying ${PUBLIC_BASE}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
code_json_head="$(curl -fsS -I -o /dev/null -w '%{http_code}' "${PUBLIC_BASE}/latest.json")"
code_apk_head="$(curl -fsS -I -o /dev/null -w '%{http_code}' "${APK_URL}")"
[[ "$code_json_head" == "200" && "$code_apk_head" == "200" ]] || { echo "Public HEAD failed (latest.json=$code_json_head, apk=$code_apk_head)" >&2; exit 1; }
REMOTE_LEN="$(curl -fsS -I "${APK_URL}" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-length"{print $2}' | tail -1)"
[[ "$REMOTE_LEN" == "$SIZE" ]] || { echo "Public APK size mismatch (server $REMOTE_LEN, local $SIZE)" >&2; exit 1; }
curl -fsS "${PUBLIC_BASE}/latest.json" -o "$TMP/latest.json"
curl -fsS "${APK_URL}" -o "$TMP/$APK_NAME"
REMOTE_SHA="$(shasum -a 256 "$TMP/$APK_NAME" | awk '{print $1}')"
[[ "$REMOTE_SHA" == "$SHA256" ]] || { echo "Public APK sha256 mismatch (server $REMOTE_SHA, local $SHA256)" >&2; exit 1; }
python3 - "$TMP/latest.json" "$VERSION_CODE" "$VERSION_NAME" "$APK_NAME" "$APK_URL" "$SHA256" "$SIZE" <<'PY'
import json, sys
path, code, name, apk, url, sha, size = sys.argv[1:8]
m = json.load(open(path))
expect = {"versionCode": int(code), "versionName": name, "apk": apk, "url": url, "sha256": sha, "size": int(size)}
for k, v in expect.items():
    if m.get(k) != v:
        raise SystemExit(f"Public latest.json field {k} mismatch: {m.get(k)!r} != {v!r}")
if not m.get("publishedAt") or not m.get("notes"):
    raise SystemExit("Public latest.json is missing publishedAt/notes")
PY

# ---------- 6. Drive copy ----------
if [[ "$NO_DRIVE" == "0" && -n "$DRIVE_DIR" && -d "$DRIVE_DIR/releases" ]]; then
  cp -f "$LOCAL_APK" "$DRIVE_DIR/releases/.hy300-os-release.apk.tmp"
  mv -f "$DRIVE_DIR/releases/.hy300-os-release.apk.tmp" "$DRIVE_DIR/releases/hy300-os-release.apk"
  echo "▸ copied to $DRIVE_DIR/releases/hy300-os-release.apk"
fi

echo "✓ Published HY300 OS ${VERSION_NAME} (versionCode ${VERSION_CODE})"
echo "  Manifest: ${PUBLIC_BASE}/latest.json"
echo "  APK:      ${APK_URL} (${SIZE} bytes, sha256 ${SHA256})"
echo "  On the projector: Settings → System → Software update → Check for updates → Install update"
