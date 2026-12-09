import { z } from 'zod';

/** Allow-listed Electron IPC channel names (contextIsolation + zero raw SQL exposure). */
export const IPC_CHANNELS = {
  ACCOUNTS_LIST: 'tallyo:accounts:list',
  ACCOUNTS_CREATE: 'tallyo:accounts:create',
  ACCOUNTS_UPDATE: 'tallyo:accounts:update',
  ACCOUNTS_DELETE: 'tallyo:accounts:delete',
  CATEGORIES_LIST: 'tallyo:categories:list',
  CATEGORIES_CREATE: 'tallyo:categories:create',
  CATEGORIES_DELETE: 'tallyo:categories:delete',
  TX_SEARCH: 'tallyo:transactions:search',
  TX_CREATE: 'tallyo:transactions:create',
  TX_UPDATE: 'tallyo:transactions:update',
  TX_DELETE: 'tallyo:transactions:delete',
  TX_CREATE_TRANSFER: 'tallyo:transactions:createTransfer',
  TX_EXPORT_CSV: 'tallyo:transactions:exportCsv',
  TX_IMPORT_CSV: 'tallyo:transactions:importCsv',
  TX_IMPORT_CSV_CUSTOM: 'tallyo:transactions:importCsvCustom',
  BUDGETS_PROGRESS: 'tallyo:budgets:progress',
  BUDGETS_UPSERT: 'tallyo:budgets:upsert',
  RECURRING_LIST: 'tallyo:recurring:list',
  RECURRING_CREATE: 'tallyo:recurring:create',
  RECURRING_DELETE: 'tallyo:recurring:delete',
  RECURRING_GENERATE: 'tallyo:recurring:generateDue',
  GOALS_LIST: 'tallyo:goals:listWithProgress',
  GOALS_CREATE: 'tallyo:goals:create',
  GOALS_CONTRIBUTE: 'tallyo:goals:contribute',
  REPORTS_DASHBOARD: 'tallyo:reports:dashboard',
  REPORTS_CANVAS: 'tallyo:reports:canvas',
  AI_SUGGEST_CATEGORY: 'tallyo:ai:suggestCategory',
  AI_PARSE_NL: 'tallyo:ai:parseNl',
  AI_MONTHLY_SUMMARY: 'tallyo:ai:monthlySummary',
  AI_CHAT: 'tallyo:ai:chat',
  AI_OCR_RECEIPT: 'tallyo:ai:ocrReceipt',
  SETTINGS_GET_ALL: 'tallyo:settings:getAll',
  SETTINGS_SET: 'tallyo:settings:set',
  SYNC_STATUS: 'tallyo:sync:status',
  SYNC_NOW: 'tallyo:sync:now',
  BACKUP_EXPORT: 'tallyo:backup:export',
  BACKUP_RESTORE: 'tallyo:backup:restore',
  AUTH_GET_STATE: 'tallyo:auth:getState',
  AUTH_SIGN_UP: 'tallyo:auth:signUp',
  AUTH_SIGN_IN: 'tallyo:auth:signIn',
  AUTH_SIGN_OUT: 'tallyo:auth:signOut',
  ON_OPEN_QUICK_ADD: 'tallyo:ui:openQuickAdd',
} as const;

/** Zod schema validating CSV import IPC arguments. */
export const ImportCsvArgsSchema = z.object({
  csvText: z.string().min(1),
  preset: z.enum(['tallyo', 'hdfc', 'icici', 'sbi', 'upi']),
  accountId: z.string().min(1),
});

/** Zod schema validating custom column-mapping CSV import IPC arguments. */
export const ImportCsvCustomArgsSchema = z.object({
  csvText: z.string().min(1),
  mapping: z.object({
    name: z.string().min(1),
    dateColumn: z.string().min(1),
    dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'MM/DD/YYYY']),
    amountColumn: z.string().optional(),
    debitColumn: z.string().optional(),
    creditColumn: z.string().optional(),
    typeColumn: z.string().optional(),
    merchantColumn: z.string().optional(),
    noteColumn: z.string().optional(),
    accountColumn: z.string().optional(),
    categoryColumn: z.string().optional(),
    currencyColumn: z.string().optional(),
  }),
  accountId: z.string().min(1),
});
