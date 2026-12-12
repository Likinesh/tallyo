# Next Phase Implementation Status

Updated 2026-12-12 from the repository state. `NEXT_PHASE.md` is a product backlog and operating guide, not a single acceptance-tested phase; items below remain open until their own acceptance criteria and device checks pass.

## Confirmed implemented

- E-01 through E-12: quick add/hotkey, templates/repeat last, calculator entry, smart defaults, merchant/note autocomplete, merchant rules, saved views/bulk actions, Trash, onboarding/demo data, keyboard help/command palette, mobile voice/swipe/one-hand actions, and import preview/undo.
- F-01, F-03, F-09 through F-16, F-18, F-20 through F-22: review inbox, desktop drag/drop and Android share intake, month close/digest/Ask Tallyo/budget suggestions, local notifications, subscription handling, goal what-if calculation, trend views, scheduled encrypted backup support, devices/sync health, and 100k-row performance work.
- F-02 has local SMS parsing and Android share-intent intake; automatic SMS/notification reading is not implemented. Receipt scanning and local receipt attachments (F-08) are implemented.
- The product navigation consolidation and desktop/mobile drawer/sidebar work are tracked in the Electron UX remediation plan.

## Remaining product work

| Items | Remaining acceptance work |
|---|---|
| F-02 | Automatic Android SMS/notification reading and its permission rationale. Shared text is parsed locally into a review draft today. |
| F-05, F-06, F-07 | Reconciliation, trips/projects, and split/owed flows. |
| F-17 | Android widget/quick-settings tile and Windows jump-list integration. |
| F-18 | Verify scheduled backup restart/resume behavior, backup-age warning and clean-install test restore on actual packaged desktop/mobile builds. |
| F-19 | Protect the vault key itself with app lock, clear decrypted caches on lock, and prove incorrect/recovery unlock flows. The main service now closes/evicts its active vault delegate on lock and reloads it after unlock; renderer-only secret verification and native memory/OS-lock evidence remain open. |

## Environment-dependent checks

- Run T1.10/T1.11 with an Android emulator and Maestro; repository instructions report Android SDK/emulator execution is not available in the current environment.
- Publish the live GitHub Release and EAS Update for T5.3 after release credentials and artifacts are available.
- Measure UX task times with a first-time user on a real phone and desktop; this cannot be inferred from source code.

