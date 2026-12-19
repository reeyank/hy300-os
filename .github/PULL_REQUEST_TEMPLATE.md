## Summary

<!-- What changed and why? Link related issues if any. -->

## Verification

<!-- Commands you ran and what they printed. The CI workflow runs typecheck, build, the debug APK build, and the host tests. -->

- [ ] `npm run typecheck` and `npm run build`
- [ ] `bash scripts/test-update-core.sh` and `bash toolkit/remote/test/run-host-test.sh` (after `npm run android:build`)
- [ ] D-pad and screenshot harnesses for UI changes (for example `node scripts/wave5-dpad.mjs --dist dist`, `node scripts/power-dpad.mjs --dist dist`, `node toolkit/remote/audit-buttons.mjs`)
- [ ] Checked on a real HY300 Pro, or noted below what stays unverified on device:

## Checklist

- [ ] Every screen stays reachable with the D-pad alone, focus is visible, and nothing else needs a pointer or touch.
- [ ] 1280×720 panel fit, text clipping, DOM size, and the 1 GB RAM / WebView budgets were checked; reduced motion still works.
- [ ] No new npm dependencies without a note here explaining why; existing dependencies were not swapped or upgraded casually.
- [ ] Stock features (keystone, focus, 180° rotation, ScreenCast/AirPlay, HDMI/USB input, Wi-Fi/Bluetooth, speaker) are untouched, and no vendor package is disabled or uninstalled.
- [ ] Docs in `docs/` were updated when behavior, commands, or configuration changed.
- [ ] No secrets, tokens, signing keys or keystores, personal IP addresses, personal Wi-Fi names, or private data are included.
- [ ] Hosted files were not deployed from this pull request.
