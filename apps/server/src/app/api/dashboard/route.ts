import { NextResponse } from 'next/server';
import {
  calculateAccountBalance,
  calculateNetWorth,
  type Account,
  type Budget,
  type Category,
  type Transaction,
} from '@tallyo/core';
import { createPgServerRepo } from '@tallyo/db';
import { requireAuthContext } from '../../../lib/auth.js';
import { getServerDb } from '../../../lib/db.js';
import { errorResponse } from '../../../lib/http.js';

/** GET /api/dashboard — read-only dashboard snapshot for the PWA companion (T5.5). */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    const url = new URL(request.url);
    const month = url.searchParams.get('month') ?? new Date().toISOString().slice(0, 7);

    const repo = createPgServerRepo(getServerDb());
    const snap = await repo.getSnapshot(auth.userId);

    const accounts: Account[] = snap.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type as Account['type'],
      currency: a.currency,
      openingBalanceMinor: a.openingBalanceMinor,
      archived: a.archived,
      updatedAt: a.updatedAt.getTime(),
      deletedAt: a.deletedAt ? a.deletedAt.getTime() : null,
      deviceId: a.deviceId,
      version: a.version,
    }));

    const txs: Transaction[] = snap.transactions.map((t) => ({
      id: t.id,
      accountId: t.accountId,
      categoryId: t.categoryId,
      amountMinor: t.amountMinor,
      currency: t.currency,
      occurredOn: t.occurredOn,
      merchant: t.merchant,
      note: t.note,
      transferGroupId: t.transferGroupId,
      recurringRuleId: t.recurringRuleId,
      source: t.source as Transaction['source'],
      aiCategoryConfidence: t.aiCategoryConfidence,
      updatedAt: t.updatedAt.getTime(),
      deletedAt: t.deletedAt ? t.deletedAt.getTime() : null,
      deviceId: t.deviceId,
      version: t.version,
    }));

    const categories: Category[] = snap.categories.map((c) => ({
      id: c.id,
      name: c.name,
      parentId: c.parentId,
      kind: c.kind as Category['kind'],
      icon: c.icon,
      color: c.color,
      updatedAt: c.updatedAt.getTime(),
      deletedAt: c.deletedAt ? c.deletedAt.getTime() : null,
      deviceId: c.deviceId,
      version: c.version,
    }));

    const budgets: Budget[] = snap.budgets.map((b) => ({
      id: b.id,
      categoryId: b.categoryId,
      month: b.month,
      limitMinor: b.limitMinor,
      rollover: b.rollover,
      updatedAt: b.updatedAt.getTime(),
      deletedAt: b.deletedAt ? b.deletedAt.getTime() : null,
      deviceId: b.deviceId,
      version: b.version,
    }));

    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    let monthIncomeMinor = 0;
    let monthExpenseMinor = 0;
    const categorySpend = new Map<string, number>();

    for (const tx of txs) {
      if (tx.deletedAt !== null || tx.transferGroupId !== null) continue;
      if (!tx.occurredOn.startsWith(month)) continue;
      if (tx.amountMinor > 0) {
        monthIncomeMinor += tx.amountMinor;
      } else if (tx.amountMinor < 0) {
        const absAmt = Math.abs(tx.amountMinor);
        monthExpenseMinor += absAmt;
        const catName = tx.categoryId
          ? (catMap.get(tx.categoryId) ?? 'Uncategorized')
          : 'Uncategorized';
        categorySpend.set(catName, (categorySpend.get(catName) ?? 0) + absAmt);
      }
    }

    return NextResponse.json({
      month,
      netWorthMinor: calculateNetWorth(accounts, txs),
      monthIncomeMinor,
      monthExpenseMinor,
      accounts: accounts
        .filter((a) => a.deletedAt === null && !a.archived)
        .map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          currency: a.currency,
          balanceMinor: calculateAccountBalance(a, txs),
        })),
      topCategories: [...categorySpend.entries()]
        .map(([categoryName, spentMinor]) => ({ categoryName, spentMinor }))
        .sort((a, b) => b.spentMinor - a.spentMinor)
        .slice(0, 6),
      canvas: {
        transactions: txs,
        categories,
        budgets,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
