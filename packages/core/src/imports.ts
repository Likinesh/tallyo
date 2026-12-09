import { z } from 'zod';

/** Schema for a persisted CSV import batch enabling one-click undo (E-12). */
export const ImportBatchRecordSchema = z.object({
  batchId: z.string().min(1),
  presetName: z.string().min(1),
  accountName: z.string().min(1),
  createdAt: z.number().int(),
  insertedIds: z.array(z.string().min(1)),
  duplicatesCount: z.number().int().nonnegative(),
});

/** Persisted CSV import batch metadata. */
export type ImportBatchRecord = z.infer<typeof ImportBatchRecordSchema>;

/** Dry-run preview summary returned before committing a CSV import (E-12). */
export interface CsvImportPreview {
  totalRows: number;
  newCount: number;
  duplicatesCount: number;
  sampleRows: {
    occurredOn: string;
    merchant: string | null;
    amountMinor: number;
    isDuplicate: boolean;
  }[];
}

const ImportBatchListSchema = z.array(ImportBatchRecordSchema).max(20);

/** Parse CSV import batch history JSON stored in local settings. */
export function parseImportBatchesJson(raw: string | undefined | null): ImportBatchRecord[] {
  if (!raw || !raw.trim()) {
    return [];
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const validated = ImportBatchListSchema.safeParse(parsedJson);
    return validated.success ? validated.data : [];
  } catch {
    return [];
  }
}

/** Serialize CSV import batch history to JSON for settings persistence. */
export function serializeImportBatchesJson(batches: readonly ImportBatchRecord[]): string {
  return JSON.stringify(batches.slice(0, 10));
}

/** Prepend a newly committed CSV import batch to the history list. */
export function prependImportBatch(
  batches: readonly ImportBatchRecord[],
  batch: ImportBatchRecord,
): ImportBatchRecord[] {
  const normalized = ImportBatchRecordSchema.parse(batch);
  return [normalized, ...batches.filter((b) => b.batchId !== normalized.batchId)].slice(0, 10);
}

/** Remove an import batch from history after it has been undone. */
export function removeImportBatch(
  batches: readonly ImportBatchRecord[],
  batchId: string,
): ImportBatchRecord[] {
  return batches.filter((b) => b.batchId !== batchId);
}
