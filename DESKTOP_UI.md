# Tallyo Desktop UI Redesign

Restyle and restructure `apps/desktop` (Electron + Vite + Tailwind CSS v4). This is a presentation-layer change: do not change data logic, IPC contracts, sync, or `@tallyo/core` analytics. Read `AGENTS.md` first and follow it.

Files most affected: `apps/desktop/src/renderer/App.tsx`, `CanvasView.tsx`, the renderer entry and CSS, and shared UI in `packages/ui`. Drop in `theme.css` and `packages/ui/src/tokens.ts` from this pack.

## 1. Design direction

**Feeling:** a private banker's ledger. Calm, warm, premium, dense but readable. Dark mocha by default, with an optional light "Latte" theme.

**Principles**

1. **Numbers first.** The most important number on each screen is the largest thing on it, in the display serif, with tabular figures.
2. **One primary action per screen.** Gold is reserved for the main action and the active location.
3. **Amber means attention.** Over-budget, peak spend and warnings use burnt amber. Red appears only for errors and for budgets over 100%.
4. **Quiet chrome.** Hairline borders, soft warm shadows, no heavy gradients.
5. **Keyboard first.** Every frequent action has a shortcut and appears in the command palette.
6. **Privacy aware.** A one-key privacy mode hides all amounts.

## 2. Color system

| Role | Token | Mocha (dark) | Latte (light) | Use |
|---|---|---|---|---|
| App background | `base` | `#1A120E` | `#FBF6EE` | Window background |
| Card, sidebar | `surface` | `#241812` | `#FFFFFF` | Panels |
| Input, menu, table header | `raised` | `#2E2018` | `#F4EBDD` | Controls |
| Hover, selected row | `hover` | `#3A2A20` | `#ECDFCB` | Interaction |
| Border | `line` / `line-subtle` | `#4A362A` / `#362619` | `#DCCBB0` / `#EADFCB` | Dividers |
| Primary text | `ink` | `#F4EADB` | `#2B1D16` | Body, numbers |
| Secondary text | `ink-2` | `#C9B79C` | `#5C4636` | Labels |
| Muted text | `ink-muted` | `#9C8872` | `#7D6652` | Hints, captions |
| Champagne gold | `accent` | `#D4AF6A` | `#8F6B1F` | Primary buttons, active nav, focus, key figures |
| Gold as text | `accent-text` | `#E4C98A` | `#7D5B14` | Links, highlighted values |
| Burnt amber | `warn` / `warn-text` | `#C8662A` / `#E0833F` | `#A8501F` / `#94461A` | Warnings, over 80% budget, peak days |
| Income, on track | `positive` | `#9BB07A` | `#4F6B34` | Income amounts, healthy status |
| Error, over 100% | `danger` | `#D0584B` | `#B3382C` | Errors, budget exceeded |

**Rules**

- Text on gold fills uses `accent-ink` (espresso), never white.
- Amber is never used for body text in dark mode below the `warn-text` shade (the base amber is under 4.5:1 on mocha surfaces).
- Expenses use primary text with a minus sign. Income uses `positive` with a plus sign. Do not color every expense red; it makes a spending app feel alarming.
- Budget bars: gold under 80%, amber from 80% to 100%, red above 100%, with a text percentage always shown.
- Check contrast of any new color pair (target 4.5:1 for text, 3:1 for icons and large text). The shipped dark pairs were checked; verify the Latte theme with a contrast tool before shipping it.

**Chart palette:** `chart-1` to `chart-8` in `theme.css`. Gold, amber, terracotta, caramel, sage, dusty teal, mauve, sand. Always add labels, values or patterns so color is never the only signal.

## 3. Typography and numbers

| Use | Font | Size and weight |
|---|---|---|
| UI text | Inter (variable, bundled) | 14px / 400, labels 12px / 600 uppercase with 0.06em tracking |
| KPI and hero numbers | Fraunces (variable, bundled) | 32px / 600 for KPIs, 48px for the hero number |
| Section titles | Inter | 18px / 600 |
| Table numbers | Inter with `tabular-nums` | 14px, right aligned |

Bundle fonts with `@fontsource-variable/inter` and `@fontsource-variable/fraunces`. Do not load fonts from a CDN; the CSP blocks it and the app must work offline.

Number formatting always goes through `@tallyo/core` `core/format`: en-IN grouping (`₹1,14,610.58`), a true minus sign (`−`), no decimals on large KPI values if the user turns on "round to rupee" in settings.

## 4. Layout and spacing

