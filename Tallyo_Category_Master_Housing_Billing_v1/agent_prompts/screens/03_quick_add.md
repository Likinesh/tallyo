# Quick Add Transaction

## Goal
Design and implement the quick add transaction screen for Tallyo.

## Requirements
Fast amount/date/account/description capture with suggested category. Allow split line items and explicit transaction type. Preserve user control; AI suggestions require confirmation.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
