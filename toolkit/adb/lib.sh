#!/usr/bin/env bash
# Shared helpers for the HY300 OS ADB toolkit. Sourced, never run directly.
# Common flags every script accepts (parse_common consumes them, leaving the rest in REST_ARGS):
#   --ip HOST[:PORT]   connect over Wi-Fi first (wireless debugging); PORT defaults to 5555, then mDNS discovery
#   -s SERIAL          pick a device when several are attached
#   -y | --yes         skip confirmation prompts
# shellcheck disable=SC2034  # variables here are read by the scripts that source this file

TOOLKIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$TOOLKIT_DIR/.." && pwd)"
OUT_ROOT="${HY300_TOOLKIT_OUT:-$TOOLKIT_DIR/out}"
HY300_PKG="app.hy300.os"
HY300_HOME="app.hy300.os/.MainActivity"
HY300_HOME_FULL="app.hy300.os/app.hy300.os.MainActivity"

if [[ -z "${ADB:-}" ]]; then
  if command -v adb >/dev/null 2>&1; then ADB="$(command -v adb)"
  elif [[ -x "$HOME/Library/Android/sdk/platform-tools/adb" ]]; then ADB="$HOME/Library/Android/sdk/platform-tools/adb"
  elif [[ -n "${ANDROID_HOME:-}" && -x "$ANDROID_HOME/platform-tools/adb" ]]; then ADB="$ANDROID_HOME/platform-tools/adb"
  else ADB="adb"; fi
fi

if [[ -t 1 ]]; then C_DIM=$'\e[2m'; C_OK=$'\e[32m'; C_WARN=$'\e[33m'; C_ERR=$'\e[31m'; C_B=$'\e[1m'; C_0=$'\e[0m'
else C_DIM=""; C_OK=""; C_WARN=""; C_ERR=""; C_B=""; C_0=""; fi
step() { printf '%s▸ %s%s\n' "$C_B" "$*" "$C_0"; }
info() { printf '  %s\n' "$*"; }
ok()   { printf '  %s✓%s %s\n' "$C_OK" "$C_0" "$*"; }
warn() { printf '  %s!%s %s\n' "$C_WARN" "$C_0" "$*" >&2; }
die()  { printf '%s✗ %s%s\n' "$C_ERR" "$*" "$C_0" >&2; exit 1; }

SERIAL="${ANDROID_SERIAL:-}"
IP=""
ASSUME_YES=0
REST_ARGS=()
parse_common() {
  REST_ARGS=()
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --ip) [[ $# -ge 2 ]] || die "--ip needs HOST[:PORT]"; IP="$2"; shift 2 ;;
      --ip=*) IP="${1#--ip=}"; shift ;;
      -s) [[ $# -ge 2 ]] || die "-s needs a serial"; SERIAL="$2"; shift 2 ;;
      -y|--yes) ASSUME_YES=1; shift ;;
      *) REST_ARGS+=("$1"); shift ;;
    esac
  done
}

confirm() {
  [[ "$ASSUME_YES" == 1 ]] && return 0
  [[ -t 0 ]] || die "Needs confirmation; rerun with --yes to proceed non-interactively."
  local reply
  read -r -p "  $* [y/N] " reply
  [[ "$reply" == [yY] || "$reply" == [yY][eE][sS] ]]
}

adb_() { if [[ -n "$SERIAL" ]]; then "$ADB" -s "$SERIAL" "$@"; else "$ADB" "$@"; fi; }
# adb shell with CR stripped; never fails the caller (read-only probes)
sh_() { adb_ shell "$@" 2>&1 | tr -d '\r' || true; }

# Run a command with a time limit (macOS has no coreutils timeout). Prints its output; returns 124 on timeout.
with_timeout() {
  local secs="$1"; shift
  local tmp; tmp="$(mktemp)"
  "$@" > "$tmp" 2>&1 &
  local pid=$! waited=0
  while kill -0 "$pid" 2>/dev/null; do
    if [[ "$waited" -ge $((secs * 4)) ]]; then kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; cat "$tmp"; rm -f "$tmp"; echo "timed out after ${secs}s"; return 124; fi
    sleep 0.25; waited=$((waited + 1))
  done
  wait "$pid"; local rc=$?
  cat "$tmp"; rm -f "$tmp"
  return "$rc"
}

