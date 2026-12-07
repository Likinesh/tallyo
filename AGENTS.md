# CLAUDE.md

Rules for AI coding tools working on Tallyo. Read this at the start of every session.

## Project

Tallyo is an offline-first personal finance manager with an Electron desktop app, a React Native (Expo) mobile app, and a Next.js serverless API on Vercel with Neon Postgres. Local SQLite is the source of truth. AI features are opt-in and suggestion-only. Read `docs/PRD.md` and `docs/ARCHITECTURE.md` before starting any feature.

## Commands

```bash
pnpm install                    # install all workspaces
pnpm dev:desktop                # Electron + Vite
pnpm dev:mobile                 # Expo
pnpm dev:server                 # Next.js API on localhost:3000
pnpm test                       # Vitest, all packages
pnpm test --filter @tallyo/core # one package
pnpm typecheck                  # tsc --noEmit across the repo
pnpm lint                       # eslint + prettier check
pnpm db:generate                # create a migration from schema changes
pnpm db:migrate                 # apply migrations
```

Run `pnpm typecheck && pnpm lint && pnpm test` before saying a task is done.

## Working rules

1. Work on one task from `docs/ROADMAP.md` at a time. Read only the docs the task names.
2. State a short plan first, then implement. Ask before changing a decision recorded in the docs.
3. Write the test first for anything in `packages/core`, `packages/sync` and `packages/ai` parsers.
4. Keep changes small. Do not refactor unrelated code or rename files outside the task.
5. If the docs and the code disagree, stop and report it; do not guess.
6. After finishing, summarize what changed, how it was tested, and anything left undone.

## Code conventions

- TypeScript strict mode. No `any`; use `unknown` and narrow with Zod.
- Named exports only (except where a framework requires default). Files in kebab-case, types in PascalCase.
- Pure functions in `packages/core`: no I/O, no `Date.now()`, no randomness. Pass `now` and ids in.
- All user input and all network payloads are validated with Zod at the boundary.
- Errors: throw typed errors from `packages/core/errors`; never swallow exceptions silently.
- React: function components and hooks; no business logic in components; data access through hooks that call repositories.
- Comments explain why, not what. Public functions in packages have a one-line doc comment.

## Money and dates (critical)

- Money is an integer in minor units. Never use floating-point for amounts; never parse amounts with `parseFloat` outside `core/money`.
- Expenses are negative, income positive. Transfers are two linked rows.
- Calendar dates are `YYYY-MM-DD` strings (`occurred_on`); audit timestamps are UTC epoch milliseconds.
- Format currency and dates only through `core/format` using the user's locale.

## Data and sync

- Never write SQL in apps; use repositories in `packages/db`. Every write also appends to `change_log` in the same transaction.
- Never edit an applied migration. Add a new numbered one with a test.
- Server queries must filter by `user_id`. A missing filter is a bug.
- Applying remote changes must not create `change_log` entries.

## Security and privacy

- Never commit secrets. Use `.env.local` and Vercel environment variables; keep `.env.example` current.
- Provider API keys exist only on the server. Clients call `/api/ai/*`.
- Redact personal data before any cloud AI call (`packages/ai/redact`). Never log amounts with merchants, tokens, or request bodies.
- Electron: `contextIsolation: true`, `nodeIntegration: false`, strict CSP, IPC channels allow-listed.

## Do not

- Do not add a dependency without stating why and checking it is maintained and free to use.
- Do not add paid services, or features that need a paid tier, without asking.
- Do not change the schema, the sync protocol or the money rules without updating the matching doc in the same change.
- Do not skip or delete failing tests to make a task pass.
- Do not put long-lived connections, websockets or heavy compute in `apps/server`; it runs on free serverless limits.

## Definition of done

- Acceptance criteria in the PRD for the task are met.
- Tests added or updated and passing; typecheck and lint clean.
- Works offline for client features; no network call blocks the UI.
- Docs updated if behavior, schema or API changed.
- Roadmap checkbox ticked.
