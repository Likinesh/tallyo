import { useState } from 'react';
import {
  DEFAULT_HOUSING_CATEGORY_NAMES,
  formatDate,
  formatMoney,
  parseMoneyExpression,
  type Transaction,
} from '@tallyo/core';
import { budgetLevel, getChartColors, useExpenseCanvas, type ThemeName } from '@tallyo/ui';

type CanvasSubTab = 'summary' | 'ledger' | 'budgets' | 'housing';

interface CanvasViewProps {
  activeMonth: string;
  themeName: ThemeName;
  hideAmounts?: boolean;
  onAddExpense: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onSaveBudgetTarget: (categoryId: string, month: string, limitMinor: number) => Promise<void>;
}

const SUB_TABS: readonly { id: CanvasSubTab; label: string }[] = [
  { id: 'summary', label: 'Summary Canvas & Comparison' },
  { id: 'ledger', label: 'Expense Ledger' },
  { id: 'budgets', label: 'Budget vs Actuals' },
  { id: 'housing', label: 'Housing & Leases' },
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatMonthPill(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const idx = Number(monthStr) - 1;
  const label = SHORT_MONTHS[idx] ?? monthStr;
  return `${label} '${(yearStr ?? '').slice(-2)}`;
}

/** Interactive Monthly Expense Tracker Canvas view for Tallyo Desktop (Mocha & Latte theme). */
export function CanvasView({
  activeMonth,
  themeName,
  hideAmounts = false,
  onAddExpense,
  onEditTransaction,
  onDeleteTransaction,
  onSaveBudgetTarget,
}: CanvasViewProps) {
  const [scopeMonth, setScopeMonth] = useState<string>('ALL');
  const [subTab, setSubTab] = useState<CanvasSubTab>('summary');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerCategory, setLedgerCategory] = useState('');
  const [ledgerPage, setLedgerPage] = useState(0);
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [savingCategoryId, setSavingCategoryId] = useState<string | null>(null);

  const canvasQuery = useExpenseCanvas(scopeMonth);
  const canvas = canvasQuery.data;
  const chartColors = getChartColors(themeName);

  const money = (minor: number, currency?: string) =>
    hideAmounts ? '••••••' : formatMoney(minor, currency ? { currency } : undefined);

  if (canvasQuery.isLoading && !canvas) {
    return (
      <section aria-label="Expense Canvas" className="p-6 text-sm text-ink-muted">
        Loading Monthly Expense Tracker Canvas...
      </section>
    );
  }

  if (!canvas) {
    return (
      <section aria-label="Expense Canvas" className="p-6 text-sm text-danger">
        Unable to load Expense Canvas data.
      </section>
    );
  }

  const { kpis } = canvas;
  const targetBudgetMonth =
    scopeMonth === 'ALL' ? (canvas.availableMonths.at(-1) ?? activeMonth) : scopeMonth;
  const maxMonthTotal = Math.max(
    1,
    ...canvas.monthlyComparison.map((card) => card.totalSpentMinor),
  );

  // Ledger filtering & pagination (15 rows per page)
  const searchLower = ledgerSearch.trim().toLowerCase();
  const filteredLedger = canvas.ledgerRows.filter((row) => {
    if (ledgerCategory && row.categoryName !== ledgerCategory) return false;
    if (!searchLower) return true;
    const desc = `${row.transaction.merchant ?? ''} ${row.transaction.note ?? ''} ${row.categoryName}`;
    return desc.toLowerCase().includes(searchLower);
  });
  const ledgerPageSize = 15;
  const totalPages = Math.max(1, Math.ceil(filteredLedger.length / ledgerPageSize));
  const safePage = Math.min(ledgerPage, totalPages - 1);
  const pagedLedger = filteredLedger.slice(
    safePage * ledgerPageSize,
    (safePage + 1) * ledgerPageSize,
  );
  const ledgerCategories = Array.from(new Set(canvas.ledgerRows.map((r) => r.categoryName))).sort();

  const categoryColorMap = new Map(
    canvas.categoryShares.map((c, idx) => [
      c.categoryName,
      chartColors[idx % chartColors.length] ?? c.color,
    ]),
  );

  return (
    <section aria-label="Expense Canvas" className="space-y-6">
      {/* Header & Month Scope Pills */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-ink">Monthly Expense Tracker</h2>
          <p className="text-xs text-ink-muted">
            Private ledger canvas · {kpis.transactionCount} expenses ·{' '}
            {kpis.startDate && kpis.endDate
              ? `${formatDate(kpis.startDate)} – ${formatDate(kpis.endDate)}`
              : 'No date range'}
          </p>
        </div>
        <button type="button" onClick={onAddExpense} className="btn btn-primary">
          + Add Expense
        </button>
      </div>

      {/* Month Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setScopeMonth('ALL');
            setLedgerPage(0);
          }}
          className={
            scopeMonth === 'ALL'
              ? 'pill pill-gold cursor-pointer px-3.5 py-1.5'
              : 'pill cursor-pointer px-3.5 py-1.5 hover:bg-hover'
          }
          style={{ height: 30 }}
        >
          All Months
        </button>
        {canvas.availableMonths.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setScopeMonth(m);
              setLedgerPage(0);
            }}
            className={
              scopeMonth === m
                ? 'pill pill-gold cursor-pointer px-3.5 py-1.5'
                : 'pill cursor-pointer px-3.5 py-1.5 hover:bg-hover'
            }
            style={{ height: 30 }}
          >
            {formatMonthPill(m)}
          </button>
        ))}
      </div>

      {/* 4 Persistent KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="card">
          <div className="kpi-label">Total Spent</div>
          <div className="kpi-value mt-2">{money(kpis.totalSpentMinor)}</div>
          <div className="num mt-2 text-xs text-ink-2">
            Net Routine (Excl. Rent): {money(kpis.routineLivingSpentMinor)}
          </div>
        </div>

        <div className="card">
          <div className="kpi-label">Daily Average (Excl. Rent)</div>
          <div className="kpi-value mt-2 text-accent-text">
            {money(kpis.dailyAverageExclRentMinor)}
          </div>
          <div className="num mt-2 text-xs text-ink-2">
            {kpis.calendarDays} calendar days ({kpis.loggedDatesCount} logged)
          </div>
        </div>

        <div className="card">
          <div className="kpi-label">Highest Spend Category</div>
          <div className="kpi-value mt-2 truncate text-2xl">
            {kpis.highestCategory?.categoryName ?? '—'}
          </div>
          <div className="num mt-2 text-xs text-accent-text">
            {kpis.highestCategory
              ? `${kpis.highestCategory.sharePercent}% share · ${money(kpis.highestCategory.spentMinor)}`
              : 'No category spend'}
          </div>
        </div>

        <div className="card">
          <div className="kpi-label">Peak Expense Day</div>
          <div className="kpi-value mt-2 text-warn-text">
            {kpis.peakDay ? money(kpis.peakDay.spentMinor) : '—'}
          </div>
          <div className="mt-2 text-xs text-ink-2">
            {kpis.peakDay ? formatDate(kpis.peakDay.occurredOn) : 'No expenses'}
          </div>
        </div>
      </div>

      {/* 4 Sub-Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-line-subtle pb-3">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`btn text-xs ${subTab === t.id ? 'btn-secondary border-accent text-accent-text' : 'btn-ghost'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sub-Tab 1: Summary Canvas & Comparison */}
      {subTab === 'summary' && (
        <div className="space-y-6">
          <div>
            <h3 className="mb-3 text-base font-semibold text-ink">Monthly Expense Comparison</h3>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {canvas.monthlyComparison.map((card) => {
                const totalPct = Math.round((card.totalSpentMinor / maxMonthTotal) * 100);
                const routinePct = Math.round((card.livingRoutineMinor / maxMonthTotal) * 100);
                return (
                  <div
                    key={card.month}
                    className={`card ${scopeMonth === card.month ? 'border-accent' : ''}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-semibold text-ink">{card.shortLabel}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setScopeMonth(card.month);
                          setLedgerPage(0);
                        }}
                        className="text-xs font-semibold text-accent-text hover:underline"
                      >
                        Focus Month →
                      </button>
                    </div>

                    <div className="mt-3 space-y-2.5 text-xs">
                      <div>
                        <div className="flex justify-between">
                          <span className="text-ink-2">Total Outflow</span>
                          <span className="num font-semibold text-ink">
                            {money(card.totalSpentMinor)}
                          </span>
                        </div>
                        <div className="bar mt-1">
                          <span style={{ width: `${Math.min(100, totalPct)}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between">
                          <span className="text-ink-2">Living Routine</span>
                          <span className="num font-semibold text-positive">
                            {money(card.livingRoutineMinor)}
                          </span>
                        </div>
                        <div className="bar mt-1">
                          <span
                            style={{
                              width: `${Math.min(100, routinePct)}%`,
                              backgroundColor: 'var(--positive)',
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line-subtle pt-3 text-xs">
                      <div>
                        <span className="text-ink-muted">Daily Avg (Excl. Rent)</span>
                        <div className="num font-semibold text-ink">
                          {money(card.dailyAvgExclRentMinor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-ink-muted">Rent Subtracted</span>
                        <div className="num font-semibold text-ink">
                          {money(card.housingSpentMinor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-ink-muted">Transactions</span>
                        <div className="num font-semibold text-ink">{card.transactionCount}</div>
                      </div>
                      <div>
                        <span className="text-ink-muted">Highest Category</span>
                        <div className="truncate font-semibold text-accent-text">
                          {card.highestCategoryName ?? '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Category Totals & Share */}
            <div className="card">
              <h3 className="mb-3 text-base font-semibold text-ink">Category Totals & Share</h3>
              <div className="space-y-3">
                {canvas.categoryShares.map((cat, idx) => {
                  const barColor = chartColors[idx % chartColors.length] ?? cat.color;
                  return (
                    <div key={cat.categoryName} className="space-y-1 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-medium text-ink">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: barColor }}
                          />
                          {cat.categoryName}
                          {DEFAULT_HOUSING_CATEGORY_NAMES.includes(cat.categoryName) ? (
                            <span className="pill pill-gold">Housing</span>
                          ) : null}
                        </span>
                        <span className="num font-semibold text-ink">
                          {money(cat.spentMinor)}{' '}
                          <span className="text-xs font-normal text-ink-muted">
                            ({cat.sharePercent}%)
                          </span>
                        </span>
                      </div>
                      <div className="bar">
                        <span
                          style={{
                            width: `${Math.min(100, cat.sharePercent)}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Daily Spending & Burn Rate */}
            <div className="card">
              <h3 className="mb-3 text-base font-semibold text-ink">Daily Spending & Burn Rate</h3>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-raised p-3 text-xs">
                <div>
                  <div className="text-ink-muted">Total Days</div>
                  <div className="num mt-0.5 text-base font-bold text-ink">{kpis.calendarDays}</div>
                </div>
                <div>
                  <div className="text-ink-muted">Rent Subtracted</div>
                  <div className="num mt-0.5 text-base font-bold text-ink-2">
                    {money(kpis.housingSpentMinor)}
                  </div>
                </div>
                <div>
                  <div className="text-ink-muted">Routine Remaining</div>
                  <div className="num mt-0.5 text-base font-bold text-positive">
                    {money(kpis.routineLivingSpentMinor)}
                  </div>
                </div>
              </div>

              <h4 className="kpi-label mb-2 mt-4">Top 5 Daily Spends</h4>
              <ul className="space-y-2 text-sm">
                {canvas.topDailySpends.slice(0, 5).map((day) => (
                  <li
                    key={day.occurredOn}
                    className="flex items-center justify-between border-b border-line-subtle pb-2"
                  >
                    <span className="text-ink-2">{formatDate(day.occurredOn)}</span>
                    <span className="num font-semibold text-warn-text">
                      −{money(day.spentMinor)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Expense Ledger */}
      {subTab === 'ledger' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Search expense ledger"
              placeholder="Search merchant, description, or category..."
              value={ledgerSearch}
              onChange={(e) => {
                setLedgerSearch(e.target.value);
                setLedgerPage(0);
              }}
              className="input min-w-[240px] flex-1"
            />
            <select
              aria-label="Filter ledger by category"
              value={ledgerCategory}
              onChange={(e) => {
                setLedgerCategory(e.target.value);
                setLedgerPage(0);
              }}
              className="input w-auto"
            >
              <option value="">All Categories</option>
              {ledgerCategories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <span className="num text-xs text-ink-muted">{filteredLedger.length} entries</span>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-subtle bg-raised text-xs uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Expense</th>
                  <th className="px-4 py-3 text-right">Day Total</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedLedger.map((row) => (
                  <tr
                    key={row.transaction.id}
                    className="border-b border-line-subtle transition hover:bg-hover"
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">
                      <span>{formatDate(row.transaction.occurredOn)}</span>
                      {row.isSameDayContinuation ? (
                        <span className="pill ml-2">same day</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="pill gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor:
                              categoryColorMap.get(row.categoryName) ?? row.categoryColor,
                          }}
                        />
                        {row.categoryName}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-ink">
                      {row.transaction.merchant || row.transaction.note || '—'}
                    </td>
                    <td className="num px-4 py-2.5 text-right font-semibold text-ink">
                      −{money(row.amountSpentMinor, row.transaction.currency)}
                    </td>
                    <td className="num px-4 py-2.5 text-right text-xs font-semibold text-accent-text">
                      {row.dayTotalMinor !== null ? money(row.dayTotalMinor) : '—'}
                    </td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onEditTransaction(row.transaction)}
                        className="text-xs font-medium text-accent-text hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(row.transaction.id)}
                        className="text-xs font-medium text-danger hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="num">
              Page {safePage + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setLedgerPage((p) => Math.max(0, p - 1))}
                className="btn btn-secondary text-xs"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setLedgerPage((p) => Math.min(totalPages - 1, p + 1))}
                className="btn btn-secondary text-xs"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Budget vs Actuals */}
      {subTab === 'budgets' && (
        <div className="space-y-4">
          <div className="text-xs text-ink-muted">
            {scopeMonth === 'ALL'
              ? `Viewing combined All Months spend · Editing monthly budget targets for ${targetBudgetMonth}`
              : `Viewing & editing monthly budget targets for ${targetBudgetMonth}`}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {canvas.budgetComparison.map((row) => {
              const draftValue =
                budgetDrafts[row.categoryId] ??
                (row.targetMinor > 0 ? String(row.targetMinor / 100) : '');
              const pct = row.percentUsed ?? 0;
              const level = budgetLevel(row.actualSpentMinor, row.targetMinor);
              const badgeClass =
                level === 'over'
                  ? 'pill border-danger text-danger'
                  : level === 'warn'
                    ? 'pill pill-amber'
                    : 'pill pill-gold';
              return (
                <div key={row.categoryId} className="card">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-semibold text-ink">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{
                          backgroundColor: categoryColorMap.get(row.categoryName) ?? row.color,
                        }}
                      />
                      {row.categoryName}
                    </span>
                    <span className={badgeClass}>
                      {row.percentUsed !== null ? `${row.percentUsed}% used` : 'No target'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-ink-muted">Actual Spent</div>
                      <div className="num font-semibold text-ink">
                        {money(row.actualSpentMinor)}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">Budget Target</div>
                      <div className="num font-semibold text-ink">
                        {row.targetMinor > 0 ? money(row.targetMinor) : 'Not set'}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">
                        {row.varianceMinor >= 0 ? 'Surplus' : 'Deficit'}
                      </div>
                      <div
                        className={`num font-semibold ${
                          row.varianceMinor >= 0 ? 'text-positive' : 'text-danger'
                        }`}
                      >
                        {money(Math.abs(row.varianceMinor))}
                      </div>
                    </div>
                  </div>

                  <div className="bar mt-3" data-level={level}>
                    <span style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!draftValue.trim()) return;
                      setSavingCategoryId(row.categoryId);
                      try {
                        const minor = Math.abs(parseMoneyExpression(draftValue));
                        await onSaveBudgetTarget(row.categoryId, targetBudgetMonth, minor);
                      } finally {
                        setSavingCategoryId(null);
                      }
                    }}
                    className="mt-3 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      aria-label={`Budget target for ${row.categoryName}`}
                      placeholder="Target INR (e.g. 5000)"
                      value={draftValue}
                      onChange={(e) =>
                        setBudgetDrafts((prev) => ({ ...prev, [row.categoryId]: e.target.value }))
                      }
                      className="input flex-1 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={savingCategoryId === row.categoryId}
                      className="btn btn-primary text-xs"
                    >
                      {savingCategoryId === row.categoryId ? 'Saving...' : 'Save'}
                    </button>
                  </form>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Housing & Leases */}
      {subTab === 'housing' && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card">
              <div className="kpi-label">Total Subtracted Housing (1RK GGN & Noida PG)</div>
              <div className="kpi-value mt-2 text-accent-text">
                {money(canvas.totalHousingMinor)}
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">Net Routine Living Spend Remaining</div>
              <div className="kpi-value mt-2 text-positive">
                {money(kpis.routineLivingSpentMinor)}
              </div>
            </div>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line-subtle bg-raised text-xs uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Property / Lease</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {canvas.housingPayments.map((hp) => (
                  <tr
                    key={hp.transaction.id}
                    className="border-b border-line-subtle transition hover:bg-hover"
                  >
                    <td className="px-4 py-2.5 text-ink-2">{formatDate(hp.occurredOn)}</td>
                    <td className="px-4 py-2.5 font-medium text-ink">{hp.residenceName}</td>
                    <td className="px-4 py-2.5 text-ink-2">{hp.description}</td>
                    <td className="num px-4 py-2.5 text-right font-semibold text-accent-text">
                      −{money(hp.amountSpentMinor)}
                    </td>
                  </tr>
                ))}
                {canvas.housingPayments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
                      No housing or lease entries in this scope.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
