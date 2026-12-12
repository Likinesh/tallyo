# Electron and UX Remediation Plan

This plan turns the Electron audit and product-flow critique into an ordered implementation plan. Electron security and data durability come first; distribution and experience changes follow once the foundation is dependable. The tracked Electron task IDs live in `docs/ROADMAP.md` under Phase 6.

## 1. Electron remediation

### Stage A — Close the security boundary (P0)

1. **T6.1: Protect every IPC handler.** Route all handlers through a common wrapper that verifies the sender and main frame. Test that untrusted frames cannot invoke read, write, auth, AI, sync, or backup channels.
2. **T6.2: Validate IPC inputs.** Define Zod schemas at the IPC boundary for every argument and enforce reasonable lengths, item counts, numeric ranges, and encoded payload limits. Return safe typed errors for rejected input.
3. **T6.3: Restrict renderer origin.** Replace broad `file://` trust with a custom `app://tallyo` protocol, or verify the exact packaged `index.html` path and permitted development origin. Ensure unrelated local files never receive preload capabilities.
4. **T6.4: Restrict navigation and network destinations.** Deny unexpected navigation, child frames, webviews, and popups. Validate the configured API URL against HTTPS and an explicit host allowlist in packaged builds; keep local development configuration development-only.
5. **T6.5: Require protected key storage.** If OS `safeStorage` is unavailable, fail closed with a clear recovery message. Never write database or auth keys in plaintext. Test unavailable storage, missing keys, and recovery behavior.

**Stage A exit criteria:** every IPC channel is sender-checked and schema-validated; hostile-origin and malformed-payload tests pass; no key fallback writes plaintext; renderer origin and API host are constrained.

### Stage B — Harden runtime and preserve data (P1)

6. **T6.6: Tighten CSP.** Use a restrictive policy with no `unsafe-eval`; remove `unsafe-inline` where the renderer permits it; explicitly constrain scripts, styles, fonts, images, connections, forms, frames, and base URLs. Test the packaged app under the policy.
7. **T6.7: Enable Electron fuses.** Disable Node options and inspect arguments, require ASAR loading, and enable embedded ASAR integrity validation. Verify fuse values on the built binary.
8. **T6.10: Make shutdown durable.** Stop accepting new writes during shutdown, await in-flight operations, persist and close the vault, and make app quit wait for completion. Test abrupt and normal shutdown around writes.
9. **T6.11: Build startup recovery paths.** Distinguish missing key, corrupt vault, migration failure, and service startup failure. Offer safe next steps such as restore from encrypted backup; never overwrite or reset user data implicitly.
10. **T6.12: Validate network responses.** Parse auth, device, and sync responses at the boundary. Bound response sizes, avoid displaying raw server bodies, and sanitize errors without leaking tokens or financial details.
11. **T6.13: Contain the local test RPC bridge.** Ensure production packages cannot include or start it. In test mode, bind only to loopback, require a random per-run capability, remove wildcard CORS, bound request size, validate method arguments, and test that unrelated origins cannot use it.

**Stage B exit criteria:** security settings are verified in the packaged binary; quit preserves committed data; startup failures offer non-destructive recovery; test RPC is demonstrably absent from production.

### Stage C — Make releases installable and verifiable (P1)

12. **T6.8: Build a Windows installer.** Add the chosen installer target, app icon, versioned naming, signing configuration, and checksums. Keep credentials outside the repository and verify the signature and checksum on a clean Windows machine.
13. **T6.9: Complete auto-update.** Configure the HTTPS release feed and signed update metadata. Test update available, no update, interrupted download, invalid signature, failed install, and recovery/rollback behavior.
14. **T6.14: Test the actual Electron application.** Replace the browser-only test as the release gate with Electron launch coverage. Exercise the real preload bridge, IPC guards, navigation, vault persistence, backup restore, and dangerous operations. Browser tests may remain for fast UI iteration but cannot certify Electron security.
15. **T6.15: Gate release in CI.** Run typecheck, lint, unit and integration tests, dependency and secret scans, packaged artifact inspection, installer smoke tests, fuse checks, signing verification, and Electron E2E before publishing.

