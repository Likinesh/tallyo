import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc.js';

/** Preload bridge exposing strictly allow-listed IPC methods (nodeIntegration: false). */
contextBridge.exposeInMainWorld('tallyoApi', {
  accounts: {
    listWithBalances: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_LIST, includeArchived),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_CREATE, input),
    update: (id: string, patch: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_UPDATE, id, patch),
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_DELETE, id),
  },
  categories: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.CATEGORIES_LIST),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.CATEGORIES_CREATE, input),
    softDelete: (id: string, reassignId?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.CATEGORIES_DELETE, id, reassignId),
  },
  transactions: {
    search: (filter: unknown) => ipcRenderer.invoke(IPC_CHANNELS.TX_SEARCH, filter),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.TX_CREATE, input),
    update: (id: string, patch: unknown) => ipcRenderer.invoke(IPC_CHANNELS.TX_UPDATE, id, patch),
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.TX_DELETE, id),
    bulkUpdateCategory: (ids: readonly string[], categoryId: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.TX_BULK_CATEGORY, ids, categoryId),
    bulkSoftDelete: (ids: readonly string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.TX_BULK_DELETE, ids),
    listTrash: (limit?: number) => ipcRenderer.invoke(IPC_CHANNELS.TX_LIST_TRASH, limit),
    restore: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.TX_RESTORE, id),
    createTransfer: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.TX_CREATE_TRANSFER, input),
    exportCsv: () => ipcRenderer.invoke(IPC_CHANNELS.TX_EXPORT_CSV),
    previewCsv: (csvText: string, preset: string, accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TX_PREVIEW_CSV, { csvText, preset, accountId }),
    previewCsvCustom: (csvText: string, mapping: unknown, accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TX_PREVIEW_CSV_CUSTOM, { csvText, mapping, accountId }),
    importCsv: (csvText: string, preset: string, accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TX_IMPORT_CSV, { csvText, preset, accountId }),
    importCsvCustom: (csvText: string, mapping: unknown, accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TX_IMPORT_CSV_CUSTOM, { csvText, mapping, accountId }),
  },
  merchantRules: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.MERCHANT_RULES_LIST),
    upsert: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.MERCHANT_RULES_UPSERT, input),
    update: (id: string, patch: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.MERCHANT_RULES_UPDATE, id, patch),
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.MERCHANT_RULES_DELETE, id),
    applyToPast: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.MERCHANT_RULES_APPLY, id),
  },
  activity: {
    listRecent: (days?: number) => ipcRenderer.invoke(IPC_CHANNELS.ACTIVITY_RECENT, days),
  },
  budgets: {
    listProgressByMonth: (month: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BUDGETS_PROGRESS, month),
    upsert: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.BUDGETS_UPSERT, input),
  },
  recurring: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.RECURRING_LIST),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.RECURRING_CREATE, input),
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.RECURRING_DELETE, id),
    generateDue: (upToDate?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECURRING_GENERATE, upToDate),
  },
  goals: {
    listWithProgress: () => ipcRenderer.invoke(IPC_CHANNELS.GOALS_LIST),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.GOALS_CREATE, input),
    contribute: (id: string, deltaMinor: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.GOALS_CONTRIBUTE, id, deltaMinor),
  },
  reports: {
    getDashboard: (month: string) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_DASHBOARD, month),
    getCanvas: (scopeMonth?: string) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_CANVAS, scopeMonth),
  },
  ai: {
    suggestCategory: (merchant: string, amountMinor: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_SUGGEST_CATEGORY, merchant, amountMinor),
    parseNaturalLanguage: (message: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_PARSE_NL, message),
    generateMonthlySummary: (month: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_MONTHLY_SUMMARY, month),
    askChat: (question: string) => ipcRenderer.invoke(IPC_CHANNELS.AI_CHAT, question),
    ocrReceipt: (imageBytesBase64: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_OCR_RECEIPT, imageBytesBase64),
  },
  settings: {
    getAll: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET_ALL),
    set: (key: string, value: string) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET, key, value),
  },
  sync: {
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.SYNC_STATUS),
    syncNow: () => ipcRenderer.invoke(IPC_CHANNELS.SYNC_NOW),
  },
  backup: {
    exportBase64: (passphrase: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT, passphrase),
    restoreBase64: (base64Payload: string, passphrase: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE, base64Payload, passphrase),
  },
  auth: {
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_GET_STATE),
    signUp: (email: string, password: string, name?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_UP, email, password, name),
    signIn: (email: string, password: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_IN, email, password),
    signOut: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_OUT),
  },
  ui: {
    onOpenQuickAdd: (callback: () => void) => {
      const handler = () => callback();
      ipcRenderer.on(IPC_CHANNELS.ON_OPEN_QUICK_ADD, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.ON_OPEN_QUICK_ADD, handler);
      };
    },
  },
});
