import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain as electronIpcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  protocol,
  safeStorage,
  session,
  shell,
  Tray,
  type IpcMainInvokeEvent,
} from 'electron';
import { sanitizeErrorForReporting } from '@tallyo/ui';
import {
  HousingBillUpdatePatchSchema,
  HousingChargeUpdatePatchSchema,
  HousingMeterReadingSchema,
  HousingPaymentAllocateSchema,
  IPC_CHANNELS,
  RecurringUpdatePatchSchema,
  assertBoundedIpcArguments,
  ImportCsvArgsSchema,
  ImportCsvCustomArgsSchema,
  LocalNotificationSchema,
  MigrationApplyDecisionSchema,
  parseIpcArguments,
  ReceiptAttachSchema,
  SplitCreateSchema,
} from '../shared/ipc.js';
import { createDesktopBackendService, type DesktopBackendService } from './bridge-service.js';
import { DailyBackupScheduler } from './daily-backup-scheduler.js';
import {
  PACKAGED_RENDERER_URL,
  archiveVaultForRecovery,
  assertRendererVaultUnlocked,
  assertTrustedSender,
  buildDesktopCspHeader,
  checkDesktopUpdatesSafely,
  createProtectedKeychainProvider,
  describeStartupFailure,
  getStaticMimeType,
  hardenElectronApp,
  resolveAppDistFilePath,
  resolveDesktopApiUrl,
} from './security.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
let rendererVaultLocked = false;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

function handleTrusted<TArgs extends unknown[], TResult>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>,
): void {
  electronIpcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(
      event,
      app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL,
      app.isPackaged || !process.env.VITE_DEV_SERVER_URL ? PACKAGED_RENDERER_URL : undefined,
    );
    assertBoundedIpcArguments(args);
    const parsedArgs = parseIpcArguments(channel, args);
    assertRendererVaultUnlocked(rendererVaultLocked, channel);
    return fn(event, ...(parsedArgs as TArgs));
  });
}

