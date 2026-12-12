# Tallyo complete end-to-end execution plan

Updated 2026-12-12. This is the master plan for finishing Tallyo from the current repository state. It consolidates pending items from `docs/ROADMAP.md`, `DESKTOP_UI.md`, `DESKTOP_SECURITY.md`, `docs/QUALITY.md`, `docs/ELECTRON_AND_UX_REMEDIATION_PLAN.md`, `docs/NEXT_PHASE_STATUS.md`, and `NEXT_PHASE.md`.

The plan is intentionally evidence driven. A task is complete only when the implementation, test, documentation, and release evidence named here exist. A passing unit test does not close a device, native Electron, signing, or production infrastructure task.

## 1. Current baseline

### Already present

- Offline SQLite ledger with integer minor-unit money rules.
- Encrypted desktop vault and mobile SQLCipher configuration.
- Desktop and mobile quick add, imports, review inbox, templates, calculator entry, autocomplete, saved views, Trash, backups, lock UI, reports, forecasts, goals, trends, notifications, and sync status surfaces.
- Desktop grouped navigation and mobile sidebar drawer.
- Electron sender-origin hardening, bounded IPC arguments, API host restriction, shutdown close path, and electron-builder fuse configuration.
- Server auth cookies, sync routes, AI redaction, rate limiting, and a CI secret scan.
- Latest pushed commit: `786aa16` network-boundary error redaction and bounded sync responses.

### Known evidence limits

- Browser Playwright tests exercise the local HTTP bridge, not a native Electron process.
- The current Windows environment previously blocked native Electron execution through WDAC.
- Android emulator and Maestro execution are not available in this workspace.
- The current EXE is an unpacked, unsigned Windows artifact; it is not a public installer.
- Neon production branch/RLS evidence and code-signing credentials are external prerequisites.

## 2. Execution rules

1. Work in the order below. Do not start a later phase while its prerequisite gate is open.
2. For every code change, update the owning test and the relevant source document in the same change.
3. Run workspace typecheck, lint, unit/integration tests, and the appropriate desktop/mobile/server E2E checks after each phase.
4. Do not mark a roadmap checkbox from source inspection alone. Attach a command, artifact, test report, or external verification record.
5. Never use real financial data in fixtures, screenshots, logs, or E2E artifacts.
6. Do not start a new EXE, EAS, GitHub Release, or production migration without explicit confirmation immediately before that external operation.

## 3. Phase A — Test and evidence foundation

### Current implementation progress (2026-12-12)

- Added explicit root lanes for unit, server, browser desktop, native Electron, mobile, packaging, and artifact verification.
- Added `scripts/clean-desktop-build.mjs` so stale development-only files cannot leak into `dist-electron` during a build.
- Added `scripts/verify-electron-artifact.mjs`; the existing unpacked artifact correctly fails it because it still contains `local-http-bridge`, proving the artifact gate is catching the current release defect.
- Added an isolated native Electron Playwright config with `passWithNoTests` until the packaged-process harness is implemented in Phase C.
- A1 progress: the root Vitest config now excludes Playwright specs, and the local unit lane passes 32 files / 167 tests. CI upload and clean-environment evidence remain open.
- CI now installs Chromium, runs the browser E2E lane separately, and uploads its Playwright HTML report; the first clean CI run is still required as evidence.
- B1 progress: IPC dispatch now applies channel-specific Zod validation for all mutating and data-bearing channels, and explicit zero-argument schemas reject unexpected extras. Native trusted/untrusted-frame coverage remains open.
- F4 release evidence: commit `5717b4b` enables icon/resource editing without code signing, and the rebuilt unpacked artifact now passes `verify-electron-artifact.mjs`; the generated EXE has SHA-256 `f06889cb57ef167811a7b0a02dcbc251bacc4ffe7cb15827a8e468fb2b8f880d` and an associated 32x32 icon. Normal launch still exits `-2147483645` in this Windows environment, so installer/startup acceptance remains open.
- B2 progress: the desktop renderer lock now informs the main process, all data IPC is rejected while locked, and the main service closes/evicts its active vault delegate and reopens it after unlock. Native OS-lock E2E evidence and a main-process passphrase verification path remain open.
- F3 progress: artifact verification now checks required CSP/API markers and rejects unsafe-eval, secrets, and the test-only RPC bridge in the packaged ASAR.
- F3/T6.6 progress: desktop renderer inline styles were removed, the CSP no longer permits `unsafe-inline`, and the artifact verifier now rejects that exception. Packaged renderer smoke evidence remains open.
- Verification snapshot: repository-wide Vitest passed 32 files / 167 tests; desktop, mobile, and server TypeScript checks passed; all ten workspace ESLint checks passed in the last clean snapshot.
- D1 progress: added `apps/mobile/maestro/full-flow.yaml`, covering clean guest entry, every mobile drawer destination, offline quick-add/review, privacy, pull-to-sync, backup, and app-lock surfaces. It remains device-gated until Maestro runs on a clean Android emulator.
- B2 progress: desktop writes now reject after shutdown begins, in-flight persisted writes are awaited, vault persistence completes before close, and repeated close calls are idempotent; the T6.10 regression test passes.
- B2 progress: startup failures now produce non-destructive, classified recovery guidance instead of silently quitting; raw vault error details are not shown, with T6.11 classification tests passing.
- B3 progress: desktop/mobile auth/device responses, AI adapters, and shared sync transport now avoid exposing raw server response bodies; shared sync also rejects oversized or invalid-JSON responses. Desktop and sync regression tests remain green. Full client response-schema coverage and production Neon/RLS evidence remain open.
- B1/T6.13 progress: the browser-only RPC bridge now requires a random per-run capability, accepts only loopback origins, caps request bodies, validates the request envelope, and has a direct security test. The bridge remains test-only and is still checked for exclusion from packaged ASARs.