# Wireless debugging: try HOST:PORT, then whatever port mDNS advertises for that host.
connect_ip() {
  local host="${IP%%:*}" port="5555"
  [[ "$IP" == *:* ]] && port="${IP##*:}"
  command -v "$ADB" >/dev/null 2>&1 || [[ -x "$ADB" ]] || die "adb not found. Install Android platform-tools or set ADB=/path/to/adb."
  step "Connecting to $host over Wi-Fi"
  local out
  out="$(with_timeout 8 "$ADB" connect "$host:$port" | tr -d '\r' || true)"
  if [[ "$out" == *"connected to"* ]]; then SERIAL="$host:$port"; ok "$out"; return 0; fi
  info "$C_DIM$out$C_0"
  local adv
  adv="$(with_timeout 5 "$ADB" mdns services | tr -d '\r' | awk -v h="$host" '/_adb-tls-connect/ && index($0, h":") {print $NF}' | head -1 || true)"
  if [[ -n "$adv" ]]; then
    out="$(with_timeout 8 "$ADB" connect "$adv" | tr -d '\r' || true)"
    if [[ "$out" == *"connected to"* ]]; then SERIAL="$adv"; ok "$out (found by mDNS)"; return 0; fi
    info "$C_DIM$out$C_0"
  fi
  warn "Could not reach ADB on $host."
  info "On the projector: Settings > System > Developer options > Wireless debugging (or ADB debugging)."
  info "If it shows 'Pair device with pairing code':  $ADB pair $host:<pair-port> <code>"
  info "then rerun with --ip $host:<port shown on the Wireless debugging screen>."
  info "No pairing screen (common on 2026 H726 units)? Use a USB-A to USB-C data cable, see toolkit/docs/adb-setup.md."
  return 1
}

# Ensure exactly one usable device (optionally connecting over Wi-Fi first) and print what it is.
need_device() {
  if [[ -n "$IP" ]]; then connect_ip || exit 1; fi
  local devices
  devices="$("$ADB" devices 2>/dev/null | tr -d '\r' | awk 'NR>1 && NF>=2 {print $1" "$2}')"
  if [[ -z "$SERIAL" ]]; then
    local n
    n="$(printf '%s\n' "$devices" | grep -c ' device$' || true)"
    [[ "$n" -ge 1 ]] || {
      [[ -n "$devices" ]] && printf '%s\n' "$devices" | sed 's/^/  found: /' >&2
      grep -q unauthorized <<< "$devices" && die "Device is 'unauthorized': accept the USB debugging prompt on the projector (tick Always allow)."
      die "No device on ADB. Enable debugging on the projector (toolkit/docs/adb-setup.md) or pass --ip <projector-ip>."
    }
    [[ "$n" -eq 1 ]] || die "Several devices attached; pick one with -s SERIAL:"$'\n'"$devices"
    SERIAL="$(printf '%s\n' "$devices" | awk '$2=="device"{print $1; exit}')"
  fi
  [[ "$(adb_ get-state 2>/dev/null | tr -d '\r')" == "device" ]] || die "Device $SERIAL is not ready ($(adb_ get-state 2>&1 | tr -d '\r'))."
  DEV_MODEL="$(sh_ getprop ro.product.model)"
  DEV_MAKER="$(sh_ getprop ro.product.manufacturer)"
  DEV_SDK="$(sh_ getprop ro.build.version.sdk)"
  DEV_RELEASE="$(sh_ getprop ro.build.version.release)"
  DEV_FLAVOR="$(sh_ getprop ro.build.flavor)"
  DEV_HW="$(sh_ getprop ro.hardware)"
  DEV_BUILD="$(sh_ getprop ro.build.display.id)"
  ok "Device $SERIAL: $DEV_MAKER $DEV_MODEL, Android $DEV_RELEASE (SDK $DEV_SDK), $DEV_HW $DEV_FLAVOR, build $DEV_BUILD"
}

# Package state on user 0: missing | enabled | disabled
pkg_state() {
  local p="$1"
  if ! grep -qx "package:$p" <<< "${PKGS_ALL:-$(sh_ pm list packages --user 0)}"; then echo missing; return; fi
  if grep -qx "package:$p" <<< "${PKGS_DISABLED:-$(sh_ pm list packages -d --user 0)}"; then echo disabled; else echo enabled; fi
}
load_pkg_cache() {
  PKGS_ALL="$(sh_ pm list packages --user 0)"
  PKGS_DISABLED="$(sh_ pm list packages -d --user 0)"
}

current_home() { sh_ cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -1; }

# Read a package list: one package per line, '#' comments, blank lines ignored.
read_list() { sed -e 's/#.*//' -e 's/[[:space:]]*$//' -e 's/^[[:space:]]*//' "$1" | grep -v '^$' || true; }

# Packages that power built-in features or the OS itself. Exact names + regex patterns (lines starting with ~).
is_protected() {
  local p="$1" line
  while IFS= read -r line; do
    if [[ "$line" == "~"* ]]; then
      [[ "$p" =~ ${line#\~} ]] && return 0
    elif [[ "$p" == "$line" ]]; then
      return 0
    fi
  done < <(read_list "$TOOLKIT_DIR/adb/lists/keep.txt")
  return 1
}

new_run_dir() {
  local d
  d="$OUT_ROOT/$1-$(date +%Y%m%d-%H%M%S)"
  local base="$d" n=2
  while [[ -e "$d" ]]; do d="$base-$n"; n=$((n + 1)); done
  mkdir -p "$d"
  printf '%s' "$d"
}
