# Tallyo Master Product, UX, Category & Housing Billing Package v4

This package finalizes the selected financial rules and adds per-agreement rent billing conventions.

## Confirmed product choices
- Refundable deposits = assets, not expenses.
- Digital gold and SIPs = investments, not expenses.
- One payment may be split across multiple categories.
- Users may create custom categories and subcategories.
- Housing charges support fixed, metered, quantity, per-day, per-person and per-item pricing.
- Users may enter amounts manually or override a calculated amount with a mandatory reason.
- Rent invoice timing and service periods are separate.

## New billing-cycle options
1. `month_end_current_period`: invoice at month end; current month's rent + current month's utilities.
2. `month_start_previous_utilities`: invoice at month start; current month's rent + previous month's utilities.
3. `custom`: issue day and service-period offset per charge.
4. `unconfigured`: block automatic generation until configured.

The Gurugram 1RK data is suggested as `month_start_previous_utilities`, based on the October, November and December payment pattern. This is a strong pattern match, not contractual certainty; confirm it before scheduling. The utility and meter values shown on a rent-date row appear to be candidates for the *next* rent payment. Noida PG remains unconfigured because its records do not establish the billing convention.

## Start here
1. Read `14_repo_integration_notes.md` and `TALLYO_MASTER_PRODUCT_SPEC.md`.
2. Review `CATEGORY_MASTER.json` and the CSV mappings. Apply the tenant-key migration before Postgres per-user seed in a multi-user environment.
3. Use updated `07/08_housing_billing_schema.*.sql` for fresh schema creation. If v1 housing tables are already installed, use the optional `15/16_rent_billing_cycles_upgrade.*.sql` instead; do not run both approaches.
4. Use `11_housing_charge_calculator.ts` for deterministic paise-safe arithmetic and `11a_rent_billing_periods.ts` for invoice/service period resolution.
5. Run SQL only against a backed-up development database after adapting it into numbered Drizzle migrations.

## Repository architecture note
The current `Likinesh/tallyo` repository uses Drizzle, not Prisma, under `packages/db`; local SQLite is the source of truth for the encrypted vault and PostgreSQL is used for sync. This package is designed for that architecture but is not yet integrated into GitHub.

## Historical data flags
- 4 Oct 2026: paid ₹16,170 matches ₹16,000 current rent + ₹170 electricity recorded on the 23 Sep row; the 4 Oct meter line ₹520 is a candidate for the 4 Nov payment.
- 4 Nov 2026: paid ₹11,520 matches ₹11,000 net rent + ₹520 recorded on the 4 Oct row. The ₹5,000 advance may explain the rent credit; confirm it before posting.
- 3 Dec 2026: paid ₹16,616 matches ₹16,000 current rent + ₹616 recorded on the 4 Nov row; the next meter reading remains unknown.
- 23 Sep 2026: ₹20,130 Rent+Deposit is not enough evidence to silently split; review manually.

All SQL is a development template, not a production migration ready to apply blindly.


## Billing convention support

Housing agreements support month-end/current-month bills, month-start/previous-month utilities, custom schedules and an unconfigured state. The convention is selected per agreement; each charge line may override the service-period offset. Gurugram is prefilled with a suggested month-start configuration pending user confirmation, while the historical Noida PG is unconfigured. Rent-date-row utility values are tentatively linked to the next payment, with source-vs-calculated paise differences retained for review.

The prior v3 screenshot archive was not present in the active workspace during this consolidation. This package consolidates the available UX/product/sync requirements, design system, AI-agent instructions and 22 screen-level agent briefs; it does not include the earlier 44 screenshot PNGs.

PostgreSQL housing schema uses composite user-scoped foreign keys for category, agreement, bill and payment references. Apply the tenant-key migration before the Postgres housing schema and category seed.

See `17_rent_billing_cycle_guide.md` for examples of both month-end/current-period and month-start/previous-utilities billing, the custom option, and the required period fields. Historical rent payments and payer names are preserved for review in `06d_rent_payment_history_reconciliation.csv`.

The agreement import also preserves the unassigned starting meter `950.2` and the raw `Month 1` summary values `1117.5`, `167.3`, `2007.6`, `9003.8` for manual clarification only; they are not used in calculations.

## Validation status
See `VALIDATION_REPORT.md`. The combined SQLite seed/schema path, category counts, foreign keys, manual-override guard and core billing calculations were tested. PostgreSQL has not been run against Neon; no production DB or GitHub source has been changed.
