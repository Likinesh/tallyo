import type { App, IpcMainInvokeEvent, Session } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { DatabaseKeyError } from '@tallyo/core';
import type { KeychainProvider } from '@tallyo/db/node';

const EncryptedKeyStoreSchema = z.record(z.string(), z.string());

/** Minimal OS safeStorage interface needed for sealed Desktop keychain persistence. */
export interface ProtectedStorageAdapter {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

/** Fail-closed KeychainProvider backed by OS safeStorage; refuses startup without plaintext fallback (T6.5). */
export function createProtectedKeychainProvider(
  keyFilePath: string,
  storage: ProtectedStorageAdapter,
): KeychainProvider {
  const requireProtectedStorage = (): void => {
    if (!storage.isEncryptionAvailable()) {
      throw new DatabaseKeyError(
        'Secure OS storage is unavailable. Tallyo will not store encryption keys in plaintext.',
      );
    }
  };

  const readStore = (): Record<string, string> => {
    if (!existsSync(keyFilePath)) return {};
    try {
      const parsedJson = JSON.parse(readFileSync(keyFilePath, 'utf8')) as unknown;
      return EncryptedKeyStoreSchema.parse(parsedJson);
    } catch (err) {
      throw new DatabaseKeyError(
        'OS keychain store is corrupted. Restore from your encrypted backup or reconnect OS credential storage.',
        err,
      );
    }
  };

  return {
    async getKey(alias) {
      requireProtectedStorage();
      const store = readStore();
      const encoded = store[alias];
      if (!encoded) return null;
      try {
        return storage.decryptString(Buffer.from(encoded, 'base64'));
      } catch (err) {
        throw new DatabaseKeyError(
          'Unable to decrypt stored key with OS credential storage. Restore from your encrypted backup.',
          err,
        );
      }
    },
    async setKey(alias, hexKey) {
      requireProtectedStorage();
      mkdirSync(dirname(keyFilePath), { recursive: true });
      const store = readStore();
      store[alias] = storage.encryptString(hexKey).toString('base64');
      writeFileSync(keyFilePath, JSON.stringify(store), 'utf8');
    },
    async deleteKey(alias) {
      requireProtectedStorage();
      if (!existsSync(keyFilePath)) return;
      const store = readStore();
      const next = Object.fromEntries(Object.entries(store).filter(([k]) => k !== alias));
      mkdirSync(dirname(keyFilePath), { recursive: true });
      writeFileSync(keyFilePath, JSON.stringify(next), 'utf8');
    },
  };
}

const ALLOWED_EXTERNAL_ORIGINS = new Set(['https://tallyo-livid.vercel.app']);
const PRODUCTION_API_URL = 'https://tallyo-livid.vercel.app';
const LOCK_STATE_CHANNEL = 'tallyo:app:lockState';
export const PACKAGED_RENDERER_ORIGIN = 'app://tallyo';
export const PACKAGED_RENDERER_URL = 'app://tallyo/index.html';

/** Build strict Desktop Content-Security-Policy header value. */
export function buildDesktopCspHeader(packaged: boolean): string {
  const devConnectSource = packaged ? '' : ' http://localhost:3000 http://127.0.0.1:3000';
  return `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://tallyo-livid.vercel.app${devConnectSource}; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none';`;
}

export type StartupFailureKind =
  'protected-storage' | 'missing-key' | 'migration' | 'vault-recovery' | 'unknown';

/** Convert startup failures into safe, actionable messages without exposing raw vault errors. */
export function describeStartupFailure(error: unknown): {
  kind: StartupFailureKind;
  message: string;
  detail: string;
  canStartFreshVault: boolean;
} {
  const text = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (text.includes('secure os storage') || text.includes('safestorage')) {
    return {
      kind: 'protected-storage',
      message: 'Secure OS storage is unavailable.',
      detail:
        'Tallyo did not write or clear your local vault. Restore OS credential storage, then click Retry.',
      canStartFreshVault: false,
    };
  }
  if (text.includes('not found in the os keychain') || text.includes('keychain')) {
    return {
      kind: 'missing-key',
      message: 'Vault encryption key is missing.',
      detail:
        'Your encrypted vault exists on disk, but its key is missing from OS credential storage. Retry after restoring your keychain, or preserve this vault and start fresh to restore from an encrypted backup.',
      canStartFreshVault: true,
    };
  }
  if (text.includes('migration') || text.includes('foreign key') || text.includes('sqlite')) {
    return {
      kind: 'migration',
      message: 'Local database upgrade could not finish.',
      detail:
        'Tallyo kept your original vault untouched. Retry or preserve it as a recovery backup and restore from your latest .tallyobak file.',
      canStartFreshVault: true,
    };
  }
  if (
    text.includes('auth tag') ||
    text.includes('authentication tag') ||
    text.includes('corrupt')
  ) {
    return {
      kind: 'vault-recovery',
      message: 'Your local vault could not be opened safely.',
      detail:
        'Tallyo did not overwrite it. Open the vault folder to keep a copy, or preserve it and start a clean vault to restore an encrypted backup.',
      canStartFreshVault: true,
    };
  }
  return {
    kind: 'unknown',
    message: 'Tallyo could not start safely.',
    detail:
      'Your local vault was not cleared. Click Retry or start fresh while preserving your old vault for recovery.',
    canStartFreshVault: true,
  };
}

/** Preserve an unopenable vault file as a timestamped .bak copy and reset its alias for clean recovery (T6.11). */
export async function archiveVaultForRecovery(params: {
  vaultPath: string;
  keyAlias?: string;
  keychain: KeychainProvider;
  nowMs?: number;
}): Promise<{ archivedPath: string | null }> {
  const keyAlias = params.keyAlias ?? 'tallyo.local_db.master_key';
  let archivedPath: string | null = null;
  if (existsSync(params.vaultPath)) {
    const stamp = Math.max(0, Math.floor(params.nowMs ?? Date.now()));
    archivedPath = `${params.vaultPath}.recovery-${stamp}.bak`;
    renameSync(params.vaultPath, archivedPath);
  }
  await params.keychain.deleteKey(keyAlias);
  return { archivedPath };
}

/** Reject all data IPC while the renderer lock is active; only lock-state changes remain available. */
export function assertRendererVaultUnlocked(locked: boolean, channel: string): void {
  if (locked && channel !== LOCK_STATE_CHANNEL) {
    throw new Error('Tallyo is locked. Unlock the app before accessing ledger data.');
  }
}

/** Reject insecure or unapproved API endpoints, with localhost permitted only in development. */
export function resolveDesktopApiUrl(rawUrl: string | undefined, packaged: boolean): string {
  const candidate = packaged ? PRODUCTION_API_URL : (rawUrl ?? 'http://localhost:3000');
  try {
    const parsed = new URL(candidate);
    const trustedProduction = parsed.origin === PRODUCTION_API_URL;
    const trustedDevelopment =
      !packaged &&
      parsed.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if ((!trustedProduction && !trustedDevelopment) || parsed.username || parsed.password) {
      throw new Error('Desktop API endpoint is not approved.');
    }
    return parsed.origin;
  } catch {
    throw new Error('Desktop API endpoint is not approved.');
  }
}

/** Validate whether a renderer frame URL originates from Tallyo's packaged bundle or local dev server (SEC-1 / SEC-2). */
export function isTrustedRendererUrl(
  url: string,
  devOrigin?: string,
  packagedRendererPath?: string,
): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (packagedRendererPath && packagedRendererPath.startsWith('app://')) {
      return (
        parsed.protocol === 'app:' &&
        parsed.hostname === 'tallyo' &&
        parsed.port === '' &&
        !parsed.username &&
        !parsed.password &&
        parsed.pathname === '/index.html'
      );
    }
    if (packagedRendererPath && parsed.protocol === 'file:') {
      const actualPath = resolve(fileURLToPath(parsed));
      const expectedPath = resolve(packagedRendererPath);
      return process.platform === 'win32'
        ? actualPath.toLowerCase() === expectedPath.toLowerCase()
        : actualPath === expectedPath;
    }
    if (!devOrigin || parsed.origin !== new URL(devOrigin).origin) return false;
    return parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

/** Resolve an app://tallyo/ asset URL strictly inside the bundled dist directory, blocking traversal. */
export function resolveAppDistFilePath(requestUrl: string, distRootDir: string): string | null {
  try {
    if (requestUrl.includes('..') || requestUrl.includes('\\')) return null;
    const parsed = new URL(requestUrl);
    if (parsed.protocol !== 'app:' || parsed.hostname !== 'tallyo') return null;
    const decoded = decodeURIComponent(parsed.pathname);
    if (decoded.includes('\0') || decoded.includes('\\')) return null;
    const segments = decoded.split('/');
    if (segments.some((seg) => seg === '..')) return null;
    const relativePath =
      decoded === '/' || decoded === '' ? 'index.html' : decoded.replace(/^\/+/, '');
    const normalizedRoot = resolve(distRootDir);
    const candidate = resolve(normalizedRoot, relativePath);
    const rootWithSep = normalizedRoot.endsWith(sep) ? normalizedRoot : `${normalizedRoot}${sep}`;
    const candidateLower = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
    const rootLower = process.platform === 'win32' ? rootWithSep.toLowerCase() : rootWithSep;
    const exactRootIndex = resolve(normalizedRoot, 'index.html');
    const matchesExact =
      process.platform === 'win32'
        ? candidateLower === exactRootIndex.toLowerCase()
        : candidate === exactRootIndex;
    if (!matchesExact && !candidateLower.startsWith(rootLower)) return null;
    return candidate;
  } catch {
    return null;
  }
}

/** Return the Content-Type MIME header for bundled desktop renderer assets. */
export function getStaticMimeType(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'text/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.woff2':
      return 'font/woff2';
    case '.woff':
      return 'font/woff';
    case '.ttf':
      return 'font/ttf';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.json':
      return 'application/json; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

/** Throw if an Electron IPC call arrives from an untrusted webContents origin (SEC-2). */
export function assertTrustedSender(
  event: IpcMainInvokeEvent,
  devOrigin?: string,
  packagedRendererPath?: string,
): void {
  const frameUrl = event.senderFrame?.url ?? '';
  if (
    !event.senderFrame ||
    event.senderFrame !== event.sender.mainFrame ||
    !isTrustedRendererUrl(frameUrl, devOrigin, packagedRendererPath)
  ) {
    throw new Error('Untrusted IPC sender origin');
  }
}

/** Determine whether an external URL may be launched in the OS browser via shell.openExternal. */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_EXTERNAL_ORIGINS.has(parsed.origin);
  } catch {
    return false;
  }
}

