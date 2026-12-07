import {
  calculateAccountBalance,
  getMonthRange,
  type Account,
  type Transaction,
} from '@tallyo/core';
import type { ChatToolInvocation, CloudAiProvider } from './providers.js';
import { redactSensitiveText } from './redact.js';

/** Tool metadata exposed to local/cloud LLMs for FR-17 finance chat. */
export const CHAT_TOOLS = [
  {
    name: 'spend_by_category',
    description: 'Get total expenses grouped by category for a YYYY-MM month range.',
  },
  {
    name: 'top_merchants',
    description: 'Get top merchants by expense amount for a YYYY-MM month range.',
  },
  {
    name: 'compare_months',
    description: 'Compare per-category expenses between monthA and monthB.',
  },
  {
    name: 'account_balances',
    description: 'Get current derived balances for all non-deleted accounts.',
  },
  {
    name: 'transactions_search',
    description: 'Search up to 20 redacted transaction rows by text and date range.',
  },
] as const;

/** Local dataset passed to finance chat tool executor. */
export interface FinanceChatDataset {
  accounts: readonly Account[];
  categories: readonly { id: string; name: string }[];
  transactions: readonly Transaction[];
}

/** Execute a safe read-only finance query tool locally against the user's SQLite snapshot. */
export function executeChatTool(invocation: ChatToolInvocation, data: FinanceChatDataset): unknown {
  const catNameById = new Map(data.categories.map((c) => [c.id, c.name]));

  switch (invocation.name) {
    case 'account_balances': {
      return {
        accounts: data.accounts
          .filter((a) => a.deletedAt === null)
          .map((a) => ({
            name: a.name,
            type: a.type,
            currency: a.currency,
            balanceMinor: calculateAccountBalance(a, data.transactions),
          })),
      };
    }

    case 'spend_by_category': {
      const startMonth = String(invocation.arguments.startMonth ?? '2026-01');
      const endMonth = String(invocation.arguments.endMonth ?? '2099-12');
      const { start } = getMonthRange(startMonth);
      const { end } = getMonthRange(endMonth);
      const totals = new Map<string, number>();

      for (const tx of data.transactions) {
        if (tx.deletedAt !== null || tx.transferGroupId !== null || tx.amountMinor >= 0) continue;
        if (tx.occurredOn < start || tx.occurredOn > end) continue;
        const catName = tx.categoryId
          ? (catNameById.get(tx.categoryId) ?? 'Uncategorized')
          : 'Uncategorized';
        totals.set(catName, (totals.get(catName) ?? 0) + Math.abs(tx.amountMinor));
      }
      return {
        categories: [...totals.entries()]
          .map(([categoryName, spentMinor]) => ({ categoryName, spentMinor }))
          .sort((a, b) => b.spentMinor - a.spentMinor),
      };
    }

    case 'top_merchants': {
      const limit = Math.min(20, Math.max(1, Number(invocation.arguments.limit ?? 5)));
      const totals = new Map<string, number>();
      for (const tx of data.transactions) {
        if (tx.deletedAt !== null || tx.transferGroupId !== null || tx.amountMinor >= 0) continue;
        const merch = redactSensitiveText(tx.merchant ?? 'Unknown');
        totals.set(merch, (totals.get(merch) ?? 0) + Math.abs(tx.amountMinor));
      }
      return {
        merchants: [...totals.entries()]
          .map(([merchant, spentMinor]) => ({ merchant, spentMinor }))
          .sort((a, b) => b.spentMinor - a.spentMinor)
          .slice(0, limit),
      };
    }

    case 'compare_months': {
      const monthA = String(invocation.arguments.monthA ?? '2026-11');
      const monthB = String(invocation.arguments.monthB ?? '2026-12');
      const rangeA = getMonthRange(monthA);
      const rangeB = getMonthRange(monthB);
      const agg = new Map<string, { monthAMinor: number; monthBMinor: number }>();

      for (const tx of data.transactions) {
        if (tx.deletedAt !== null || tx.transferGroupId !== null || tx.amountMinor >= 0) continue;
        const cat = tx.categoryId
          ? (catNameById.get(tx.categoryId) ?? 'Uncategorized')
          : 'Uncategorized';
        if (tx.occurredOn >= rangeA.start && tx.occurredOn <= rangeA.end) {
          const cur = agg.get(cat) ?? { monthAMinor: 0, monthBMinor: 0 };
          cur.monthAMinor += Math.abs(tx.amountMinor);
          agg.set(cat, cur);
        } else if (tx.occurredOn >= rangeB.start && tx.occurredOn <= rangeB.end) {
          const cur = agg.get(cat) ?? { monthAMinor: 0, monthBMinor: 0 };
          cur.monthBMinor += Math.abs(tx.amountMinor);
          agg.set(cat, cur);
        }
      }
      return {
        monthA,
        monthB,
        diff: [...agg.entries()].map(([categoryName, v]) => ({
          categoryName,
          ...v,
          deltaMinor: v.monthBMinor - v.monthAMinor,
        })),
      };
    }

    case 'transactions_search': {
      const text = String(invocation.arguments.text ?? '').toLowerCase();
      const limit = Math.min(20, Math.max(1, Number(invocation.arguments.limit ?? 10)));
      const matches = data.transactions
        .filter((tx) => {
          if (tx.deletedAt !== null) return false;
          if (!text) return true;
          return (
            (tx.merchant ?? '').toLowerCase().includes(text) ||
            (tx.note ?? '').toLowerCase().includes(text)
          );
        })
        .slice(0, limit)
        .map((tx) => ({
          occurredOn: tx.occurredOn,
          amountMinor: tx.amountMinor,
          currency: tx.currency,
          merchant: redactSensitiveText(tx.merchant ?? ''),
          note: redactSensitiveText(tx.note ?? ''),
          categoryName: tx.categoryId ? (catNameById.get(tx.categoryId) ?? null) : null,
        }));
      return { rows: matches };
    }
  }
}

/** Run finance chat using local tool execution (with deterministic offline fallback if no provider). */
export async function runFinanceChat(params: {
  question: string;
  data: FinanceChatDataset;
  provider?: CloudAiProvider | null;
}): Promise<{ answer: string; toolCalls: { name: string; result: unknown }[] }> {
  if (params.provider) {
    return params.provider.chatWithTools({
      question: params.question,
      executeTool: (inv) => executeChatTool(inv, params.data),
    });
  }

  // Offline deterministic tool fallback based on question keywords
  const lower = params.question.toLowerCase();
  if (lower.includes('balance') || lower.includes('net worth') || lower.includes('account')) {
    const res = executeChatTool({ name: 'account_balances', arguments: {} }, params.data) as {
      accounts: { name: string; balanceMinor: number }[];
    };
    const summary = res.accounts
      .map((a) => `${a.name}: ₹${(a.balanceMinor / 100).toFixed(2)}`)
      .join(', ');
    return {
      answer: summary ? `Account balances — ${summary}.` : 'No accounts found.',
      toolCalls: [{ name: 'account_balances', result: res }],
    };
  }

  const topRes = executeChatTool(
    { name: 'top_merchants', arguments: { limit: 5 } },
    params.data,
  ) as {
    merchants: { merchant: string; spentMinor: number }[];
  };
  const summary = topRes.merchants
    .map((m) => `${m.merchant}: ₹${(m.spentMinor / 100).toFixed(2)}`)
    .join(', ');
  return {
    answer: summary ? `Top merchants — ${summary}.` : 'No spending records found.',
    toolCalls: [{ name: 'top_merchants', result: topRes }],
  };
}
