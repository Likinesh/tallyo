import { formatLocalDateParts, isValidLocalDate } from './dates.js';
import { ValidationError } from './errors.js';
import type { CsvImportPreview } from './imports.js';
import { formatMoney, parseMoney } from './money.js';
import type { Transaction, TransactionSource } from './types.js';

/** Column mapping definition for CSV imports. */
export interface CsvColumnMapping {
  name: string;
  dateColumn: string;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MM-YYYY' | 'MM/DD/YYYY';
  amountColumn?: string;
  debitColumn?: string;
  creditColumn?: string;
  typeColumn?: string;
  merchantColumn?: string;
  noteColumn?: string;
  accountColumn?: string;
  categoryColumn?: string;
  currencyColumn?: string;
}

/** Built-in CSV presets for Tallyo round-trip and Indian banks/UPI exports. */
export const CSV_PRESETS: Readonly<
  Record<'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi', CsvColumnMapping>
> = {
  tallyo: {
    name: 'Tallyo CSV',
    dateColumn: 'occurred_on',
    dateFormat: 'YYYY-MM-DD',
    amountColumn: 'amount_minor_or_decimal',
    merchantColumn: 'merchant',
    noteColumn: 'note',
    accountColumn: 'account',
    categoryColumn: 'category',
    currencyColumn: 'currency',
  },
  hdfc: {
    name: 'HDFC Bank Statement',
    dateColumn: 'Date',
    dateFormat: 'DD/MM/YYYY',
    debitColumn: 'Withdrawal Amt.',
    creditColumn: 'Deposit Amt.',
    merchantColumn: 'Narration',
    noteColumn: 'Chq./Ref.No.',
  },
  icici: {
    name: 'ICICI Bank Statement',
    dateColumn: 'Transaction Date',
    dateFormat: 'DD/MM/YYYY',
    debitColumn: 'Withdrawal Amount (INR )',
    creditColumn: 'Deposit Amount (INR )',
    merchantColumn: 'Transaction Remarks',
  },
  sbi: {
    name: 'SBI Statement',
    dateColumn: 'Txn Date',
    dateFormat: 'DD-MM-YYYY',
    debitColumn: 'Debit',
    creditColumn: 'Credit',
    merchantColumn: 'Description',
    noteColumn: 'Ref No./Cheque No.',
  },
  upi: {
    name: 'GPay / PhonePe UPI Export',
    dateColumn: 'Date',
    dateFormat: 'YYYY-MM-DD',
    amountColumn: 'Amount',
    typeColumn: 'Type',
    merchantColumn: 'Description',
  },
};

/** Parsed tabular CSV data with header names and row records. */
export interface ParsedCsvTable {
  headers: string[];
  rows: Record<string, string>[];
}

/** Mapped candidate transaction ready for deduplication and insertion. */
export interface ImportedTransactionCandidate {
  accountId: string;
  categoryId: string | null;
  amountMinor: number;
  currency: string;
  occurredOn: string;
  merchant: string | null;
  note: string | null;
  source?: TransactionSource;
}

function escapeCsvCell(value: string): string {
  if (value.includes('"') || value.includes(',') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

/** Parse RFC 4180 CSV text into headers and trimmed row objects. */
export function parseCsvRows(csvText: string): ParsedCsvTable {
  const normalized = csvText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const lines: string[] = [];
  let currentLine = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i] ?? '';
    if (ch === '"') {
      inQuotes = !inQuotes;
      currentLine += ch;
    } else if (ch === '\n' && !inQuotes) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine);
      }
      currentLine = '';
    } else {
      currentLine += ch;
    }
  }
  if (currentLine.trim().length > 0) {
    lines.push(currentLine);
  }

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerLine = lines[0] ?? '';
  const headers = splitCsvLine(headerLine).map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cells = splitCsvLine(lines[r] ?? '');
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const header = headers[c];
      if (header) {
        record[header] = (cells[c] ?? '').trim();
      }
    }
    rows.push(record);
  }

  return { headers, rows };
}