function registerIpcHandlers(service: DesktopBackendService): void {
  // Keep every registration visibly routed through the same sender guard.
  const ipcMain = Object.create(electronIpcMain) as typeof electronIpcMain;
  ipcMain.handle = (channel, listener) =>
    electronIpcMain.handle(channel, (event, ...args) => {
      assertTrustedSender(
        event,
        app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL,
        app.isPackaged || !process.env.VITE_DEV_SERVER_URL ? PACKAGED_RENDERER_URL : undefined,
      );
      assertBoundedIpcArguments(args);
      const parsedArgs = parseIpcArguments(channel, args);
      assertRendererVaultUnlocked(rendererVaultLocked, channel);
      return listener(event, ...parsedArgs);
    });

  handleTrusted(IPC_CHANNELS.APP_LOCK_STATE, async (_event, locked: boolean) => {
    if (locked) {
      await service.lock();
      rendererVaultLocked = true;
    } else {
      await service.unlock();
      rendererVaultLocked = false;
    }
  });

  handleTrusted(IPC_CHANNELS.NOTIFICATION_SHOW, (_event, rawNotification: unknown) => {
    const notification = LocalNotificationSchema.parse(rawNotification);
    if (Notification.isSupported()) new Notification(notification).show();
  });

  handleTrusted(IPC_CHANNELS.ACCOUNTS_LIST, (_e, includeArchived?: boolean) =>
    service.accounts.listWithBalances(includeArchived),
  );
  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_CREATE, (_e, input) => service.accounts.create(input));
  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_UPDATE, (_e, id: string, patch) =>
    service.accounts.update(id, patch),
  );
  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_DELETE, (_e, id: string) => service.accounts.softDelete(id));

  ipcMain.handle(IPC_CHANNELS.CATEGORIES_LIST, () => service.categories.list());
  ipcMain.handle(IPC_CHANNELS.CATEGORIES_CREATE, (_e, input) => service.categories.create(input));
  ipcMain.handle(IPC_CHANNELS.CATEGORIES_DELETE, (_e, id: string, reassignId?: string) =>
    service.categories.softDelete(id, reassignId),
  );

  ipcMain.handle(IPC_CHANNELS.TX_SEARCH, (_e, filter) => service.transactions.search(filter));
  ipcMain.handle(IPC_CHANNELS.TX_CREATE, (_e, input) => service.transactions.create(input));
  ipcMain.handle(IPC_CHANNELS.TX_UPDATE, (_e, id: string, patch) =>
    service.transactions.update(id, patch),
  );
  ipcMain.handle(IPC_CHANNELS.TX_DELETE, (_e, id: string) => service.transactions.softDelete(id));
  ipcMain.handle(IPC_CHANNELS.TX_BULK_CATEGORY, (_e, ids: string[], categoryId: string | null) =>
    service.transactions.bulkUpdateCategory(ids, categoryId),
  );
  ipcMain.handle(IPC_CHANNELS.TX_BULK_DELETE, (_e, ids: string[]) =>
    service.transactions.bulkSoftDelete(ids),
  );
  ipcMain.handle(IPC_CHANNELS.TX_LIST_TRASH, (_e, limit?: number) =>
    service.transactions.listTrash(limit),
  );
  ipcMain.handle(IPC_CHANNELS.TX_RESTORE, (_e, id: string) => service.transactions.restore(id));
  ipcMain.handle(IPC_CHANNELS.TX_PERMANENT_DELETE, (_e, id: string) =>
    service.transactions.permanentlyDelete(id),
  );
  ipcMain.handle(IPC_CHANNELS.TX_CREATE_TRANSFER, (_e, input) =>
    service.transactions.createTransfer(input),
  );
  ipcMain.handle(IPC_CHANNELS.TX_EXPORT_CSV, () => service.transactions.exportCsv());
  ipcMain.handle(IPC_CHANNELS.TX_PREVIEW_CSV, (_e, rawArgs) => {
    const args = ImportCsvArgsSchema.parse(rawArgs);
    return service.transactions.previewCsv(args.csvText, args.preset, args.accountId);
  });
  ipcMain.handle(IPC_CHANNELS.TX_PREVIEW_CSV_CUSTOM, (_e, rawArgs) => {
    const args = ImportCsvCustomArgsSchema.parse(rawArgs);
    return service.transactions.previewCsvCustom(args.csvText, args.mapping, args.accountId);
  });
  ipcMain.handle(IPC_CHANNELS.TX_IMPORT_CSV, (_e, rawArgs) => {
    const args = ImportCsvArgsSchema.parse(rawArgs);
    return service.transactions.importCsv(args.csvText, args.preset, args.accountId);
  });
  ipcMain.handle(IPC_CHANNELS.TX_IMPORT_CSV_CUSTOM, (_e, rawArgs) => {
    const args = ImportCsvCustomArgsSchema.parse(rawArgs);
    return service.transactions.importCsvCustom(args.csvText, args.mapping, args.accountId);
  });
  handleTrusted(IPC_CHANNELS.RECEIPT_ATTACH, (_event, rawInput: unknown) => {
    const input = ReceiptAttachSchema.parse(rawInput);
    return service.receipts.attach(input);
  });
  handleTrusted(IPC_CHANNELS.RECEIPT_GET, (_event, transactionId: string) =>
    service.receipts.getByTransactionId(transactionId),
  );
  handleTrusted(IPC_CHANNELS.RECEIPT_REMOVE, (_event, transactionId: string) =>
    service.receipts.removeByTransactionId(transactionId),
  );
  handleTrusted(IPC_CHANNELS.RECEIPT_LIST_ALL, (_event, limit?: number) =>
    service.receipts.listAll?.(limit),
  );
  handleTrusted(IPC_CHANNELS.SPLITS_CREATE, (_event, rawInput: unknown) =>
    service.splits?.create(SplitCreateSchema.parse(rawInput)),
  );
  handleTrusted(IPC_CHANNELS.SPLITS_GET, (_event, id: string) => service.splits?.getById(id));

  ipcMain.handle(IPC_CHANNELS.MERCHANT_RULES_LIST, () => service.merchantRules.list());
  ipcMain.handle(IPC_CHANNELS.MERCHANT_RULES_UPSERT, (_e, input) =>
    service.merchantRules.upsert(input),
  );
  ipcMain.handle(IPC_CHANNELS.MERCHANT_RULES_UPDATE, (_e, id: string, patch) =>
    service.merchantRules.update(id, patch),
  );
  ipcMain.handle(IPC_CHANNELS.MERCHANT_RULES_DELETE, (_e, id: string) =>
    service.merchantRules.softDelete(id),
  );
  ipcMain.handle(IPC_CHANNELS.MERCHANT_RULES_APPLY, (_e, id: string) =>
    service.merchantRules.applyToPast(id),
  );

  ipcMain.handle(IPC_CHANNELS.ACTIVITY_RECENT, (_e, days?: number) =>
    service.activity.listRecent(days),
  );

  ipcMain.handle(IPC_CHANNELS.BUDGETS_PROGRESS, (_e, month: string) =>
    service.budgets.listProgressByMonth(month),
  );
  ipcMain.handle(IPC_CHANNELS.BUDGETS_UPSERT, (_e, input) => service.budgets.upsert(input));
  ipcMain.handle(IPC_CHANNELS.BUDGETS_DELETE, (_e, id: string) => service.budgets.softDelete(id));

  ipcMain.handle(IPC_CHANNELS.RECURRING_LIST, () => service.recurring.list());
  ipcMain.handle(IPC_CHANNELS.RECURRING_CREATE, (_e, input) => service.recurring.create(input));
  handleTrusted(IPC_CHANNELS.RECURRING_UPDATE, (_e, id: string, patch: unknown) =>
    service.recurring.update?.(id, RecurringUpdatePatchSchema.parse(patch)),
  );
  ipcMain.handle(IPC_CHANNELS.RECURRING_DELETE, (_e, id: string) =>
    service.recurring.softDelete(id),
  );
  ipcMain.handle(IPC_CHANNELS.RECURRING_GENERATE, (_e, upToDate?: string) =>
    service.recurring.generateDue(upToDate),
  );

  ipcMain.handle(IPC_CHANNELS.GOALS_LIST, () => service.goals.listWithProgress());
  ipcMain.handle(IPC_CHANNELS.GOALS_CREATE, (_e, input) => service.goals.create(input));
  ipcMain.handle(IPC_CHANNELS.GOALS_UPDATE, (_e, id: string, patch) =>
    service.goals.update(id, patch),
  );
  ipcMain.handle(IPC_CHANNELS.GOALS_CONTRIBUTE, (_e, id: string, deltaMinor: number) =>
    service.goals.contribute(id, deltaMinor),
  );
  ipcMain.handle(IPC_CHANNELS.GOALS_DELETE, (_e, id: string) => service.goals.softDelete(id));

  ipcMain.handle(IPC_CHANNELS.REPORTS_DASHBOARD, (_e, month: string) =>
    service.reports.getDashboard(month),
  );
  ipcMain.handle(IPC_CHANNELS.REPORTS_CANVAS, (_e, scopeMonth?: string) =>
    service.reports.getCanvas(scopeMonth),
  );
  handleTrusted(IPC_CHANNELS.REPORTS_CASHFLOW, (_e, month: string) =>
    service.reports.getCashflow?.(month),
  );
  handleTrusted(IPC_CHANNELS.REPORTS_CALENDAR, (_e, month: string) =>
    service.reports.getCalendar?.(month),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_AGREEMENTS_LIST, () => service.housing.listAgreements());
  ipcMain.handle(IPC_CHANNELS.HOUSING_AGREEMENT_CREATE, (_e, input) =>
    service.housing.createAgreement(input),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_AGREEMENT_UPDATE, (_e, id: string, input) =>
    service.housing.updateAgreement(id, input),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_AGREEMENT_DELETE, (_e, id: string) =>
    service.housing.deleteAgreement?.(id),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_IMPORT_PRESETS, () =>
    service.housing.importRecommendedAgreements?.(),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_CHARGES_LIST, (_e, agreementId: string) =>
    service.housing.listChargeDefinitions(agreementId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_CHARGE_CREATE, (_e, input) =>
    service.housing.createChargeDefinition(input),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_CHARGE_UPDATE, (_e, id: string, patch: unknown) =>
    service.housing.updateChargeDefinition?.(id, HousingChargeUpdatePatchSchema.parse(patch)),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_CHARGE_DELETE, (_e, id: string) =>
    service.housing.deleteChargeDefinition?.(id),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_METER_READINGS_LIST, (_e, chargeDefinitionId: string) =>
    service.housing.listMeterReadings?.(chargeDefinitionId),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_METER_READING_RECORD, (_e, rawInput: unknown) =>
    service.housing.recordMeterReading?.(HousingMeterReadingSchema.parse(rawInput)),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_BILLS_LIST, (_e, agreementId: string) =>
    service.housing.listBills(agreementId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_BILL_CREATE, (_e, input) =>
    service.housing.createDraftBill(input),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_BILL_UPDATE, (_e, billId: string, patch: unknown) =>
    service.housing.updateBill?.(billId, HousingBillUpdatePatchSchema.parse(patch)),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_BILL_DELETE, (_e, billId: string) =>
    service.housing.deleteBill?.(billId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_BILL_ITEMS_LIST, (_e, billId: string) =>
    service.housing.listBillItems(billId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_BILL_ITEMS_REPLACE, (_e, billId: string, items) =>
    service.housing.replaceDraftBillItems(billId, items),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_BILL_ISSUE, (_e, billId: string) =>
    service.housing.issueBill(billId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_PAYMENTS_LIST, (_e, billId: string) =>
    service.housing.listPayments(billId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_PAYMENT_CREATE, (_e, input) =>
    service.housing.recordPayment(input),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_PAYMENT_ALLOCATE, (_e, rawInput: unknown) =>
    service.housing.allocatePayment?.(HousingPaymentAllocateSchema.parse(rawInput)),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_DEPOSITS_LIST, (_e, agreementId: string) =>
    service.housing.listDeposits(agreementId),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_DEPOSIT_CREATE, (_e, input) =>
    service.housing.createDeposit(input),
  );
  handleTrusted(IPC_CHANNELS.HOUSING_DEPOSIT_DELETE, (_e, id: string) =>
    service.housing.deleteDeposit?.(id),
  );
  ipcMain.handle(IPC_CHANNELS.HOUSING_PREPAID_RENT_APPLY, (_e, input) =>
    service.housing.applyPrepaidRentCredit(input),
  );
  handleTrusted(IPC_CHANNELS.MIGRATION_PREVIEW, () => service.migration?.previewLegacyCategories());
  handleTrusted(IPC_CHANNELS.MIGRATION_APPLY, (_e, rawDecisions: unknown) =>
    service.migration?.applyLegacyCategoryBatch(MigrationApplyDecisionSchema.parse(rawDecisions)),
  );
  handleTrusted(IPC_CHANNELS.MIGRATION_HOUSING_RECONCILIATION, () =>
    service.migration?.listHistoricalHousingReconciliation(),
  );

  ipcMain.handle(IPC_CHANNELS.AI_SUGGEST_CATEGORY, (_e, merchant: string, amountMinor: number) =>
    service.ai.suggestCategory(merchant, amountMinor),
  );
  ipcMain.handle(IPC_CHANNELS.AI_PARSE_NL, (_e, message: string) =>
    service.ai.parseNaturalLanguage(message),
  );
  ipcMain.handle(IPC_CHANNELS.AI_MONTHLY_SUMMARY, (_e, month: string) =>
    service.ai.generateMonthlySummary(month),
  );
  ipcMain.handle(IPC_CHANNELS.AI_CHAT, (_e, question: string) => service.ai.askChat(question));
  ipcMain.handle(IPC_CHANNELS.AI_OCR_RECEIPT, (_e, base64: string) => service.ocrReceipt(base64));
  handleTrusted(IPC_CHANNELS.AI_PARSE_SMS, (_e, rawText: string) =>
    service.ai.parseSmsAlert ? service.ai.parseSmsAlert(rawText) : null,
  );

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET_ALL, () => service.settings.getAll());
  ipcMain.handle(IPC_CHANNELS.SETTINGS_SET, (_e, key: string, value: string) =>
    service.settings.set(key, value),
  );
  ipcMain.handle(IPC_CHANNELS.LOCAL_DATA_CLEAR, () => service.localData.clear());

  ipcMain.handle(IPC_CHANNELS.SYNC_STATUS, () => service.sync.getStatus());
  ipcMain.handle(IPC_CHANNELS.SYNC_NOW, () => service.sync.syncNow());
  handleTrusted(IPC_CHANNELS.SYNC_DISMISS_WARNINGS, () => service.sync.dismissConflictWarnings?.());

  ipcMain.handle(IPC_CHANNELS.BACKUP_EXPORT, (_e, passphrase: string) =>
    service.exportEncryptedBackupBase64(passphrase),
  );
  handleTrusted(IPC_CHANNELS.BACKUP_VERIFY, (_e, payload: string, passphrase: string) =>
    service.backup.verifyBase64(payload, passphrase),
  );
  ipcMain.handle(IPC_CHANNELS.BACKUP_RESTORE, (_e, payload: string, passphrase: string) =>
    service.restoreEncryptedBackupBase64(payload, passphrase),
  );
  handleTrusted(IPC_CHANNELS.BACKUP_PICK_FOLDER, async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select Scheduled Encrypted Backup Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    const folder = result.canceled ? null : (result.filePaths[0] ?? null);
    if (folder) {
      await service.settings.set('scheduled_backup_dir', folder);
    }
    return folder;
  });
  handleTrusted(IPC_CHANNELS.BACKUP_RUN_SCHEDULED, async (_e, passphrase: string) => {
    const settings = await service.settings.getAll();
    const folder = settings.scheduled_backup_dir;
    if (!folder) return null;
    mkdirSync(folder, { recursive: true });
    const b64 = await service.exportEncryptedBackupBase64(passphrase);
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filePath = join(folder, `tallyo-backup-${ts}.tallyobak`);
    writeFileSync(filePath, b64, 'utf8');
    await service.settings.set('last_backup_exported_at', String(Date.now()));
    const files = readdirSync(folder)
      .filter((f) => f.startsWith('tallyo-backup-') && f.endsWith('.tallyobak'))
      .sort()
      .reverse();
    let prunedCount = 0;
    for (const oldFile of files.slice(7)) {
      unlinkSync(join(folder, oldFile));
      prunedCount += 1;
    }
    return { filePath, prunedCount };
  });
  handleTrusted(IPC_CHANNELS.BACKUP_SCHEDULE_SESSION, (_e, passphrase: string | null) => {
    if (passphrase === null) {
      dailyBackupScheduler.stop();
      return false;
    }
    dailyBackupScheduler.start(passphrase);
    return true;
  });
  handleTrusted(IPC_CHANNELS.BACKUP_SCHEDULE_STATUS, () => dailyBackupScheduler.isActive());

  ipcMain.handle(IPC_CHANNELS.AUTH_GET_STATE, () => service.auth.getState());
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_UP, (_e, email: string, password: string, name?: string) =>
    service.auth.signUp(email, password, name),
  );
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_IN, (_e, email: string, password: string) =>
    service.auth.signIn(email, password),
  );
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_OUT, () => service.auth.signOut());
  ipcMain.handle(IPC_CHANNELS.AUTH_FORGOT_PASSWORD, (_e, email: string) =>
    service.auth.requestPasswordReset?.(email),
  );
  ipcMain.handle(IPC_CHANNELS.AUTH_RESET_PASSWORD, (_e, token: string, newPassword: string) =>
    service.auth.resetPassword?.(token, newPassword),
  );
  handleTrusted(IPC_CHANNELS.AUTH_DEVICES_LIST, () => service.auth.listDevices());
  handleTrusted(IPC_CHANNELS.AUTH_DEVICE_RENAME, (_e, id: string, name: string) =>
    service.auth.renameDevice(id, name),
  );
  handleTrusted(IPC_CHANNELS.AUTH_DEVICE_REVOKE, (_e, id: string) => service.auth.revokeDevice(id));
  handleTrusted(IPC_CHANNELS.AUTH_SIGN_OUT_EVERYWHERE, () => service.auth.signOutEverywhere());
  handleTrusted(IPC_CHANNELS.AUTH_PAIRING_CREATE, (_e, oneTimeCode: string) =>
    service.auth.createPairingCode?.(oneTimeCode),
  );
  handleTrusted(IPC_CHANNELS.AUTH_PAIRING_VERIFY, (_e, qrText: string, code: string) =>
    service.auth.verifyPairingCode?.(qrText, code),
  );
}

