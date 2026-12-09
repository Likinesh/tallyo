import { z } from 'zod';

/** Schema for a built-in or user-saved transaction filter view (E-07). */
export const SavedFilterViewSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(40),
  text: z.string().optional(),
  uncategorizedOnly: z.boolean().optional(),
  absMinAmountMinor: z.number().int().nonnegative().optional(),
  daysWindow: z.number().int().positive().max(365).optional(),
  accountId: z.string().optional(),
  categoryId: z.string().optional(),
});

/** Saved transaction filter preset definition. */
export type SavedFilterView = z.infer<typeof SavedFilterViewSchema>;

const SavedFilterViewListSchema = z.array(SavedFilterViewSchema).max(20);

/** Built-in filter views surfaced on the Transactions screen. */
export const DEFAULT_SAVED_VIEWS: readonly SavedFilterView[] = [
  {
    id: 'view-uncategorized',
    name: 'Uncategorized',
    uncategorizedOnly: true,
  },
  {
    id: 'view-over-2000',
    name: 'Over ₹2,000',
    absMinAmountMinor: 200_000,
  },
  {
    id: 'view-last-7-days',
    name: 'Last 7 days',
    daysWindow: 7,
  },
];

/** Parse user-saved custom filter views from settings JSON. */
export function parseSavedViewsJson(raw: string | undefined | null): SavedFilterView[] {
  if (!raw || !raw.trim()) {
    return [];
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const validated = SavedFilterViewListSchema.safeParse(parsedJson);
    return validated.success ? validated.data : [];
  } catch {
    return [];
  }
}

/** Serialize custom saved filter views to JSON for settings storage. */
export function serializeSavedViewsJson(views: readonly SavedFilterView[]): string {
  return JSON.stringify(views.slice(0, 20));
}

/** Insert or update a saved filter view by id without mutating input array. */
export function upsertSavedView(
  views: readonly SavedFilterView[],
  view: SavedFilterView,
): SavedFilterView[] {
  const normalized = SavedFilterViewSchema.parse(view);
  const filtered = views.filter((v) => v.id !== normalized.id);
  return [normalized, ...filtered].slice(0, 12);
}

/** Remove a saved filter view by id. */
export function removeSavedView(views: readonly SavedFilterView[], id: string): SavedFilterView[] {
  return views.filter((v) => v.id !== id);
}
