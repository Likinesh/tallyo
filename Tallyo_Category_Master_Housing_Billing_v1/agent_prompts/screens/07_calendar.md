# Financial Calendar

## Goal
Design and implement the financial calendar screen for Tallyo.

## Requirements
Show rent, EMIs, subscriptions, bill due dates and expected income. Invoice date, bill service period, due date and actual payment date remain distinct.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
