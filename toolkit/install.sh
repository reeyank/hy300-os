#!/usr/bin/env bash
# One command from a Mac to a projector running HY300 OS:
#   bash toolkit/install.sh 192.168.1.150        # over Wi-Fi (wireless debugging; HOST or HOST:PORT)
#   bash toolkit/install.sh                      # over a USB data cable
#   bash toolkit/install.sh 192.168.1.150 --write-settings   # extra flags go to provision.sh
# Builds the release APK if needed, installs it, allows the system screens' permissions (Wi-Fi, Bluetooth,
# storage; skip with --no-system-access), makes it the home screen, then saves a read-only inventory.
# After a fresh install/reinstall run: bash toolkit/adb/provision.sh --grants-only  (grants survive updates).
# Nothing is disabled here; de-bloat is a separate, explicit step (toolkit/adb/debloat.sh, dry run by default).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEV=()
if [[ $# -gt 0 && "$1" != -* ]]; then DEV=(--ip "$1"); shift; fi
[[ -f "$HERE/../.out/apk/hy300-os-release.apk" ]] || bash "$HERE/../scripts/android-build.sh" release
bash "$HERE/adb/provision.sh" "${DEV[@]+"${DEV[@]}"}" "$@"
echo
bash "$HERE/adb/inventory.sh" "${DEV[@]+"${DEV[@]}"}" > /dev/null && echo "Inventory saved under toolkit/out/ (newest inventory-* folder; summary.txt has the highlights)."
echo
echo "Optional next steps:"
echo "  bash toolkit/adb/provision.sh ${DEV[*]+"${DEV[*]}"} --grants-only  # re-grant system screens after a fresh install"
echo "  bash toolkit/adb/checks.sh ${DEV[*]+"${DEV[*]}"} --keys 20   # memory, cold start, WebView, remote keycodes"
echo "  bash toolkit/adb/debloat.sh ${DEV[*]+"${DEV[*]}"}            # dry run of the security clean-up"