async function createMainWindow(): Promise<BrowserWindow> {
  // Enforce strict Content Security Policy (CLAUDE.md security rule)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [buildDesktopCspHeader(app.isPackaged)],
      },
    });
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Tallyo',
    backgroundColor: '#1a120e',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });

  // Block external navigation and popups (QUALITY.md security checklist)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devOrigin = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
    try {
      if (devOrigin && new URL(targetUrl).origin === new URL(devOrigin).origin) return;
    } catch {
      // Malformed navigation targets are denied below.
    }
    event.preventDefault();
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    await win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    await win.loadURL(PACKAGED_RENDERER_URL);
  }

  return win;
}

function createTallyoTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inGoldMark = x >= 4 && x <= 11 && y >= 4 && y <= 11;
      // BGRA byte order expected by Electron nativeImage.createFromBitmap on Windows
      buf[idx] = inGoldMark ? 0x6a : 0x0e;
      buf[idx + 1] = inGoldMark ? 0xaf : 0x12;
      buf[idx + 2] = inGoldMark ? 0xd4 : 0x1a;
      buf[idx + 3] = 0xff;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

let activeService: DesktopBackendService | null = null;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
const dailyBackupScheduler = new DailyBackupScheduler(
  async (passphrase) => {
    if (!activeService) return;
    const settings = await activeService.settings.getAll();
    const folder = settings.scheduled_backup_dir;
    if (!folder) throw new Error('Choose a scheduled backup folder first.');
    mkdirSync(folder, { recursive: true });
    const payload = await activeService.exportEncryptedBackupBase64(passphrase);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    writeFileSync(join(folder, `tallyo-backup-${timestamp}.tallyobak`), payload, 'utf8');
    await activeService.settings.set('last_backup_exported_at', String(Date.now()));
    const backups = readdirSync(folder)
      .filter((name) => name.startsWith('tallyo-backup-') && name.endsWith('.tallyobak'))
      .sort()
      .reverse();
    for (const oldBackup of backups.slice(7)) unlinkSync(join(folder, oldBackup));
  },
  (error) => console.error('Scheduled backup failed:', sanitizeErrorForReporting(error)),
);

