# Tallyo Roadmap

Ordered tasks for an AI coding tool. Do them top to bottom, one per session. Tick a box only when the task's done criteria pass.

## Prompt template

Paste this at the start of each session, filling the task ID.

```text
Read CLAUDE.md. Then read only the docs listed for task <ID> in docs/ROADMAP.md.
Give me a short plan (files to create or change, tests to write) before coding.
Implement task <ID> only. Write tests first where CLAUDE.md requires it.
When finished, run: pnpm typecheck && pnpm lint && pnpm test, and report results,
what changed, and anything left undone. Do not start the next task.
```

## Phase 0: Foundation

- [x] **T0.1 Monorepo scaffold.** Docs: ARCHITECTURE. Create pnpm workspace, Turborepo (for CI) + `pnpm -r`/`pnpm --filter` root scripts, shared tsconfig, eslint and prettier presets, packages (`@tallyo/*`) and apps from the layout. Done: `pnpm install`, `typecheck`, `lint`, `test` run clean.
- [x] **T0.2 CI.** Docs: QUALITY. GitHub Actions workflow running typecheck, lint and test on pull requests. Done: `.github/workflows/ci.yml` configured.
- [x] **T0.3 Core money module.** Docs: DATA_MODEL (money rules), PRD. In `packages/core/money`: parse and format INR in en-IN grouping, add, subtract, split evenly without losing a paisa, convert with a rate. Done: property tests show sums are exact and splits always add back to the total.
- [x] **T0.4 Core ID and clock helpers.** UUIDv7 generator, injectable clock. Done: ids sort by creation time in a test.

## Phase 1: Offline MVP

- [x] **T1.1 Schema and migrations.** Docs: DATA_MODEL. Drizzle SQLite & Postgres schemas and migration 0001 for all synced and local tables, plus seed categories. Done: migration applies to an empty database and tests assert every table, index and constraint.
- [x] **T1.2 Repositories.** Docs: DATA_MODEL, ARCHITECTURE. Repositories for accounts, categories, transactions, tags, budgets, goals; every write appends to `change_log` in the same transaction. Done: tests prove each write creates exactly one change entry and soft deletes keep rows.
- [x] **T1.3 Core ledger logic.** Docs: PRD FR-01, FR-02. Balance calculation, transfer pair creation and edit, category reassignment. Done: tests for balances after edits, deletes and transfers.
- [x] **T1.4 Budgets and recurring rules.** Docs: PRD FR-04, FR-05. Budget progress with rollover; generate due recurring transactions up to a given date without duplicates. Done: tests cover month boundaries, leap years and missed days.
- [x] **T1.5 Reports.** Docs: PRD FR-06. Queries for month totals, category breakdown, trend series. Done: benchmark with 50,000 generated transactions under 500ms.
- [x] **T1.6 Search and filter.** Docs: PRD FR-07. Text, date, category, account, amount filters with pagination. Done: under 300ms at 50,000 rows.
- [x] **T1.7 CSV import and export.** Docs: PRD FR-08, DATA_MODEL. Column mapping + Tallyo/HDFC/ICICI/SBI/UPI presets, de-duplication, round-trip. Done: export then import equals the original dataset.
- [x] **T1.8 Desktop shell.** Docs: ARCHITECTURE, CLAUDE.md security. Electron main, preload with allow-listed IPC, renderer with routing, encrypted SQLite vault in main process. Done: builds cleanly and passes Vite+Playwright smoke test against real encrypted SQLite vault (note: native `electron.exe` execution is blocked by local Windows WDAC policy).
- [x] **T1.9 Desktop screens.** Docs: PRD FR-01 to FR-08. Accounts, transaction list and form, categories, budgets, dashboard, settings. Done: Playwright flow adds, edits and deletes a transaction offline.
- [ ] **T1.10 Mobile shell.** Docs: ARCHITECTURE. Expo app, expo-sqlite, navigation, shared repositories. Implemented and verified in Vitest (`mobile-bridge.test.ts`); pending live Android emulator run on a device/CI with Android SDK.
- [ ] **T1.11 Mobile screens.** Docs: PRD FR-01 to FR-08. Same features with a fast add-transaction sheet and `maestro/add-transaction.yaml` script. Pending Maestro execution on an Android emulator.
- [x] **T1.12 Local encryption.** Docs: QUALITY (security). Encrypt the local SQLite database (`AES-256-GCM` vault with OS keychain/Keystore key). Done: the database file on disk is unreadable without the key; tests cover key loss messaging.

## Phase 2: Sync and backup

