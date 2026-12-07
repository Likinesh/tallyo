# Tallyo

An AI-assisted personal finance manager. Offline-first desktop (Electron) and mobile (React Native) apps that sync through a free Vercel + Neon backend. Built for personal use.

## Documents

Read these before writing code. AI coding tools should load `CLAUDE.md` first.

| File | Purpose | Read before |
|---|---|---|
| `CLAUDE.md` / `AGENTS.md` | Rules the AI tool follows in every session | Always loaded |
| `docs/PRD.md` | What to build, scope, acceptance criteria | Any feature |
| `docs/ARCHITECTURE.md` | Stack, monorepo layout, module boundaries | Creating packages |
| `docs/DATA_MODEL.md` | SQLite and Postgres schema, money rules | Any database work |
| `docs/SYNC_AND_API.md` | Endpoints, sync protocol, conflicts | Server or sync work |
| `docs/AI_FEATURES.md` | Categorization, natural-language entry, OCR, forecasting, prompts | Any AI work |
| `docs/ROADMAP.md` | Ordered tasks with prompts and done criteria | Each session |
| `docs/QUALITY.md` | Tests, security checklist, Vercel and Neon deployment | Merging and releasing |

## How to build it with an AI coding tool

1. Open this folder in Claude Code, Cursor or a similar tool.
2. Start with task T0.1 in `docs/ROADMAP.md` and paste the prompt template from that file.
3. Do one task per session. After each task run `pnpm typecheck && pnpm lint && pnpm test`, commit, and tick the box in the roadmap.

## Decisions locked in

- Personal-use app on free hosting: Vercel Hobby and Neon Free.
- Offline-first: the local SQLite database is the source of truth on desktop and mobile.
- Money is stored as integer minor units. TypeScript everywhere, with one shared `core` package.
- Sync is a change log with last-write-wins per row in v1.
- AI order of preference: rules, then an on-device model, then a free cloud LLM called through the server.

## Assumptions to confirm

- Default currency INR and locale en-IN, changeable in settings.
- One user across several devices. Shared budgets come after the MVP.
- Expo (managed workflow) for mobile and Electron with Vite for desktop.

## Package scope

All workspace packages use the `@tallyo/*` scope: `@tallyo/core`, `@tallyo/db`, `@tallyo/sync`, `@tallyo/ai`, `@tallyo/ui`, `@tallyo/config`.
