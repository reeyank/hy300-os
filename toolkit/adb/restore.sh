#!/usr/bin/env bash
# Undo toolkit changes. Nothing here uninstalls or disables anything.
#   bash toolkit/adb/restore.sh [--ip HOST] [-s SERIAL]                 re-enable what the LATEST debloat run disabled
#   bash toolkit/adb/restore.sh RUN_DIR|restore.sh                      re-enable what that run disabled
#   bash toolkit/adb/restore.sh --all                                   re-enable every allow-listed package that is disabled
#                                                                       (works even if the run logs are lost)
#   bash toolkit/adb/restore.sh --stock-home                            make the original launcher the home screen again
#   bash toolkit/adb/restore.sh --remove-hy300                         also uninstall HY300 OS (app.hy300.os only)
# Flags combine, e.g. --all --stock-home.
set -euo pipefail
# shellcheck source=toolkit/adb/lib.sh
source "$(dirname "$0")/lib.sh"
parse_common "$@"
TARGET=""; ALL=0; STOCK=0; REMOVE=0
set -- "${REST_ARGS[@]+"${REST_ARGS[@]}"}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --all) ALL=1; shift ;;
    --stock-home) STOCK=1; shift ;;
    --remove-hy300) REMOVE=1; STOCK=1; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    -*) die "Unknown option: $1 (see --help)" ;;
    *) TARGET="$1"; shift ;;
  esac
done
need_device
load_pkg_cache
enable_pkg() {
  local out
  out="$(sh_ pm enable --user 0 "$1")"
  if [[ "$out" == *enabled* ]]; then ok "$1"; else warn "$1: $out"; fi
}

did=0
if [[ "$ALL" == 1 ]]; then
  step "Re-enabling every allow-listed package that is disabled"
  while IFS= read -r p; do
    [[ "$(pkg_state "$p")" == disabled ]] && enable_pkg "$p"
  done < <(cat "$TOOLKIT_DIR"/adb/lists/debloat-*.txt | sed 's/#.*//' | awk 'NF{print $1}' | sort -u)
  did=1
elif [[ -n "$TARGET" || "$STOCK" == 0 ]]; then
  if [[ -z "$TARGET" ]]; then
    TARGET="$(find "$OUT_ROOT" -maxdepth 1 -type d -name 'debloat-*' 2>/dev/null | sort | tail -1)"
    [[ -n "$TARGET" ]] || die "No debloat runs in $OUT_ROOT. Use --all to re-enable everything on the allow-lists."
  fi
  [[ -d "$TARGET" ]] && TARGET="$TARGET/restore.sh"
  [[ -f "$TARGET" ]] || die "Not found: $TARGET"
  step "Re-enabling packages from $TARGET"
  while IFS= read -r p; do enable_pkg "$p"; done < <(awk '$1=="en"{print $2}' "$TARGET")
  did=1
fi

if [[ "$STOCK" == 1 ]]; then
  step "Restoring the stock home screen"
  prev="$(find "$OUT_ROOT" -maxdepth 2 -path '*/provision-*/previous-home.txt' 2>/dev/null | sort | tail -1)"
  home=""
  if [[ -n "$prev" ]]; then home="$(head -1 "$prev")"; info "Stock home recorded by provision.sh: $home"; fi
  if [[ -z "$home" || "$home" == *"$HY300_PKG"* || "$home" != */* ]]; then
    home="$(sh_ cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME \
      | grep '/' | grep -v "$HY300_PKG" | grep -v FallbackHome | head -1 | tr -d ' ')"
  fi
  [[ -n "$home" ]] || die "Could not find the stock launcher. Open Settings > Apps > Default apps > Home app on the projector."
  res="$(sh_ cmd package set-home-activity "$home")"
  if [[ "$res" == *Success* ]]; then ok "Home is now $home"; else warn "set-home-activity: $res"; fi
  if [[ "$REMOVE" == 1 ]]; then
    confirm "Uninstall HY300 OS (app.hy300.os)?" && { adb_ uninstall "$HY300_PKG" | tr -d '\r'; ok "HY300 OS removed"; }
  fi
  adb_ shell input keyevent KEYCODE_HOME >/dev/null 2>&1 || true
  did=1
fi
[[ "$did" == 1 ]] && { sh_ sync >/dev/null; ok "Done. Wait ~15 s before rebooting so Android saves the change."; }