### A1. Normalize test commands

Files:

- `package.json`
- `turbo.json`
- `apps/desktop/package.json`
- `apps/desktop/playwright.config.ts`
- `apps/mobile/package.json`
- `apps/mobile/maestro/add-transaction.yaml`
- `.github/workflows/ci.yml`

Work:

- Separate Vitest discovery from Playwright discovery so `pnpm test` cannot import `apps/desktop/tests/desktop.e2e.spec.ts` as a Vitest file.
- Add explicit scripts for `test:unit`, `test:server`, `test:desktop-browser`, `test:electron`, `test:mobile`, `security:scan`, `package:win`, and artifact verification.
- Make CI upload test reports, screenshots, packaged checksums, and fuse output.

Evidence:

- Root test command passes without exclusions.
- CI runs each test class once and preserves artifacts on failure.

### A2. Create synthetic E2E fixtures

Files:

- `apps/desktop/tests/fixtures/*` to create.
- `apps/mobile/src/__tests__/fixtures/*` to create if needed.
- `packages/db/src/__tests__/*` to extend.
- `docs/QUALITY.md`.

Work:

- Add a deterministic fixture with two accounts, income, expenses, transfer pair, budget, recurring rule, goal, inbox draft, receipt draft, soft-deleted transaction, and pending sync change.
- Add a second user fixture for server isolation tests.
- Add a corrupt-vault fixture, missing-key fixture, expired-guest fixture, malformed-IPC fixture, and failed-network fixture.

Evidence:

- Fixtures contain synthetic values only.
- Every E2E scenario starts from a clean isolated database and leaves no data in the repository.

## 4. Phase B — Security and data correctness

### B1. Electron hardening and IPC — T6.1, T6.2, T6.4, SEC-1, SEC-2

Files:

- `apps/desktop/src/main/security.ts`
- `apps/desktop/src/main/index.ts`
- `apps/desktop/src/shared/ipc.ts`
- `apps/desktop/src/preload/index.ts`
- `apps/desktop/src/main/local-http-bridge.ts`
- `apps/desktop/src/__tests__/desktop-backend.test.ts`
- `apps/desktop/tests/electron-security.e2e.spec.ts` to create.

Work:

- Replace the generic IPC size guard with semantic Zod schemas for every channel: IDs, filters, settings, transactions, transfers, bulk actions, backup payloads, OCR input, auth, devices, AI, notifications, and destructive operations.
- Ensure every handler rejects untrusted origins, child frames, malformed payloads, oversized strings, oversized arrays, invalid dates, invalid money, unknown settings keys, arbitrary paths, and arbitrary URLs.
- Add response schemas for auth, devices, sync, backup, AI, and error payloads.
- Bind the local browser RPC bridge only to loopback, give each test run a random capability, validate method and argument schemas, cap request body size, remove wildcard CORS, and assert it is absent from packaged production files.
- Add navigation, redirect, popup, webview, permission, and DevTools checks against a malicious page.

