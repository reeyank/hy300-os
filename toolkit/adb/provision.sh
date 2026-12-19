#!/usr/bin/env bash
# Install HY300 OS on the projector and make it the home screen. Safe to re-run (idempotent).
#   bash toolkit/adb/provision.sh [--ip 192.168.1.150] [-s SERIAL] [options]
# Options:
#   --apk PATH           APK to install (default: .out/apk/hy300-os-release.apk, else -debug.apk)
#   --build              build the release APK first (scripts/android-build.sh release)
#   --no-home            install only; leave the current home screen alone
#   --no-system-access   skip the Wi-Fi/Bluetooth/storage/permission grants step
#   --no-power           skip the optional device-admin step (Shut off itself needs the WRITE_SETTINGS appop from system access)
#   --grants-only        only run the system-access grants (no install, no home change)
#   --write-settings     kept for compatibility; WRITE_SETTINGS is now part of the system-access grants
#   --dry-run            print what would happen, change nothing
#   -y / --yes           no prompts
# Undo: bash toolkit/adb/restore.sh --stock-home   (the stock launcher is never removed or disabled)
# Power rollback: adb shell dpm remove-active-admin app.hy300.os/.PowerAdminReceiver (or uninstall HY300 OS).
#   Shut off uses the screen-timeout standby path and needs the WRITE_SETTINGS appop granted by the system-access
#   step above; the device admin is optional (force-lock only) and can be skipped with --no-power.
set -euo pipefail
# shellcheck source=toolkit/adb/lib.sh
source "$(dirname "$0")/lib.sh"
parse_common "$@"
APK=""; BUILD=0; SET_HOME=1; WRITE_SETTINGS=0; DRY=0; SYSTEM_ACCESS=1; GRANTS_ONLY=0; POWER=1
set -- "${REST_ARGS[@]+"${REST_ARGS[@]}"}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --apk) APK="$2"; shift 2 ;;
    --build) BUILD=1; shift ;;
    --no-home) SET_HOME=0; shift ;;
    --no-system-access) SYSTEM_ACCESS=0; shift ;;
    --no-power) POWER=0; shift ;;
    --grants-only) GRANTS_ONLY=1; shift ;;
    --write-settings) WRITE_SETTINGS=1; shift ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) die "Unknown option: $1 (see --help)" ;;
  esac
done
run() { if [[ "$DRY" == 1 ]]; then info "${C_DIM}would run: adb $*${C_0}"; else adb_ "$@"; fi; }

# --- Wave 5 system access: runtime permissions + special appops the in-OS system screens use. ---
# Idempotent: already-granted permissions/appops print "Already granted". Refused or undeclared grants
# (older shell, odd firmware) print "!" and never fail the script.
granted_perm() {
  sh_ dumpsys package "$HY300_PKG" | grep -Eq "$1: granted=true"
}
allowed_appop() {
  sh_ appops get "$HY300_PKG" "$1" | grep -q allow
}
home_role_holder() {
  sh_ cmd role get-role-holders --user 0 android.app.role.HOME | grep -Eo '^[A-Za-z][A-Za-z0-9_.]*$' | head -1 || true
}
home_is_ours() {
  [[ "$1" == "$HY300_HOME_FULL" || "$1" == "$HY300_HOME" ]]
}
system_access() {
  step "Allowing system screens (Wi‑Fi, Bluetooth, storage)"
  local perm out
  for perm in \
    android.permission.NEARBY_WIFI_DEVICES \
    android.permission.ACCESS_FINE_LOCATION \
    android.permission.BLUETOOTH_SCAN \
    android.permission.BLUETOOTH_CONNECT; do
    if granted_perm "$perm"; then
      info "– Already granted ($perm)"
    elif [[ "$DRY" == 1 ]]; then
      info "${C_DIM}would run: adb shell pm grant $HY300_PKG $perm${C_0}"
    else
      if out="$(adb_ shell pm grant "$HY300_PKG" "$perm" 2>&1 | tr -d '\r')"; then
        if granted_perm "$perm"; then ok "Granted $perm"
        else warn "Skipped $perm (not declared or refused)"; fi
      else
        warn "Skipped $perm (not declared or refused on this build)"
        [[ -n "$out" ]] && info "${C_DIM}$(printf '%s' "$out" | head -1)${C_0}"
      fi
    fi
  done
  local op
  for op in GET_USAGE_STATS WRITE_SETTINGS; do
    if allowed_appop "$op"; then
      info "– Already granted ($op)"
    elif [[ "$DRY" == 1 ]]; then
      info "${C_DIM}would run: adb shell appops set $HY300_PKG $op allow${C_0}"
    else
      if out="$(adb_ shell appops set "$HY300_PKG" "$op" allow 2>&1 | tr -d '\r')"; then
        if allowed_appop "$op"; then ok "Granted $op"
        else warn "Skipped $op (refused on this build)"; fi
      else
        warn "Skipped $op (refused on this build)"
        [[ -n "$out" ]] && info "${C_DIM}$(printf '%s' "$out" | head -1)${C_0}"
      fi
    fi
  done
}

