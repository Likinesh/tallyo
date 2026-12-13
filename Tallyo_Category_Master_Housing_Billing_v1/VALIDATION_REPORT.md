# Validation report — Tallyo master handoff v4

Validation performed against the generated handoff files on 13 December 2026.

## Passed

- Category JSON and housing agreement import JSON parse successfully.
- Category master contains 115 records: 21 parent categories and 94 subcategories.
- Combined SQLite category seed + housing schema + Gurugram/Noida example seed + split-transaction DDL applied in an in-memory SQLite database.
- SQLite `PRAGMA foreign_key_check` returned no violations.
- SQLite rejected a manual override without a reason and accepted an override with a non-empty reason.
- Charge calculator checked: 52.000 → 67.500 at ₹11/unit = ₹170.50; 68.000 → 115.300 at ₹11/unit = ₹520.30.
- Charge calculator rejected a manual override without a reason.
- Billing-period helper checked for month-start/current rent + previous-month utilities, month-end/current-month bills, custom day and `unconfigured` mode.
- Housing prototype JavaScript passed `node --check`.
- The Word specification rendered to seven pages; all pages were visually inspected for clipping, overlap and table layout.

## Not yet verified

- PostgreSQL SQL templates were not executed against Neon or a live PostgreSQL test instance.
- No migration was applied to the production Tallyo database.
- No application source was changed or committed to GitHub. The inspected repository uses Drizzle; the SQL templates still need to be converted into numbered Drizzle migrations and tested through the repository's migration runner.
- The housing HTML prototype is a client-side interaction demo only. It does not persist data, create ledger transactions or sync across devices.
- The older v3 UX screenshot archive was not available in the active workspace. This bundle includes the UX/product specification and 22 screen-level implementation briefs, but not the 44 previously generated desktop/mobile screenshot PNGs.

## Historical rent data safeguards

Gurugram's month-start / previous-utilities pattern is inferred from payment values and must be confirmed by the user. The meter row utility amount is tentatively linked to the next rent payment. Source-entered utility amounts and calculated meter amounts are preserved separately. The ₹5,000 advance, ₹20,130 Rent+Deposit payment and raw `Month 1` meter summary values remain unresolved. No historical bill allocation is auto-posted.
