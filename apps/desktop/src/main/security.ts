import type { App, IpcMainInvokeEvent, Session } from 'electron';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWED_EXTERNAL_ORIGINS = new Set(['https://tallyo-livid.vercel.app']);
const PRODUCTION_API_URL = 'https://tallyo-livid.vercel.app';
const LOCK_STATE_CHANNEL = 'tallyo:app:lockState';

export type StartupFailureKind = 'protected-storage' | 'vault-recovery' | 'unknown';

/** Convert startup failures into safe, actionable messages without exposing raw vault errors. */
export function describeStartupFailure(error: unknown): {
  kind: StartupFailureKind;
  message: string;
  detail: string;
} {
  const text = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (text.includes('secure os storage') || text.includes('safestorage')) {
    return {
      kind: 'protected-storage',
      message: 'Secure OS storage is unavailable.',
      detail:
        'Tallyo did not write or clear your local vault. Restore OS credential storage, then restart Tallyo.',
    };
  }
  if (
    text.includes('auth tag') ||
    text.includes('authentication tag') ||
    text.includes('corrupt') ||
    text.includes('migration') ||
    text.includes('sqlite')
  ) {
    return {
      kind: 'vault-recovery',
      message: 'Your local vault could not be opened safely.',
      detail:
        'Tallyo did not overwrite it. Restore from an encrypted backup or keep the vault file for recovery.',
    };
  }
  return {
    kind: 'unknown',
    message: 'Tallyo could not start safely.',
    detail:
      'Your local vault was not cleared. Restart Tallyo and try again or restore an encrypted backup.',
  };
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
  options?: { openExternal?: (url: string) => Promise<void> | void },
): boolean {
  if (!electronApp.requestSingleInstanceLock()) {
    return false;
  }

  defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  defaultSession.setPermissionCheckHandler(() => false);

  electronApp.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, targetUrl) => {
      if (!isTrustedRendererUrl(targetUrl, process.env.VITE_DEV_SERVER_URL)) {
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
