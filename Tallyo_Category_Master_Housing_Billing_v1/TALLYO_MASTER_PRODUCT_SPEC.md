# Tallyo — Master Product, UX, Architecture & Implementation Specification v4

**Status:** Consolidated implementation handoff. **Date:** 13 December 2026. **Repository:** `Likinesh/tallyo`.

## 1. Product direction

Tallyo is a privacy-first Personal Financial Intelligence Platform for India. It should behave like a personal finance command centre rather than only an expense tracker. The product loop is: **detect → understand → simulate → recommend → user approves → monitor**. The platform may explain and recommend, but deterministic finance code performs all calculations and users approve consequential actions.

## 2. Audience, business and privacy

- Initial market: India.
- Business model: SaaS, with a useful local-only mode and optional private sync / premium intelligence.
- Privacy principle: local encrypted vault is the user's source of truth. Cloud sync is optional and should use end-to-end encryption when described as private sync.
- The backend must not become the only place from which a user can recover readable financial data. Recovery keys and threat-model trade-offs must be explicit.

## 3. Product areas and screen map

1. Overview / financial command centre.
2. Transactions list and search.
3. Quick Add transaction.
4. Transaction detail, edit and split allocations.
5. Financial Intelligence / insights.
6. Cashflow analysis.
7. Financial Calendar / obligations.
8. Budgets.
9. Goals.
10. Accounts and account detail.
11. Net worth / assets and liabilities.
12. Forecasts and scenario simulator.
13. Subscriptions and recurring payments.
14. Reports and export.
15. Imports, receipt OCR and reconciliation.
16. Document vault.
17. Housing & Rent Manager / agreements.
18. Housing bill builder, bill detail and payment allocation.
19. Settings and integrations.
20. First-run local vault onboarding.
21. Device pairing and private sync.
22. Recovery, security and privacy controls.

Every screen brief is in `agent_prompts/screens/`. Desktop and mobile should share domain logic and consistent design tokens, but layouts should be adapted to each platform rather than mechanically shrunk.

## 4. UX and design system

- Calm, confident finance UI; visual hierarchy should prioritize available balance, cashflow, upcoming obligations and evidence-backed insights.
- Dark theme is the product's primary visual direction, with warm gold accent; light mode remains supported.
- Typography: Inter for data/UI and Fraunces only as a restrained editorial accent for prominent figures/marketing moments.
- Dense data tables on desktop; compact cards and bottom navigation on mobile.
- Every insight should expose its reason, data period, confidence/evidence and a safe next action.
- Never bury add-transaction, search, upcoming bills or account balances.
- Empty states teach setup; error states explain recovery; destructive actions require confirmation.

## 5. Financial category master

Use the provided canonical `CATEGORY_MASTER.json` / `.csv` (115 category records: parent categories plus subcategories). Keep stable deterministic system IDs, allow custom user categories and subcategories, and protect reserved system IDs from destructive edits.

Top-level groupings include Housing, Food & Dining, Groceries & Household, Transportation, Intercity Travel, Shopping & Personal, Health & Medical, Utilities & Connectivity, Gifts & Social, Entertainment, Personal Services, Education & Learning, Insurance & Protection, Debt & Loan Payments, Work & Professional and Miscellaneous. Income categories are seeded separately.

Accounting classifications are not all categories:
- Refundable deposits = asset receivable.
- Rent advance/prepayment = prepaid asset until consumed by covered rent period.
- Digital gold and SIP contributions = investments / transfer to investment account, not expenses.
- Own-account transfers = linked transfer pair, not income or expense.
- Expense categories represent consumed goods/services; income categories represent earnings/refunds where appropriate.

## 6. Transaction model behaviour

- A payment may be split into multiple categorized lines; child line amounts must sum to the actual payment.
- Group header is display-only and must not be counted alongside child ledger rows.
- Preserve source description and original imported values; normalized category is additive metadata.
- Keep AI confidence and user-confirmed state. Merchant rules can learn only from explicit user confirmation or strong deterministic matches.
- AI must not infer missing meter readings, deposit status, transaction account, or money movement.