async function showWindowAndQuickAdd(): Promise<void> {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = await createMainWindow();
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send(IPC_CHANNELS.ON_OPEN_QUICK_ADD);
}

app
  .whenReady()
  .then(async () => {
    const rendererTarget =
      app.isPackaged || !process.env.VITE_DEV_SERVER_URL ? PACKAGED_RENDERER_URL : undefined;
    const acquired = hardenElectronApp(app, session.defaultSession, {
      openExternal: (url) => shell.openExternal(url),
      packagedRendererTarget: rendererTarget,
    });
    if (!acquired) {
      app.quit();
      return;
    }

    const distRootDir = join(__dirname, '../../dist');
    protocol.handle('app', async (request) => {
      const targetPath = resolveAppDistFilePath(request.url, distRootDir);
      if (!targetPath) {
        return new Response('Forbidden', { status: 403 });
      }
      try {
        const bytes = await readFile(targetPath);
        const contentType = getStaticMimeType(targetPath);
        const headers: Record<string, string> = { 'Content-Type': contentType };
        if (contentType.startsWith('text/html')) {
          headers['Content-Security-Policy'] = buildDesktopCspHeader(app.isPackaged);
        }
        return new Response(bytes, { status: 200, headers });
      } catch {
        return new Response('Not Found', { status: 404 });
      }
    });

    const notifySystemLock = () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.ON_SYSTEM_LOCK);
      }
    };
    powerMonitor.on('lock-screen', notifySystemLock);
    powerMonitor.on('suspend', notifySystemLock);

    if (!app.isPackaged && !process.env.TALLYO_API_URL) {
      const envCandidates = [
        resolve(process.cwd(), '.env.local'),
        resolve(__dirname, '../../../.env.local'),
        resolve(__dirname, '../../../../.env.local'),
      ];
      for (const candidate of envCandidates) {
        if (existsSync(candidate)) {
          process.loadEnvFile(candidate);
          break;
        }
      }
    }
    const userDataDir = app.getPath('userData');
    const vaultPath = join(userDataDir, 'tallyo.vault');
    const keychain = createProtectedKeychainProvider(
      join(userDataDir, 'keychain.json'),
      safeStorage,
    );

    while (!activeService) {
      try {
        activeService = await createDesktopBackendService({
          vaultPath,
          keychain,
          packaged: app.isPackaged,
          serverBaseUrl: resolveDesktopApiUrl(process.env.TALLYO_API_URL, app.isPackaged),
        });
      } catch (err) {
        console.error('Desktop startup failed:', sanitizeErrorForReporting(err));
        const recovery = describeStartupFailure(err);
        const buttons = recovery.canStartFreshVault
          ? ['Retry', 'Open Vault Folder', 'Preserve Vault & Recover', 'Quit']
          : ['Retry', 'Open Vault Folder', 'Quit'];
        const { response } = await dialog
          .showMessageBox({
            type: 'error',
            title: 'Tallyo could not start',
            message: recovery.message,
            detail: recovery.detail,
            buttons,
            defaultId: 0,
            cancelId: buttons.length - 1,
          })
          .catch(() => ({ response: buttons.length - 1 }));

        const chosen = buttons[response] ?? 'Quit';
        if (chosen === 'Retry') {
          continue;
        }
        if (chosen === 'Open Vault Folder') {
          if (existsSync(vaultPath)) shell.showItemInFolder(vaultPath);
          else await shell.openPath(userDataDir);
          continue;
        }
        if (chosen === 'Preserve Vault & Recover') {
          await archiveVaultForRecovery({ vaultPath, keychain });
          continue;
        }
        app.quit();
        return;
      }
    }

    registerIpcHandlers(activeService);
    mainWindow = await createMainWindow();
    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    tray = new Tray(createTallyoTrayIcon());
    tray.setToolTip('Tallyo — Ctrl+Alt+N to Quick Add');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Quick Add Expense (Ctrl+Alt+N)', click: () => void showWindowAndQuickAdd() },
        {
          label: 'Show Tallyo',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              if (mainWindow.isMinimized()) mainWindow.restore();
              mainWindow.show();
              mainWindow.focus();
            }
          },
        },
        { type: 'separator' },
        { label: 'Quit Tallyo', click: () => app.quit() },
      ]),
    );
    tray.on('double-click', () => void showWindowAndQuickAdd());

    globalShortcut.register('CommandOrControl+Alt+N', () => {
      void showWindowAndQuickAdd();
    });

    if (app.isPackaged) {
      const { default: electronUpdater } = await import('electron-updater');
      await checkDesktopUpdatesSafely(electronUpdater.autoUpdater, {
        feedUrl: 'https://github.com/Likinesh/tallyo',
        onError: (err) =>
          console.error('Auto-update check failed:', sanitizeErrorForReporting(err)),
      });
    }
  })
  .catch((err) => {
    console.error('Fatal Electron bootstrap failure:', sanitizeErrorForReporting(err));
    app.quit();
  });

app.on('will-quit', () => {
  dailyBackupScheduler.stop();
  globalShortcut.unregisterAll();
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

let shutdownStarted = false;
app.on('before-quit', (event) => {
  if (shutdownStarted || !activeService) return;
  event.preventDefault();
  shutdownStarted = true;
  void activeService
    .close()
    .catch((err) => {
      console.error('Desktop shutdown persistence failed:', sanitizeErrorForReporting(err));
    })
    .finally(() => app.quit());
});
