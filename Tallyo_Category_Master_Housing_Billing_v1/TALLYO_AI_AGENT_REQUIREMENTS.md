# Tallyo AI Agent Requirements

## Allowed responsibilities
Transaction categorization suggestions, merchant normalization, receipt/SMS/document extraction, cashflow narrative, anomaly explanation, forecast explanation, retrieval over user-approved financial documents and draft scenario comparisons.

## Disallowed responsibilities
AI must not calculate balances/taxes/interest/utility bills itself, modify transactions without approval, initiate payments/transfers/investments, infer missing meter readings, convert deposits to expenses, or silently reclassify ambiguous historic data.

## Tool contract
AI emits structured intent with source transaction IDs, proposed category/subcategory IDs, confidence, reasoning evidence, and unresolved fields. Domain services validate every action. Deterministic TypeScript core owns all money arithmetic.

## Confidence handling
- High confidence and user-confirmed merchant rule: may suggest preselected category but still display it.
- Medium confidence: present one suggestion with evidence and confirm action.
- Low confidence/mixed use: ask user or send to review queue.

## Privacy
Redact sensitive fields before cloud inference. Local-only mode must not send transaction/document contents off device. Explain data flow and allow opt-out.
