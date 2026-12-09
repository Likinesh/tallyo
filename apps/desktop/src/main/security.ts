import type { App, IpcMainInvokeEvent, Session } from 'electron';

const ALLOWED_EXTERNAL_ORIGINS = new Set(['https://tallyo-livid.vercel.app']);

/** Validate whether a renderer frame URL originates from Tallyo's packaged bundle or local dev server (SEC-1 / SEC-2). */
export function isTrustedRendererUrl(url: string, devOrigin?: string): boolean {
  if (!url) return false;
  if (url.startsWith('file:///')) return true;
  if (url.startsWith('http://localhost:') || url.startsWith('http://127.0.0.1:')) {
    return true;
  }
  if (devOrigin && url.startsWith(devOrigin)) {
    return true;
  }
  return false;
}

/** Throw if an Electron IPC call arrives from an untrusted webContents origin (SEC-2). */
export function assertTrustedSender(event: IpcMainInvokeEvent, devOrigin?: string): void {
  const frameUrl = event.senderFrame?.url ?? '';
  if (!isTrustedRendererUrl(frameUrl, devOrigin)) {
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
