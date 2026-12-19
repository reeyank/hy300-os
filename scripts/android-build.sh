#!/usr/bin/env bash
# Build the HY300 OS APK: web build (private dir, safe while other seams work) → Gradle assemble → inspect.
#   bash scripts/android-build.sh                 # debug APK
#   bash scripts/android-build.sh release         # release APK (R8-minified, signed with the release keystore)
#   bash scripts/android-build.sh all             # both
#   bash scripts/android-build.sh init-signing    # one-time: create the release keystore OUTSIDE the repo
# Output: .out/apk/hy300-os-<variant>.apk
# Release signing reads keystore.properties from (first hit): -Phy300Signing, $HY300_SIGNING, $HY300_SIGN_DIR,
# android/keystore.properties (gitignored), ~/.config/hy300-os/signing/keystore.properties. See android/app/build.gradle.kts.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CMD="${1:-debug}"
SIGN_DIR="${HY300_SIGN_DIR:-$HOME/.config/hy300-os/signing}"
export HY300_SIGN_DIR="$SIGN_DIR"

# JDK 17 (AGP 8.7 needs 17+; the Mac's default java stub has no runtime)
if [[ -z "${JAVA_HOME:-}" ]]; then
  for c in /opt/homebrew/opt/openjdk@17 /opt/homebrew/opt/openjdk@21 /usr/local/opt/openjdk@17 /usr/lib/jvm/java-17-openjdk-amd64 /usr/lib/jvm/java-17-openjdk-arm64; do
    [[ -x "$c/bin/java" ]] && export JAVA_HOME="$c" && break
  done
fi
[[ -n "${JAVA_HOME:-}" ]] || { echo "No JDK 17 found: brew install openjdk@17" >&2; exit 1; }

init_signing() {
  local store="$SIGN_DIR/hy300-os-release.p12" props="$SIGN_DIR/keystore.properties"
  if [[ -e "$props" || -e "$store" ]]; then
    echo "✓ signing already set up in $SIGN_DIR (not overwriting; back it up, losing it blocks in-place updates)"
    return 0
  fi
  mkdir -p "$SIGN_DIR" && chmod 700 "$SIGN_DIR"
  local pass
  pass="$(openssl rand -hex 32)"
  (umask 077
    "$JAVA_HOME/bin/keytool" -genkeypair -noprompt -storetype PKCS12 -keystore "$store" -alias hy300-os-release \
      -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=HY300 OS, O=HY300 OS" \
      -storepass "$pass" -keypass "$pass" >/dev/null 2>&1
    printf 'storeFile=hy300-os-release.p12\nstorePassword=%s\nkeyAlias=hy300-os-release\nkeyPassword=%s\n' "$pass" "$pass" > "$props")
  chmod 600 "$store" "$props"
  echo "✓ created $store and $props (mode 600). Keep a backup of this folder; never commit it."
}

if [[ "$CMD" == "init-signing" ]]; then init_signing; exit 0; fi
case "$CMD" in debug|release) VARIANTS=("$CMD") ;; all) VARIANTS=(debug release) ;;
  *) echo "usage: $0 [debug|release|all|init-signing]" >&2; exit 2 ;; esac

# Android SDK: $ANDROID_HOME, then ~/Library/Android/sdk, then ~/Android/Sdk
if [[ -z "${ANDROID_HOME:-}" ]]; then
  for c in "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do
    [[ -d "$c/platforms/android-34" ]] && export ANDROID_HOME="$c" && break
  done
fi
[[ -n "${ANDROID_HOME:-}" ]] || { echo "No Android SDK with platforms;android-34 found" >&2; exit 1; }
echo "sdk.dir=$ANDROID_HOME" > "$ROOT/android/local.properties"
BT="$ANDROID_HOME/build-tools/34.0.0"

WEB_OUT="${HY300_WEB_OUT:-$ROOT/.out/web-android}"
echo "▸ web build → $WEB_OUT"
(cd "$ROOT" && node_modules/.bin/vite build --outDir "$WEB_OUT" --emptyOutDir --logLevel warn)

mkdir -p "$ROOT/.out/apk"
for VARIANT in "${VARIANTS[@]}"; do
  TASK="assemble$(tr '[:lower:]' '[:upper:]' <<< "${VARIANT:0:1}")${VARIANT:1}"
  echo "▸ gradle $TASK (JAVA_HOME=$JAVA_HOME, ANDROID_HOME=$ANDROID_HOME)"
  (cd "$ROOT/android" && ./gradlew --no-daemon -q "$TASK" -PwebDist="$WEB_OUT")
  APK=$(find "$ROOT/android/app/build/outputs/apk/$VARIANT" -maxdepth 1 -name '*.apk' | head -1)
  OUT="$ROOT/.out/apk/hy300-os-$VARIANT.apk"
  cp "$APK" "$OUT"
  echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
  if [[ -x "$BT/aapt2" ]]; then
    "$BT/aapt2" dump badging "$OUT" | grep -E "^(package|sdkVersion|targetSdkVersion|application-label:|launchable-activity|leanback-launchable)" | sed 's/^/    /'
  fi
  if [[ -x "$BT/apksigner" ]]; then
    "$BT/apksigner" verify --print-certs "$OUT" | grep -E "Signer #1 certificate (DN|SHA-256)" | sed 's/^/    /'
  fi
done
