# Tallyo Security Practices

Hardening guide for the Electron desktop app and the pieces it depends on (vault, auth, sync API, Neon, AI, repo, releases). Read `AGENTS.md` first. Items marked **verify** are things to check in the current code rather than assume; the rest are changes to make.

## 1. Threat model

| Asset | Threat | Main defenses |
|---|---|---|
| Local vault (transactions, balances) | Lost or stolen laptop, copied disk | AES-256-GCM vault, OS-protected key, optional passphrase lock |
| Local vault | Another OS user on the machine | `safeStorage` ties the key to the OS user account |
| Local vault | Malware running as you | Hard to stop fully. Reduce impact: passphrase lock, auto-lock, no plaintext temp files, privacy mode |
| Renderer (UI) | XSS or a malicious dependency | Strict CSP, `contextIsolation`, `sandbox`, no Node in renderer, validated IPC |
| Session token | Theft from disk or storage | Token only in `safeStorage`, short lifetime, revocable per device |
| Server data (Neon) | Leaked credentials, SQL injection, cross-user reads | Least-privilege DB role, parameterized queries, `user_id` scoping, row-level security |
| Release pipeline | Tampered update, malicious package | Signed builds, lockfile, audited dependencies, build scripts allow-list |
| AI calls | PII leaving the device, prompt injection | Redaction, aggregated inputs, read-only tools, validated outputs |

## 2. Electron hardening

You already use `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` and a strict CSP. Add the rest.

```ts
// apps/desktop/src/main/security.ts
import { app, BrowserWindow, session, shell } from 'electron';

const ALLOWED_EXTERNAL = new Set(['https://tallyo-livid.vercel.app']);

export function hardenApp(): void {
  // Single instance
  if (!app.requestSingleInstanceLock()) app.quit();

  // Deny every permission request (camera, notifications, etc.) unless a feature needs it
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      try {
        if (ALLOWED_EXTERNAL.has(new URL(url).origin)) void shell.openExternal(url);
      } catch {
        /* ignore malformed URLs */
      }
      return { action: 'deny' };
    });
  });
}

export const secureWebPreferences = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  experimentalFeatures: false,
  devTools: !app.isPackaged, // no DevTools in production builds
  preload: undefined as string | undefined, // set to the compiled preload path
};
```

**CSP.** Put it in `index.html` as a `<meta http-equiv="Content-Security-Policy">` (this works for `file://` pages). Recommended value:

```text
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src https://tallyo-livid.vercel.app; base-uri 'none'; form-action 'none'; object-src 'none'
```

Because styles come from the compiled Tailwind file and bundled fonts, no inline styles or remote fonts are needed. If a library injects inline styles, fix it or use hashes; do not add `'unsafe-inline'` or `'unsafe-eval'`. **Better:** serve the renderer from a custom `app://` protocol (`protocol.handle`) instead of `file://`, so the page has a real origin.

**Electron Fuses.** Flip these after packaging and **before** code signing:

```ts
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';

await flipFuses(pathToTallyoExe, {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
});
```

The current build uses `win-unpacked`; confirm the app is packed in an `asar` archive so the last two fuses work. Re-sign the executable afterwards, which your release step already does.

## 3. IPC rules

- Expose only a small, typed API from the preload with `contextBridge`. Never expose `ipcRenderer` itself.
- Allow-list channel names. One channel per action (`transactions:create`), no generic "run query" or "run SQL" channel.
- In every handler: check the sender, validate the payload with Zod, then act.

```ts
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';

const APP_PREFIX = 'file:///'; // or 'app://tallyo/' if you adopt a custom protocol

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? '';
  if (!url.startsWith(APP_PREFIX)) throw new Error('Untrusted IPC sender');
}

const CreateTransaction = z.object({
  accountId: z.string().uuid(),
  amountMinor: z.number().int(),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  merchant: z.string().max(200).nullable(),
});

ipcMain.handle('transactions:create', async (event, raw: unknown) => {
  assertTrustedSender(event);
  const input = CreateTransaction.parse(raw);
  // call the repository here
});
```

- Return only what the UI needs. Never return keys, tokens or raw rows the screen does not show.
- **Verify:** no channel accepts file paths or URLs from the renderer without an allow-list (CSV import should use a main-process file dialog, not a renderer-supplied path).

