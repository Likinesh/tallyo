# Integration notes for the current Tallyo repository

Repository inspected: `Likinesh/tallyo`.

The current code uses Drizzle, not Prisma, in `packages/db`. The local schema is `packages/db/src/sqlite/schema.ts`; the cloud schema is `packages/db/src/pg/schema.ts`. SQLite migrations currently run through `0003_receipt_vault_bytes`; PostgreSQL has `0001_initial`. The local category table supports one parent level and `kind` is restricted to `expense | income`. The transaction tables currently have no split-group field. Existing SQLite built-in category IDs are deterministic and were reused for the parent categories in the seed.

## Files in this bundle
- `CATEGORY_MASTER.json`: canonical parent + child list and non-expense movement definitions.
- `01_category_master_seed.sqlite.sql`: idempotent seed for local SQLite.
- `02_category_master_seed.postgres.sql`: per-user category seed for Postgres; set `user_id` and `device_id` before running.
- `03_legacy_category_mapping.csv`: map old categories to the new tree.
- `04_transaction_description_rules.csv`: deterministic first-pass text rules.
- `05_historical_transaction_review.csv`: concrete historical transactions that should not be auto-split or reclassified without review.
- `06_housing_agreement_import.json`: the Gurugram 1RK and Noida PG terms plus preserved historical payment fields and planned future billing dates.
- `06d_rent_payment_history_reconciliation.csv`: payment date, source type, raw rent/electric fields, meter readings, amount paid and `Paid By`; these stay in review and are not auto-allocated.
- `07/08_housing_billing_schema.*.sql`: add-on tables for agreements, charge definitions, bills, bill items, payments, allocations and deposit assets.
- `09/10_transaction_splits.*.sql`: split transaction group tables and transaction foreign key.
- `11_housing_charge_calculator.ts`: deterministic paise-safe calculator.

## Required application integration (not applied to GitHub)
1. Add SQLite migration `0004_category_master_housing.ts` based on the SQL in this bundle and add it to `ALL_SQLITE_MIGRATIONS`.
2. Apply `00_postgres_category_tenant_key.sql` before the per-user Postgres category seed and before the PostgreSQL housing schema, because housing charge rows reference tenant-scoped categories using `(user_id, category_id) → categories(user_id,id)`. The housing schema also uses composite tenant-aware foreign keys for agreement/bill/payment relationships to prevent cross-user row linking. Update the Drizzle `pgCategoriesTable` primary key to `(user_id,id)`; this is necessary because local built-in category IDs are deterministic and repeat across users. Then add PostgreSQL migration `0002_category_master_housing.ts` based on the Postgres SQL; bind the user at seed time rather than hardcoding one user into a migration.
3. Update both Drizzle schema files with the new housing tables, `transaction_groups`, and `transactions.splitGroupId`; export them from `packages/db/src/index.ts`.
4. Add domain types, Zod validation, repositories and sync allowlist/remote-apply handlers for every new syncable table. Use `appendChangeLog` for local mutations; do not write housing rows directly from UI.
5. Add a housing service that calls the pure calculator, snapshots rate/readings/formula, updates bill totals transactionally and refuses issued/paid bill recalculation unless explicitly reopened.
6. Extend the UI with Housing Agreements, Bill Builder, Bill Detail, Deposit Ledger and payment allocation flows.
7. Keep `categories.kind` as `expense | income`. Investments and transfers are not categories in the current ledger: use linked transfer groups to investment accounts. Refundable deposits use `housing_deposits` as an asset ledger; include `paid - refunded - retained` in net worth without treating payment as expense.
8. When a bill payment is split into rent/electricity/other, create a transaction group plus child transaction rows. The sum of child amounts must equal the actual payment amount. Deposit contribution is recorded in the deposit asset ledger and excluded from expense totals.
9. Custom categories are already supported by `createCategoriesRepo`; keep them enabled. Protect reserved system IDs from destructive edits and allow custom categories/subcategories within one-level nesting.
10. Add tests for meter arithmetic, manual overrides, rate effective dates, partial payment allocation, deposit asset valuation, split-group balancing, sync replay/idempotency and history preservation.

## Migration safety
- Back up the SQLite vault and Neon database before applying migrations.
- Run the category seed first on a copy and verify that legacy transaction category IDs now show canonical names/parents.
- Do not bulk-delete the old user-created categories named `Extra`, `Gift`, `Train`, `Hotel`, `1RK GGN` or `Noida PG` until their transactions have been re-mapped and verified.
- CSV rows marked review are intentionally not represented as blind SQL updates. A person must confirm the split or charge detail.
- The current GitHub repository was inspected for schema compatibility. The Postgres category table currently uses a globally unique category ID; because built-in local IDs are deterministic, the composite `(user_id,id)` key migration in this bundle is required before a multi-user per-user seed. This bundle does not modify or commit repository files.


## Rent billing convention update (v2)
The housing agreement model must now persist `billing_cycle_mode`, `billing_issue_timing`, `billing_issue_day`, `rent_period_offset_months`, `metered_period_offset_months`, and `default_due_after_days`. Charge definitions accept nullable `service_period_offset_months` (null inherits agreement defaults). Bills store `billing_month`, `invoice_on`, `rent_period_start/end`, and `utility_period_start/end`. Bill items store their own service period and offset. This is required because month-start invoices combine a current rent period with prior-month utility consumption.