power_admin_active() {
  sh_ dumpsys device_policy | grep -Eq "$HY300_PKG/(\\.PowerAdminReceiver|app\\.hy300\\.os\\.PowerAdminReceiver)"
}
power_admin() {
  step "Turning on the optional power device admin (force-lock)"
  if power_admin_active; then
    info "– Already active ($HY300_PKG/.PowerAdminReceiver)"
  elif [[ "$DRY" == 1 ]]; then
    info "${C_DIM}would run: adb shell dpm set-active-admin $HY300_PKG/.PowerAdminReceiver${C_0}"
  else
    local out
    if out="$(adb_ shell dpm set-active-admin "$HY300_PKG/.PowerAdminReceiver" 2>&1 | tr -d '\r')"; then
      if power_admin_active; then ok "Power control on (device admin active)"
      else warn "Device admin not active yet (run: adb shell dpm set-active-admin $HY300_PKG/.PowerAdminReceiver)"; fi
      [[ -n "$out" ]] && info "${C_DIM}$(printf '%s' "$out" | head -1)${C_0}"
    else
      warn "Skipped device admin (this build may not declare it yet)"
      [[ -n "$out" ]] && info "${C_DIM}$(printf '%s' "$out" | head -1)${C_0}"
    fi
  fi
  info "${C_DIM}Optional force-lock admin; Shut off itself uses the WRITE_SETTINGS grant. Rollback: adb shell dpm remove-active-admin $HY300_PKG/.PowerAdminReceiver${C_0}"
}

if [[ "$GRANTS_ONLY" == 1 ]]; then
  need_device
  system_access
  echo
  ok "Done. System-access grants checked (grants persist across adb install -r and OTA updates)."
  exit 0
fi

if [[ "$BUILD" == 1 ]]; then
  step "Building the release APK"
  if [[ "$DRY" == 1 ]]; then info "would run: bash scripts/android-build.sh release"
  else bash "$REPO_DIR/scripts/android-build.sh" release; fi
fi
if [[ -z "$APK" ]]; then
  for c in "$REPO_DIR/.out/apk/hy300-os-release.apk" "$REPO_DIR/.out/apk/hy300-os-debug.apk"; do [[ -f "$c" ]] && APK="$c" && break; done
fi
[[ -n "$APK" && -f "$APK" ]] || die "No APK found. Build one: npm run android:build -- release   (or pass --build)"