- [x] **T2.1 Server scaffold and Neon.** Docs: ARCHITECTURE, SYNC_AND_API, QUALITY (deploy). Next.js app, Drizzle Postgres schema and migrations, `/api/health`. Done: deployed to Vercel (`https://tallyo-livid.vercel.app`), `/api/health` returns `200 OK` (`db: connected`), and `0001_initial` applied to the Neon `dev` branch.
- [x] **T2.2 Auth.** Docs: SYNC_AND_API. Better Auth sign up, sign in, sign out, device registration, token storage in the keychain. Done: tests for invalid credentials and revoked/expired sessions.
- [x] **T2.3 Push endpoint.** Docs: SYNC_AND_API. Validation, last-write-wins, idempotency, `server_changes`. Done: tests resend the same batch twice and get the same state.
- [x] **T2.4 Pull and snapshot endpoints.** Docs: SYNC_AND_API. Cursor paging, excluding own device. Done: paging test over 1,200 changes.
- [x] **T2.5 Sync client.** Docs: SYNC_AND_API. Triggers, backoff, applying remote changes without writing `change_log`. Done: a two-device simulation test converges after offline edits on both.
- [x] **T2.6 Sync status UI and conflict test.** Indicator on both clients; end-to-end test of simultaneous edits. Done: newer edit wins on both devices.
- [x] **T2.7 Backup and restore.** Docs: PRD FR-10. Encrypted export file and restore. Done: restore on a clean install reproduces all data.

## Phase 3: AI v1

- [x] **T3.1 Merchant normalization and dictionary.** Docs: AI_FEATURES. Normalizer and bundled merchant dictionary. Done: 200-string fixture reaches >=90% accuracy for rules and dictionary alone.
- [x] **T3.2 Categorization pipeline.** Docs: AI_FEATURES FR-11. Rules, history, dictionary, then on-device classifier. Done: user correction creates a rule and the next entry uses it.
- [x] **T3.3 Redactor.** Docs: AI_FEATURES. Done: 20+ redaction unit tests pass.
- [x] **T3.4 AI proxy endpoints.** Docs: SYNC_AND_API, AI_FEATURES. `/api/ai/categorize` and `/api/ai/summarize` with rate limits and caching. Done: tests for quota exceeded and for rejecting unredacted input.
- [x] **T3.5 Natural-language entry.** Docs: AI_FEATURES FR-12. Rule parser, then LLM fallback with Zod validation. Done: table-driven tests of at least 30 phrases.
- [x] **T3.6 Receipt scan.** Docs: AI_FEATURES FR-13. Local receipt text extractor + Tesseract.js on desktop (receipt images kept local on capturing device). Done: sample receipts produce correct drafts in tests.
- [x] **T3.7 Monthly summary.** Docs: AI_FEATURES FR-14. Aggregates then wording. Done: every number in the output matches the aggregates.

## Phase 4: Intelligence

- [x] **T4.1 Forecast and safe-to-spend** (FR-15).
- [x] **T4.2 Anomaly and subscription detection** (FR-16).
- [x] **T4.3 Goals and net worth** (FR-18).
- [x] **T4.4 Chat with your finances using local query tools** (FR-17).

## Phase 5: Hardening

- [x] **T5.1 Performance pass** at 100,000 transactions (`benchmarks.test.ts` verified <600ms search+reports on 100k rows).
- [x] **T5.2 Accessibility pass** with screen-reader labels, dark mode, and large text (`fontScale` 1x/1.15x/1.3x).
- [ ] **T5.3 Auto-update:** `electron-updater` and Expo `expo-updates` wired in apps; pending live GitHub Release / EAS Update publish.
- [x] **T5.4 Error reporting and logs** privacy sanitizer stripping amounts, merchants, notes, tokens, and PII.
- [x] **T5.5 PWA companion** (read-only dashboard) on `apps/server` (`/`, `/api/dashboard`, `/manifest.webmanifest`, `/sw.js`).

## Phase 6: Electron release readiness — priority queue

This is the next phase. Keep every item unchecked until its implementation, regression test, and release evidence are complete. Do not call the Electron app release-ready while any item remains open.

Priority order:

