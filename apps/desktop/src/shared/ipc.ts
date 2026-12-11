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
  TX_BULK_CATEGORY: 'tallyo:transactions:bulkUpdateCategory',
  TX_BULK_DELETE: 'tallyo:transactions:bulkSoftDelete',
  TX_LIST_TRASH: 'tallyo:transactions:listTrash',
  TX_RESTORE: 'tallyo:transactions:restore',
  TX_PERMANENT_DELETE: 'tallyo:transactions:permanentDelete',
  TX_CREATE_TRANSFER: 'tallyo:transactions:createTransfer',
  TX_EXPORT_CSV: 'tallyo:transactions:exportCsv',
  TX_PREVIEW_CSV: 'tallyo:transactions:previewCsv',
  TX_PREVIEW_CSV_CUSTOM: 'tallyo:transactions:previewCsvCustom',
  TX_IMPORT_CSV: 'tallyo:transactions:importCsv',
  TX_IMPORT_CSV_CUSTOM: 'tallyo:transactions:importCsvCustom',
  RECEIPT_ATTACH: 'tallyo:receipts:attach',
  RECEIPT_GET: 'tallyo:receipts:get',
  RECEIPT_REMOVE: 'tallyo:receipts:remove',
  MERCHANT_RULES_LIST: 'tallyo:merchantRules:list',
  MERCHANT_RULES_UPSERT: 'tallyo:merchantRules:upsert',
  MERCHANT_RULES_UPDATE: 'tallyo:merchantRules:update',
  MERCHANT_RULES_DELETE: 'tallyo:merchantRules:softDelete',
  MERCHANT_RULES_APPLY: 'tallyo:merchantRules:applyToPast',
  ACTIVITY_RECENT: 'tallyo:activity:listRecent',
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
  AI_PARSE_SMS: 'tallyo:ai:parseSmsAlert',
  SETTINGS_GET_ALL: 'tallyo:settings:getAll',
  SETTINGS_SET: 'tallyo:settings:set',
  LOCAL_DATA_CLEAR: 'tallyo:local-data:clear',
  SYNC_STATUS: 'tallyo:sync:status',
  SYNC_NOW: 'tallyo:sync:now',
  BACKUP_EXPORT: 'tallyo:backup:export',
  BACKUP_VERIFY: 'tallyo:backup:verify',
  BACKUP_RESTORE: 'tallyo:backup:restore',
  BACKUP_PICK_FOLDER: 'tallyo:backup:pickScheduledFolder',
  BACKUP_RUN_SCHEDULED: 'tallyo:backup:runScheduledNow',
  BACKUP_SCHEDULE_SESSION: 'tallyo:backup:scheduleForSession',
  BACKUP_SCHEDULE_STATUS: 'tallyo:backup:scheduleStatus',
  AUTH_GET_STATE: 'tallyo:auth:getState',
  AUTH_SIGN_UP: 'tallyo:auth:signUp',
  AUTH_SIGN_IN: 'tallyo:auth:signIn',
  AUTH_SIGN_OUT: 'tallyo:auth:signOut',
  AUTH_DEVICES_LIST: 'tallyo:auth:listDevices',
  AUTH_DEVICE_RENAME: 'tallyo:auth:renameDevice',
  AUTH_DEVICE_REVOKE: 'tallyo:auth:revokeDevice',
  AUTH_SIGN_OUT_EVERYWHERE: 'tallyo:auth:signOutEverywhere',
  NOTIFICATION_SHOW: 'tallyo:notification:show',
  ON_OPEN_QUICK_ADD: 'tallyo:ui:openQuickAdd',
  ON_SYSTEM_LOCK: 'tallyo:ui:systemLock',
} as const;

/** Bounds structured-clone input size before any IPC handler receives it. */
export const IpcArgumentsSchema = z.array(z.unknown()).max(12);

/** Reject pathological payloads before channel-specific validation or repository work. */
export function assertBoundedIpcArguments(rawArgs: unknown[]): void {
  const args = IpcArgumentsSchema.parse(rawArgs);
  let totalCharacters = 0;
  const visit = (value: unknown, depth: number): void => {
    if (depth > 12) throw new Error('IPC payload is too deeply nested.');
    if (typeof value === 'string') {
      totalCharacters += value.length;
      if (value.length > 12_000_000 || totalCharacters > 16_000_000) {
        throw new Error('IPC payload exceeds the permitted size.');
      }
      return;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error('IPC numeric values must be finite.');
    }
    if (Array.isArray(value)) {
      if (value.length > 10_000) throw new Error('IPC arrays exceed the permitted item count.');
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      if (entries.length > 500) throw new Error('IPC objects exceed the permitted field count.');
      for (const [key, item] of entries) {
        totalCharacters += key.length;
        visit(item, depth + 1);
      }
    }
  };
  visit(args, 0);
}

/** Zod schema validating CSV import IPC arguments. */
export const ImportCsvArgsSchema = z.object({
  csvText: z.string().min(1).max(10_000_000),
  preset: z.enum(['tallyo', 'hdfc', 'icici', 'sbi', 'upi']),
  accountId: z.string().min(1),
});

/** Zod schema validating custom column-mapping CSV import IPC arguments. */
export const ImportCsvCustomArgsSchema = z.object({
  csvText: z.string().min(1).max(10_000_000),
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

/** Payload for a local OS notification; text is bounded and contains no transaction data. */
export const LocalNotificationSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(160),
});

export const ReceiptAttachSchema = z.object({
  transactionId: z.string().min(1).max(100),
  imageBytesBase64: z.string().min(1).max(12_000_000),
  extractedText: z.string().max(20_000).nullable().optional(),
});
