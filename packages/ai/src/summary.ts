import { formatMoney, getMonthRange, type BudgetProgress, type Transaction } from '@tallyo/core';
import {
  MonthlySummaryAggregatesSchema,
  type CloudAiProvider,
  type MonthlySummaryAggregates,
} from './providers.js';

/** Build deterministic monthly spending aggregates locally (never sends raw transaction rows). */
export function buildMonthlySummaryAggregates(params: {
  month: string;
  transactions: readonly Transaction[];
  categoryNamesById: Readonly<Record<string, string>>;
  budgetProgress: readonly BudgetProgress[];
  previousMonthExpenseMinor?: number | null;
  unusualCount?: number;
}): MonthlySummaryAggregates {
  const { start, end } = getMonthRange(params.month);
  let totalIncomeMinor = 0;
  let totalExpenseMinor = 0;
  const byCategoryMap = new Map<string, number>();
  const byMerchantMap = new Map<string, number>();

  for (const tx of params.transactions) {
    if (tx.deletedAt !== null || tx.transferGroupId !== null) continue;
    if (tx.occurredOn < start || tx.occurredOn > end) continue;
    if (tx.amountMinor > 0) {
      totalIncomeMinor += tx.amountMinor;
    } else if (tx.amountMinor < 0) {
      const absAmt = Math.abs(tx.amountMinor);
      totalExpenseMinor += absAmt;
      const catName = tx.categoryId
        ? (params.categoryNamesById[tx.categoryId] ?? 'Uncategorized')
        : 'Uncategorized';
      byCategoryMap.set(catName, (byCategoryMap.get(catName) ?? 0) + absAmt);
      if (tx.merchant) {
        byMerchantMap.set(tx.merchant, (byMerchantMap.get(tx.merchant) ?? 0) + absAmt);
      }
    }
  }

  const byCategory = [...byCategoryMap.entries()]
    .map(([categoryName, spentMinor]) => ({ categoryName, spentMinor }))
    .sort((a, b) => b.spentMinor - a.spentMinor);

  const topMerchants = [...byMerchantMap.entries()]
    .map(([merchant, spentMinor]) => ({ merchant, spentMinor }))
    .sort((a, b) => b.spentMinor - a.spentMinor)
    .slice(0, 5);

  const prev = params.previousMonthExpenseMinor ?? null;
  const momChangePercent =
    prev !== null && prev > 0 ? Math.round(((totalExpenseMinor - prev) / prev) * 100) : null;

  return MonthlySummaryAggregatesSchema.parse({
    month: params.month,
    totalIncomeMinor,
    totalExpenseMinor,
    netMinor: totalIncomeMinor - totalExpenseMinor,
    momChangePercent,
    byCategory,
    topMerchants,
    budgets: params.budgetProgress.map((b) => ({
      categoryName: params.categoryNamesById[b.categoryId] ?? b.categoryId,
      spentMinor: b.spentMinor,
      limitMinor: b.effectiveLimitMinor,
      isOverBudget: b.isOverBudget,
    })),
    unusualCount: params.unusualCount ?? 0,
  });
}

/** Generate plain-language summary text from aggregates (uses cloud LLM if allowed, else local template). */
export async function generateMonthlySummaryText(
  aggregates: MonthlySummaryAggregates,
  options?: { provider?: CloudAiProvider | null; cloudEnabled?: boolean },
): Promise<{ text: string; aggregates: MonthlySummaryAggregates; usedCloud: boolean }> {
  const validated = MonthlySummaryAggregatesSchema.parse(aggregates);

  if (options?.cloudEnabled && options.provider) {
    const cloudText = await options.provider.summarize(validated);
    return { text: cloudText, aggregates: validated, usedCloud: true };
  }

  const inc = formatMoney(validated.totalIncomeMinor);
  const exp = formatMoney(validated.totalExpenseMinor);
  const net = formatMoney(validated.netMinor);
  const topCat = validated.byCategory[0];
  const topMerch = validated.topMerchants[0];
  const overBudgets = validated.budgets.filter((b) => b.isOverBudget);

  const p1 = `In ${validated.month}, your total income was ${inc} and total spending was ${exp}, leaving a net cashflow of ${net}.`;
  const p2 = topCat
    ? `Your largest category was ${topCat.categoryName} at ${formatMoney(topCat.spentMinor)},${topMerch ? ` with ${topMerch.merchant} leading merchant spend at ${formatMoney(topMerch.spentMinor)}.` : '.'}`
    : 'No categorized expenses were recorded this month.';
  const p3 =
    validated.momChangePercent !== null
      ? `Month-over-month spending changed by ${validated.momChangePercent > 0 ? '+' : ''}${validated.momChangePercent}%.`
      : 'No prior month baseline is available for comparison.';

  const bullets = [
    overBudgets.length > 0
      ? `- Review over-budget categories: ${overBudgets.map((b) => b.categoryName).join(', ')}.`
      : '- All tracked monthly budgets stayed within their limits.',
    topCat
      ? `- Consider setting or tightening a monthly budget for ${topCat.categoryName}.`
      : '- Add categories to your expenses for deeper insights.',
    validated.unusualCount > 0
      ? `- Inspect ${validated.unusualCount} unusual transaction(s) flagged for this month.`
      : '- No unusual spending anomalies were detected this month.',
  ];

  return {
    text: `${p1}\n\n${p2}\n\n${p3}\n\n${bullets.join('\n')}`,
    aggregates: validated,
    usedCloud: false,
  };
}
