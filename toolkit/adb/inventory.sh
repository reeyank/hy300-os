#!/usr/bin/env bash
# READ-ONLY device inventory. Changes nothing on the projector.
#   bash toolkit/adb/inventory.sh [--ip 192.168.1.150] [-s SERIAL] [outDir]
# Writes raw dumps plus summary.txt (model, WebView, home, vendor packages and how the toolkit classifies them).
set -euo pipefail
# shellcheck source=toolkit/adb/lib.sh
source "$(dirname "$0")/lib.sh"
parse_common "$@"
need_device
OUT="${REST_ARGS[0]:-$(new_run_dir inventory)}"
mkdir -p "$OUT"

step "Collecting (read-only) into $OUT"
sh_ getprop > "$OUT/getprop.txt"
sh_ pm list packages -f --user 0 > "$OUT/packages.txt"
sh_ pm list packages -s --user 0 > "$OUT/packages-system.txt"
sh_ pm list packages -3 --user 0 > "$OUT/packages-user.txt"
sh_ pm list packages -d --user 0 > "$OUT/packages-disabled.txt"
sh_ pm list packages -3 -i --user 0 > "$OUT/packages-user-installer.txt"
sh_ cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME > "$OUT/home-activities.txt"
current_home > "$OUT/current-home.txt"
sh_ cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER > "$OUT/leanback-activities.txt"
sh_ cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER > "$OUT/launcher-activities.txt"
{ sh_ wm size; sh_ wm density; } > "$OUT/display.txt"
sh_ cat /proc/meminfo > "$OUT/meminfo.txt"
sh_ dumpsys meminfo > "$OUT/dumpsys-meminfo.txt"
sh_ dumpsys webviewupdate > "$OUT/webviewupdate.txt"
sh_ dumpsys tv_input > "$OUT/tv-input.txt"
sh_ dumpsys activity services > "$OUT/services.txt"
sh_ settings list global > "$OUT/settings-global.txt"
sh_ getevent -p > "$OUT/input-devices.txt"
sh_ ls -l /system/xbin/hotacksu /system/bin/qw /system/bin/runin.sh > "$OUT/backdoor-files.txt"
for f in /oem/usr/keylayout/sunxi-ir.kl /vendor/usr/keylayout/sunxi-ir.kl /system/usr/keylayout/sunxi-ir.kl; do
  sh_ cat "$f" > "$OUT/ir-keylayout-$(basename "$(dirname "$(dirname "$(dirname "$f")")")").kl"
done

pkgs() { sed -n 's/^package:.*=\(.*\)$/\1/p; s/^package:\([^=]*\)$/\1/p' "$OUT/packages.txt" | sort -u; }
classify() {
  local p="$1"
  if grep -qx "$p" <(read_list "$TOOLKIT_DIR/adb/lists/debloat-security.txt"); then echo "security-list"
  elif grep -qx "$p" <(read_list "$TOOLKIT_DIR/adb/lists/debloat-bloat.txt"); then echo "bloat-list"
  elif is_protected "$p"; then echo "protected"
  else echo "-"; fi
}
{
  echo "Model:      $DEV_MAKER $DEV_MODEL (hardware $DEV_HW, flavor $DEV_FLAVOR)"
  echo "Board:      $(sh_ getprop ro.board.platform)  ABIs: $(sh_ getprop ro.product.cpu.abilist)"
  echo "Build:      $DEV_BUILD"
  echo "Android:    $DEV_RELEASE (SDK $DEV_SDK)"
  echo "RAM:        $(grep MemTotal "$OUT/meminfo.txt" | tr -s ' ')"
  echo "Display:    $(tr '\n' ' ' < "$OUT/display.txt")"
  echo "WebView:    $(grep -m1 'Current WebView package' "$OUT/webviewupdate.txt" | sed 's/^ *//')"
  echo "Home now:   $(cat "$OUT/current-home.txt")"
  echo "SELinux:    $(sh_ getenforce)"
  echo "Backdoors:  $(grep -v 'No such file' "$OUT/backdoor-files.txt" | tr '\n' ' ')"
  echo
  echo "HOME activities:"; grep '/' "$OUT/home-activities.txt" | sed 's/^/  /' || true
  echo
  echo "HDMI / TV inputs:"; grep -iE 'HdmiInputService|inputId|state' "$OUT/tv-input.txt" | head -20 | sed 's/^/  /' || true
  echo
  echo "Vendor packages (com.htc / com.hy / com.hotack / com.hysd / com.softwinner / com.mphotool / cast):"
  while IFS= read -r p; do
    case "$p" in
      com.htc.*|com.hy.*|com.hotack.*|com.hysd.*|com.softwinner.*|com.mphotool.*|com.android.toofifi|com.android.nfx|com.android.ytb|*cast*|*mirror*|*airplay*|*eshare*|*hpplay*)
        state="enabled"; grep -qx "package:$p" "$OUT/packages-disabled.txt" && state="disabled"
        printf '  %-48s %-9s %s\n' "$p" "$state" "$(classify "$p")" ;;
    esac
  done < <(pkgs)
  echo
  echo "User-installed apps (installer):"; sed 's/^package:/  /' "$OUT/packages-user-installer.txt"
} > "$OUT/summary.txt"
cat "$OUT/summary.txt"
echo
ok "Saved to $OUT (nothing on the device was changed)"
