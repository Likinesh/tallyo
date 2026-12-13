# Transaction Detail & Split

## Goal
Design and implement the transaction detail & split screen for Tallyo.

## Requirements
Show source, category, tags, account, AI confidence and audit history. Split line amounts must balance exactly to parent payment; avoid double counting group and children.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