## 7. Housing & Rent Manager

Each rental/PG agreement is independent. Required features: agreement dates/status; monthly rent; refundable deposit; lock-in; notice; minimum stay; rent due date; billing convention; charge definitions; meter series; monthly bills; payments; payment allocations; deposit asset ledger; and reconciliation review.

### 7.1 Billing convention dropdown

**Mode A — Month-end, current-period bills** (`month_end_current_period`): issue invoice on the final day of the month. Rent and metered/variable utilities apply to the same month. Example: 30 September invoice = September rent + September electricity/water/etc.

**Mode B — Month-start, previous-period utilities** (`month_start_previous_utilities`): issue invoice on the first day of the month. Rent applies to the current month, while metered/utility charges apply to the previous month. Example: 1 October invoice = October rent + September electricity/water/etc.

**Custom** (`custom`): user selects an invoice day from 1–28 and a service-period offset for each charge. A charge may inherit the agreement default or override it. **Not configured** (`unconfigured`): no automatic bills until a choice is made.

The billing convention is selected independently for each housing agreement; it must never be a global assumption shared across all properties or landlords. For every draft, show a preview with the invoice date, rent service period and individual utility/charge service periods before the user saves or issues the bill. A cycle setting change affects future draft bills only and must not rewrite issued/paid bills.

The billing month is the rent month. Each charge line stores its own service-period dates. Invoice date, due date and actual payment date are always separate. A previous-month utility line must use readings from that previous service period, not readings based merely on the invoice date.

### 7.2 Suggested configuration from supplied rent sheet

The import also preserves the five Gurugram historical payment rows (21 Sep, 23 Sep, 4 Oct, 4 Nov and 3 Dec 2026), including source type, amount paid and `Paid By`. They are review/reconciliation records, not automatically allocated bill payments. See `06d_rent_payment_history_reconciliation.csv`. The planned 1 Jan–1 Apr 2027 dates are schedule entries, not paid transactions.


- Gurugram 1RK: ₹16,000 rent; ₹16,000 security deposit due; lock-in 5 months; notice 30 days; electricity ₹11/unit. Payment pattern strongly matches Mode B: ₹16,170 on 4 Oct is consistent with ₹16,000 October rent + ₹170 September electricity; ₹11,520 on 4 Nov is consistent with ₹11,000 net rent + ₹520 prior-period electricity; ₹16,616 on 3 Dec is consistent with ₹16,000 December rent + ₹616 prior-period electricity. Treat this as an inferred recommendation and ask the user to confirm. The ₹5,000 advance/credit needs review; do not auto-classify it as a deposit or rent credit.
- Noida Boys PG: ₹8,000 rent; ₹4,000 deposit; ₹12/unit electricity; joined 20 Aug 2026, vacated 19 Sep 2026; notice 15 days; minimum stay 2 months. Historical billing convention not established; leave unconfigured.

### 7.3 Charge configuration

A charge definition has a name, category, pricing mode, unit, rate, effective dates and optional service-period offset. Pricing modes: fixed, metered, quantity, per-day, per-person and per-item. Units: flat, unit, kWh, litre, cylinder, day, person, item, month. Presets include rent, electricity, water, gas, maintenance, internet, parking, cleaning and other.

### 7.4 Calculator rules

- Metered amount = (current reading − previous reading) × rate.
- Quantity/day/person/item amount = quantity × rate.
- Fixed charge = configured flat amount.
- Use integer paise for money and integer thousandths for readings/quantities. Example: 52.0 → 67.5 at ₹11/unit = 15.5 units × ₹11 = ₹170.50.
- Manual override retains calculated value, override amount and mandatory reason.
- Rates are effective-dated. Issued/paid bills keep immutable calculation snapshots.
- A meter reset/replacement must be explicit; do not permit a lower reading in the same meter series.

