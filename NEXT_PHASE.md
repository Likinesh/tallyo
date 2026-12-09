# Tallyo Next Phase: Improvements, New Features and How to Brief the AI

Tallyo already has the engine (money math, encrypted vault, sync, AI helpers), the design system, and desktop, mobile and web apps. The next phase is about **speed of capture, trust, and understanding**, not more screens.

## 1. Product loop

Everything below supports one loop. If a feature does not help one of these five steps, defer it.

```mermaid
flowchart LR
  A[Capture<br/>add in seconds, or automatically] --> B[Review<br/>confirm drafts, fix categories]
  B --> C[Understand<br/>safe to spend, trends, insights]
  C --> D[Act<br/>budgets, reminders, goals]
  D --> E[Trust<br/>backup, lock, sync health]
  E --> A
```

### Ideal rhythm for the user

| When | What the user does | Time budget |
|---|---|---|
| Any moment | Add an expense by hotkey, widget, or auto-capture from SMS | 5 seconds or less |
| Daily glance | Open Overview: safe to spend today, anything needing review | 10 seconds |
| Weekly | Clear the review inbox, read the weekly digest | 2 minutes |
| Monthly | Run Month Close: uncategorized to zero, confirm recurring, reconcile, read summary | 5 minutes |

## 2. The login and unlock moment: glass shatter?

**Recommendation: do not use a glass-shatter effect as the default.**

- **Wrong signal.** Shattering reads as breaking, failure or a crash. For a money and security app, the unlock moment should feel safe and solid.
- **It wears out fast.** Unlock happens often. A cool effect becomes a delay within days.
- **It fights the design.** The Tallyo direction is a calm private banker's ledger. A violent effect breaks that tone.
- **Cost.** Shards need extra code and tuning, can stutter on low-end GPUs, and add a motion-sensitivity risk.

**Better option: "gold-leaf unlock" (about 500 ms).**

1. The lock card does a tiny scale-down and fades.
2. A thin champagne-gold line sweeps left to right across the window, once.
3. The Overview fades and rises 8px into place, and the hero number counts up once.

Rules for any unlock animation:

- Total length 600 ms or less, and the app is usable underneath; never wait on it to load data.
- Any key press or click skips it.
- `prefers-reduced-motion` or an "Animations" setting turned off gives an instant 120 ms fade.
- Play it only after a full unlock or sign-in, not on every background-to-foreground switch.

**If you still want the shatter:** make it a **one-time celebration**, not the unlock. Good uses: finishing first-run setup ("Your vault is ready") or a milestone such as a first month closed. Implement with 8 to 12 CSS `clip-path` triangles that fall and fade in 600 ms (no particle canvas), no sound, skippable, and behind the same Animations setting.

**Prompt for the model:**

```text
Read docs/DESKTOP_UI.md section 10 (Motion) and theme.css.
Implement the "gold-leaf unlock" described in docs/NEXT_PHASE.md section 2 for the desktop lock screen.
Constraints: 600 ms max, skippable by any key or click, respects prefers-reduced-motion and a new
Settings > Appearance > Animations toggle, never delays data loading, no new dependencies.
Add a Playwright test that the lock screen disappears and Overview is interactive within 1 second.
```

## 3. Ease-of-use upgrades (quick wins)

| ID | Upgrade | Why it helps | Effort |
|---|---|---|---|
| E-01 | System-wide quick-add hotkey (for example Ctrl+Alt+N) and a tray icon, so Quick Add opens even when the window is hidden | Capture in 2 seconds from anywhere | S |
| E-02 | Favorites and templates ("Chai ₹20", "Metro ₹40") and a "Repeat last" button | Most spending repeats | S |
| E-03 | Calculator-style amount field (`450+120`, `3*150`), parsed with a safe expression parser, never `eval` | Fewer mental steps | S |
| E-04 | Smart defaults: last-used account, merchant-based category, date chips (Today, Yesterday) | Fewer taps | S |
| E-05 | Autocomplete for merchants and notes, with the merchant's last category and amount | Faster and more consistent | S |
| E-06 | Merchant rules manager: list, edit, test, priority, "apply to past transactions" | Fixes categorization once | S to M |
| E-07 | Saved views and filters ("Uncategorized", "Over ₹2,000", "Last 7 days") and bulk edit | Fast clean-up | S |
| E-08 | Trash with restore and an activity log (last 30 days) | Safe to experiment | S |
| E-09 | First-run checklist and a demo-data mode with synthetic data | Easier onboarding | S |
| E-10 | Keyboard cheat sheet (press `?`) and full command palette coverage | Discoverability | S |
| E-11 | Mobile: swipe to edit or delete, pull to sync, haptics, one-handed Quick Add | Mobile feel | M |
| E-12 | Import batches: preview, duplicate detection, and one-tap "undo this import" | Safe CSV import | M |

