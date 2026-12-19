#!/usr/bin/env bash
# Conservative, reversible de-bloat. DRY-RUN by default: prints the plan and changes nothing.
#   bash toolkit/adb/debloat.sh [--ip 192.168.1.150] [-s SERIAL] [--profile security|bloat|all] [--list FILE] [--apply] [-y]
# Rules:
#   - only packages on an allow-list (toolkit/adb/lists/debloat-*.txt) are candidates
#   - anything in lists/keep.txt (ScreenCast, HDMI/USB input, keystone/focus, WebView, Settings, Play Store,
#     YouTube/Netflix, Wi-Fi/BT, audio, remote, stock launcher, HY300 OS) is refused even if a list names it
#   - pm disable-user --user 0 only. Never uninstall. Every run writes toolkit/out/debloat-<time>/restore.sh first.
set -euo pipefail
# shellcheck source=toolkit/adb/lib.sh
source "$(dirname "$0")/lib.sh"
parse_common "$@"
PROFILE="security"; APPLY=0; LISTS=()
set -- "${REST_ARGS[@]+"${REST_ARGS[@]}"}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --profile) PROFILE="$2"; shift 2 ;;
    --list) LISTS+=("$2"); shift 2 ;;
    --apply) APPLY=1; shift ;;
    --dry-run) APPLY=0; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) die "Unknown option: $1 (see --help)" ;;
  esac
done
L="$TOOLKIT_DIR/adb/lists"
if [[ ${#LISTS[@]} -eq 0 ]]; then
  case "$PROFILE" in
    security) LISTS=("$L/debloat-security.txt") ;;
    bloat) LISTS=("$L/debloat-bloat.txt") ;;
    all) LISTS=("$L/debloat-security.txt" "$L/debloat-bloat.txt") ;;
    *) die "Unknown profile '$PROFILE' (security | bloat | all)" ;;
  esac
fi
for f in "${LISTS[@]}"; do [[ -f "$f" ]] || die "List not found: $f"; done

need_device
load_pkg_cache
step "Plan ($([[ "$APPLY" == 1 ]] && echo APPLY || echo dry run); lists: $(for f in "${LISTS[@]}"; do basename "$f"; done | tr '\n' ' '))"
PLAN=()
while IFS= read -r p; do
  [[ -n "$p" ]] || continue
  if is_protected "$p"; then printf '  %-44s %sPROTECTED, skipped%s\n' "$p" "$C_WARN" "$C_0"; continue; fi
  case "$(pkg_state "$p")" in
    missing)  printf '  %-44s %snot on this unit%s\n' "$p" "$C_DIM" "$C_0" ;;
    disabled) printf '  %-44s already disabled\n' "$p" ;;
    enabled)  printf '  %-44s %swill disable%s\n' "$p" "$C_B" "$C_0"; PLAN+=("$p") ;;
  esac
done < <(for f in "${LISTS[@]}"; do read_list "$f" | awk '{print $1}'; done | awk '!seen[$0]++')

if [[ ${#PLAN[@]} -eq 0 ]]; then ok "Nothing to do."; exit 0; fi
if [[ "$APPLY" != 1 ]]; then
  echo
  info "Dry run: nothing changed. Apply with: bash toolkit/adb/debloat.sh --profile $PROFILE --apply${IP:+ --ip $IP}"
  exit 0
fi

confirm "Disable ${#PLAN[@]} package(s) on $SERIAL? (reversible with restore.sh)" || die "Stopped, nothing changed."
RUN="$(new_run_dir debloat)"
RESTORE="$RUN/restore.sh"
# shellcheck disable=SC2016,SC2028  # writing a script: these expand when restore.sh runs, not now
{
  echo '#!/usr/bin/env bash'
  echo "# Restore for debloat run $(basename "$RUN") on $DEV_MAKER $DEV_MODEL ($SERIAL). Re-enables exactly what was disabled."
  echo '# Usage: bash restore.sh [SERIAL]'
  echo 'set -u'
  printf 'ADB="${ADB:-%s}"\n' "$ADB"
  printf 'S="${1:-${ANDROID_SERIAL:-%s}}"\n' "$SERIAL"
  echo 'en() { "$ADB" -s "$S" shell pm enable --user 0 "$1" | tr -d "\r"; }'
} > "$RESTORE"
chmod +x "$RESTORE"
current_home > "$RUN/home-before.txt"
LOG="$RUN/log.txt"
step "Disabling (log: $LOG)"
changed=0
for p in "${PLAN[@]}"; do
  echo "en $p" >> "$RESTORE"
  out="$(sh_ pm disable-user --user 0 "$p")"
  echo "$p: $out" >> "$LOG"
  if [[ "$out" == *disabled-user* ]]; then ok "$p"; changed=$((changed + 1))
  else warn "$p: $out"; fi
done
echo 'echo "Re-enabled. Reboot the projector to finish."' >> "$RESTORE"
# Package state is flushed lazily; give it time before anyone reboots (otherwise a change can be lost).
info "Letting Android save the change..."; sleep 15; sh_ sync >/dev/null
[[ "$(current_home)" == "$(cat "$RUN/home-before.txt")" ]] || warn "Home activity changed during the run: $(current_home)"
echo
ok "Disabled $changed of ${#PLAN[@]}. Undo: bash $RESTORE   (or: bash toolkit/adb/restore.sh)"
