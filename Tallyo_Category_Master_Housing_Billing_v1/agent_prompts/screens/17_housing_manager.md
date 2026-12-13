# Housing Agreements

## Goal
Design and implement the housing agreements screen for Tallyo.

## Requirements
Separate property cards and agreement terms. Include a billing-convention dropdown per agreement: month-end (current rent + current-month bills), month-start (current rent + previous-month bills), custom (invoice day 1–28 and per-charge period offsets), and not configured (no auto-generation). Show that the Gurugram month-start preset is inferred and needs confirmation; keep Noida PG unconfigured.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
