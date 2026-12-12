# Desktop release evidence

Updated 2026-12-12 from commit `bb0a2cf`.

## Verified artifact

- Path: `apps/desktop/release/win-unpacked/Tallyo.exe`
- Target: Windows x64 unpacked directory artifact
- SHA-256: `e86d79b84fd283f647fdd55a4323b4b058c6b0b6d93894efae55a87bc0927b23`
- Icon: associated Windows icon resource detected at `32x32`; source asset is `apps/desktop/build-resources/tallyo-mark.png`.
- Artifact gate: `node scripts/verify-electron-artifact.mjs apps/desktop/release/win-unpacked` passed.
- ASAR gate: no `local-http-bridge`, secrets, or unsafe-eval markers detected; required CSP/API markers present.
- EAS: intentionally not started.

## Environment limitation

Normal launch exits with `-2147483645` in the current managed Windows environment. A `--no-sandbox --disable-gpu` diagnostic launch exits cleanly but reports access-denied Chromium cache/lock paths. This is not accepted as a working-release smoke test; native launch and installer validation remain open under T6.14/T6.15.

The artifact is unpacked and unsigned. A signed installer and update feed still require release credentials and external CI evidence.
