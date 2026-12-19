#!/usr/bin/env bash
# On-device checks for HY300 OS (spec section 2/3 budgets). Only restarts HY300 OS; changes no settings.
#   bash toolkit/adb/checks.sh [--ip HOST] [-s SERIAL] [--runs 3] [--keys 20]
#     --runs N    cold starts to time (default 3)
#     --keys S    then listen S seconds while you press every remote button, and log their keycodes
# Writes toolkit/out/checks-<time>/results.md. Fails (exit 1) when the memory kill switch (180 MB) trips.
set -euo pipefail
# shellcheck source=toolkit/adb/lib.sh
source "$(dirname "$0")/lib.sh"
parse_common "$@"
RUNS=3; KEYS=0
set -- "${REST_ARGS[@]+"${REST_ARGS[@]}"}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --runs) RUNS="$2"; shift 2 ;;
    --keys) KEYS="$2"; shift 2 ;;
    -h|--help) sed -n '2,7p' "$0"; exit 0 ;;
    *) die "Unknown option: $1 (see --help)" ;;
  esac
done
need_device
[[ -n "$(sh_ pm path "$HY300_PKG")" ]] || die "HY300 OS is not installed. Run toolkit/adb/provision.sh first."
RUN="$(new_run_dir checks)"
R="$RUN/results.md"
fail=0
{
  echo "# HY300 OS on-device checks"
  echo
  echo "- Device: $DEV_MAKER $DEV_MODEL ($DEV_HW, $DEV_FLAVOR), Android $DEV_RELEASE (SDK $DEV_SDK), build $DEV_BUILD"
  echo "- HY300 OS: $(sh_ dumpsys package "$HY300_PKG" | grep -m1 versionName | sed 's/.*versionName=//')"
  echo "- Home now: $(current_home) (HOME role: $(sh_ cmd role get-role-holders --user 0 android.app.role.HOME | grep -Eo '^[A-Za-z][A-Za-z0-9_.]*$' | head -1))"
  echo "- Low-RAM device: $(sh_ getprop ro.config.low_ram), MemTotal: $(sh_ grep MemTotal /proc/meminfo | tr -s ' ' | cut -d' ' -f2-)"
} > "$R"

step "WebView"
wv="$(sh_ dumpsys webviewupdate | grep -m1 'Current WebView package' | sed 's/^ *//')"
major="$(sed -n 's/.*, \([0-9][0-9]*\)\..*/\1/p' <<< "$wv")"
if [[ -n "$major" && "$major" -ge 80 ]]; then ok "$wv"; echo "- WebView: $wv (needs Chrome 80+: PASS)" >> "$R"
else warn "WebView: $wv"; echo "- WebView: $wv (needs Chrome 80+: CHECK)" >> "$R"; fail=1; fi

step "Cold start x$RUNS (force-stop, then start)"
echo -e "\n## Cold start (budget 1.5 s to first paint)\n\n| run | am TotalTime | first paint (logcat) |\n|---|---|---|" >> "$R"
for i in $(seq 1 "$RUNS"); do
  adb_ logcat -c >/dev/null 2>&1 || true
  tt="$(adb_ shell am start -S -W -n "$HY300_HOME" 2>&1 | tr -d '\r' | sed -n 's/^TotalTime: //p')"
  sleep 5
  fp="$(adb_ logcat -d -s Hy300OS:I 2>/dev/null | tr -d '\r' | sed -n 's/.*first-paint \([0-9]*ms\).*/\1/p' | tail -1)"
  info "run $i: TotalTime ${tt:-?} ms, first paint ${fp:-?}"
  echo "| $i | ${tt:-?} ms | ${fp:-?} |" >> "$R"
done

step "Memory (after 10 s idle on home)"
adb_ shell input keyevent KEYCODE_HOME >/dev/null 2>&1 || true
sleep 10
app_kb="$(sh_ dumpsys meminfo "$HY300_PKG" | awk '/TOTAL PSS:/ {print $3; exit} /^ *TOTAL / {print $2; exit}')"
renderers="$(sh_ dumpsys meminfo | awk '/^Total PSS by process:/ { f=1; next } /^Total PSS by OOM adjustment:/ { f=0 } f' | grep -E 'sandboxed_process|webview_service' | grep -E '^ *[0-9,]+K:' || true)"
rend_kb="$(awk -F'K:' '{gsub(/[ ,]/,"",$1); s+=$1} END {print s+0}' <<< "$renderers")"
total_mb=$(( (${app_kb:-0} + rend_kb) / 1024 ))
info "app ${app_kb:-?} KB + WebView renderer(s) $rend_kb KB = $total_mb MB"
{
  echo -e "\n## Memory (target 150 MB, kill switch 180 MB)\n"
  echo "- app process PSS: ${app_kb:-?} KB"
  echo "- WebView renderer PSS (all sandboxed renderers): $rend_kb KB"
  printf '%s\n' "$renderers" | sed 's/^ */  - /'
  echo "- total: **$total_mb MB**"
} >> "$R"
if [[ "$total_mb" -gt 180 ]]; then warn "Over the 180 MB kill switch: escalate (spec section 2, lite mode)."; echo "- verdict: FAIL (kill switch)" >> "$R"; fail=1
elif [[ "$total_mb" -gt 150 ]]; then warn "Over the 150 MB target"; echo "- verdict: over target" >> "$R"
else ok "Within budget"; echo "- verdict: PASS" >> "$R"; fi
sh_ dumpsys meminfo "$HY300_PKG" > "$RUN/meminfo-app.txt"

