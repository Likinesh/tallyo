# Tallyo brutal product audit

Updated 2026-12-12. This is a skeptical lead review of the product described in the PRD and the current repository. It is intentionally direct.

## Verdict

Tallyo has a credible personal-finance engine and a good privacy promise. It is not yet a trustworthy finished product. The strongest work is the offline ledger, encrypted local storage, imports, forecasting primitives, and the breadth of functional coverage. The weakest work is product focus, release discipline, security proof, and the amount of information presented at once.

The project currently behaves like a large feature catalogue. A user needs one calm daily loop: capture, review, understand, act, and trust. Tallyo has pieces of all five, but the UI exposes too many destinations and asks the user to understand internal feature names before they understand their money.

## Highest severity problems

1. **Release readiness is overstated.** The roadmap calls Phase 6 a release-readiness gate, but native Electron E2E, signed installer verification, updater failure tests, semantic IPC schemas, and production RLS proof are still open. Until those are closed, ship only as a controlled developer preview.
2. **The security boundary is partly asserted in code rather than demonstrated in the real app.** The new renderer-origin guard and fuse configuration are good improvements, but no hostile Electron frame test proves every channel is denied before service dispatch.
3. **The app lock is a UI lock, not yet a vault lock.** A screen overlay can protect casual viewing, but it does not prove the main-process decrypted key and caches are cleared. This is a serious mismatch with the security promise.
4. **The sync architecture has a dangerous single-user assumption.** Last-write-wins is easy to implement, but it can silently overwrite edits. The product must show what changed, when, and which device won; otherwise “sync healthy” can mean “data was lost quietly.”
5. **Guest expiry is easy to misunderstand.** “Expires in 48 hours” needs a visible countdown, explicit deletion behavior, and a clear conversion path to an account. The app must prove that expired guest data is removed from every local table, attachment, cache, backup draft, and search index.
6. **The API and local RPC have different trust models.** The browser E2E bridge is useful for tests, but it must be impossible to ship or start in production. The current release gate still lacks that proof.

## Product idea and positioning

What is strong:

- Local-first privacy is a real differentiator for a personal ledger.
- INR formatting, UPI/import support, guest mode, and offline use fit the intended user.
- “Safe to spend” is more useful than another generic spending chart.

What is weak:

- “AI finance manager” is not a clear reason to choose Tallyo. AI is supporting machinery; the sharper promise is private, offline, fast money clarity.
- The scope is too wide for one product owner: inbox, OCR, SMS, chat, goals, forecasts, anomaly detection, subscriptions, backups, devices, widgets, and multiple visual analysis modes.
- The app has not chosen its primary moment. Is it a five-second expense capture tool, a monthly money review tool, or a privacy-first ledger? It can eventually be all three, but one must lead the onboarding and Home screen.

## Architecture review

Good decisions:

- Local SQLite is the source of truth.
- Money is integer minor units.
- Repository boundaries keep SQL out of app components.
- AI is opt-in and redaction exists before cloud calls.
- The server is stateless and compatible with free-tier hosting.

Risks:

- The Electron main process is becoming a large service registry. Every new feature adds another IPC handler and another chance to miss sender validation, schema validation, response validation, and privacy review.
- The current IPC surface is too broad. Grouping dozens of actions behind a large bridge increases attack surface and makes it hard to reason about least privilege.
- The shared settings key/value store is flexible but weakly typed. It invites feature flags and sensitive state to become undocumented strings.
- The server’s production/dev separation and RLS are documented decisions, not yet demonstrated production controls.
- The same UI-heavy `App.tsx` pattern has become a maintenance risk. Business flows, routing, navigation, state loading, and presentation are too tightly coupled.
- A serverless sync path needs explicit idempotency, retry, conflict, and partial-failure observability. “Last-write-wins” is not enough as a user-facing policy.

## Flow review

1. **First run:** Sign in, sign up, forgot password, and guest are present. The hierarchy should make guest privacy and expiry understandable in one sentence, then ask for the smallest possible setup.
2. **Add expense:** The quick-add foundation is strong. It should default account/date/category from history, keep the confirmation step obvious, and always offer undo. Never make AI suggestions look like confirmed facts.
3. **Review inbox:** Good direction, but confidence, source, missing fields, and duplicate warnings must be visible before approval. A draft must never look identical to a saved transaction.
4. **Home:** Safe-to-spend is the hero. Current-month position and the next urgent action should follow. Four equal KPI cards dilute the decision.
5. **Reports and Forecast:** These are related but not the same. Reports explain what happened; Forecast explains what may happen and what assumptions drive it. They should share a Plan/Insights context but keep separate jobs and labels.
6. **Settings and trust:** Backup, devices, sync status, lock, and account actions should be one deliberate trust area. Current naming still makes the user hunt across settings/data concepts.
7. **Failure states:** Offline and sync errors must preserve confidence in local data. A server error must never look like the user’s ledger disappeared.

## UI/UX review

What works:

- Mocha/Latte/Amber Gold has a memorable tone.
- Persistent Add action is correct.
- Grouped navigation is a major improvement over 17 peer items.
- Desktop and mobile now share the same information architecture direction.

What still feels weak:

- The visual system overuses cards and borders. Everything becomes a panel, so hierarchy collapses.
- Gold is used too frequently. Reserve it for action, selected state, and one meaningful highlight.
- Dark surfaces with muted text risk low contrast in dense screens. Accessibility needs measured contrast, not visual confidence.
- “Expense Canvas,” “Reports & Trends,” “Forecast & Safe-to-spend,” “Insights & Chat,” and “Finance Chat” still sound like internal product areas. The user should see plain jobs and one chat entry point.
- The dashboard can become a wall of numbers. Add comparisons, explanations, and one recommended next action.
- Mobile is still a desktop information model inside a drawer. The drawer is acceptable by request, but the first screen must be one-handed and task-focused.
- Loading, empty, and error states need a consistent visual language across every screen, not just individual implementations.
- Inline styling in mobile and renderer code makes theme changes and accessibility review harder.

## Priority list

### P0 before calling it release-ready

- Close native Electron E2E and hostile-frame coverage.
- Define semantic Zod schemas for every IPC channel and validate network responses.
- Complete vault recovery and main-process app-lock key clearing.
- Prove guest expiry deletion end to end.
- Verify Neon production separation and RLS with an integration test.
- Produce a signed installer and test install/update/rollback on a clean machine.
- Remove the browser RPC bridge from production artifacts with a build assertion.

### P1 before public user testing

- Collapse the remaining labels into plain-language jobs.
- Make Home a decision screen with one primary recommendation.
- Add explicit conflict explanation and recovery.
- Add a visible backup age and restore test result.
- Run the five task-based UX tests on desktop and a real phone.
- Measure add expense time, review time, and first-run completion instead of relying on code coverage.

### P2 after the core loop is trustworthy

- Widgets, jump lists, voice expansion, shared expenses, trips, and richer chat.
- More charts and more automation.
- Additional themes and visual polish.

## Strict release recommendation

Do not call Tallyo production-ready yet. Call the current build a feature-complete preview with an incomplete release-security layer. The next team goal should be “prove trust and simplify the daily loop,” not “add another feature.”