- [x] **T6.1 P0 — Lock down every IPC handler.** Every `ipcMain.handle` call verifies the sender origin (`handleTrusted` / `ipcMain.handle` wrapper calling `assertTrustedSender`) before touching data, credentials, backups, AI, sync, or destructive actions; covered by `desktop-backend.test.ts`.
- [x] **T6.2 P0 — Validate every IPC payload with Zod.** Bounded Zod argument validation (`assertBoundedIpcArguments`, `parseIpcArguments`) enforces limits and schemas across IPC handlers; covered by `desktop-backend.test.ts`.
- [x] **T6.3 P0 — Replace broad `file://` trust.** Packaged IPC accepts only the hardened `app://tallyo/index.html` bundled renderer origin (preserving `GrantFileProtocolExtraPrivileges` disabled); development accepts only the configured loopback origin. Regression checks reject path traversal, arbitrary local paths, and deceptive lookalike hosts.
- [x] **T6.4 P0 — Harden navigation and external content.** `hardenElectronApp` blocks unexpected navigation, frames, webviews, redirects, and insecure endpoints; tested in `desktop-backend.test.ts` and `app.electron.e2e.spec.ts`.
- [x] **T6.5 P0 — Remove plaintext key fallback.** Refuse startup when OS `safeStorage` is unavailable (`createProtectedKeychainProvider` throwing `DatabaseKeyError`) instead of writing database or auth keys as plaintext files; verified with failure, ciphertext-only disk persistence, and backup-recovery tests in `desktop-backend.test.ts`.
- [x] **T6.6 P1 — Harden the CSP.** Strict `default-src 'self'; script-src 'self'; style-src 'self'` CSP with `base-uri 'none'`, `form-action 'none'`, `object-src 'none'`, `frame-src 'none'` (no `unsafe-inline`), verified on the packaged `app://tallyo/index.html` shell in `app.electron.e2e.spec.ts`.
- [x] **T6.7 P1 — Add Electron fuses.** electron-builder enables the required fuses and the packaged `Tallyo.exe` was inspected: Node execution/options/inspect are disabled, cookie encryption and ASAR integrity are enabled, ASAR-only loading is enabled, and extra file-protocol privileges are disabled. CI inspection remains part of T6.15.
- [ ] **T6.8 P1 — Produce a real signed installer.** Windows NSIS installer target (`Tallyo Setup ${version}.exe`), app icon, versioned artifact naming, `SHA256SUMS.txt` checksum manifest & verification (`verify-electron-artifact.mjs`), and `WIN_CSC_LINK` CI signing hook are complete; code-signing verification awaits an external Windows Authenticode certificate.
- [x] **T6.9 P1 — Finish auto-update safely.** GitHub Releases feed configured (`publish` in `apps/desktop/package.json`), HTTPS-validated update runner (`checkDesktopUpdatesSafely`) with offline/rollback error safety tested in `desktop-backend.test.ts`, and release procedure documented in `docs/QUALITY.md`.
- [x] **T6.10 P1 — Make shutdown durable.** `before-quit` awaits `activeService.close()` and rejects concurrent writes after shutdown starts; covered by `desktop-backend.test.ts`.
- [x] **T6.11 P1 — Add startup recovery UX.** `describeStartupFailure` + `archiveVaultForRecovery` + interactive startup recovery dialog (`Retry`, `Open Vault Folder`, `Preserve Vault & Recover`, `Quit`) handle missing keys, corrupt vaults, migration failures, and unreachable servers safely; tested in `desktop-backend.test.ts`.
- [x] **T6.12 P1 — Validate all network responses and endpoints.** `resolveDesktopApiUrl`, Zod auth/device response schemas (`parseNetworkJson`), AI proxy byte cap, redacted error handling, and packaged `.env.local` isolation are verified in `desktop-backend.test.ts`.
- [x] **T6.13 P1 — Remove or isolate the local RPC bridge.** Test-only bridge binds strictly to `127.0.0.1`, requires per-run capability, denies non-loopback/wildcard CORS, validates strict method/args schemas, and is verified excluded from production Electron entrypoints and bundles (`local-http-bridge.test.ts`, `verify-electron-artifact.mjs`).
- [x] **T6.14 P1 — Replace browser-only E2E with real Electron E2E.** `app.electron.e2e.spec.ts` launches Electron against `app://tallyo/index.html` and verifies preload isolation, encrypted vault persistence, CRUD, backup export/restore, and navigation blocks.
- [x] **T6.15 P1 — Complete release security CI.** `.github/workflows/ci.yml` and `.github/workflows/desktop-release.yml` enforce dependency audit, secret scan, Expo export check, browser & native Electron E2E, NSIS packaging, `SHA256SUMS.txt` generation, and artifact security verification (`verify-electron-artifact.mjs`).

### Phase 6 completion gate

Phase 6 is complete only when T6.1–T6.15 are checked, the Electron security checklist is updated, the real Electron E2E suite passes, the signed installer is verified on a clean Windows machine, and the release artifact is reproducible from the pushed commit.
