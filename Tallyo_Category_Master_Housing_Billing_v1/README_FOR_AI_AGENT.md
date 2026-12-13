# README FOR CODING AGENT — Tallyo Master Package v4

Start with `TALLYO_MASTER_PRODUCT_SPEC.md`, then read `14_repo_integration_notes.md` and `13_housing_rent_ui_requirements.md`.

## Non-negotiable instructions
- Inspect current source before editing; repository may have changed since this snapshot.
- The existing DB package uses Drizzle; do not create Prisma schema migrations here.
- Keep local SQLite and PostgreSQL schemas in sync. Preserve versioning, device IDs, soft deletes and change-log behaviour.
- Make financial arithmetic deterministic and integer-based; use `11_housing_charge_calculator.ts` and `11a_rent_billing_periods.ts` as reference implementations.
- Billing convention is an agreement-level dropdown: month-end/current-month charges, month-start/previous-month utilities, custom, or not configured. Do not use one global cycle for every property.
- Do not infer the Gurugram cycle as contractual truth. Present it as a suggested month-start preset requiring confirmation. Keep Noida PG cycle unconfigured.
- Treat deposits/prepaid rent as assets, investments as investments, transfers as transfers. Do not include them in consumption expense totals.
- Never silently rewrite historical transactions or issued/paid bills. Produce review items for ambiguous splits.
- Keep AI out of the calculation path; AI may suggest categorization but deterministic code validates it.
- Do not implement production-grade cryptography based solely on the visual prototype. Follow a reviewed threat model.

## Execution order
1. Audit schema and all migrations; report exact changes required.
2. Add shared types, validation, and pure billing-period calculator with tests.
3. Add SQLite migration and Postgres migration; seed categories idempotently and tenant-safely.
4. Add repositories, sync allowlist and remote-apply handlers.
5. Add housing service that snapshots charge rates, readings, service periods and manual overrides transactionally.
6. Add desktop UI, then mobile UI; no business logic duplicated in components.
7. Migrate legacy categories in reviewable batches.
8. Run typecheck, lint, test, build and migration replay. Provide test output; do not claim unrun tests.

## Prototype limitations
`housing_bill_builder_prototype.html` runs entirely in the browser. It does not persist to SQLite, call the server, create transactions, send sync operations or implement security controls.
