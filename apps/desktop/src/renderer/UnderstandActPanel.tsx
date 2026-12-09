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
          <h3 className="font-semibold text-ink">Weekly Spend Digest (F-10)</h3>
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
        <h3 className="font-semibold text-ink">Ask Tallyo Search (F-11)</h3>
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

      <div className="card space-y-3" aria-label="Spending Trends">
        <h3 className="font-semibold text-ink">Spending Trends (F-14)</h3>
        <div className="text-xs text-ink-2">
          Current no-spend streak: <strong>{trends.noSpendStreakDays} days</strong>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-semibold text-ink-muted">Spend by weekday</div>
            {trends.weekdayPattern.map((item) => (
              <div key={item.day} className="flex justify-between text-xs text-ink-2">
                <span>{item.day}</span>
                <span className="num">{formatMoney(item.spentMinor)}</span>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold text-ink-muted">
              Category · {trends.months.join(' / ')}
            </div>
            {trends.categorySeries.slice(0, 6).map((item) => (
              <div key={item.categoryId} className="flex justify-between gap-2 text-xs text-ink-2">
                <span>{item.categoryName}</span>
                <span className="num text-right">
                  {item.monthlyMinor.map((amount) => formatMoney(amount)).join(' / ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {budgetSuggestions.length > 0 ? (
        <div className="card space-y-2" aria-label="Budget Suggestions">
          <h3 className="font-semibold text-ink">Suggested Budgets (3-Month Median, F-12)</h3>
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
