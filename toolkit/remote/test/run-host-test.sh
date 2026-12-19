#!/usr/bin/env bash
# Host-JVM test for the real RemoteServer.kt HTTP handler (auth, state, commands, uploads, wall, ring, limits).
# Needs a debug Android build first so Gradle has compiled RemoteServer.kt:
#   bash scripts/android-build.sh debug     (or: npm run android:build -- debug)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
if [[ -z "${JAVA_HOME:-}" ]]; then
  for c in /opt/homebrew/opt/openjdk@17 /opt/homebrew/opt/openjdk@21 /usr/local/opt/openjdk@17 /usr/lib/jvm/java-17-openjdk-amd64 /usr/lib/jvm/java-17-openjdk-arm64; do
    [[ -x "$c/bin/java" ]] && export JAVA_HOME="$c" && break
  done
fi
JDK="${JAVA_HOME:-}"
[[ -x "$JDK/bin/java" ]] || { echo "No JDK 17 found (set JAVA_HOME or brew install openjdk@17)"; exit 2; }
CLASSES="$ROOT/android/app/build/tmp/kotlin-classes/debug"
if [[ ! -f "$CLASSES/app/hy300/os/RemoteServer.class" ]]; then
  echo "RemoteServer.kt is not compiled yet — run npm run android:build first."
  exit 2
fi
STDLIB="$(find "${GRADLE_USER_HOME:-$HOME/.gradle}/caches" -name 'kotlin-stdlib-[0-9]*.jar' 2>/dev/null | sort | tail -1)"
[[ -n "$STDLIB" ]] || { echo "kotlin-stdlib jar not found in the Gradle cache"; exit 2; }
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
"$JDK/bin/javac" -cp "$CLASSES:$STDLIB" -d "$OUT" "$ROOT/toolkit/remote/test/RemoteServerTest.java"
"$JDK/bin/java" -cp "$OUT:$CLASSES:$STDLIB" RemoteServerTest
