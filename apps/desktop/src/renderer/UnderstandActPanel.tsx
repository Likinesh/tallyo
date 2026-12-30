import { useState, type FormEvent } from 'react';
import {
  buildWeeklyDigest,
  buildSpendingTrends,
  evaluateMonthCloseChecklist,
  formatDate,
  formatMoney,
  runAskTallyoQuery,
  serializeLockedMonthsJson,
  suggestMonthlyBudgets,
  toggleLockedMonth,
  type Account,
  type Category,
  type RecurringRule,
  type Transaction,
} from '@tallyo/core';
import { useTallyoBridge } from '@tallyo/ui';
import { useQueryClient } from '@tanstack/react-query';

interface UnderstandActPanelProps {
  month: string;
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  accounts: readonly Account[];
  recurringRules: readonly RecurringRule[];
  lockedMonths: readonly string[];
  summaryReviewedMonths: readonly string[];
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}

/** Month Close ritual, Weekly Digest, Budget Suggestions, and Ask Tallyo NL Search (F-09..F-12). */
export function UnderstandActPanel({
  month,
  today,
  transactions,
  categories,
  accounts,
  recurringRules,
  lockedMonths,
  summaryReviewedMonths,
  onStatus,
  onError,
}: UnderstandActPanelProps) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();

  const [askQuery, setAskQuery] = useState('');
  const [askResult, setAskResult] = useState<ReturnType<typeof runAskTallyoQuery> | null>(null);

  const digest = buildWeeklyDigest({ today, transactions, categories });
  const trends = buildSpendingTrends({ today, transactions, categories });
  const budgetSuggestions = suggestMonthlyBudgets({
    targetMonth: month,
    transactions,
    categories,
  });
  const closeStatus = evaluateMonthCloseChecklist({
    month,
    transactions,
    recurringRules,
    accounts,
    summaryReviewedMonths,
    lockedMonths,
    today,
  });

  function handleAskSubmit(e: FormEvent) {
    e.preventDefault();
    if (!askQuery.trim()) return;
    setAskResult(
      runAskTallyoQuery({
        question: askQuery,
        today,
        transactions,
        categories,
        accounts,
      }),
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card space-y-2" aria-label="Weekly Digest">
          <h3 className="font-semibold text-ink">Weekly Spend Digest</h3>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-ink-2">Last 7 days:</span>
            <span className="num font-bold text-ink">{formatMoney(digest.thisWeekSpentMinor)}</span>
          </div>
          <div className="flex items-baseline justify-between text-xs text-ink-muted">
            <span>Prior 7 days:</span>
            <span className="num">{formatMoney(digest.previousWeekSpentMinor)}</span>
          </div>
          {digest.topCategoryName ? (
            <div className="text-xs text-ink-2">
              Top category: <strong>{digest.topCategoryName}</strong> (
              {formatMoney(digest.topCategorySpentMinor)})
            </div>
          ) : null}
          <p className="text-xs text-accent-text">{digest.suggestion}</p>
        </div>

        <div className="card space-y-2" aria-label="Month Close Ritual">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-ink">Month Close ({month})</h3>
            <button
              type="button"
              onClick={async () => {
                try {
                  if (!closeStatus.locked && !closeStatus.readyToLock) {
                    onStatus('Complete the Month Close checklist before locking this month.');
                    return;
                  }
                  const next = toggleLockedMonth(lockedMonths, month);
                  await bridge.settings.set('locked_months', serializeLockedMonthsJson(next));
                  await qc.invalidateQueries({ queryKey: ['settings'] });
                  onStatus(
                    next.includes(month)
                      ? `Locked month ${month} against accidental edits.`
                      : `Unlocked month ${month}.`,
                  );
                } catch (err) {
                  onError(err);
                }
              }}
              className={`btn text-xs ${
                closeStatus.locked ? 'btn-secondary text-warn-text' : 'btn-primary'
              }`}
              disabled={!closeStatus.locked && !closeStatus.readyToLock}
              title={
                !closeStatus.locked && !closeStatus.readyToLock
                  ? 'Complete the checklist first'
                  : undefined
              }
            >
              {closeStatus.locked ? 'Unlock Month' : 'Lock Month'}
            </button>
          </div>
          <ul className="space-y-1 text-xs text-ink-2">
            <li>
              {closeStatus.uncategorizedCount === 0 ? '✓' : '○'} Uncategorized transactions:{' '}
              {closeStatus.uncategorizedCount}
            </li>
            <li>
              {closeStatus.pendingRecurringCount === 0 ? '✓' : '○'} Pending recurring rules:{' '}
              {closeStatus.pendingRecurringCount}
            </li>
            <li>
              {closeStatus.accountsCount > 0 ? '✓' : '○'} Active accounts verified:{' '}
              {closeStatus.accountsCount}
            </li>
            <li>{closeStatus.summaryReviewed ? '✓' : '○'} Monthly AI summary reviewed</li>
          </ul>
        </div>
      </div>

      <div className="card space-y-3" aria-label="Ask Tallyo Search">
        <h3 className="font-semibold text-ink">Ask Tallyo Search</h3>
        <form onSubmit={handleAskSubmit} className="flex gap-2">
          <input
            type="text"
            aria-label="Ask Tallyo search query"
            placeholder='e.g. "food spend last 30 days" or "over 2000"'
            value={askQuery}
            onChange={(e) => setAskQuery(e.target.value)}
            className="input flex-1"
          />
          <button type="submit" className="btn btn-primary text-sm">
            Search
          </button>
        </form>
        {askResult ? (
          <div className="space-y-2 rounded-lg border border-line-subtle bg-raised p-3 text-xs">
            <div className="font-mono text-accent-text">Tool: {askResult.toolDescription}</div>
            <div className="font-semibold text-ink">{askResult.answer}</div>
            {askResult.matches.slice(0, 6).map((tx) => (
              <div key={tx.id} className="flex justify-between text-ink-2">
                <span>
                  {formatDate(tx.occurredOn)} · {tx.merchant || tx.note || 'Transaction'}
                </span>
                <span className="num font-semibold">{formatMoney(tx.amountMinor)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="card space-y-5" aria-label="Spending Trends">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-ink">Spending Trends</h3>
            <p className="text-xs text-ink-muted">
              Weekday cadence and 6-month category breakdown.
            </p>
          </div>
          <span className="pill pill-gold">
            No-spend streak: {trends.noSpendStreakDays}{' '}
            {trends.noSpendStreakDays === 1 ? 'day' : 'days'}
          </span>
        </div>

        <div className="grid gap-6 xl:grid-cols-12">
          {/* Spend by weekday with visual bars */}
          <div className="space-y-3 xl:col-span-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Spend by weekday
            </div>
            {(() => {
              const maxDay = Math.max(
                1,
                ...trends.weekdayPattern.map((item) => item.spentMinor),
              );
              return (
                <div className="space-y-2.5">
                  {trends.weekdayPattern.map((item) => {
                    const pct = Math.max(
                      item.spentMinor > 0 ? 4 : 0,
                      Math.round((item.spentMinor / maxDay) * 100),
                    );
                    const isPeak = item.spentMinor > 0 && item.spentMinor === maxDay;
                    return (
                      <div key={item.day} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className={isPeak ? 'font-semibold text-accent-text' : 'text-ink-2'}>
                            {item.day}
                          </span>
                          <span
                            className={`num ${isPeak ? 'font-semibold text-accent-text' : 'text-ink'}`}
                          >
                            {formatMoney(item.spentMinor)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isPeak ? 'bg-accent' : 'bg-accent/45'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* 6-month category matrix table */}
          <div className="min-w-0 space-y-3 xl:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Category Breakdown (6 Months)
              </span>
              <span className="text-[11px] text-ink-muted">Sorted by total spend</span>
            </div>
            {(() => {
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
              const monthLabels = trends.months.map((m) => {
                const idx = Number(m.split('-')[1]) - 1;
                return SHORT_MONTHS[idx] ?? m;
              });
              const rows = [...trends.categorySeries]
                .map((item) => ({
                  ...item,
                  totalMinor: item.monthlyMinor.reduce((acc, v) => acc + v, 0),
                }))
                .sort((a, b) => b.totalMinor - a.totalMinor)
                .slice(0, 8);
              const maxTotal = Math.max(1, ...rows.map((r) => r.totalMinor));

              return (
                <div className="overflow-x-auto rounded-xl border border-line-subtle bg-raised/40">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-line-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                        <th className="py-2.5 pl-3 pr-2 text-left font-medium">Category</th>
                        {monthLabels.map((lbl, idx) => (
                          <th
                            key={`${trends.months[idx]}-${idx}`}
                            className="px-2 py-2.5 text-right font-medium"
                          >
                            {lbl}
                          </th>
                        ))}
                        <th className="py-2.5 pl-2 pr-3 text-right font-semibold text-accent-text">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-subtle/60">
                      {rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={monthLabels.length + 2}
                            className="px-3 py-6 text-center text-ink-muted"
                          >
                            No category spending recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        rows.map((item) => {
                          const sharePct = Math.round((item.totalMinor / maxTotal) * 100);
                          return (
                            <tr
                              key={item.categoryId}
                              className="transition-colors hover:bg-hover/40"
                            >
                              <td className="min-w-[140px] py-2.5 pl-3 pr-2">
                                <div className="font-medium text-ink">{item.categoryName}</div>
                                {item.totalMinor > 0 ? (
                                  <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-base/70">
                                    <div
                                      className="h-full rounded-full bg-positive/80"
                                      style={{ width: `${Math.max(4, sharePct)}%` }}
                                    />
                                  </div>
                                ) : null}
                              </td>
                              {item.monthlyMinor.map((amount, idx) => (
                                <td
                                  key={`${item.categoryId}-${idx}`}
                                  className={`num whitespace-nowrap px-2 py-2.5 text-right ${
                                    amount > 0 ? 'font-medium text-ink-2' : 'text-ink-muted/45'
                                  }`}
                                >
                                  {amount > 0 ? formatMoney(amount) : '—'}
                                </td>
                              ))}
                              <td
                                className={`num whitespace-nowrap py-2.5 pl-2 pr-3 text-right font-semibold ${
                                  item.totalMinor > 0 ? 'text-accent-text' : 'text-ink-muted/45'
                                }`}
                              >
                                {item.totalMinor > 0 ? formatMoney(item.totalMinor) : '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {budgetSuggestions.length > 0 ? (
        <div className="card space-y-2" aria-label="Budget Suggestions">
          <h3 className="font-semibold text-ink">Suggested Budgets (3-Month Median)</h3>
          <div className="grid gap-2 md:grid-cols-2">
            {budgetSuggestions.slice(0, 4).map((s) => (
              <div
                key={s.categoryId}
                className="flex items-center justify-between rounded-lg border border-line-subtle bg-raised px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-ink">{s.categoryName}</div>
                  <div className="text-ink-muted">
                    Median {formatMoney(s.suggestedLimitMinor)} ({s.monthsSampled}m history)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await bridge.budgets.upsert({
                        categoryId: s.categoryId,
                        month,
                        limitMinor: s.suggestedLimitMinor,
                        rollover: true,
                      });
                      await qc.invalidateQueries({ queryKey: ['budgets'] });
                      onStatus(`Applied suggested budget for ${s.categoryName}.`);
                    } catch (err) {
                      onError(err);
                    }
                  }}
                  className="btn btn-secondary text-xs text-accent-text"
                >
                  Apply
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
