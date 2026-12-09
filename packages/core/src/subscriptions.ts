export interface SubscriptionPlan {
  merchant: string;
  renewalOn: string;
  note: string;
}

/** Parse local subscription metadata, discarding malformed or oversized entries. */
export function parseSubscriptionPlansJson(raw: string | null | undefined): SubscriptionPlan[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item): SubscriptionPlan[] => {
      if (
        typeof item !== 'object' ||
        item === null ||
        !('merchant' in item) ||
        !('renewalOn' in item) ||
        !('note' in item) ||
        typeof item.merchant !== 'string' ||
        typeof item.renewalOn !== 'string' ||
        typeof item.note !== 'string'
      ) {
        return [];
      }
      const merchant = item.merchant.trim().slice(0, 120);
      if (!merchant) return [];
      return [{ merchant, renewalOn: item.renewalOn.slice(0, 10), note: item.note.slice(0, 500) }];
    });
  } catch {
    return [];
  }
}

/** Upsert subscription notes and renewal dates by normalized merchant name. */
export function upsertSubscriptionPlan(
  plans: readonly SubscriptionPlan[],
  next: SubscriptionPlan,
): SubscriptionPlan[] {
  const merchant = next.merchant.trim().slice(0, 120);
  if (!merchant) return [...plans];
  const normalized = merchant.toLowerCase();
  const record = {
    merchant,
    renewalOn: next.renewalOn.slice(0, 10),
    note: next.note.slice(0, 500),
  };
  const existing = plans.findIndex((plan) => plan.merchant.toLowerCase() === normalized);
  if (existing < 0) return [...plans, record];
  return plans.map((plan, index) => (index === existing ? record : plan));
}