Evidence:

- Native Electron test invokes every handler from a trusted frame and an untrusted frame.
- Every untrusted call is rejected before the service is reached.
- Packaged artifact search proves `local-http-bridge` is not shipped or started in production.

### B2. Vault, keys, lock, and recovery — T6.5, T6.10, T6.11, SEC-3, SEC-4

Files:

- `packages/db/src/sqlite/vault.ts`
- `packages/db/src/sqlite/connection.ts`
- `apps/desktop/src/main/bridge-service.ts`
- `apps/desktop/src/main/index.ts`
- `apps/desktop/src/renderer/LockScreenOverlay.tsx`
- `apps/desktop/src/renderer/TrustSettingsPanel.tsx`
- `packages/core/src/security.ts`
- `packages/core/src/guest-session.ts`
- `packages/core/src/__tests__/guest-session.test.ts`
- `packages/db/src/__tests__/migrations-and-vault.test.ts`
- `apps/desktop/src/__tests__/desktop-backend.test.ts`

Work:

- Prove no plaintext database, WAL, journal, receipt, backup, key, passphrase, or temporary file is written.
- Test unique GCM nonce generation, authentication failure, atomic write, failed write recovery, corruption recovery, migration failure, missing key, safeStorage unavailable, and restore into a clean vault.
- Make app lock clear the decrypted key and decrypted caches from the main process, then require passphrase/recovery key after idle timeout, OS lock, suspend, and restart.
- Define expired guest deletion as a transaction covering all local tables, attachments, caches, settings, and search data. Show the expiry time and conversion-to-account path.
- During shutdown, reject new writes, await in-flight writes, persist, close the vault, and only then quit.

Evidence:

- Tests inspect the filesystem before and after failed writes.
- Tests prove a locked process cannot query the ledger.
- Expired guest fixture leaves no recoverable local data.
- Recovery UX offers restore without silently clearing a vault.

### B3. Server isolation, sessions, and responses — T6.12, SEC-5, SEC-6, QUALITY

Files:

- `apps/server/src/lib/auth.ts`
- `apps/server/src/lib/db.ts`
- `apps/server/src/lib/http.ts`
- `apps/server/src/app/api/**/route.ts`
- `packages/db/src/pg/schema.ts`
- `packages/db/src/pg/migrations/0001_initial.ts`
- `packages/db/src/__tests__/pg-isolation.test.ts`
- `apps/server/src/__tests__/api.test.ts`
- `.env.example`
- `docs/SYNC_AND_API.md`
- `docs/DATA_MODEL.md`

Work:

- Validate every server response at the client boundary and return generic errors without raw bodies or tokens.
- Verify all queries scope by `user_id`, including devices, sync, snapshots, dashboard, AI quotas, account deletion, and cron maintenance.
- Create separate Neon production and development branches and separate migration/runtime roles.
- Add Postgres RLS policies to every synced table and set `app.user_id` with `SET LOCAL` inside each transaction.
- Test user A/user B isolation with a deliberately missing application `WHERE` clause.
- Confirm auth rate limits, constant-time cron secret comparison, revocation, cookie flags, session expiry, and device sign-out everywhere.

Evidence:

- PGlite isolation tests pass.
- Production Neon branch and role screenshots/configuration are recorded without secrets.
- A staging request cannot read another user’s rows even when the application filter is removed.

### B4. Privacy, logging, backups, repository hygiene — SEC-7, SEC-8, SEC-9, SEC-10

Files:

- `.gitignore`
- `scripts/security-scan.mjs`
- `.github/workflows/ci.yml`
- `packages/ui/src/telemetry.ts`
- `apps/desktop/src/renderer/App.tsx`
- `apps/desktop/src/main/index.ts`
- `apps/desktop/src/main/daily-backup-scheduler.ts`
- `apps/desktop/src/renderer/TrustSettingsPanel.tsx`
- `apps/mobile/src/SprintBcdPanels.tsx`
- `packages/sync/src/backup.ts`
- `packages/sync/src/__tests__/backup.test.ts`

Work:

- Run the secret scanner, dependency audit, lockfile check, and postinstall review in CI.
- Pin third-party GitHub Actions to reviewed commit SHAs.
- Audit every log and error path for amounts, merchants, notes, tokens, OCR text, paths, and personal data.
- Verify privacy mode masks every amount in dashboard, transactions, reports, forecast, notifications, window title, clipboard, and mobile surfaces. Add content protection where supported.
- Verify scheduled encrypted backups keep seven copies, show backup age, warn after seven days, and test restore into memory without replacement.

