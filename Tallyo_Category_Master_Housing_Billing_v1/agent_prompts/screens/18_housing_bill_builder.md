# Housing Bill Builder

## Goal
Design and implement the housing bill builder screen for Tallyo.

## Requirements
Charge rows choose pricing mode and unit. Show rent billing month, invoice date, rent service period, each charge service period, due date and payment date separately. Support month-end/current-period and month-start/previous-utilities conventions plus custom issue day and per-charge offsets. Metered calculation is rate × reading difference; manual override needs a reason.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
