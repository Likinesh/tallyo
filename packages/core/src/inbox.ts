import { z } from 'zod';

/** Schema for a pending Review Inbox draft queued from SMS, CSV, receipt OCR, or Share-and-Drop (F-01). */
export const ReviewInboxItemSchema = z.object({
  id: z.string().min(1),
  source: z.enum(['sms', 'receipt', 'csv', 'recurring', 'share']),
  createdAt: z.number().int(),
  type: z.enum(['expense', 'income']),
  amountMinor: z.number().int().positive(),
  merchant: z.string().max(200),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountId: z.string().nullable(),
  categoryId: z.string().nullable(),
  accountHint: z.string().max(40).nullable(),
  note: z.string().max(500).nullable(),
  confidence: z.number().min(0).max(1),
  receiptImageBase64: z.string().max(12_000_000).nullable().optional(),
});

/** Draft item awaiting user confirmation inside Review Inbox. */
export type ReviewInboxItem = z.infer<typeof ReviewInboxItemSchema>;

const ReviewInboxListSchema = z.array(ReviewInboxItemSchema).max(150);

/** Parse stored Review Inbox queue JSON safely. */
export function parseReviewInboxJson(raw: string | undefined | null): ReviewInboxItem[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const validated = ReviewInboxListSchema.safeParse(parsedJson);
    return validated.success ? validated.data : [];
  } catch {
    return [];
  }
}

/** Serialize Review Inbox queue items for local settings storage. */
export function serializeReviewInboxJson(items: readonly ReviewInboxItem[]): string {
  return JSON.stringify(items.slice(0, 150));
}

function inboxDedupKey(
  item: Pick<ReviewInboxItem, 'occurredOn' | 'amountMinor' | 'merchant' | 'type'>,
): string {
  return `${item.type}|${item.occurredOn}|${item.amountMinor}|${item.merchant.trim().toLowerCase()}`;
}

/** Enqueue new draft items while deduplicating identical date/amount/merchant drafts. */
export function enqueueInboxItems(
  existing: readonly ReviewInboxItem[],
  incoming: readonly ReviewInboxItem[],
): ReviewInboxItem[] {
  const seen = new Set(existing.map(inboxDedupKey));
  const accepted: ReviewInboxItem[] = [];
  for (const raw of incoming) {
    const valid = ReviewInboxItemSchema.parse(raw);
    const key = inboxDedupKey(valid);
    if (!seen.has(key)) {
      seen.add(key);
      accepted.push(valid);
    }
  }
  return [...accepted, ...existing].slice(0, 150);
}

/** Update fields on a queued Review Inbox draft before approval. */
export function updateInboxItem(
  existing: readonly ReviewInboxItem[],
  id: string,
  patch: Partial<
    Pick<
      ReviewInboxItem,
      'merchant' | 'amountMinor' | 'occurredOn' | 'categoryId' | 'accountId' | 'note' | 'type'
    >
  >,
): ReviewInboxItem[] {
  return existing.map((item) =>
    item.id === id ? ReviewInboxItemSchema.parse({ ...item, ...patch }) : item,
  );
}

/** Remove an approved or rejected item from the Review Inbox queue. */
export function removeInboxItem(
  existing: readonly ReviewInboxItem[],
  id: string,
): ReviewInboxItem[] {
  return existing.filter((item) => item.id !== id);
}