## 4. New features backlog

Priority: **P0** do first, **P1** next, **P2** later. Each item needs a feature brief (section 6) before coding.

### Capture

| ID | Feature | Notes | Priority |
|---|---|---|---|
| F-01 | **Review Inbox**: one queue for drafts from SMS, imports, receipts and recurring items; approve, edit or reject, bulk actions, J/K/Enter keys | The hub for all automatic capture | P0 |
| F-02 | **Android SMS and notification capture**: parse bank and UPI messages on the device into Inbox drafts | Parse locally; store only extracted fields (amount, merchant, date, account hint), never the message text. Reading SMS needs a restricted permission and is not allowed for Play Store apps in most cases, which is fine for a sideloaded personal APK | P1 |
| F-03 | **Share and drop**: drag a receipt image, CSV or PDF onto the desktop window; Android share-sheet "Share to Tallyo" | Feeds the Inbox | P1 |
| F-04 | **Voice entry** on mobile | Use on-device speech where available | P2 |

### Organize

| ID | Feature | Notes | Priority |
|---|---|---|---|
| F-05 | **Reconciliation**: enter the real bank balance, see the difference, find missing or duplicate items; "last reconciled" per account | Builds trust in the numbers | P1 |
| F-06 | **Trips and projects**: tag a group of expenses (Hyderabad trip) with its own budget and total | Fits Train, Hotel, Travel spending | P1 |
| F-07 | **Split and owed**: record shared expenses, who owes whom, settle up | Roommates and PG costs | P2 |
| F-08 | **Receipt attachments** stored in the encrypted vault | Keep images out of Postgres | P2 |

### Understand

| ID | Feature | Notes | Priority |
|---|---|---|---|
| F-09 | **Month Close ritual**: checklist (uncategorized is zero, recurring confirmed, reconciled, summary read) and then lock the month against accidental edits | A calm monthly habit | P1 |
| F-10 | **Weekly digest**: spend versus pace, biggest change, one suggestion, shown in-app | Uses existing aggregates | P1 |
| F-11 | **Ask Tallyo search**: "food spend last 30 days" through the existing local query tools, with the tool shown | Natural-language search | P1 |
| F-12 | **Budget suggestions** from the median of the last 3 months, plus "money left today" | Reduces setup effort | P1 |
| F-13 | **Goal planner and what-if**: "save ₹1,00,000 by June needs ₹X per day" | Extends Goals | P2 |
| F-14 | **Trends**: category over time, day-of-week pattern, no-spend day streak | Light motivation | P2 |

### Act

| ID | Feature | Notes | Priority |
|---|---|---|---|
| F-15 | **Local notifications**: bill due, budget at 80%, unusual spend, sync stuck for 24 hours | No server needed | P1 |
| F-16 | **Subscription manager**: renewal dates and notes | Builds on detection | P2 |
| F-17 | **Android widget and quick-settings tile**; Windows jump list | One-tap add | P2 |

### Trust

| ID | Feature | Notes | Priority |
|---|---|---|---|
| F-18 | **Scheduled encrypted backups** to a chosen folder, backup-age badge, test restore | See `DESKTOP_SECURITY.md` section 11 | P0 |
| F-19 | **App lock** with passphrase, recovery key, idle and OS-lock triggers | `DESKTOP_SECURITY.md` section 4 | P0 |
| F-20 | **Devices screen**: list, rename, revoke, sign out everywhere | Section 5 of the security doc | P1 |
| F-21 | **Sync health screen**: last sync, pending changes, conflicts resolved, diagnostics export without amounts | Makes sync visible | P1 |
| F-22 | **Performance budget**: smooth at 100,000 transactions with list virtualization; cold start under 2 seconds | Matches the PRD | P1 |

### Recommended order

1. **Sprint A, capture speed:** E-01 to E-05, E-06, E-07.
2. **Sprint B, trust:** F-18, F-19, F-20, SEC-1 to SEC-6 from the security doc.
3. **Sprint C, inbox:** F-01, E-12, F-03, then F-02 on Android.
4. **Sprint D, understand and act:** F-09, F-10, F-12, F-15, F-11.
5. **Later:** the P2 items, chosen by what you actually miss.

## 5. Success measures

Track these locally for yourself (no cloud analytics).

