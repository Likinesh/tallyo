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
      reassignId !== undefined
        ? ipcRenderer.invoke(IPC_CHANNELS.CATEGORIES_DELETE, id, reassignId)
        : ipcRenderer.invoke(IPC_CHANNELS.CATEGORIES_DELETE, id),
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
    permanentlyDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.TX_PERMANENT_DELETE, id),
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
  receipts: {
    attach: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.RECEIPT_ATTACH, input),
    getByTransactionId: (transactionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECEIPT_GET, transactionId),
    removeByTransactionId: (transactionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECEIPT_REMOVE, transactionId),
    listAll: (limit?: number) => ipcRenderer.invoke(IPC_CHANNELS.RECEIPT_LIST_ALL, limit),
  },
  splits: {
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.SPLITS_CREATE, input),
    getById: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.SPLITS_GET, id),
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
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.BUDGETS_DELETE, id),
  },
  recurring: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.RECURRING_LIST),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.RECURRING_CREATE, input),
    update: (id: string, patch: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECURRING_UPDATE, id, patch),
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.RECURRING_DELETE, id),
    generateDue: (upToDate?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECURRING_GENERATE, upToDate),
  },
  goals: {
    listWithProgress: () => ipcRenderer.invoke(IPC_CHANNELS.GOALS_LIST),
    create: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.GOALS_CREATE, input),
    update: (id: string, patch: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.GOALS_UPDATE, id, patch),
    contribute: (id: string, deltaMinor: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.GOALS_CONTRIBUTE, id, deltaMinor),
    softDelete: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.GOALS_DELETE, id),
  },
  housing: {
    listAgreements: () => ipcRenderer.invoke(IPC_CHANNELS.HOUSING_AGREEMENTS_LIST),
    createAgreement: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_AGREEMENT_CREATE, input),
    updateAgreement: (id: string, input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_AGREEMENT_UPDATE, id, input),
    deleteAgreement: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.HOUSING_AGREEMENT_DELETE, id),
    createChargeDefinition: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_CHARGE_CREATE, input),
    updateChargeDefinition: (id: string, patch: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_CHARGE_UPDATE, id, patch),
    deleteChargeDefinition: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_CHARGE_DELETE, id),
    listChargeDefinitions: (agreementId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_CHARGES_LIST, agreementId),
    createDraftBill: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILL_CREATE, input),
    updateBill: (billId: string, patch: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILL_UPDATE, billId, patch),
    deleteBill: (billId: string) => ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILL_DELETE, billId),
    replaceDraftBillItems: (billId: string, items: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILL_ITEMS_REPLACE, billId, items),
    listBills: (agreementId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILLS_LIST, agreementId),
    listBillItems: (billId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILL_ITEMS_LIST, billId),
    issueBill: (billId: string) => ipcRenderer.invoke(IPC_CHANNELS.HOUSING_BILL_ISSUE, billId),
    recordPayment: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_PAYMENT_CREATE, input),
    listPayments: (billId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_PAYMENTS_LIST, billId),
    createDeposit: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_DEPOSIT_CREATE, input),
    applyPrepaidRentCredit: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_PREPAID_RENT_APPLY, input),
    listDeposits: (agreementId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_DEPOSITS_LIST, agreementId),
    deleteDeposit: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.HOUSING_DEPOSIT_DELETE, id),
    recordMeterReading: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_METER_READING_RECORD, input),
    listMeterReadings: (chargeDefinitionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_METER_READINGS_LIST, chargeDefinitionId),
    allocatePayment: (input: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.HOUSING_PAYMENT_ALLOCATE, input),
    importRecommendedAgreements: () => ipcRenderer.invoke(IPC_CHANNELS.HOUSING_IMPORT_PRESETS),
  },
  migration: {
    previewLegacyCategories: () => ipcRenderer.invoke(IPC_CHANNELS.MIGRATION_PREVIEW),
    applyLegacyCategoryBatch: (decisions: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.MIGRATION_APPLY, decisions),
    listHistoricalHousingReconciliation: () =>
      ipcRenderer.invoke(IPC_CHANNELS.MIGRATION_HOUSING_RECONCILIATION),
  },
  reports: {
    getDashboard: (month: string) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_DASHBOARD, month),
    getCanvas: (scopeMonth?: string) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_CANVAS, scopeMonth),
    getCashflow: (month: string) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_CASHFLOW, month),
    getCalendar: (month: string) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_CALENDAR, month),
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
    parseSmsAlert: (rawText: string) => ipcRenderer.invoke(IPC_CHANNELS.AI_PARSE_SMS, rawText),
  },
  settings: {
    getAll: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET_ALL),
    set: (key: string, value: string) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET, key, value),
  },
  localData: {
    clear: () => ipcRenderer.invoke(IPC_CHANNELS.LOCAL_DATA_CLEAR),
  },
  sync: {
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.SYNC_STATUS),
    syncNow: () => ipcRenderer.invoke(IPC_CHANNELS.SYNC_NOW),
    dismissConflictWarnings: () => ipcRenderer.invoke(IPC_CHANNELS.SYNC_DISMISS_WARNINGS),
  },
  backup: {
    exportBase64: (passphrase: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT, passphrase),
    verifyBase64: (base64Payload: string, passphrase: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_VERIFY, base64Payload, passphrase),
    restoreBase64: (base64Payload: string, passphrase: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE, base64Payload, passphrase),
    pickScheduledFolder: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_PICK_FOLDER),
    runScheduledNow: (passphrase: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RUN_SCHEDULED, passphrase),
    scheduleForSession: (passphrase: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_SCHEDULE_SESSION, passphrase),
    scheduleStatus: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_SCHEDULE_STATUS),
  },
  auth: {
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_GET_STATE),
    signUp: (email: string, password: string, name?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_UP, email, password, name),
    signIn: (email: string, password: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_IN, email, password),
    signOut: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_OUT),
    requestPasswordReset: (email: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_FORGOT_PASSWORD, email),
    resetPassword: (token: string, newPassword: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_RESET_PASSWORD, token, newPassword),
    listDevices: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_DEVICES_LIST),
    renameDevice: (deviceId: string, name: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_DEVICE_RENAME, deviceId, name),
    revokeDevice: (deviceId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_DEVICE_REVOKE, deviceId),
    signOutEverywhere: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_OUT_EVERYWHERE),
    createPairingCode: (oneTimeCode: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_PAIRING_CREATE, oneTimeCode),
    verifyPairingCode: (qrText: string, code: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_PAIRING_VERIFY, qrText, code),
  },
  ui: {
    onOpenQuickAdd: (callback: () => void) => {
      const handler = () => callback();
      ipcRenderer.on(IPC_CHANNELS.ON_OPEN_QUICK_ADD, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.ON_OPEN_QUICK_ADD, handler);
      };
    },
    onSystemLock: (callback: () => void) => {
      const handler = () => callback();
      ipcRenderer.on(IPC_CHANNELS.ON_SYSTEM_LOCK, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.ON_SYSTEM_LOCK, handler);
      };
    },
  },
  notifications: {
    show: (notification: { title: string; body: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATION_SHOW, notification),
  },
  security: {
    setLocked: (locked: boolean) => ipcRenderer.invoke(IPC_CHANNELS.APP_LOCK_STATE, locked),
  },
});
