# Tallyo PRD

A personal finance app for one user across desktop (Electron) and mobile (React Native) that works offline, syncs through a free Vercel and Neon backend, and uses AI to categorize, summarize and forecast spending.

## Goals and non-goals

Housing Manager is an additive module within Tallyo's personal-finance product, not a broader product repositioning. Property agreements, bills, payments, refundable deposits, and prepaid-rent assets supplement the personal ledger and do not replace its core transaction, budget, and reporting workflows.

**Goals**

- Add a transaction in under 10 seconds on either device.
- Work fully offline; sync when online.
- Cost nothing to run on free tiers.
- Keep financial data private by default.

**Non-goals for v1**

- Live bank connections, shared or family budgets, investment trading, tax filing, and a full web app (only a PWA companion later).

## User

One individual in India tracking UPI, card, bank and cash spending across a phone and a laptop. Default currency INR, locale en-IN (lakh and crore grouping).

## Functional requirements

| ID | Requirement | Acceptance criteria | Phase |
|---|---|---|---|
| FR-01 | Accounts: create, edit, archive (cash, bank, card, wallet, loan) with opening balance | Balance equals opening balance plus the signed sum of its transactions | 1 |
| FR-02 | Transactions: add, edit, delete income, expense and transfer with date, amount, account, category, note, tags | Saved in under 1s offline; a transfer creates two linked rows | 1 |
| FR-03 | Categories: default set plus custom, one level of nesting | Deleting a category requires reassigning its transactions | 1 |
| FR-04 | Budgets: monthly per category with a rollover flag | Progress shows spent and limit; over-budget is visibly flagged | 1 |
| FR-05 | Recurring rules: daily, weekly, monthly, yearly | Due items generate on app open up to today, with no duplicates | 1 |
| FR-06 | Dashboard: balances, month spend, top categories, trend chart | Renders in under 500ms with 50,000 transactions | 1 |
| FR-07 | Search and filter by text, date range, category, account, amount | Results in under 300ms at 50,000 rows | 1 |
| FR-08 | CSV import and export | Export then import reproduces identical data | 1 |
| FR-09 | Sign in, link devices, automatic sync | A change on device A shows on B within 30s online; offline edits sync on reconnect | 2 |
| FR-10 | Encrypted backup and restore | Restore on a clean install reproduces all data | 2 |
| FR-11 | Auto-categorization on entry | Suggests a category; a user correction creates a rule | 3 |
| FR-12 | Natural-language entry, e.g. "spent 450 on Swiggy yesterday" | Produces a draft transaction the user confirms | 3 |
| FR-13 | Receipt scan | Amount, date and merchant extracted on device; user confirms | 3 |
| FR-14 | Monthly AI summary | Written only from aggregated numbers, never raw rows | 3 |
| FR-15 | Forecast and safe-to-spend | Shows projected month-end balance with a range | 4 |
| FR-16 | Anomaly and subscription detection | Flags duplicates, unusual amounts and recurring charges | 4 |
| FR-17 | Chat with your finances | Answers come from queries over the user's own data | 4 |
| FR-18 | Goals and net worth | Goal progress and a net worth timeline | 4 |

## Non-functional requirements

- **Offline:** every Phase 1 feature works with no network.
- **Performance:** cold start under 2s; lists stay smooth at 100,000 transactions (pagination and indexes).
- **Privacy:** AI is opt-in per feature; remove personal details before any cloud call.
- **Security:** encrypted local database, secrets in the OS keychain or Keystore, HTTPS only.
- **Accessibility:** screen-reader labels, dark mode, scalable text.
- **Localization:** all strings externalized; currency and dates formatted by locale.

## Release criteria per phase

- Phase 1: FR-01 to FR-08 pass their acceptance criteria on both clients, with core money logic covered by unit tests.
- Phase 2: FR-09 and FR-10 pass, including an offline-edit conflict test across two devices.
- Phase 3: FR-11 to FR-14 pass, with categorization accuracy measured on the user's own corrected data.

## Statement formats and receipt privacy decisions (v1)

- **CSV imports (FR-08):** Supports generic column mapping plus built-in presets for Tallyo CSV round-trip, HDFC Bank, ICICI Bank, SBI, and GPay/PhonePe UPI exports.
- **Receipt images (FR-13):** Receipt images remain local on the capturing device in v1 (`receipt_attachments` local-only table); only the extracted transaction fields sync across devices.