**Stage C exit criteria:** a clean machine can install, launch, update, and uninstall the signed app; CI produces a verifiable artifact from the pushed commit and blocks publishing when a required check fails.

### Cross-cutting implementation rules

- Keep security policy and payload schemas centralized, but keep each change reviewable and independently testable.
- Add regression tests alongside each fix, especially for IPC authorization, vault recovery, and shutdown durability.
- Do not log raw request bodies, tokens, transaction values, merchants, notes, OCR text, or backup payloads.
- Never automatically clear, replace, or migrate away a user's only copy of the local vault.
- Update `DESKTOP_SECURITY.md`, `docs/QUALITY.md`, and the Phase 6 checkbox only when implementation evidence meets that task's exit criteria.

## 2. Product flow and design improvements

The current product has a strong warm visual identity and a useful dashboard-plus-quick-add foundation. The main design problem is information architecture: too many peer destinations make the app read like a feature collection instead of a guided money workflow. Reduce choice at the top level while preserving access to every capability.

### Proposed primary navigation

1. **Home** — balance, safe-to-spend, next bill, and the one or two actions needing attention.
2. **Activity** — transaction ledger, search, filters, inbox review, and Trash as subviews.
3. **Plan** — budgets, recurring items, goals, and forecast/safe-to-spend.
4. **Insights** — reports, trends, anomalies, subscriptions, and finance chat in context.
5. **Settings** — accounts and categories management, import/export, sync/backup, devices, security, and preferences, with clear internal sections.

Keep **Add transaction** as the persistent primary action on desktop and a prominent floating action on mobile. Preserve Expense Canvas as a named analysis view inside Insights or Activity until user testing shows it deserves a top-level destination. Merge Finance Chat into Insights and contextual entry points; do not present two chat-like destinations.

### Flow changes

- **First run:** explain local-first storage and guest expiry plainly; offer sign-in, account creation, and guest mode with equal clarity. Do not imply password reset works until the server flow exists.
- **Daily use:** Home → Add → review the parsed details → save → return to Home or Activity with a short confirmation and undo where possible.
- **Inbox:** imported messages and receipts stay drafts until the user reviews and confirms them; make source, confidence, and missing fields visible.
- **Planning:** show budget status and upcoming recurring items before deeper reports; keep forecast assumptions and uncertainty visible.
- **Recovery and sync:** provide a persistent understandable sync state, retry affordance, last successful sync, and distinct conflict/error states. Never hide local unsynced data behind account errors.

### Visual and interaction priorities

1. **Make the key daily decision immediate.** On Home, establish one obvious hierarchy: available to spend, current-month position, urgent item, then supporting detail.
2. **Reduce card repetition.** Use fewer, larger information groups; avoid making every metric look equally important. Add context and comparisons to charts so the user knows what changed and why.
3. **Clarify labels.** Rename “Expense Canvas” to a plain-language label after confirming its actual core use; present forecast under “Plan” or “Spending plan”; use “Activity” for transaction history and review.
4. **Calm the color hierarchy.** Keep Mocha/Latte as surfaces and Amber Gold for primary actions, selected navigation, and meaningful highlights. Reserve green/red for positive/negative states; do not use gold for every emphasized element.
5. **Improve mobile navigation.** Keep the requested sidebar drawer, but reduce the number of groups and add a persistent, thumb-reachable Add action. Show the current section clearly and close the drawer on navigation.
6. **Design non-happy paths.** Create consistent loading skeletons, useful empty states with one next action, retryable errors, offline states, and success/undo feedback across screens.
7. **Make dense screens adaptable.** On narrow screens, convert tables into readable transaction rows, use full-width forms, and avoid shrinking desktop cards into columns that become hard to scan.
8. **Use progressive disclosure.** Keep common actions visible; move advanced filters, import mappings, backup schedules, and device controls into deliberate secondary panels.