step "System access (bridge v5: Wi-Fi, Bluetooth, storage)"
{
  echo -e "\n## System access grants (bridge v5)\n"
  pkgs="$(sh_ dumpsys package "$HY300_PKG")"
  for perm in NEARBY_WIFI_DEVICES ACCESS_FINE_LOCATION BLUETOOTH_SCAN BLUETOOTH_CONNECT; do
    if grep -Eq "android.permission.$perm: granted=true" <<< "$pkgs"; then
      echo "- $perm: granted"; ok "$perm granted"
    else
      echo "- $perm: NOT granted (run provision.sh --grants-only)"; warn "$perm not granted"
    fi
  done
  for op in GET_USAGE_STATS WRITE_SETTINGS; do
    if sh_ appops get "$HY300_PKG" "$op" | grep -q allow; then
      echo "- $op: allow"; ok "$op allow"
    else
      echo "- $op: not allowed"; warn "$op not allowed"
    fi
  done
} >> "$R"

step "Direct Boot home"
{
  echo -e "\n## Boot home (Direct Boot)\n"
  now="$(current_home)"
  role="$(sh_ cmd role get-role-holders --user 0 android.app.role.HOME | grep -Eo '^[A-Za-z][A-Za-z0-9_.]*$' | head -1)"
  if [[ "$now" == "$HY300_HOME" || "$now" == "$HY300_HOME_FULL" ]] && [[ -z "$role" || "$role" == "$HY300_PKG" ]]; then
    echo "- HOME resolves to HY300 OS and role holder is app.hy300.os: PASS"
    ok "HOME is HY300 OS (role holder ${role:-unknown})"
  else
    echo "- HOME resolves to '$now', role holder '$role': CHECK (run provision.sh)"
    warn "HOME is '$now' (role holder ${role:-unknown})"
    fail=1
  fi
} >> "$R"

step "Power control (bridge v6)"
{
  echo -e "\n## Power control (bridge v6: standby + wake)\n"
  if sh_ dumpsys device_policy | grep -Eq "$HY300_PKG/(\.PowerAdminReceiver|app\.hy300\.os\.PowerAdminReceiver)"; then
    echo "- Device admin ($HY300_PKG/.PowerAdminReceiver): active (standby via lockNow available)"
    ok "Power control device admin active"
  else
    echo "- Device admin ($HY300_PKG/.PowerAdminReceiver): NOT active (run provision.sh)"
    warn "Power control device admin not active"
  fi
  echo "- Wakefulness: $(sh_ dumpsys power | sed -n 's/.*mWakefulness=//p' | head -1)"
} >> "$R"

if [[ "$KEYS" -gt 0 ]]; then
  step "Remote keys: press every button on the remote now ($KEYS s)"
  adb_ logcat -c >/dev/null 2>&1 || true
  adb_ shell am start -n "$HY300_HOME" >/dev/null 2>&1 || true
  sh_ timeout "$KEYS" getevent -lt > "$RUN/getevent.txt" || true
  adb_ logcat -d -s Hy300OS:I 2>/dev/null | tr -d '\r' | grep ' key ' > "$RUN/keys-hy300.txt" || true
  {
    echo -e "\n## Remote keys\n"
    echo "Keys Android delivered to HY300 OS that it does not handle itself (keycode, name, IR scancode):"
    echo; sed 's/.*Hy300OS: /- /' "$RUN/keys-hy300.txt" | sort -u
    echo; echo "Raw input events: getevent.txt (EV_KEY lines)"
    grep EV_KEY "$RUN/getevent.txt" | awk '{print $(NF-1)}' | sort | uniq -c | sed 's/^/    /'
  } >> "$R"
  ok "$(wc -l < "$RUN/keys-hy300.txt" | tr -d ' ') unhandled key presses logged"
fi
echo
cat "$R"
echo
ok "Saved to $R"
exit "$fail"