Evidence:

- CI fails on a seeded test secret.
- Sanitizer tests cover every logging adapter.
- Privacy screenshot matrix passes for desktop and mobile.
- Backup scheduler tests cover restart, overlap, pruning, stale warning, wrong passphrase, and test restore.

## 5. Phase C — Desktop UI and native Electron E2E

### C1. UI-1 to UI-3: theme, shell, overview

Files:

- `apps/desktop/src/renderer/theme.css`
- `packages/ui/src/tokens.ts`
- `apps/desktop/src/renderer/main.tsx`
- `apps/desktop/src/renderer/App.tsx`
- `apps/desktop/src/renderer/styles.css`
- `apps/desktop/src/renderer/index.html`

Work:

- Finish persisted Mocha/Latte theme selection with token-only colors and CSP-safe font loading.
- Verify fixed sidebar header and Add action, independently scrollable sidebar content, independently scrollable page content, responsive width, title-bar drag region, month scope, search, privacy, sync, and Add controls.
- Make Home prioritize Safe to Spend, current-month position, next urgent action, and one recommended action.
- Reduce equal-weight KPI cards and explain forecast assumptions.

Evidence:

- Native screenshot matrix at 960x640, 1440x900, 125% scaling, and narrow desktop width.
- Keyboard and screen-reader traversal report.
- Contrast report for Mocha and Latte.

### C2. UI-4 to UI-6: transactions, capture, plan

Files:

- `apps/desktop/src/renderer/App.tsx`
- `apps/desktop/src/renderer/InboxAndDropPanel.tsx`
- `apps/desktop/src/renderer/CommandAndHelpModals.tsx`
- `apps/desktop/src/renderer/MerchantRulesPanel.tsx`
- `apps/desktop/src/renderer/SubscriptionManagerPanel.tsx`
- `apps/desktop/src/renderer/UnderstandActPanel.tsx`
- `packages/core/src/autocomplete.ts`
- `packages/core/src/templates.ts`
- `packages/core/src/inbox.ts`

Work:

- Verify transaction grouping, filters, density, inline edit, bulk category/delete, Trash restore/permanent delete, import preview/progress/undo, duplicate detection, receipt attachment, and drag/drop.
- Verify quick add keyboard flow completes under ten seconds, parser suggestions remain drafts, repeat-last/templates work offline, and Undo is visible for seven seconds.
- Verify budgets, recurring generation, goals, Month Close, budget suggestions, and locked-month behavior.

Evidence:

- Native Electron flow covers add, edit, delete, restore, permanent delete, import, undo, recurring, and Month Close.
- Keyboard-only flow and accessibility labels pass.
- Loading, empty, offline, error, retry, and success states are covered for each screen.

### C3. UI-7 to UI-10: settings, lock, polish, shared theme

Files:

- `apps/desktop/src/renderer/TrustSettingsPanel.tsx`
- `apps/desktop/src/renderer/LockScreenOverlay.tsx`
- `apps/desktop/src/renderer/App.tsx`
- `apps/server/src/app/page.tsx`
- `apps/server/src/app/layout.tsx`
- `apps/mobile/src/App.tsx`
- `apps/mobile/src/SprintBcdPanels.tsx`

Work:

- Complete Settings, Accounts, Categories, Import/Export, Sync/Backup, Devices, sign-out everywhere, password reset, and destructive-action confirmations.
- Make privacy mode and lock behavior reflect actual key handling.
- Standardize skeleton, empty, error, retry, offline, and confirmation states.
- Share tokens between desktop, PWA, and mobile without hard-coded drift.
- Replace internal labels with plain-language jobs and keep Reports/Trends separate from Forecast/Safe-to-Spend while connecting them contextually.

Evidence:

- Cross-platform screenshot comparison.
- Screen-reader, keyboard, large-text, focus-ring, and touch-target review.
- Five task usability run: add transaction, correct transaction, find safe-to-spend, change budget/upcoming bill, export backup/check sync.

## 6. Phase D — Mobile E2E and device validation

Files:

- `apps/mobile/src/App.tsx`
- `apps/mobile/src/services/mobile-bridge.ts`
- `apps/mobile/src/db/expo-sqlite-executor.ts`
- `apps/mobile/src/SprintBcdPanels.tsx`
- `apps/mobile/src/SwipeableTxRow.tsx`
- `apps/mobile/maestro/add-transaction.yaml`
- `apps/mobile/app.json`
- `apps/mobile/eas.json`
- `apps/mobile/src/__tests__/mobile-bridge.test.ts`

Work:

- Run T1.10/T1.11 on a real Android emulator/device.
- Cover first launch, sign in, sign up, forgot password, guest mode and 48-hour expiry, drawer navigation, quick add, natural language, receipt, SMS share intent, edit/delete/restore/permanent delete, filters, budgets, recurring, goals, reports, forecast, chat, backup/restore, app lock, sync retry, and offline mode.
- Verify accessibility labels, large tap targets, drawer scrolling, screen rotation behavior, keyboard avoidance, safe areas, and one-handed quick add.
- Verify SQLCipher key storage and no plaintext database copies.

Evidence:

- Maestro flow passes on a clean emulator.
- APK install and launch record from a confirmed build.
- Device matrix records Android version, screen size, offline state, and result.

## 7. Phase E — Remaining product backlog

Files:

- `docs/NEXT_PHASE_STATUS.md`
- `NEXT_PHASE.md`
- `apps/mobile/src/App.tsx`
- `apps/desktop/src/renderer/App.tsx`
- `packages/core/src/*`

Remaining work and acceptance:

- **F-02 SMS/notification capture:** native Android permission and notification/SMS integration, local-only parsing, draft review, no raw message persistence.
- **F-17 widgets and jump list:** Android widget, quick-settings tile, Windows jump list, one-tap quick add.
- **F-18 backup verification:** restart/resume schedule, backup age warning, clean-install restore, test restore without replacement.
- **F-19 true app lock:** main-process key eviction, idle/OS lock triggers, recovery key, wrong-passphrase handling.
- **User validation:** time the five core tasks with first-time users and record errors, wrong turns, and unexplained labels.

Do not start P2 features—shared expenses, trips/projects, richer voice, more widgets, or more charts—until the P0 trust and core-loop gates pass.

## 8. Phase F — Release and distribution

### F1. T5.3 auto-update

Files:

- `apps/desktop/src/main/index.ts`
- `apps/desktop/package.json`
- `apps/desktop/eas.json`
- `apps/mobile/app.json`
- `docs/SYNC_AND_API.md`

Work:

- Configure the HTTPS GitHub Release feed and signed update metadata for Electron.
- Publish and verify an EAS Update on the correct channel/runtime.
- Test update available, no update, interrupted download, invalid signature, failed install, rollback, and offline behavior.

Evidence:

- A tagged GitHub Release and EAS Update IDs.
- Clean-machine update logs and rollback result.

### F2. T6.8 signed Windows installer

Files:

- `apps/desktop/package.json`
- `apps/desktop/build-resources/*` to create.
- `.github/workflows/release.yml` to create.
- `docs/QUALITY.md`
- `docs/SYNC_AND_API.md`

Work:

- Choose an installer target compatible with the project constraint.
- Add icon, versioned naming, checksum generation, and signing configuration using secrets outside Git.
- Verify signature, checksum, install, uninstall, first run, upgrade, and data preservation on a clean Windows machine.

Evidence:

- Signed installer, checksum file, signature verification output, and clean-machine report.

### F3. T6.14/T6.15 release CI

Files:

- `.github/workflows/ci.yml`
- `.github/workflows/release.yml`
- `scripts/security-scan.mjs`
- `scripts/verify-electron-artifact.mjs` to create.
- `apps/desktop/tests/electron-release.e2e.spec.ts` to create.

Work:

- CI runs typecheck, lint, unit/integration, browser E2E, native Electron E2E, security scan, dependency audit, artifact inspection, checksum, fuse verification, installer smoke test, and signature verification.
- Release publication is blocked unless all required jobs pass.
- Artifact inspection proves asar-only loading, no local RPC bridge, no secrets, correct CSP, correct API host, and expected files only.

Evidence:

- Green CI run on the exact release commit.
- Archived reports and artifacts.
- Reproducible checksum record.

### F4. App icon and EXE smoke check

Files:

- `apps/desktop/build-resources/tallyo-mark.svg`
- `apps/desktop/build-resources/tallyo-mark.png`
- `apps/desktop/package.json`
- `apps/desktop/release/win-unpacked/Tallyo.exe`

Work:

- Use the Mocha/Amber Gold Tallyo mark as the Windows application icon.
- Commit the icon and builder configuration before the next EXE build.
- Rebuild only after confirmation, then inspect the executable icon, launch with sandbox enabled, inspect fuses, and record the checksum.
- If the workspace ACL prevents sandbox launch, test from a clean copied release directory with normal inherited Windows permissions. Do not disable the Electron sandbox to hide an ACL problem.

Evidence:

- Icon preview approved.
- New EXE built from the icon commit.
- Normal sandboxed launch remains alive past the smoke-test window.
- Fuse output and SHA-256 recorded.

## 9. File-level pending register

| File | Pending work | Plan section | Closure evidence |
|---|---|---|---|
| `docs/ROADMAP.md` | T1.10, T1.11, T5.3, T6.1–T6.6, T6.8–T6.15 | B–D, F | Updated checkbox with linked test/artifact record |
| `DESKTOP_SECURITY.md` | SEC-1–SEC-4, SEC-6–SEC-10 and quick checklist | B, F | Security test report and production evidence |
| `DESKTOP_UI.md` | UI-1–UI-10 | C | Screenshot, accessibility, and E2E evidence |
| `docs/QUALITY.md` | Encryption, Electron hardening, dependency/security, isolation, rate limit, secrets, redaction, logs, backups, export/delete | B, F | Full quality checklist report |
| `docs/ELECTRON_AND_UX_REMEDIATION_PLAN.md` | Native E2E, semantic IPC, CSP, recovery, RPC isolation, installer, updater, CI, UX validation | B, C, F | Remediation status updated only after proof |
| `docs/NEXT_PHASE_STATUS.md` | F-02, F-17, F-18 verification, F-19 true lock, device and user validation | D, E | Device logs and user-test notes |
| `NEXT_PHASE.md` | Remaining P1 trust/device work before P2 backlog | D, E, F | Product acceptance record |
| `apps/desktop/src/main/index.ts` | Recovery, response validation, shutdown/write lock, native security hooks | B, F | Native Electron tests |
| `apps/desktop/src/main/security.ts` | Full navigation/redirect/frame test coverage | B | Malicious-frame suite |
| `apps/desktop/src/shared/ipc.ts` | Semantic schemas for every channel | B | Schema rejection tests |
| `apps/desktop/src/main/local-http-bridge.ts` | Test-only capability and production exclusion | B | Package inspection |
| `packages/db/src/sqlite/vault.ts` | Atomic/corrupt/key-loss/secret-free disk proof | B | Vault fault-injection tests |
| `apps/server/src/lib/auth.ts` and `apps/server/src/app/api/**` | Response schemas, auth/session/rate-limit/RLS proof | B | API and staging isolation tests |
| `packages/db/src/pg/*` | RLS policies, production role/branch separation | B | Neon staging evidence |
| `apps/desktop/src/renderer/App.tsx` | Home hierarchy, states, lock/privacy, plain labels, UX validation | C | Screenshot and task test matrix |
| `apps/mobile/src/App.tsx` | Device flows, drawer, expiry, states, accessibility, shared theme | D | Maestro/device matrix |
| `apps/mobile/maestro/add-transaction.yaml` | Expand from smoke test to complete mobile flow suite | D | Maestro report |
| `.github/workflows/ci.yml` | Full security/release gates and pinned actions | B, F | Green CI run |
| `apps/desktop/package.json` and `apps/desktop/eas.json` | Installer/update configuration, fuse/icon metadata, and release metadata | F | Signed artifacts and update IDs |

## 10. Final release gate

Tallyo may be called release-ready only when all of these are true:

- T1.10, T1.11, T5.3, T6.1–T6.15, SEC-1–SEC-10, UI-1–UI-10, and the `docs/QUALITY.md` security checklist have evidence-backed status.
- Native Electron E2E passes on the packaged artifact.
- Android Maestro passes on a real emulator/device.
- Guest expiry, backup restore, lock/unlock, sync conflict, and destructive actions are verified.
- Neon production separation and RLS are verified in staging/production-safe tests.
- A signed Windows installer installs and updates on a clean machine.
- CI blocks release on typecheck, lint, tests, security scan, artifact, fuse, signature, or E2E failure.
- The five usability tasks pass with first-time users and the product labels are understandable without coaching.

Until then, the correct status is: **feature-complete preview; release-security and field-validation incomplete**.