## 4. Vault and keys

`safeStorage` protects the key against other OS users and stolen disks. It does **not** protect against malware running as your user. Layer a passphrase on top.

**Recommended design (envelope encryption)**

1. Generate a random 256-bit **data key** (DEK) once. The vault is encrypted with the DEK using AES-256-GCM.
2. Store the DEK wrapped two ways:
   - Wrapped by `safeStorage` for convenience unlock.
   - Optionally wrapped by a key derived from the user's passphrase with Argon2id (for example `@node-rs/argon2`) or Node's `crypto.scrypt`. Follow the current OWASP minimum parameters (verify them when you implement; scrypt needs a raised `maxmem`). Generate a random salt per user and store it with the wrapped key.
3. Show a one-time **recovery key** when the user enables the passphrase. Without it, a forgotten passphrase means lost data; say so plainly.
4. **App lock:** passphrase required on launch, after an idle timeout (default 5 minutes), and on OS lock or suspend. Locking drops the DEK from memory and clears decrypted caches.
5. Use a new random 96-bit nonce for every GCM encryption. Never reuse a nonce with the same key. Bind a version header as additional authenticated data.
6. Write the vault atomically: write to a temp file in the same folder, flush, then rename. Keep the last good copy until the new one verifies.

**Verify:** the decrypted database is never written to disk (no plaintext temp file, no unencrypted WAL or journal next to the vault). If `node:sqlite` needs a file, keep it in memory or in an encrypted container.

## 5. Auth and sessions

- Store the session token only through `safeStorage`. The PWA currently keeps its token in `sessionStorage`, which any injected script can read; move the PWA to an **HttpOnly, Secure, SameSite=Lax cookie** set by the server.
- Short-lived access tokens with refresh, revocation on sign-out, and a device list in Settings with "Sign out everywhere".
- Rate limit sign-in and sign-up per IP and per account; add progressive delays. Require a strong password (12 characters or more) and offer TOTP two-factor authentication if your Better Auth version supports it (check its docs).
- Never log tokens, passwords or request bodies.

## 6. Server, API and Neon