Two predefined modes are mandatory: `month_end_current_period` (same-month rent + utilities, invoice month-end) and `month_start_previous_utilities` (current rent + previous-month utilities, invoice month-start). Add a custom mode and a not-configured guard. Do not assume bill due date equals invoice date; payment date is separate.

The Gurugram 1RK agreement is suggested as month-start/previous-utilities using the October, November and December payment pattern, but must remain `inferred_requires_user_confirmation` until confirmed. In the supplied sheet, utility/meter amounts listed on a dated rent row appear to be carried into the next rent payment. The candidate payment compositions use the source-entered values: 4 Oct ₹16,170 = ₹16,000 + ₹170 from 23 Sep (meter calculation ₹170.50, ₹0.50 difference); 4 Nov ₹11,520 = ₹11,000 + ₹520 from 4 Oct (meter calculation ₹520.30, ₹0.30 difference); 3 Dec ₹16,616 = ₹16,000 + ₹616 from 4 Nov. Preserve those differences and require confirmation. The ₹5,000 advance may explain the ₹5,000 reduction in the 4 Nov rent line, but is not auto-applied. Do not hard-code one global convention: expose a per-agreement dropdown. Noida PG remains unconfigured. The ₹5,000 Room Advance needs its own review: it may be prepaid rent or another receivable, not automatically a refundable security deposit.

Add `11a_rent_billing_periods.ts` to `packages/core` or the housing domain service as a pure shared helper. It should be imported by desktop, mobile and server so all platforms resolve billing periods consistently. Keep `11_housing_charge_calculator.ts` as the only source of charge arithmetic.

### Suggested repository additions
- `packages/core/src/housing/billing-periods.ts` + tests for month-end, month-start, year boundaries, leap years, custom day and unconfigured mode.
- `packages/db/src/sqlite/schema.ts` and `packages/db/src/pg/schema.ts`: add the billing-cycle and service-period fields to matching Drizzle table definitions.
- `packages/db/src/sqlite/migrations/0004_category_master_housing.ts`: use the updated SQLite schema and category seed.
- `packages/db/src/pg/migrations/0002_category_master_housing.ts`: tenant-aware categories and housing schema.
- Housing repositories/services: calculate periods first, select effective rates by service period, snapshot rate and reading details, then persist bill + items transactionally.
- Housing UI: agreement settings with cycle dropdown; bill builder with a per-line pricing-mode dropdown, unit dropdown, period label, live calculation and override reason.

Do not install schema scripts directly on production. Integrate through the repository's migration runner and test migration replay/idempotency using a disposable SQLite vault and PostgreSQL test DB.


### Required agreement settings UX
- Add an agreement-level `Billing convention` dropdown. Options: `Month-end: rent + same-month bills`, `Month-start: rent + previous-month bills`, `Custom`, `Not configured`.
- Month-end mode: invoice on the selected month’s last calendar day; rent and utility service periods are that calendar month.
- Month-start mode: invoice on day 1 of the rent month; rent service period is current month and utilities default to previous calendar month.
- Custom mode: invoice on an editable day 1-28; user can select each charge’s own period offset.
- Not configured mode disables automatic recurring bill generation and displays a setup prompt.
- Display `Invoice date`, `Rent period`, and each charge’s `Service period` as distinct fields. A payment made date is never inferred from invoice date.
- Store the selected policy and resolved service dates on each generated bill/item snapshot. Later agreement edits must not rewrite issued or paid bills.

Manual amount overrides require a non-empty reason; enforce this in the shared calculator/domain validation and in SQLite/PostgreSQL persistence constraints.

New agreements default to `unconfigured`; automatic recurring bill generation remains disabled until the user selects a billing convention. Never assume month-end as a global default.

### Historical rent row-linkage and precision rules
The `payment_history` import has explicit `utility_amount_recorded_on_row_inr`, `meter_start_recorded_on_row` and `meter_end_recorded_on_row` fields. They describe what was entered on that date row; they must not be interpreted as utility charges already included in the same dated payment. Under the candidate Gurugram month-start cycle, link a row's utility candidate to the next payment date. Do not post that link until the user confirms.

Meter calculations use exact quantities/rates: 52→67.5 at ₹11/unit = ₹170.50; 68→115.3 = ₹520.30; 115.5→171.5 = ₹616.00. The sheet-entered figures were ₹170, ₹520 and ₹616. Preserve both source amount and calculated amount, including ₹0.50/₹0.30 differences. Never silently round or fabricate an adjustment. The ₹5,000 advance and ₹20,130 Rent+Deposit payment remain manual review cases.

The agreement import also preserves an undated starting meter `950.2` and the raw summary values `Month 1 | 1117.5 | 167.3 | 2007.6 | 9003.8`. Their spreadsheet column alignment is ambiguous; do not use them as meter readings or amounts until the user clarifies the headers/date/period.