- 4px base scale: 4, 8, 12, 16, 20, 24, 32, 40.
- Radius: 12px cards, 8px controls, pills fully rounded.
- Window chrome: use a hidden title bar with an overlay so the window blends with the theme.

```ts
// BrowserWindow options (apps/desktop/src/main)
titleBarStyle: 'hidden',
titleBarOverlay: { color: '#1A120E', symbolColor: '#E4C98A', height: 40 },
```

When using a hidden title bar, keep a draggable strip (`-webkit-app-region: drag`) at the top of the top bar and mark buttons inside it `no-drag`.

**App shell**

```text
+----------------+--------------------------------------------------+
| Sidebar 232px  | Top bar 56px: month scope | search (Ctrl+K) | sync  |
|  Tallyo        |  privacy toggle | + Add (Ctrl+N)                   |
|  Overview      +--------------------------------------------------+
|  Transactions  | Content: max width 1200px, 24px padding          |
|  Budgets       |                                                  |
|  Recurring     |                                                  |
|  Insights      |                                                  |
|  Accounts      |                                                  |
|  ----------    |                                                  |
|  Settings      |                                                  |
|  Lock          |                                                  |
+----------------+--------------------------------------------------+
```

The sidebar collapses to a 72px icon rail below 1100px window width. Minimum window size 960 x 640.

## 5. Information architecture

Replace the single "Expense Canvas" tab with a sidebar of top-level destinations. Existing features map as follows.

| New destination | Contains (from current app) |
|---|---|
| **Overview** | Summary Canvas and Comparison: KPIs, monthly comparison cards, category share, daily burn and top days, alerts |
| **Transactions** | Expense Ledger: search, filters, day grouping, edit and delete |
| **Budgets** | Budget vs Actuals |
| **Recurring** | Housing and Leases (`1RK GGN`, `Noida PG`) plus future recurring rules and subscriptions |
| **Insights** | Forecast, safe-to-spend, anomalies, AI summary, chat with your finances |
| **Accounts** | Accounts, balances, net worth, transfers |
| **Settings** | Sync and devices, Security, Data (import, export, backup), Appearance, AI |

Month scope (`ALL` or `YYYY-MM`) lives in the top bar and applies to Overview, Transactions and Budgets. Render it as a segmented control (All, This month, Last month) plus a month picker.

## 6. User flows

### 6.1 First run

```mermaid
flowchart TD
  A[Launch] --> B{Vault exists?}
  B -- No --> C[Welcome]
  C --> D{Choose mode}
  D -- Use offline only --> F[Create first account]
  D -- Sign in or create account --> E[Authenticate] --> F
  F --> G[Pick categories] --> H{Import CSV?}
  H -- Yes --> I[Map columns, preview, import] --> J[Overview]
  H -- No --> J
  B -- Yes --> K{App lock on?}
  K -- Yes --> L[Unlock screen] --> J
  K -- No --> J
```

### 6.2 Daily use: add an expense in under 10 seconds

```mermaid
flowchart LR
  A[Ctrl+N or + Add] --> B[Quick Add opens, amount focused]
  B --> C[Type amount or a sentence]
  C --> D[Parsed chips: merchant, date, account]
  D --> E[Category suggestion with confidence]
  E --> F[Enter to save]
  F --> G[Toast with Undo for 8 seconds]
  G --> H[Overview updates, sync indicator pulses]
```

### 6.3 Review a month

```mermaid
flowchart TD
  A[Overview] --> B[Pick month in top bar]
  B --> C[Read KPIs and comparison]
  C --> D{Something unusual?}
  D -- Category high --> E[Click category: Transactions filtered by category]
  D -- Peak day --> F[Click day: Transactions filtered by date]
  D -- No --> G[Open Insights for summary]
  E --> H[Edit or recategorize rows]
  F --> H
  H --> I[Adjust budget target in Budgets]
```

### 6.4 Sync and lock states

```mermaid
stateDiagram-v2
  [*] --> Synced
  Synced --> Syncing: local write or timer
  Syncing --> Synced: success
  Syncing --> Offline: network error
  Offline --> Syncing: reconnect or retry
  Syncing --> Paused: auth expired or free limit hit
  Paused --> Syncing: user signs in
  Synced --> Locked: idle timeout or OS lock
  Locked --> Synced: unlock
```

The sync indicator in the top bar shows: **Synced** (sage dot, "Synced 2 min ago"), **Syncing** (gold spinner), **Offline** (amber dot, "Offline, changes saved locally"), **Paused** (amber, with a "Sign in" button).