### 7.5 Payments and deposits

Payment form captures date, amount, paid-by, method and allocations. Allocations across bill items must total the payment. Refundable deposits use a deposit asset ledger: current asset = paid − refunded − retained. Retained amount becomes an expense only when the reason/category is confirmed. Rent prepayment is a separate asset and is expensed over the period covered.

## 8. Private sync architecture

Each device retains its own encrypted SQLite vault. Optional cloud sync transports encrypted operations/blobs. Pairing uses an authenticated one-time code/QR, with key wrapping; never place raw recovery keys or passwords in a QR. Conflicts use stable transaction IDs, idempotent operations and deterministic merges. Financial amount/account conflicts should be surfaced for review rather than silently last-write-wins. Revoking a device cannot erase data already downloaded to it. A user-held recovery key is required if the service cannot decrypt user data.

## 9. AI agent requirements

AI may classify, explain, summarize, propose tags, extract document fields and draft insights. It must call deterministic domain tools for calculations and must not invent missing data. Use confidence thresholds and user confirmation for ambiguous cases. Never autonomously transfer, invest, pay, delete ledger history or change account balances. For OCR, preserve raw source and field-level confidence; summaries must link back to evidence.

## 10. Architecture alignment with current repository

Repository review shows a monorepo with Electron desktop, Expo/React Native mobile, shared TypeScript workspaces and Drizzle DB package (`packages/db/src/sqlite/schema.ts`, `packages/db/src/pg/schema.ts`). Do not introduce a Prisma migration into the existing database package without an explicit architecture decision. Local SQLite is the local vault; PostgreSQL is the sync/service database. New shared domain logic should be pure TypeScript under `packages/core` and consumed by desktop/mobile/server.

## 11. Recommended integration plan

1. Back up vault and Neon development database.
2. Add category schema/seed and tenant-aware Postgres category IDs.
3. Add housing agreement/charge/bill/item/payment/allocation/deposit tables and split transaction groups.
4. Add billing-cycle fields and period resolution helper.
5. Add shared repositories/services that use transaction-safe mutations and append to change log.
6. Add sync allowlist and remote-apply handling for all syncable housing entities.
7. Add desktop and mobile UI with the same business rules.
8. Add tests for money rounding, metered charges, service-period offsets, month/year boundaries, leap years, manual overrides, partial payments, deposits, splits, sync replay and immutable issued bills.
9. Run migration replay, typecheck, tests, build, and end-to-end local vault recovery tests.

## 12. Scope and safety boundaries

This is a design and implementation handoff, not a production database migration. The standalone HTML is a non-persistent prototype. Example agreement details and cycle inference must be user-confirmed before recurring billing. No production source files have been altered by this handoff package.

Manual amount overrides require a non-empty reason; enforce this in the shared calculator/domain validation and in SQLite/PostgreSQL persistence constraints.

New agreements default to `unconfigured`; automatic recurring bill generation remains disabled until the user selects a billing convention. Never assume month-end as a global default.

## Historical Gurugram rent-cycle interpretation (confirmation required)
The supplied sheet most likely follows month-start billing for Gurugram: current-month rent plus the utility amount entered on the preceding dated row. Candidate compositions are 4 Oct 2026: ₹16,000 + prior-row source ₹170 = ₹16,170 (meter formula ₹170.50; ₹0.50 delta); 4 Nov: ₹11,000 + prior-row source ₹520 = ₹11,520 (meter formula ₹520.30; ₹0.30 delta); 3 Dec: ₹16,000 + prior-row source ₹616 = ₹16,616 (meter formula ₹616.00). Preserve source amounts and formula amounts separately. The ₹5,000 advance may explain the reduced rent line on 4 Nov but is not automatically allocated. The 23 Sep ₹20,130 Rent+Deposit payment remains unresolved. These are reconciliation candidates, not posted bill allocations.
