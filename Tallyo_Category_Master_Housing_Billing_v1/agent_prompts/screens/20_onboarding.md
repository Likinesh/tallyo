# First-run Local Vault

## Goal
Design and implement the first-run local vault screen for Tallyo.

## Requirements
Explain local encrypted vault, unlock credential and recovery phrase/key. No network dependency for local-only mode.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