/** Apply global Electron hardening: single-instance lock, default permission deny, webview block (SEC-1). */
export function hardenElectronApp(
  electronApp: App,
  defaultSession: Session,
  options?: {
    openExternal?: (url: string) => Promise<void> | void;
    packagedRendererTarget?: string;
  },
): boolean {
  if (!electronApp.requestSingleInstanceLock()) {
    return false;
  }

  defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  defaultSession.setPermissionCheckHandler(() => false);

  electronApp.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, targetUrl) => {
      if (
        !isTrustedRendererUrl(
          targetUrl,
          process.env.VITE_DEV_SERVER_URL,
          options?.packagedRendererTarget,
        )
      ) {
        event.preventDefault();
      }
    });
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url) && options?.openExternal) {
        void options.openExternal(url);
      }
      return { action: 'deny' };
    });
  });

  return true;
}

/** Validate desktop auto-update HTTPS GitHub feed and run update check safely without crashing (T6.9). */
export async function checkDesktopUpdatesSafely(
  autoUpdater: {
    autoDownload?: boolean;
    checkForUpdatesAndNotify: () => Promise<unknown>;
  },
  options?: { feedUrl?: string; onError?: (err: unknown) => void },
): Promise<{ checked: boolean; errorMessage: string | null }> {
  if (options?.feedUrl) {
    let parsed: URL;
    try {
      parsed = new URL(options.feedUrl);
    } catch {
      const err = new Error('Auto-update feed URL is invalid.');
      options.onError?.(err);
      return { checked: false, errorMessage: err.message };
    }
    if (
      parsed.protocol !== 'https:' ||
      (parsed.hostname !== 'github.com' && !parsed.hostname.endsWith('.githubusercontent.com'))
    ) {
      const err = new Error('Auto-update feed must use HTTPS on github.com.');
      options.onError?.(err);
      return { checked: false, errorMessage: err.message };
    }
  }

  autoUpdater.autoDownload = false;
  try {
    await autoUpdater.checkForUpdatesAndNotify();
    return { checked: true, errorMessage: null };
  } catch (err) {
    options?.onError?.(err);
    return {
      checked: false,
      errorMessage: err instanceof Error ? err.message : 'Auto-update check failed.',
    };
  }
}
