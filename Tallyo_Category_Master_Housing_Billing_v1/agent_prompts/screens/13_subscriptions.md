# Subscriptions & Recurring

## Goal
Design and implement the subscriptions & recurring screen for Tallyo.

## Requirements
Recurring merchant, expected date/amount, confidence and cancellation/user action reminders. Do not auto-cancel or change payments.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