### UX validation plan

Before treating these design changes as final, run short task-based reviews on desktop and a real phone. Ask users to:

- add a transaction manually and from an inbox item;
- find and correct a past transaction;
- tell whether they can safely spend a given amount;
- find an upcoming bill and change a budget;
- export a backup and understand whether sync is healthy.

Record completion time, errors, wrong turns, and any label users cannot explain. The flow is ready when first-time users can complete the core tasks without coaching and can distinguish local saved data from data that has synced.

## 3. Implementation status

Updated 2026-12-12. The product navigation consolidation is implemented in desktop and mobile. Phase 6 remains open; a checkbox is only closed when its test and release evidence exist.

### Completed in this pass

- Packaged IPC sender checks now require the exact renderer HTML path and main frame. Development accepts only the configured local origin; lookalike hosts and arbitrary local files are rejected.
- Every registered IPC call is routed through a local guarded registrar. A shared Zod boundary bounds argument count, nesting, string size, array size, object fields, and finite numeric values; CSV payloads have explicit size limits. Existing feature schemas still validate selected payloads.
- Packaged desktop startup fixes the API host to the production endpoint and does not load `.env.local` or accept an arbitrary API URL. Development endpoints are limited to loopback HTTP or the approved HTTPS host.
- electron-builder is configured to disable Node CLI/environment entry points, enable cookie encryption and embedded ASAR integrity, require ASAR loading, and remove extra `file://` privileges; the emitted executable still needs fuse inspection.
- Navigation targets are denied outside the configured development origin; permissions, popups, and webviews are denied by the app hardening layer.
- `T6.3` and `SEC-5` are checked in their source checklists with tests/evidence noted.

### Still open or blocked

- `T6.1` needs an Electron-level malicious-frame test proving every channel is denied before dispatch. The shared guard is implemented, but that release evidence is not present.
- `T6.2` needs semantic Zod schemas for every channel. The new generic size guard and existing schemas reduce risk but do not meet the full acceptance criteria.
- `T6.4` still needs packaged navigation/redirect/frame regression coverage and endpoint response validation.
- `T6.5`, `T6.10`, `T6.11`, `T6.12`, and `T6.13` need the keychain failure/recovery, shutdown race, startup recovery, response-schema, and RPC exclusion/security tests described above.
- `T6.6` progress: the renderer-wide style audit found and removed all React `style` attributes, and the CSP now uses `style-src 'self'` without `unsafe-inline`. Packaged renderer smoke coverage under that policy remains required.
- `T6.7` is complete for the current packaged artifact: electron-builder applied the configured fuses during the latest rebuild, and the artifact gate passed. CI still needs to repeat this inspection under `T6.15`.
- `T6.8` is blocked by the documented no-NSIS constraint and unavailable signing certificate. A self-signed certificate is also insufficient for a clean-machine trusted distribution check.
- `T6.9` and `T6.15` require a configured GitHub release feed, signing/update metadata, CI artifact inspection, and release credentials.
- `T6.14` needs an Electron binary launch test. This machine's WDAC restriction previously blocked native Electron execution; the browser-only Playwright suite cannot substitute for it.
- `SEC-4` is not complete: the main service now closes and evicts its active vault delegate on lock, but unlock verification still occurs in the renderer and native OS-lock/DEK-memory evidence is missing. `SEC-6` needs Neon production credentials, a safe branch migration, and RLS integration evidence. `SEC-7`/`SEC-8` still need secret scanning and pinned CI action revisions. `SEC-10` needs a tested audit of amount masking across every screen and native surface.

The complete product backlog audit is in `docs/NEXT_PHASE_STATUS.md`. The blunt product review is in `docs/BRUTAL_PRODUCT_AUDIT.md`. Remaining SMS capture, reconciliation, trips/projects, split/owed, goal what-if, advanced trends and native widgets are separate feature work.