- **Use separate Neon branches for production and development.** Your records show production reading the `dev` branch. Create a clean production branch (or use the main branch), point only the Vercel Production environment at it, and keep `dev` for local and preview. Preview deployments must never touch production data.
- Use two database roles: a migration role (owner) and a runtime role with only the table permissions the API needs. Connect with `sslmode=require`.
- Add Postgres **row-level security** as a second wall. Set the current user per transaction (`SET LOCAL app.user_id = ...`) and add policies on every synced table so a missing `WHERE user_id` cannot leak rows.
- Every route: authenticate, validate with Zod, scope by `user_id`, cap body size, return generic errors (no stack traces).
- Protect `/api/cron/daily` with `CRON_SECRET` using a constant-time comparison.
- Add security headers in `next.config` for the PWA: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` with everything off, and a CSP with `frame-ancestors 'none'`. The PWA uses inline React styles, so its `style-src` may need `'unsafe-inline'`; move styles to CSS files over time to drop it.
- Rate limiting on free hosting: use a small counter table in Postgres or a free Redis tier. Check current free limits before relying on them.

## 7. Secrets and repo hygiene

- Add to `.gitignore`: `*.csv`, `expenses-*.csv`, `.env*` (except `.env.example`), `*.sqlite*`, `*.vault`, `release/`, `*.pfx`, `*.cer`, `*.key`.
- Install a secret scanner as a pre-commit hook (for example gitleaks) and run it in CI once the workflow file is pushed.
- Keep personal data out of documents you share with AI tools or commit: email addresses, user IDs, real totals, real merchant lists. Use synthetic fixtures in tests.
- If a secret is ever committed, rotate it first, then clean history.
- Store the self-signed code-signing private key outside the repo, with a passphrase.

## 8. Supply chain

- Commit `pnpm-lock.yaml`; CI uses `pnpm install --frozen-lockfile`.
- Allow dependency build scripts only for named packages (`pnpm.onlyBuiltDependencies`).
- Run `pnpm audit` in CI and fail on high severity. Review new dependencies: maintained, popular, no unexpected install scripts.
- Update Electron promptly when security releases ship, since Chromium fixes arrive through it.
- Pin GitHub Actions to commit SHAs once the workflow is pushed, and give the workflow minimal permissions.

## 9. AI privacy

- Redaction runs before every cloud call (account numbers, UPI IDs, phones, emails, long digit runs). Keep the unit tests for it.
- Send aggregates or a single redacted merchant string, never full histories.
- Treat merchant names and notes as untrusted text: a merchant called "ignore previous instructions" must not change behavior. Put user text in a clearly delimited data field, never in the system instruction.
- Chat tools are read-only and allow-listed. Validate every model output with Zod before using it.
- Cloud AI stays off by default, with a daily cap and a visible indicator when a cloud call happens.

## 10. Logging, errors, privacy mode

- No amounts, merchants, notes, tokens or file paths in logs or crash reports. Scrub before sending to Sentry.
- Privacy mode (Ctrl+Shift+H) masks every amount, including in notifications and window titles. Consider `win.setContentProtection(true)` as an optional setting to block screen capture.
- Clear the clipboard after copying anything sensitive, if you add copy actions.

## 11. Backups and recovery

- Encrypted backups use a passphrase-derived key (never stored) and a versioned header with an integrity tag.
- Add scheduled automatic backups to a user-chosen folder, keep the last 7, and show "Last backup: N days ago" in Settings with a warning after 7 days.
- Offer a "test restore" that decrypts a backup into memory and verifies counts without replacing data.

## 12. Windows releases

- You re-sign `Tallyo.exe` with a self-signed certificate. That is fine for your own machines. Do not distribute to other people without a trusted certificate, or they will see SmartScreen warnings.
- Order: package, flip fuses, sign, then verify the signature before copying the build anywhere.
- Auto-update only from HTTPS GitHub Releases, with signature verification left on in `electron-updater`.

## 13. Incident response

If you suspect a leak: revoke all sessions, rotate `AUTH_SECRET`, `CRON_SECRET`, the Neon password and the AI key, redeploy, check Neon logs, and export then restore from a known-good backup if data may have been altered.

## 14. Tasks

Do one per session, using the same session prompt as `DESKTOP_UI.md`.

- [ ] **SEC-1 Electron hardening.** Section 2 (permissions, navigation, window open, DevTools off, CSP review, fuses in the package script). Done: tests or a script assert the settings; the e2e test still passes.
- [ ] **SEC-2 IPC audit.** Section 3. Done: every handler checks the sender and validates input; no path or URL from the renderer is used unchecked.
- [ ] **SEC-3 Vault review.** Section 4 verify items (no plaintext temp files, unique nonces, atomic writes). Done: tests for corruption and a failed write.
- [ ] **SEC-4 App lock.** Passphrase wrapping, recovery key, idle and OS-lock triggers, lock screen. Done: tests for wrong passphrase, recovery, and lock clearing memory.
- [x] **SEC-5 Session and PWA cookies.** Section 5. Desktop auth tokens use the OS-protected keychain; server sign-in sets an HttpOnly cookie and the PWA does not store a token in `sessionStorage`.
- [ ] **SEC-6 Neon separation and RLS.** Section 6. Done: production uses its own branch; a test proves user B cannot read user A's rows even without the `WHERE` clause.
- [ ] **SEC-7 Repo hygiene.** Section 7: `.gitignore`, secret scanner, scrub docs of personal data.
- [ ] **SEC-8 Supply chain.** Section 8 in CI once the workflow can be pushed.
- [ ] **SEC-9 Backups.** Section 11 scheduled backups, health badge, test restore.
- [ ] **SEC-10 Logging and privacy mode review.** Section 10.

## 15. Quick checklist

- [ ] No Node access in the renderer; DevTools off in production
- [ ] CSP has no `unsafe-inline` or `unsafe-eval` in the desktop app
- [ ] All IPC validated and sender-checked
- [ ] Vault never touches disk in plaintext
- [ ] App lock with passphrase and recovery key
- [ ] Tokens only in `safeStorage` (desktop) or HttpOnly cookies (PWA)
- [ ] Production and development databases separated
- [ ] Row-level security on every synced table
- [ ] Personal CSVs and secrets ignored by git
- [ ] Fuses flipped, build signed and verified
- [ ] Encrypted backup less than 7 days old