## 7. Screen specifications

### 7.1 Overview

1. **Hero row:** "Safe to spend today" (48px display number) with a one-line explanation, and a mini month-progress bar. Hide the hero if forecast data is insufficient and show "Add 2 weeks of data to see this".
2. **KPI row (4 cards):** Total Spent (with net routine beneath), Daily Average excluding rent, Highest Category (with share %), Peak Day. Each card: label, display number, one delta chip versus the previous month (amber if worse, sage if better).
3. **Two-column grid:**
   - Left (60%): spending trend line with a budget pace line; hover tooltip shows the day total.
   - Right (40%): category share as horizontal bars (gold to chart colors), top 6 plus "Other". Click a bar to open Transactions filtered.
4. **Monthly comparison cards:** a horizontal strip, one card per month, with a "Focus month" action.
5. **Alerts strip:** up to 3 items (duplicate charge, unusual amount, budget at 80%), each dismissible and linking to the relevant screen.

### 7.2 Transactions

- Toolbar: search, category chips, account chips, date range, density toggle (comfortable 52px, compact 40px).
- Table grouped by day with a sticky day header showing the date and the day total. Columns: Merchant and note, Category pill, Account, Amount (right aligned, tabular).
- The "same day" continuation indicator becomes the grouped header; remove the repeated per-row pill.
- Row hover reveals Edit and Delete icon buttons. Selecting rows (checkbox or Shift+click) shows a bulk bar: recategorize, delete, export.
- Inline edit for category (click the pill) and amount (double click).
- Pagination becomes infinite scroll with virtualization at 100,000 rows. Keep page-size behavior as a fallback if virtualization is not ready.
- Empty state: illustration-free, a short sentence and a gold "Add expense" button.

### 7.3 Budgets

- Grid of category cards: name, "₹spent of ₹limit", the progress bar with the level colors, percentage text, and remaining amount.
- Click the limit to edit inline; Enter saves through `bridge.budgets.upsert`, Escape cancels.
- A "Copy last month's targets" button and a rollover toggle per category.
- Top summary: total budget, total spent, projected end-of-month based on pace.

### 7.4 Recurring

- List of recurring items (rent, leases, subscriptions) with next due date, amount, and category. Housing items keep the subtracted-total behavior used for the routine burn rate, shown as a card: "Housing total" and "Routine spend excluding housing".
- Actions: pause, edit, skip next.

### 7.5 Insights

- Cards for Forecast (range band), Subscriptions found, Anomalies, and the Monthly AI summary (numbers shown beside the text).
- A chat box using local query tools. Show which tool ran ("Looked at: spend by category, March") under each answer.
- AI is opt-in; show a clear banner with a switch when it is off.

### 7.6 Accounts

- Account cards with balance and a sparkline; net worth card on top; a Transfer action.

### 7.7 Settings

Sections as a left list: **Sync and devices**, **Security** (app lock, auto-lock timer, privacy mode default, backup passphrase, sign out everywhere), **Data** (import, export CSV, encrypted backup and restore, delete account), **Appearance** (Mocha, Latte, follow system; density; round to rupee), **AI** (on-device only, allow cloud, daily cap).

### 7.8 Quick Add (Ctrl+N)

A centered modal, 560px wide.

- Top: one text field, "450 swiggy yesterday". As the user types, parsed chips appear beneath: amount, merchant, date, account.
- Below: segmented control Expense, Income, Transfer; account select; category chips with the AI suggestion marked and its confidence; optional note and tags.
- Enter saves. Ctrl+Enter saves and keeps the modal open for another entry. Escape closes with no save, with a confirm only if fields were filled.
- After saving: toast "Added ₹450 to Food" with Undo for 8 seconds.

### 7.9 Command palette (Ctrl+K)

Fuzzy search over destinations, actions (Add expense, Switch month, Toggle privacy mode, Lock now, Export CSV), recent merchants, and settings. Show the shortcut next to each item.

### 7.10 Lock screen

Full window in `base` with the Tallyo mark, a passphrase or PIN field, and "Unlock". No account data visible. Appears on launch, after the idle timeout, and on OS lock or sleep.

## 8. Components and states

