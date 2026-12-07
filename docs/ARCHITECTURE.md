# Tallyo Architecture

Offline-first clients share one TypeScript core and sync through a thin serverless API to Postgres. The local SQLite database is always the source of truth.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | Everywhere, including the server |
| Monorepo | pnpm workspaces + Turborepo (CI) | One lockfile; root scripts use `pnpm -r` / `pnpm --filter` locally while `turbo.json` supports CI caching |
| Desktop | Electron + React + Vite + Tailwind CSS | Main process only for OS access; renderer has no Node access |
| Mobile | React Native with Expo (managed) | Native RN components sharing `@tallyo/ui` hooks/stores/tokens; EAS Build for installable builds |
| Local DB | SQLite (`node:sqlite` + AES-256-GCM encrypted vault on desktop, `expo-sqlite` on mobile) | Same SQL, same migrations; avoids unsigned native `.node` addons under Windows WDAC |
| Query layer | Drizzle ORM (`sqlite-proxy` + Postgres dialects) | Schema defined once per dialect in `packages/db` |
| State and UI | React Query + Zustand + design tokens in `@tallyo/ui` | Keep business logic out of components |
| Server | Next.js route handlers on Vercel | Stateless; no long-lived connections |
| Server DB | Neon Postgres (`@neondatabase/serverless` / `pg`, PGlite in tests) | Pooled connection string |
| Validation | Zod | Same schemas validate client input, sync payloads and API bodies |
| Auth | Better Auth (`drizzleAdapter` Postgres + `bearer` plugin) | Wrapped to match `/api/auth/*`; token stored in OS keychain or SecureStore |
| Tests | Vitest, Playwright (desktop), Maestro (mobile) | See `QUALITY.md` |

## Monorepo layout

```text
tallyo/
  CLAUDE.md
  AGENTS.md
  docs/                  PRD, ARCHITECTURE, DATA_MODEL, SYNC_AND_API, AI_FEATURES, ROADMAP, QUALITY
  apps/
    desktop/             Electron app (main, preload, renderer)
    mobile/              Expo app
    server/              Next.js app: /api routes, cron handlers
  packages/
    core/                @tallyo/core   Money math, budgets, recurring rules, forecasting. Pure TS, no I/O
    db/                  @tallyo/db     Drizzle schemas, migrations, repositories (SQLite and Postgres)
    sync/                @tallyo/sync   Change-log push/pull client and server logic
    ai/                  @tallyo/ai     Categorizer, parsers, prompt builders, provider clients
    ui/                  @tallyo/ui     Shared React components and hooks
    config/              @tallyo/config tsconfig, eslint, prettier presets
```

## Module boundaries

- `core` imports nothing from other packages and never touches the network, files or the clock directly (the current time is passed in).
- `db` depends only on `core` types. Apps never write raw SQL; they call repositories.
- `sync` depends on `db` and `core`. It is the only code that talks to the server.
- `ai` depends on `core`. Cloud calls go only through `apps/server`; clients never hold provider keys.
- `apps/*` depend on packages, never on each other.

## Data flow

1. The UI calls a repository in `packages/db`, which writes to local SQLite and appends a row to `change_log`.
2. The sync client pushes unsent `change_log` rows to `POST /api/sync/push`, then pulls remote changes with `GET /api/sync/pull?cursor=`.
3. The server applies changes to Postgres inside a transaction and assigns a monotonically increasing `server_seq`.
4. Pulled changes are applied locally and the cursor is saved.
5. AI features read aggregated local data, call on-device code first, and use the server AI proxy only when allowed.

## Key decisions

| Decision | Reason |
|---|---|
| Local SQLite is the source of truth | Instant UI and full offline use; the server is a relay and backup |
| Integer minor units for money | Avoids floating-point errors |
| UUIDv7 primary keys generated on the client | Offline inserts never collide and sort by creation time |
| Last-write-wins per row in v1 | Simple and enough for one user on several devices |
| Serverless API with no websockets | Fits Vercel Hobby limits; sync uses HTTP and push notifications |
| Provider keys only on the server | Keeps secrets out of installable apps |

## Environments

- `local`: SQLite files, server on localhost, Neon dev branch.
- `preview`: Vercel preview deployments with a Neon branch per pull request.
- `production`: Vercel production and the Neon main branch.
