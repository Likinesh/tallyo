import { useState } from 'react';
import {
  DEFAULT_HOUSING_CATEGORY_NAMES,
  formatDate,
  formatMoney,
  parseMoney,
  type Transaction,
} from '@tallyo/core';
import { useExpenseCanvas } from '@tallyo/ui';

type CanvasSubTab = 'summary' | 'ledger' | 'budgets' | 'housing';

interface CanvasViewProps {
  activeMonth: string;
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

/** Interactive Monthly Expense Tracker Canvas view for Tallyo Desktop. */
export function CanvasView({
  activeMonth,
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

  if (canvasQuery.isLoading && !canvas) {
    return (
      <section aria-label="Expense Canvas" className="p-6 text-sm text-slate-500">
        Loading Monthly Expense Tracker Canvas...
      </section>
    );
  }

  if (!canvas) {
    return (
      <section aria-label="Expense Canvas" className="p-6 text-sm text-rose-600">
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

  return (
    <section aria-label="Expense Canvas" className="space-y-6">
      {/* Header & Month Scope Pills */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Monthly Expense Tracker</h2>
          <p className="text-xs text-slate-500">
            Canvas analytics over {kpis.transactionCount} expenses ·{' '}
            {kpis.startDate && kpis.endDate
              ? `${formatDate(kpis.startDate)} – ${formatDate(kpis.endDate)}`
              : 'No date range'}
          </p>
        </div>
        <button
          type="button"
          onClick={onAddExpense}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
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
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
            scopeMonth === 'ALL'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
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
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              scopeMonth === m
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {formatMonthPill(m)}
          </button>
        ))}
      </div>

      {/* 4 Persistent KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Total Spent</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">
            {formatMoney(kpis.totalSpentMinor)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Net Routine (Excl. Rent): {formatMoney(kpis.routineLivingSpentMinor)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">
            Daily Average (Excl. 1RK & PG Rent)
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {formatMoney(kpis.dailyAverageExclRentMinor)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {kpis.calendarDays} calendar days ({kpis.loggedDatesCount} logged dates)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Highest Spend Category</div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {kpis.highestCategory?.categoryName ?? '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {kpis.highestCategory
              ? `${kpis.highestCategory.sharePercent}% share · ${formatMoney(kpis.highestCategory.spentMinor)}`
              : 'No category spend'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Peak Expense Day</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {kpis.peakDay ? formatMoney(kpis.peakDay.spentMinor) : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {kpis.peakDay ? formatDate(kpis.peakDay.occurredOn) : 'No expenses'}
          </div>
        </div>
      </div>

      {/* 4 Sub-Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              subTab === t.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sub-Tab 1: Summary Canvas & Comparison */}
      {subTab === 'summary' && (
        <div className="space-y-6">
          <div>
            <h3 className="mb-3 text-base font-semibold">Monthly Expense Comparison</h3>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {canvas.monthlyComparison.map((card) => {
                const totalPct = Math.round((card.totalSpentMinor / maxMonthTotal) * 100);
                const routinePct = Math.round((card.livingRoutineMinor / maxMonthTotal) * 100);
                return (
                  <div
                    key={card.month}
                    className={`rounded-xl border p-4 ${
                      scopeMonth === card.month
                        ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold">{card.shortLabel}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setScopeMonth(card.month);
                          setLedgerPage(0);
                        }}
                        className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Focus Month →
                      </button>
                    </div>

                    <div className="mt-3 space-y-2 text-xs">
                      <div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Total Outflow</span>
                          <span className="font-semibold">{formatMoney(card.totalSpentMinor)}</span>
                        </div>
                        <div className="mt-1 h-2 w-full rounded bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-2 rounded bg-indigo-600"
                            style={{ width: `${Math.min(100, totalPct)}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Living Routine</span>
                          <span className="font-semibold">
                            {formatMoney(card.livingRoutineMinor)}
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full rounded bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-2 rounded bg-emerald-500"
                            style={{ width: `${Math.min(100, routinePct)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                      <div>
                        <span className="text-slate-500">Daily Avg (Excl. Rent)</span>
                        <div className="font-semibold">
                          {formatMoney(card.dailyAvgExclRentMinor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Rent Subtracted</span>
                        <div className="font-semibold">{formatMoney(card.housingSpentMinor)}</div>
                      </div>
                      <div>
                        <span className="text-slate-500">Transactions</span>
                        <div className="font-semibold">{card.transactionCount}</div>
                      </div>
                      <div>
                        <span className="text-slate-500">Highest Category</span>
                        <div className="truncate font-semibold">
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
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-base font-semibold">Category Totals & Share</h3>
              <div className="space-y-3">
                {canvas.categoryShares.map((cat) => (
                  <div key={cat.categoryName} className="space-y-1 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-medium">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.categoryName}
                        {DEFAULT_HOUSING_CATEGORY_NAMES.includes(cat.categoryName) ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Housing
                          </span>
                        ) : null}
                      </span>
                      <span className="font-semibold">
                        {formatMoney(cat.spentMinor)}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({cat.sharePercent}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-2 rounded"
                        style={{
                          width: `${Math.min(100, cat.sharePercent)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Daily Spending & Burn Rate */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-base font-semibold">Daily Spending & Burn Rate</h3>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                <div>
                  <div className="text-slate-500">Total Days</div>
                  <div className="mt-0.5 text-base font-bold">{kpis.calendarDays}</div>
                </div>
                <div>
                  <div className="text-slate-500">Rent Subtracted</div>
                  <div className="mt-0.5 text-base font-bold text-slate-700 dark:text-slate-200">
                    {formatMoney(kpis.housingSpentMinor)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Routine Remaining</div>
                  <div className="mt-0.5 text-base font-bold text-emerald-600">
                    {formatMoney(kpis.routineLivingSpentMinor)}
                  </div>
                </div>
              </div>

              <h4 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Top 5 Daily Spends
              </h4>
              <ul className="space-y-2 text-sm">
                {canvas.topDailySpends.slice(0, 5).map((day) => (
                  <li
                    key={day.occurredOn}
                    className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800"
                  >
                    <span>{formatDate(day.occurredOn)}</span>
                    <span className="font-semibold text-rose-600">
                      {formatMoney(day.spentMinor)}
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
              className="min-w-[240px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <select
              aria-label="Filter ledger by category"
              value={ledgerCategory}
              onChange={(e) => {
                setLedgerCategory(e.target.value);
                setLedgerPage(0);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">All Categories</option>
              {ledgerCategories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">{filteredLedger.length} entries</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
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
                    className="border-b border-slate-100 dark:border-slate-800"
                  >
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span>{formatDate(row.transaction.occurredOn)}</span>
                      {row.isSameDayContinuation ? (
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          same day
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-medium dark:border-slate-700">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: row.categoryColor }}
                        />
                        {row.categoryName}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium">
                      {row.transaction.merchant || row.transaction.note || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-rose-600">
                      {formatMoney(row.amountSpentMinor, { currency: row.transaction.currency })}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {row.dayTotalMinor !== null ? formatMoney(row.dayTotalMinor) : '—'}
                    </td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onEditTransaction(row.transaction)}
                        className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(row.transaction.id)}
                        className="text-xs font-medium text-rose-600 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {safePage + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setLedgerPage((p) => Math.max(0, p - 1))}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setLedgerPage((p) => Math.min(totalPages - 1, p + 1))}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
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
          <div className="text-xs text-slate-500">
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
              const isOver = row.targetMinor > 0 && row.actualSpentMinor > row.targetMinor;
              return (
                <div
                  key={row.categoryId}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-semibold">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                      {row.categoryName}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        isOver
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      }`}
                    >
                      {row.percentUsed !== null ? `${row.percentUsed}% used` : 'No target'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-slate-500">Actual Spent</div>
                      <div className="font-semibold">{formatMoney(row.actualSpentMinor)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Budget Target</div>
                      <div className="font-semibold">
                        {row.targetMinor > 0 ? formatMoney(row.targetMinor) : 'Not set'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">
                        {row.varianceMinor >= 0 ? 'Surplus' : 'Deficit'}
                      </div>
                      <div
                        className={`font-semibold ${
                          row.varianceMinor >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {formatMoney(Math.abs(row.varianceMinor))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 h-2 w-full rounded bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-2 rounded ${isOver ? 'bg-rose-500' : 'bg-indigo-600'}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!draftValue.trim()) return;
                      setSavingCategoryId(row.categoryId);
                      try {
                        const minor = Math.abs(parseMoney(draftValue));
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
                      className="flex-1 rounded border border-slate-300 bg-transparent px-2.5 py-1 text-xs dark:border-slate-700"
                    />
                    <button
                      type="submit"
                      disabled={savingCategoryId === row.categoryId}
                      className="rounded bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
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
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">
                Total Subtracted Housing (1RK GGN & Noida PG)
              </div>
              <div className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                {formatMoney(canvas.totalHousingMinor)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">Net Routine Living Spend Remaining</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600">
                {formatMoney(kpis.routineLivingSpentMinor)}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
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
                    className="border-b border-slate-100 dark:border-slate-800"
                  >
                    <td className="px-4 py-2.5">{formatDate(hp.occurredOn)}</td>
                    <td className="px-4 py-2.5 font-medium">{hp.residenceName}</td>
                    <td className="px-4 py-2.5">{hp.description}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                      {formatMoney(hp.amountSpentMinor)}
                    </td>
                  </tr>
                ))}
                {canvas.housingPayments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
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
