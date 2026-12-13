# Financial Intelligence

## Goal
Design and implement the financial intelligence screen for Tallyo.

## Requirements
Each insight includes evidence, time period, confidence, impact and recommended action. User approves all consequential changes.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