function parseMappedDate(raw: string, format: CsvColumnMapping['dateFormat']): string {
  const trimmed = raw.trim();
  if (format === 'YYYY-MM-DD' || isValidLocalDate(trimmed)) {
    if (!isValidLocalDate(trimmed)) {
      throw new ValidationError(`Invalid ISO CSV date: ${raw}`);
    }
    return trimmed;
  }

  const parts = trimmed.split(/[/-]/);
  if (parts.length !== 3) {
    throw new ValidationError(`Invalid CSV date "${raw}" for format ${format}`);
  }
  const p0 = Number(parts[0]);
  const p1 = Number(parts[1]);
  const p2 = Number(parts[2]);

  if (format === 'DD/MM/YYYY' || format === 'DD-MM-YYYY') {
    return formatLocalDateParts(p2, p1, p0);
  }
  return formatLocalDateParts(p2, p0, p1);
}

function parseOptionalBankCell(raw: string, currency: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '--' || /^n\/?a$/i.test(trimmed)) {
    return null;
  }
  const parsed = Math.abs(parseMoney(trimmed, currency));
  return parsed > 0 ? parsed : null;
}

/** Map parsed CSV rows into typed transaction import candidates using a column mapping. */
export function mapCsvRowsToTransactions(
  table: ParsedCsvTable,
  mapping: CsvColumnMapping,
  options: {
    defaultAccountId: string;
    defaultCurrency?: string;
    accountIdsByName?: Readonly<Record<string, string>>;
    categoryIdsByName?: Readonly<Record<string, string>>;
  },
): ImportedTransactionCandidate[] {
  const defaultCurrency = (options.defaultCurrency ?? 'INR').toUpperCase();
  const results: ImportedTransactionCandidate[] = [];

  for (const row of table.rows) {
    const rawDate = row[mapping.dateColumn];
    if (!rawDate) continue;
    const occurredOn = parseMappedDate(rawDate, mapping.dateFormat);
    const currency = (
      (mapping.currencyColumn ? row[mapping.currencyColumn] : undefined) || defaultCurrency
    ).toUpperCase();

    let amountMinor: number;
    if (mapping.amountColumn) {
      const rawAmt = row[mapping.amountColumn] ?? '';
      if (!rawAmt) continue;
      // Tallyo CSV stores explicit signed decimal; parseMoney preserves sign and exact minor units.
      amountMinor = parseMoney(rawAmt, currency);
      if (mapping.typeColumn) {
        const typeVal = (row[mapping.typeColumn] ?? '').trim().toUpperCase();
        if (typeVal === 'DEBIT' || typeVal === 'DR' || typeVal === 'EXPENSE') {
          amountMinor = -Math.abs(amountMinor);
        } else if (typeVal === 'CREDIT' || typeVal === 'CR' || typeVal === 'INCOME') {
          amountMinor = Math.abs(amountMinor);
        }
      }
    } else if (mapping.debitColumn || mapping.creditColumn) {
      const rawDebit = mapping.debitColumn ? (row[mapping.debitColumn] ?? '') : '';
      const rawCredit = mapping.creditColumn ? (row[mapping.creditColumn] ?? '') : '';
      const debitVal = parseOptionalBankCell(rawDebit, currency);
      const creditVal = parseOptionalBankCell(rawCredit, currency);
      if (debitVal !== null) {
        amountMinor = -debitVal;
      } else if (creditVal !== null) {
        amountMinor = creditVal;
      } else {
        continue;
      }
    } else {
      throw new ValidationError('CSV mapping requires either amountColumn or debit/credit columns');
    }

    const accountName = mapping.accountColumn ? row[mapping.accountColumn] : undefined;
    const accountId =
      (accountName ? options.accountIdsByName?.[accountName] : undefined) ??
      options.defaultAccountId;

    const categoryName = mapping.categoryColumn ? row[mapping.categoryColumn] : undefined;
    const categoryId =
      (categoryName ? options.categoryIdsByName?.[categoryName] : undefined) ?? null;

    const merchantRaw = mapping.merchantColumn ? (row[mapping.merchantColumn] ?? '').trim() : '';
    const noteRaw = mapping.noteColumn ? (row[mapping.noteColumn] ?? '').trim() : '';

    results.push({
      accountId,
      categoryId,
      amountMinor,
      currency,
      occurredOn,
      merchant: merchantRaw.length > 0 ? merchantRaw : null,
      note: noteRaw.length > 0 ? noteRaw : null,
      source: 'import',
    });
  }

  return results;
}

