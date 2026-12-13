# Tallyo master package — file index (v4)

This bundle consolidates Tallyo's product direction, UX requirements, private sync model, category master, transaction migration rules, housing agreements and rent billing.

## Read first
- `README.md` — overview, decisions, validation and safety notes.
- `TALLYO_MASTER_PRODUCT_SPEC.md` — full Markdown product/UX/architecture/implementation specification.
- `Tallyo_Master_Product_Design_Technical_Spec_v4.docx` — formatted Word handoff.
- `README_FOR_AI_AGENT.md` — instructions and staged implementation sequence for a coding agent.
- `14_repo_integration_notes.md` — findings against the current Drizzle-based repository and required integration order.

## Product, UX and AI-agent requirements
- `TALLYO_DESIGN_SYSTEM.md` — design tokens and interaction direction.
- `TALLYO_AI_AGENT_REQUIREMENTS.md` — AI responsibilities, evidence, confirmation and no-autonomous-action boundaries.
- `agent_prompts/00_audit_current_ui.md` through `04_housing_rent_manager.md` — execution prompts.
- `agent_prompts/screens/01_overview.md` through `22_recovery_privacy.md` — 22 screen-level implementation briefs.

## Categories and historical transaction migration
- `CATEGORY_MASTER.json`, `CATEGORY_MASTER.csv` — canonical hierarchy (21 parent categories + 94 subcategories).
- `00_postgres_category_tenant_key.sql` — required tenant-safe key prerequisite for deterministic built-in category IDs in Postgres.
- `01_category_master_seed.sqlite.sql`, `02_category_master_seed.postgres.sql` — idempotent seed templates.
- `03_legacy_category_mapping.csv`, `04_transaction_description_rules.csv`, `05_historical_transaction_review.csv` — legacy mapping, classification rules and records requiring review.
- `09_transaction_splits.sqlite.sql`, `10_transaction_splits.postgres.sql` — optional split-group schema.

## Housing agreements and rent-cycle support
- `06_housing_agreement_import.json` — Gurugram and Noida agreement terms, source readings, planned dates, five Gurugram payments, unresolved source values and candidate cycle reconciliation.
- `06a_housing_agreement_seed.sqlite.sql`, `06b_housing_agreement_seed.postgres.sql` — personal-instance example seeds.
- `06c_rent_billing_cycle_profiles.json` — billing-cycle mode catalogue.
- `06d_rent_payment_history_reconciliation.csv` — original payment amounts and payer details, preserved for review.
- `07_housing_billing_schema.sqlite.sql`, `08_housing_billing_schema.postgres.sql` — fresh-schema templates.
- `15_rent_billing_cycles_upgrade.sqlite.sql`, `16_rent_billing_cycles_upgrade.postgres.sql` — optional upgrade templates for databases that already applied the earlier housing schema. Do not apply alongside the fresh-schema scripts.
- `11_housing_charge_calculator.ts`, `11a_rent_billing_periods.ts`, `12_housing_calculator_examples.json`, `12a_rent_billing_cycle_examples.json` — deterministic charge and billing-period logic/examples.
- `13_housing_rent_ui_requirements.md`, `17_rent_billing_cycle_guide.md`, `housing_bill_builder_prototype.html` — UI requirements, billing policy guide and browser-only prototype.

## Important limitations
- SQL is a development template; integrate as numbered Drizzle migrations and test on disposable databases first. No production database or GitHub source was changed.
- SQLite add-on schema/seed combination was tested in-memory. PostgreSQL SQL has not been executed against Neon or a PostgreSQL test instance.
- The old v3 screenshot archive was not available in the active workspace during consolidation. This v4 archive includes the 22 screen briefs and design specifications, not the earlier 44 desktop/mobile PNG screenshots.
- The housing HTML prototype has no persistence, ledger posting or sync. Gurugram cycle is a suggested inference awaiting confirmation; Noida remains unconfigured.
