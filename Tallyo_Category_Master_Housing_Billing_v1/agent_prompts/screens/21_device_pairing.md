# Device Pairing & Private Sync

## Goal
Design and implement the device pairing & private sync screen for Tallyo.

## Requirements
Authenticated one-time QR/code; exchange wrapped key material only. Show device name, expiry and trust confirmation. QR is not a place for raw password/recovery secret.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
