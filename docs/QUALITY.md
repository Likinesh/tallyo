# Tallyo Quality and Deploy

Testing strategy, security checklist and deployment steps for the free Vercel and Neon setup.

## Test strategy

| Level | Tool | What it covers | Where |
|---|---|---|---|
| Unit | Vitest | Money math, budgets, recurring rules, forecasting, parsers, redactor | `packages/core`, `packages/ai` |
| Property | Vitest + fast-check | Money sums and splits are exact; sync converges regardless of order | `packages/core`, `packages/sync` |
| Integration | Vitest + in-memory SQLite and a Neon test branch | Repositories, migrations, push and pull endpoints | `packages/db`, `apps/server` |
| End-to-end desktop | Playwright (Electron) | Add, edit, delete, search, budgets, backup | `apps/desktop` |
| End-to-end mobile | Maestro | Fast add flow, offline use, sync indicator | `apps/mobile` |
| Accuracy | Fixture runner in CI | Categorization top-1 accuracy on 200 labeled merchants | `packages/ai` |

Rules:

- Every bug fix adds a failing test first.
- Coverage target: 90% lines in `core` and `sync`, 70% elsewhere. Do not chase coverage in UI code.
- Tests never call real cloud AI providers; use recorded fixtures.
- Use a fake clock and fixed id generator in all tests.

## CI pipeline (GitHub Actions)

1. Install with a frozen lockfile and cache the pnpm store.
2. `pnpm typecheck`, `pnpm lint`, `pnpm test`.
3. Run migrations against a temporary SQLite database and a Neon branch created for the run.
4. On main: build desktop installers and publish a draft GitHub Release; trigger an EAS build for mobile.

## Security checklist

- [x] Local database encrypted; key in OS keychain or Keystore (`createProtectedKeychainProvider` / `expo-sqlite` + `SecureStore`), fail-closed when unavailable, never in plaintext files or logs.
- [x] Electron: `contextIsolation` on, `nodeIntegration` off, `sandbox: true`, strict CSP (`no unsafe-inline`), custom `app://tallyo/index.html`, allow-listed & Zod-validated IPC, navigation/popup blocking, Electron fuses enabled.
- [x] Dependencies scanned in CI (`pnpm audit`); lockfile committed; secret scan (`pnpm security:scan`).
- [x] Every server query scoped by `user_id`, with tests proving a second user cannot read the first user's rows (`pg-isolation.test.ts`).
- [x] Rate limits on auth and AI endpoints; constant-time comparisons; sessions revocable per device (`devices` endpoints).
- [x] Secrets only in Vercel environment variables and local `.env.local` (ignored by git & excluded from packaged builds); `.env.example` lists names without values.
- [x] Redaction runs before any cloud AI call (`packages/ai/src/redact.ts`); tests cover card numbers, UPI IDs, phone numbers and emails.
- [x] Logs and error reports contain no amounts, merchants, notes or tokens (`sanitizeErrorForReporting`).
- [x] Backups are encrypted with a user passphrase (`AES-256-GCM` + `scryptSync`); the passphrase is never uploaded.
- [x] Data export (CSV + encrypted backup) and delete-account (`/api/account`) work cleanly.

## Environment variables

| Name | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | server | Neon pooled connection string |
| `DATABASE_URL_UNPOOLED` | server (migrations) | Direct connection for migrations |
| `AUTH_SECRET` | server | Session signing secret |
| `CRON_SECRET` | server | Protects cron endpoints |
| `AI_PROVIDER` | server | Which cloud LLM adapter to use |
| `AI_API_KEY` | server | Provider key; never shipped to clients |
| `SENTRY_DSN` | server and clients | Error reporting |
| `EXPO_PUBLIC_API_URL` | mobile | Base URL of the API |

## Deploy: Neon

1. Create a Neon project on the Free plan. Keep the main branch for production and create a `dev` branch.
2. Copy the pooled and direct connection strings into Vercel (Production, Preview) and `.env.local`.
3. Run `pnpm db:migrate` against `dev` first, then production at release.
4. Watch database size and compute hours in the Neon console; storage is capped per project and writes fail when full.

## Deploy: Vercel

1. Import the repo and set the root directory to `apps/server`; set the monorepo build settings so Turborepo builds dependencies first.
2. Add the environment variables for Production and Preview.
3. Enable Git integration so each pull request gets a preview deployment; point previews at a Neon branch.
4. Configure cron in `vercel.json` for daily maintenance. Check the cron frequency your plan allows before choosing a schedule.
5. Confirm `/api/health` after each deployment.

## Release process

- **Desktop:**
  1. Ensure `pnpm typecheck && pnpm lint && pnpm test && pnpm test:desktop-browser && pnpm test:electron && pnpm security:scan` pass cleanly.
  2. Tag `desktop-vX.Y.Z` (`git tag desktop-v1.0.1 && git push origin desktop-v1.0.1`).
  3. `.github/workflows/desktop-release.yml` builds `Tallyo Setup ${version}.exe` (NSIS), `latest.yml`, `.blockmap`, and `SHA256SUMS.txt` on `windows-latest`, runs `pnpm verify:electron-artifact`, signs executables when `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` secrets are configured, and publishes a GitHub Release consumed by `electron-updater`.
  4. On local Windows builds: run `pnpm package:win && pnpm verify:electron-artifact` and inspect `apps/desktop/release/SHA256SUMS.txt`.
- **Mobile:** EAS Build for store or direct installs; EAS Update for JavaScript-only fixes.
- **Server:** merge to main; Vercel deploys; run migrations before the deployment that needs them, and keep migrations backward compatible for one release.

## Free-tier guardrails

- Add a daily check (cron or manual) that reads Neon storage and warns above 70% of the cap.
- Keep API calls per sync low; never poll.
- Cache AI responses and cap cloud AI calls per day.
- If a free limit is reached, the apps must keep working offline and show a clear sync-paused message rather than failing.

## Operational runbook

| Symptom | First checks |
|---|---|
| Sync stuck | Device token valid? `/api/health` up? Backoff state in `sync_state`? |
| Writes failing on server | Neon storage cap reached? Compute hours exhausted? |
| Slow first request | Neon compute resuming from idle; expected after 5 minutes of inactivity |
| Wrong balances | Recompute from transactions; check for a missing `deleted_at` filter or an unpaired transfer |
