# Overview / Financial Command Centre

## Goal
Design and implement the overview / financial command centre screen for Tallyo.

## Requirements
Prioritize available balance, month-to-date cashflow, next obligations, and one evidence-backed intelligence insight. Provide clear Quick Add and view-all actions. Avoid decorative charts without a decision purpose.

## Implementation guardrails
- Inspect the current React/Electron and React Native implementations before editing.
- Reuse shared tokens and components where practical; adapt composition per form factor.
- Support responsive, keyboard-accessible interactions and loading/empty/error states.
- Use shared domain/repository methods; do not embed business calculations in UI.
- Add tests for any new calculation or persistence behaviour.
- Do not create mock success states for actions that are not connected to real persistence.