need_device
RUN="$(new_run_dir provision)"
PREV_HOME="$(current_home)"
if [[ "$PREV_HOME" == */* && "$PREV_HOME" != "$HY300_PKG"/* ]]; then
  printf '%s\n' "$PREV_HOME" > "$RUN/previous-home.txt"
  info "Current home: $PREV_HOME  (saved for restore.sh --stock-home)"
else
  info "Current home: $PREV_HOME"
fi
[[ "$DEV_SDK" =~ ^[0-9]+$ && "$DEV_SDK" -ge 26 ]] || die "HY300 OS needs Android 8.0+ (SDK 26); device reports SDK '$DEV_SDK'."

step "Installing $(basename "$APK") ($(du -h "$APK" | cut -f1))"
installed="$(sh_ dumpsys package "$HY300_PKG" | grep -m1 versionName | sed 's/.*versionName=//' || true)"
[[ -n "$installed" ]] && info "Installed now: $installed"
if [[ "$DRY" == 1 ]]; then
  info "${C_DIM}would run: adb install -r $APK${C_0}"
else
  out="$(adb_ install -r "$APK" 2>&1 | tr -d '\r' || true)"
  if [[ "$out" != *Success* ]]; then
    printf '%s\n' "$out" | tail -3 | sed 's/^/    /' >&2
    if [[ "$out" == *INSTALL_FAILED_UPDATE_INCOMPATIBLE* ]]; then
      warn "The installed HY300 OS was signed with a different key (e.g. a debug build)."
      confirm "Uninstall the old HY300 OS (only app.hy300.os, its settings reset) and install this one?" || die "Stopped."
      adb_ uninstall "$HY300_PKG" >/dev/null 2>&1 || true
      out="$(adb_ install "$APK" 2>&1 | tr -d '\r' || true)"
      [[ "$out" == *Success* ]] || die "Install failed: $out"
    else
      die "Install failed (see above)."
    fi
  fi
  ok "Installed $(sh_ dumpsys package "$HY300_PKG" | grep -m1 versionName | sed 's/.*versionName=//' || true)"
fi

if [[ "$SYSTEM_ACCESS" == 1 ]]; then
  system_access
fi

if [[ "$POWER" == 1 ]]; then
  power_admin
fi

if [[ "$SET_HOME" == 1 ]]; then
  step "Making HY300 OS the home screen"
  now="$(current_home)"
  role="$(home_role_holder)"
  if home_is_ours "$now" && [[ -z "$role" || "$role" == "$HY300_PKG" ]]; then
    ok "Already the home screen${role:+ (HOME role held)}"
  else
    if [[ "$DRY" == 1 ]]; then
      info "${C_DIM}would run: adb shell cmd package set-home-activity $HY300_HOME${C_0}"
      if [[ "$role" != "$HY300_PKG" ]]; then
        info "${C_DIM}would run: adb shell cmd role add-role-holder --user 0 android.app.role.HOME $HY300_PKG${C_0}"
      fi
    else
      res="$(sh_ cmd package set-home-activity "$HY300_HOME")"
      if [[ "$res" != *Success* ]]; then
        warn "set-home-activity said: $res; trying the HOME role"
      fi
      # Direct Boot resolution (before user unlock) picks the ROLE_HOME holder, so keep both the preferred
      # HOME activity and the role holder on HY300 OS; the stock launcher stays installed as fallback.
      role="$(home_role_holder)"
      if [[ -n "$role" && "$role" != "$HY300_PKG" ]]; then
        warn "HOME role was held by $role; re-asserting for HY300 OS"
      fi
      if [[ "$role" != "$HY300_PKG" ]]; then
        sh_ cmd role add-role-holder --user 0 android.app.role.HOME "$HY300_PKG" >/dev/null || true
      fi
      now="$(current_home)"
      role="$(home_role_holder)"
      if home_is_ours "$now" && [[ -z "$role" || "$role" == "$HY300_PKG" ]]; then
        ok "Home is now HY300 OS${role:+ (HOME role held)}"
      elif home_is_ours "$now"; then
        warn "Home resolves to HY300 OS, but the HOME role is still held by $role. Re-run provision.sh or reboot."
      else
        warn "Home still resolves to: $now. Press HOME on the remote and choose HY300 OS > Always."
      fi
    fi
  fi
fi

if [[ "$WRITE_SETTINGS" == 1 ]]; then
  step "Allowing brightness control (WRITE_SETTINGS)"
  if [[ "$(sh_ appops get "$HY300_PKG" WRITE_SETTINGS)" == *allow* ]]; then ok "Already allowed"
  else run shell appops set "$HY300_PKG" WRITE_SETTINGS allow && ok "Allowed"; fi
fi

if [[ "$DRY" != 1 ]]; then
  step "Opening HY300 OS"
  adb_ shell am start -W -n "$HY300_HOME" 2>&1 | tr -d '\r' | grep -E "Status|TotalTime" | sed 's/^/  /' || true
fi
echo
ok "Done. The stock launcher is untouched; undo any time with: bash toolkit/adb/restore.sh --stock-home"
