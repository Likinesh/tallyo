import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  session,
  Tray,
} from 'electron';
import type { KeychainProvider } from '@tallyo/db/node';
import { sanitizeErrorForReporting } from '@tallyo/ui';
import { IPC_CHANNELS, ImportCsvArgsSchema, ImportCsvCustomArgsSchema } from '../shared/ipc.js';
import { createDesktopBackendService, type DesktopBackendService } from './bridge-service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function createElectronKeychainProvider(keyFilePath: string): KeychainProvider {
  const readStore = (): Record<string, string> => {
    if (!existsSync(keyFilePath)) return {};
    return JSON.parse(readFileSync(keyFilePath, 'utf8')) as Record<string, string>;
  };

  return {
    async getKey(alias) {
      const store = readStore();
      const encoded = store[alias];
      if (!encoded) return null;
      const buf = Buffer.from(encoded, 'base64');
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(buf);
      }
      return buf.toString('utf8');
    },
    async setKey(alias, hexKey) {
      mkdirSync(dirname(keyFilePath), { recursive: true });
      const store = readStore();
      const encrypted = safeStorage.isEncryptionAvailable()
        ? safeStorage.encryptString(hexKey)
        : Buffer.from(hexKey, 'utf8');
      store[alias] = encrypted.toString('base64');
      writeFileSync(keyFilePath, JSON.stringify(store), 'utf8');
    },
    async deleteKey(alias) {
      const store = readStore();
      const next = Object.fromEntries(Object.entries(store).filter(([k]) => k !== alias));
      mkdirSync(dirname(keyFilePath), { recursive: true });
      writeFileSync(keyFilePath, JSON.stringify(next), 'utf8');
    },
  };
}

function registerIpcHandlers(service: DesktopBackendService): void {
  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_LIST, (_e, includeArchived?: boolean) =>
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

  ipcMain.handle(IPC_CHANNELS.RECURRING_LIST, () => service.recurring.list());
  ipcMain.handle(IPC_CHANNELS.RECURRING_CREATE, (_e, input) => service.recurring.create(input));
  ipcMain.handle(IPC_CHANNELS.RECURRING_DELETE, (_e, id: string) =>
    service.recurring.softDelete(id),
  );
  ipcMain.handle(IPC_CHANNELS.RECURRING_GENERATE, (_e, upToDate?: string) =>
    service.recurring.generateDue(upToDate),
  );

  ipcMain.handle(IPC_CHANNELS.GOALS_LIST, () => service.goals.listWithProgress());
  ipcMain.handle(IPC_CHANNELS.GOALS_CREATE, (_e, input) => service.goals.create(input));
  ipcMain.handle(IPC_CHANNELS.GOALS_CONTRIBUTE, (_e, id: string, deltaMinor: number) =>
    service.goals.contribute(id, deltaMinor),
  );

  ipcMain.handle(IPC_CHANNELS.REPORTS_DASHBOARD, (_e, month: string) =>
    service.reports.getDashboard(month),
  );
  ipcMain.handle(IPC_CHANNELS.REPORTS_CANVAS, (_e, scopeMonth?: string) =>
    service.reports.getCanvas(scopeMonth),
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

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET_ALL, () => service.settings.getAll());
  ipcMain.handle(IPC_CHANNELS.SETTINGS_SET, (_e, key: string, value: string) =>
    service.settings.set(key, value),
  );

  ipcMain.handle(IPC_CHANNELS.SYNC_STATUS, () => service.sync.getStatus());
  ipcMain.handle(IPC_CHANNELS.SYNC_NOW, () => service.sync.syncNow());

  ipcMain.handle(IPC_CHANNELS.BACKUP_EXPORT, (_e, passphrase: string) =>
    service.exportEncryptedBackupBase64(passphrase),
  );
  ipcMain.handle(IPC_CHANNELS.BACKUP_RESTORE, (_e, payload: string, passphrase: string) =>
    service.restoreEncryptedBackupBase64(payload, passphrase),
  );

  ipcMain.handle(IPC_CHANNELS.AUTH_GET_STATE, () => service.auth.getState());
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_UP, (_e, email: string, password: string, name?: string) =>
    service.auth.signUp(email, password, name),
  );
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_IN, (_e, email: string, password: string) =>
    service.auth.signIn(email, password),
  );
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_OUT, () => service.auth.signOut());
}

async function createMainWindow(): Promise<BrowserWindow> {
  // Enforce strict Content Security Policy (CLAUDE.md security rule)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:* https://*.vercel.app;",
        ],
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
    },
  });

  // Block external navigation and popups (QUALITY.md security checklist)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devOrigin = process.env.VITE_DEV_SERVER_URL;
    if (devOrigin && targetUrl.startsWith(devOrigin)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    await win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    await win.loadFile(join(__dirname, '../../dist/index.html'));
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
    if (!process.env.TALLYO_API_URL) {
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
    const keychain = createElectronKeychainProvider(join(userDataDir, 'keychain.json'));

    activeService = await createDesktopBackendService({
      vaultPath,
      keychain,
      serverBaseUrl: process.env.TALLYO_API_URL ?? 'https://tallyo-livid.vercel.app',
    });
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
      electronUpdater.autoUpdater.checkForUpdatesAndNotify().catch((err) => {
        console.error('Auto-update check failed:', sanitizeErrorForReporting(err));
      });
    }
  })
  .catch((err) => {
    console.error('Desktop startup failed:', sanitizeErrorForReporting(err));
    app.quit();
  });

app.on('will-quit', () => {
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

app.on('before-quit', () => {
  if (activeService) {
    void activeService.close();
  }
});