function dedupKey(
  tx: Pick<ImportedTransactionCandidate, 'accountId' | 'occurredOn' | 'amountMinor' | 'merchant'>,
): string {
  return `${tx.accountId}|${tx.occurredOn}|${tx.amountMinor}|${(tx.merchant ?? '').trim().toLowerCase()}`;
}

/** Deduplicate candidate imports against existing transactions on (accountId, occurredOn, amountMinor, merchant). */
export function deduplicateImportRows(
  candidates: readonly ImportedTransactionCandidate[],
  existing: readonly Pick<Transaction, 'accountId' | 'occurredOn' | 'amountMinor' | 'merchant'>[],
): { unique: ImportedTransactionCandidate[]; duplicatesCount: number } {
  const seen = new Set<string>();
  for (const row of existing) {
    seen.add(dedupKey(row));
  }

  const unique: ImportedTransactionCandidate[] = [];
  let duplicatesCount = 0;

  for (const candidate of candidates) {
    const key = dedupKey(candidate);
    if (seen.has(key)) {
      duplicatesCount++;
      continue;
    }
    seen.add(key);
    unique.push(candidate);
  }

  return { unique, duplicatesCount };
}

/** Build a non-mutating CSV import preview showing total rows, duplicate counts, and sample rows. */
export function previewCsvImportRows(
  candidates: readonly ImportedTransactionCandidate[],
  existing: readonly Pick<Transaction, 'accountId' | 'occurredOn' | 'amountMinor' | 'merchant'>[],
  sampleLimit = 10,
): CsvImportPreview {
  const seen = new Set<string>();
  for (const row of existing) {
    seen.add(dedupKey(row));
  }

  let newCount = 0;
  let duplicatesCount = 0;
  const sampleRows: CsvImportPreview['sampleRows'] = [];

  for (const candidate of candidates) {
    const key = dedupKey(candidate);
    const isDuplicate = seen.has(key);
    if (isDuplicate) {
      duplicatesCount++;
    } else {
      seen.add(key);
      newCount++;
    }
    if (sampleRows.length < sampleLimit) {
      sampleRows.push({
        occurredOn: candidate.occurredOn,
        merchant: candidate.merchant,
        amountMinor: candidate.amountMinor,
        isDuplicate,
      });
    }
  }

  return {
    totalRows: candidates.length,
    newCount,
    duplicatesCount,
    sampleRows,
  };
}

/** Export non-deleted transactions into lossless Tallyo CSV format. */
export function exportTransactionsToCsv(
  transactions: readonly Transaction[],
  options?: {
    accountNamesById?: Readonly<Record<string, string>>;
    categoryNamesById?: Readonly<Record<string, string>>;
  },
): string {
  const headers = [
    'occurred_on',
    'account',
    'category',
    'amount_minor_or_decimal',
    'currency',
    'merchant',
    'note',
  ];
  const lines = [headers.join(',')];

  for (const tx of transactions) {
    if (tx.deletedAt !== null) continue;
    const accountName = options?.accountNamesById?.[tx.accountId] ?? tx.accountId;
    const categoryName = tx.categoryId
      ? (options?.categoryNamesById?.[tx.categoryId] ?? tx.categoryId)
      : '';
    // Format exact decimal without symbol/grouping so round-trip parsing is exact across currencies
    const formattedDecimal = formatMoney(tx.amountMinor, {
      currency: tx.currency,
      locale: 'en-US',
    })
      .replace(/[^0-9.-]/g, '')
      .trim();

    const row = [
      tx.occurredOn,
      accountName,
      categoryName,
      formattedDecimal,
      tx.currency,
      tx.merchant ?? '',
      tx.note ?? '',
    ].map(escapeCsvCell);

    lines.push(row.join(','));
  }

  return lines.join('\n');
}
