#!/usr/bin/env bash
# Host-JVM test for UpdateCore.kt (manifest parsing, URL/fingerprint validation, SHA-256).
# Needs a compiled Kotlin build first (debug is enough):
#   bash scripts/android-build.sh debug     (or: npm run android:build -- debug)
# Then: bash scripts/test-update-core.sh [path/to/latest.json]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -z "${JAVA_HOME:-}" ]]; then
  for c in /opt/homebrew/opt/openjdk@17 /opt/homebrew/opt/openjdk@21 /usr/local/opt/openjdk@17 /usr/lib/jvm/java-17-openjdk-amd64 /usr/lib/jvm/java-17-openjdk-arm64; do
    [[ -x "$c/bin/java" ]] && export JAVA_HOME="$c" && break
  done
fi
JDK="${JAVA_HOME:-}"
[[ -x "$JDK/bin/java" ]] || { echo "No JDK 17 found (set JAVA_HOME or brew install openjdk@17)"; exit 2; }
CLASSES="$ROOT/android/app/build/tmp/kotlin-classes/debug"
if [[ ! -f "$CLASSES/app/hy300/os/UpdateCore.class" ]]; then
  echo "UpdateCore.kt is not compiled yet — run npm run android:build first."
  exit 2
fi
STDLIB="$(find "${GRADLE_USER_HOME:-$HOME/.gradle}/caches" -name 'kotlin-stdlib-[0-9]*.jar' 2>/dev/null | sort | tail -1)"
[[ -n "$STDLIB" ]] || { echo "kotlin-stdlib jar not found in the Gradle cache"; exit 2; }
# org.json is provided by Android on the device; on the host JVM the test fetches the reference jar once.
CACHE="${HY300_TEST_CACHE:-$ROOT/.out/test-cache}"
JSON_JAR="$CACHE/json-20240303.jar"
if [[ ! -f "$JSON_JAR" ]]; then
  mkdir -p "$CACHE"
  curl -fsSL -o "$JSON_JAR.tmp" https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
  mv -f "$JSON_JAR.tmp" "$JSON_JAR"
fi
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
"$JDK/bin/javac" -cp "$CLASSES:$STDLIB:$JSON_JAR" -d "$OUT" "$ROOT/scripts/UpdateCoreTest.java"
"$JDK/bin/java" -cp "$OUT:$CLASSES:$STDLIB:$JSON_JAR" UpdateCoreTest "$@"