| Measure | Target |
|---|---|
| Time to add an expense (keyboard on desktop, one hand on mobile) | 5 seconds desktop, 8 seconds mobile |
| Uncategorized transactions after weekly review | Under 3% |
| Weekly review time | Under 2 minutes |
| Month Close time | Under 5 minutes |
| Backup age | Under 7 days |
| Cold start | Under 2 seconds |
| Sync failures per week | 0 unexplained |

## 6. What to give the AI model

The model builds better when it gets context, constraints and a clear definition of done. Provide these, in this order.

**A. Always attach (keep in the repo and update as things change)**

1. `AGENTS.md` and the `docs/` folder (PRD, architecture, data model, sync, AI, security, UI).
2. A short **current-state snapshot** (what is built, what is pending). Remove personal details first: email address, user ID, real totals, real merchant lists. Use synthetic numbers.
3. **Constraints:** free-tier hosting only, offline-first, local encryption, no Turborepo and no NSIS installer on this Windows machine, self-signed signing step, `pnpm` commands to run, which branch is production.
4. **Design inputs:** `theme.css`, `tokens.ts`, the Figma link, and screenshots of every screen in Mocha and Latte at 1440 x 900 and 960 x 640.
5. **Synthetic test data:** a fake CSV and fixture database. Never give a model your real transaction export.

**B. Inputs only you can supply (these shape the product most)**

1. Your **top 10 annoyances** in the current app, in your own words.
2. The **5 actions you do most** each day and each week.
3. Your devices and versions (Windows build, Android version) and which bank and UPI apps you use, with sample messages **with numbers and names replaced**.
4. A list of **never do** items (for example "never upload transactions", "never add a paid service").
5. What "done" looks like for the next month in one paragraph.

**C. Feature brief template**

Give the model one of these per feature (copy into `docs/briefs/<ID>.md`).

```text
# <ID> <Feature name>
Problem: who is blocked, and what they do today
Goal and success measure: for example "Add an expense in 5 seconds or less"
User flow: numbered steps, including the failure and empty paths
Screens and states: loading, empty, error, offline, locked, privacy mode on
Acceptance criteria: testable statements
Data impact: new tables or columns, migration, change_log and sync effects
Security and privacy impact: what data moves where; redaction; permissions
Platform scope: desktop, mobile, web
Out of scope: what not to build
Test plan: unit, integration, e2e, accessibility check
```

**D. Prompts**

*1. Audit prompt (run first, no code changes):*

```text
Read AGENTS.md and all docs. Review the screenshots in docs/screens and run the desktop app.
Act as a senior product designer and engineer. Do a heuristic evaluation and time these tasks:
add an expense, fix a wrong category, find last month's biggest category, set a budget,
import a CSV, restore a backup, lock and unlock, add an expense on mobile.
List friction points with severity (high, medium, low), the cause, and a proposed fix with effort.
Write the result to docs/AUDIT.md. Do not change code.
```

*2. Implementation prompt:*

```text
Read AGENTS.md, the brief docs/briefs/<ID>.md, and only the docs it names.
Give a short plan (files, tests, migrations) and wait for my approval if it changes the schema,
IPC contracts, sync, or security behavior. Implement the brief only. Write tests first for core logic.
Run pnpm typecheck && pnpm lint && pnpm test, and the desktop e2e test. Report what changed,
how you tested it, and anything left undone. Do not start another brief.
```

*3. Review prompt (after each feature):*

```text
Review the last commit as a skeptical reviewer. Check against docs/DESKTOP_SECURITY.md:
IPC validation, no secrets or personal data in code or logs, no new network calls, vault handling,
privacy mode coverage (are any amounts visible when hidden?), and offline behavior.
Check against docs/DESKTOP_UI.md: tokens only (no hard-coded colors), focus states, reduced motion,
keyboard access, and empty, loading and error states. List problems by severity.
```

*4. Regression prompt (before a release):*

```text
Run the full verification list (typecheck, lint, test, desktop build, server build, e2e, package:win).
Then test by hand and report: first run, sign in, offline add, sync to a second device,
conflict on the same row, backup and restore, lock and unlock, Mocha and Latte, privacy mode.
```

## 7. Working rhythm with the model

1. Run the **audit prompt** once and read `docs/AUDIT.md`. Reorder the backlog to match what hurts you most.
2. For each sprint, write short briefs, then run the **implementation prompt** one brief at a time.
3. After every brief: **review prompt**, commit, update the current-state snapshot and the decision log.
4. Before every release: **regression prompt**, then build, fuse, sign and verify.
5. Keep a `docs/DECISIONS.md` with one line per decision (date, choice, reason) so the model does not reopen settled questions.
