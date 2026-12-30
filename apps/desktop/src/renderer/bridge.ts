import type { TallyoClientBridge } from '@tallyo/ui';

declare global {
  interface Window {
    tallyoApi?: TallyoClientBridge & {
      ui?: {
        onOpenQuickAdd?: (callback: () => void) => () => void;
        onSystemLock?: (callback: () => void) => () => void;
      };
    };
    __TALLYO_RPC_URL__?: string;
  }
}

/** Subscribe to main-process Quick Add requests (global hotkey or tray menu). */
export function subscribeDesktopQuickAdd(callback: () => void): () => void {
  if (typeof window !== 'undefined' && window.tallyoApi?.ui?.onOpenQuickAdd) {
    return window.tallyoApi.ui.onOpenQuickAdd(callback);
  }
  return () => undefined;
}

/** Subscribe to OS screen-lock or suspend notifications for App Lock (F-19). */
export function subscribeDesktopSystemLock(callback: () => void): () => void {
  if (typeof window !== 'undefined' && window.tallyoApi?.ui?.onSystemLock) {
    return window.tallyoApi.ui.onSystemLock(callback);
  }
  return () => undefined;
}

function createHttpRpcBridge(rpcUrl: string, capability?: string): TallyoClientBridge {
  async function call<T>(method: string, ...args: unknown[]): Promise<T> {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(capability ? { 'X-Tallyo-RPC-Capability': capability } : {}),
      },
      body: JSON.stringify({ method, args }),
    });
    const json = (await res.json()) as { ok: boolean; result?: T; error?: string };
    if (!json.ok) {
      throw new Error(json.error ?? `RPC error calling ${method}`);
    }
    return json.result as T;
  }

  return {
    accounts: {
      listWithBalances: (includeArchived) => call('accounts.listWithBalances', includeArchived),
      create: (input) => call('accounts.create', input),
      update: (id, patch) => call('accounts.update', id, patch),
      softDelete: (id) => call('accounts.softDelete', id),
    },
    categories: {
      list: () => call('categories.list'),
      create: (input) => call('categories.create', input),
      softDelete: (id, reassignId) => call('categories.softDelete', id, reassignId),
    },
    transactions: {
      search: (filter) => call('transactions.search', filter),
      create: (input) => call('transactions.create', input),
      update: (id, patch) => call('transactions.update', id, patch),
      softDelete: (id) => call('transactions.softDelete', id),
      bulkUpdateCategory: (ids, categoryId) =>
        call('transactions.bulkUpdateCategory', ids, categoryId),
      bulkSoftDelete: (ids) => call('transactions.bulkSoftDelete', ids),
      listTrash: (limit) => call('transactions.listTrash', limit),
      restore: (id) => call('transactions.restore', id),
      permanentlyDelete: (id) => call('transactions.permanentlyDelete', id),
      createTransfer: (input) => call('transactions.createTransfer', input),
      exportCsv: () => call('transactions.exportCsv'),
      previewCsv: (csvText, preset, accountId) =>
        call('transactions.previewCsv', csvText, preset, accountId),
      previewCsvCustom: (csvText, mapping, accountId) =>
        call('transactions.previewCsvCustom', csvText, mapping, accountId),
      importCsv: (csvText, preset, accountId) =>
        call('transactions.importCsv', csvText, preset, accountId),
      importCsvCustom: (csvText, mapping, accountId) =>
        call('transactions.importCsvCustom', csvText, mapping, accountId),
    },
    receipts: {
      attach: (input) => call('receipts.attach', input),
      getByTransactionId: (transactionId) => call('receipts.getByTransactionId', transactionId),
      removeByTransactionId: (transactionId) =>
        call('receipts.removeByTransactionId', transactionId),
      listAll: (limit) => call('receipts.listAll', limit),
    },
    splits: {
      create: (input) => call('splits.create', input),
      getById: (id) => call('splits.getById', id),
    },
    merchantRules: {
      list: () => call('merchantRules.list'),
      upsert: (input) => call('merchantRules.upsert', input),
      update: (id, patch) => call('merchantRules.update', id, patch),
      softDelete: (id) => call('merchantRules.softDelete', id),
      applyToPast: (id) => call('merchantRules.applyToPast', id),
    },
    activity: {
      listRecent: (days) => call('activity.listRecent', days),
    },
    budgets: {
      listProgressByMonth: (month) => call('budgets.listProgressByMonth', month),
      upsert: (input) => call('budgets.upsert', input),
      softDelete: (id) => call('budgets.softDelete', id),
    },
    recurring: {
      list: () => call('recurring.list'),
      create: (input) => call('recurring.create', input),
      update: (id, patch) => call('recurring.update', id, patch),
      softDelete: (id) => call('recurring.softDelete', id),
      generateDue: (upToDate) => call('recurring.generateDue', upToDate),
    },
    goals: {
      listWithProgress: () => call('goals.listWithProgress'),
      create: (input) => call('goals.create', input),
      update: (id, patch) => call('goals.update', id, patch),
      contribute: (id, deltaMinor) => call('goals.contribute', id, deltaMinor),
      softDelete: (id) => call('goals.softDelete', id),
    },
    housing: {
      listAgreements: () => call('housing.listAgreements'),
      createAgreement: (input) => call('housing.createAgreement', input),
      updateAgreement: (id, input) => call('housing.updateAgreement', id, input),
      deleteAgreement: (id) => call('housing.deleteAgreement', id),
      createChargeDefinition: (input) => call('housing.createChargeDefinition', input),
      updateChargeDefinition: (id, patch) => call('housing.updateChargeDefinition', id, patch),
      deleteChargeDefinition: (id) => call('housing.deleteChargeDefinition', id),
      listChargeDefinitions: (agreementId) => call('housing.listChargeDefinitions', agreementId),
      createDraftBill: (input) => call('housing.createDraftBill', input),
      updateBill: (billId, patch) => call('housing.updateBill', billId, patch),
      deleteBill: (billId) => call('housing.deleteBill', billId),
      replaceDraftBillItems: (billId, items) =>
        call('housing.replaceDraftBillItems', billId, items),
      listBills: (agreementId) => call('housing.listBills', agreementId),
      listBillItems: (billId) => call('housing.listBillItems', billId),
      issueBill: (billId) => call('housing.issueBill', billId),
      recordPayment: (input) => call('housing.recordPayment', input),
      listPayments: (billId) => call('housing.listPayments', billId),
      createDeposit: (input) => call('housing.createDeposit', input),
      applyPrepaidRentCredit: (input) => call('housing.applyPrepaidRentCredit', input),
      listDeposits: (agreementId) => call('housing.listDeposits', agreementId),
      deleteDeposit: (id) => call('housing.deleteDeposit', id),
      recordMeterReading: (input) => call('housing.recordMeterReading', input),
      listMeterReadings: (chargeDefinitionId) =>
        call('housing.listMeterReadings', chargeDefinitionId),
      allocatePayment: (input) => call('housing.allocatePayment', input),
      importRecommendedAgreements: () => call('housing.importRecommendedAgreements'),
    },
    migration: {
      previewLegacyCategories: () => call('migration.previewLegacyCategories'),
      applyLegacyCategoryBatch: (decisions) =>
        call('migration.applyLegacyCategoryBatch', decisions),
      listHistoricalHousingReconciliation: () =>
        call('migration.listHistoricalHousingReconciliation'),
    },
    reports: {
      getDashboard: (month) => call('reports.getDashboard', month),
      getCanvas: (scopeMonth) => call('reports.getCanvas', scopeMonth),
      getCashflow: (month) => call('reports.getCashflow', month),
      getCalendar: (month) => call('reports.getCalendar', month),
    },
    ai: {
      suggestCategory: (merchant, amountMinor) => call('ai.suggestCategory', merchant, amountMinor),
      parseNaturalLanguage: (message) => call('ai.parseNaturalLanguage', message),
      generateMonthlySummary: (month) => call('ai.generateMonthlySummary', month),
      askChat: (question) => call('ai.askChat', question),
      ocrReceipt: (imageBytesBase64) => call('ai.ocrReceipt', imageBytesBase64),
      parseSmsAlert: (rawText) => call('ai.parseSmsAlert', rawText),
    },
    settings: {
      getAll: () => call('settings.getAll'),
      set: (key, value) => call('settings.set', key, value),
    },
    localData: {
      clear: () => call('localData.clear'),
    },
    sync: {
      getStatus: () => call('sync.getStatus'),
      syncNow: () => call('sync.syncNow'),
      dismissConflictWarnings: () => call('sync.dismissConflictWarnings'),
    },
    backup: {
      exportBase64: (passphrase) => call('backup.export', passphrase),
      verifyBase64: (base64Payload, passphrase) => call('backup.verify', base64Payload, passphrase),
      restoreBase64: (base64Payload, passphrase) =>
        call('backup.restore', base64Payload, passphrase),
      scheduleStatus: () => call('backup.scheduleStatus'),
    },
    auth: {
      getState: () => call('auth.getState'),
      signUp: (email, password, name) => call('auth.signUp', email, password, name),
      signIn: (email, password) => call('auth.signIn', email, password),
      signOut: () => call('auth.signOut'),
      requestPasswordReset: (email) => call('auth.requestPasswordReset', email),
      resetPassword: (token, newPassword) => call('auth.resetPassword', token, newPassword),
      listDevices: () => call('auth.listDevices'),
      renameDevice: (deviceId, name) => call('auth.renameDevice', deviceId, name),
      revokeDevice: (deviceId) => call('auth.revokeDevice', deviceId),
      signOutEverywhere: () => call('auth.signOutEverywhere'),
      createPairingCode: (oneTimeCode) => call('auth.createPairingCode', oneTimeCode),
      verifyPairingCode: (qrText, code) => call('auth.verifyPairingCode', qrText, code),
    },
  };
}

/** Resolve Electron preload IPC bridge or loopback RPC bridge for browser/E2E runs. */
export function resolveDesktopBridge(): TallyoClientBridge {
  if (typeof window !== 'undefined' && window.tallyoApi) {
    return window.tallyoApi;
  }
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const rpcPort = params?.get('rpcPort');
  const rpcCapability = params?.get('rpcCapability') ?? undefined;
  const rpcUrl =
    (typeof window !== 'undefined' ? window.__TALLYO_RPC_URL__ : undefined) ??
    (rpcPort ? `http://127.0.0.1:${rpcPort}/rpc` : 'http://127.0.0.1:43210/rpc');
  return createHttpRpcBridge(rpcUrl, rpcCapability);
}