| Component | Notes |
|---|---|
| Button | Primary (gold fill), Secondary (raised with border), Ghost, Danger (outline). Height 36px. States: hover, focus ring (2px gold, 2px offset), disabled (50%), loading (spinner, width fixed). |
| Input | 36px, raised background, 1px border, error state with `danger` border and message below. |
| Card | `surface`, subtle border, soft shadow, 20px padding. |
| KPI card | Label (uppercase muted), value (display serif), delta chip. |
| Pill | Neutral, gold, amber variants for category, status and tags. |
| Table | Sticky header on `raised`, 1px `line-subtle` row dividers, hover `hover`. |
| Progress bar | 8px, level colors per rules. |
| Toast | Bottom right, 8s with Undo, `role="status"`. |
| Modal | Focus trap, Escape to close, restores focus on close. |
| Skeleton | Warm shimmer using `raised` to `hover`. |
| Sync indicator | Four states from section 6.4. |

## 9. Feedback, empty and error states

- **Loading:** skeletons shaped like the final layout. Never block the UI on network.
- **Empty:** one sentence and one action. Example: "No expenses this month. Add your first one."
- **Error:** inline, specific, with a retry. Example: "Couldn't reach the server. Your changes are saved on this device."
- **Destructive actions:** use Undo toasts for deletes; require typing the word DELETE only for account deletion.
- **Microcopy:** short, calm, no exclamation marks, no blame.

## 10. Motion

- 120 to 180ms ease-out for hover and focus; 240ms for bars and panels.
- No bouncing or large movement. KPI numbers may count up once for 400ms on first load.
- Respect `prefers-reduced-motion` (the theme file already disables animation).

## 11. Accessibility

- Visible focus ring on every interactive element.
- Full keyboard navigation: sidebar, table rows (arrow keys), modals (focus trap), command palette.
- Every icon-only button has an `aria-label`. Charts have a text summary or a data table alternative.
- Status is never color only: pair color with text, an icon or a pattern.
- Support text scaling to 150% without clipping.

## 12. Implementation plan

Do tasks in order, one per session. After each: `pnpm typecheck && pnpm lint && pnpm test`, then `pnpm --filter @tallyo/desktop test:e2e`, then commit. Update the Playwright test whenever selectors change.

**Session prompt template**

```text
Read AGENTS.md, docs/DESKTOP_UI.md and docs/DESKTOP_SECURITY.md (section named in the task).
Implement task <ID> only. Do not change data logic, IPC contracts, sync or @tallyo/core.
Give a short plan first. When done, run typecheck, lint, test and the desktop e2e test,
and report what changed and anything left undone.
```

- [ ] **UI-1 Theme and tokens.** Add `theme.css` and `packages/ui/src/tokens.ts`; install the two font packages; import the theme in the renderer entry; set `data-theme` from a Zustand setting with a Mocha default and persistence. Done: app renders on the mocha background with Inter; theme switch works; the CSP still passes (fonts load from `self`).
- [ ] **UI-2 App shell.** Sidebar, top bar (month scope, search trigger, privacy toggle, sync indicator, Add button), hidden title bar with overlay. Move the four Canvas sub-tabs to destinations per section 5 without changing their data hooks. Done: all destinations reachable by mouse and keyboard; window drag works.
- [ ] **UI-3 Overview.** Hero, KPI cards, trend, category bars, comparison strip, alerts. Done: values match the existing analytics; matches section 7.1.
- [ ] **UI-4 Transactions.** Day-grouped table, filters, density toggle, inline edit, bulk actions. Done: search and filters behave as before; Playwright add, edit, delete flow passes.
- [ ] **UI-5 Quick Add and command palette.** Section 7.8 and 7.9, wired to the existing NL parser and categorizer. Done: add flow under 10 seconds with keyboard only; Undo works.
- [ ] **UI-6 Budgets and Recurring.** Sections 7.3 and 7.4. Done: inline target edit persists via `bridge.budgets.upsert`.
- [ ] **UI-7 Insights, Accounts, Settings.** Sections 7.5 to 7.7 using existing data. Settings security items come from `DESKTOP_SECURITY.md` tasks.
- [ ] **UI-8 Lock screen and privacy mode.** Section 7.10 and the privacy toggle (masks all amounts, shortcut Ctrl+Shift+H). Depends on SEC-4.
- [ ] **UI-9 Polish.** Skeletons, empty and error states, motion, accessibility pass with a screen reader, contrast check of Latte, screenshot review at 960 x 640 and 1440 x 900.
- [ ] **UI-10 Share the theme.** Use `tokens.ts` to restyle the web PWA (`apps/server/src/app/page.tsx`) and then the mobile app so all three match.

## 13. Out of scope for this redesign

New analytics, new data fields, sync protocol changes, and any change to money math.
