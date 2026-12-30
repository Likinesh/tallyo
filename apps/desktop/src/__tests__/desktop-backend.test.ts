import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryKeychainProvider } from '@tallyo/db/node';
import { toHousingAgreementWriteInput } from '@tallyo/ui';
import { createDesktopBackendService, resolveUserVaultTarget } from '../main/bridge-service.js';
import {
  PACKAGED_RENDERER_URL,
  archiveVaultForRecovery,
  assertRendererVaultUnlocked,
  checkDesktopUpdatesSafely,
  createProtectedKeychainProvider,
  describeStartupFailure,
  getStaticMimeType,
  isAllowedExternalUrl,
  isTrustedRendererUrl,
  resolveAppDistFilePath,
  resolveDesktopApiUrl,
} from '../main/security.js';
import { IPC_CHANNELS, assertBoundedIpcArguments, parseIpcArguments } from '../shared/ipc.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('DesktopBackendService', () => {
  it('opens encrypted SQLite vault, creates accounts/txs, parses NL, and exports/restores backup', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-desktop-'));
    tempDirs.push(dir);
    const vaultPath = join(dir, 'desktop.vault');
    const keychain = createMemoryKeychainProvider();

    const service = await createDesktopBackendService({ vaultPath, keychain });
    try {
      const acc = await service.accounts.create({
        name: 'HDFC',
        type: 'bank',
        openingBalanceMinor: 500000,
      });

      const nl = await service.ai.parseNaturalLanguage('spent 450 on Swiggy yesterday');
      expect(nl.amountMinor).toBe(-45000);
      expect(nl.merchant).toBe('Swiggy');

      const catRes = await service.ai.suggestCategory('Swiggy', -45000);
      expect(catRes.categoryName).toBe('Food & Dining');

      const tx = await service.transactions.create({
        accountId: acc.id,
        categoryId: catRes.categoryId,
        amountMinor: -45000,
        occurredOn: '2026-12-05',
        merchant: 'Swiggy',
      });

      const dash = await service.reports.getDashboard('2026-12');
      expect(dash.totals.expenseMinor).toBe(45000);

      const canvas = await service.reports.getCanvas('ALL');
      expect(canvas.availableMonths).toEqual(['2026-12']);
      expect(canvas.kpis.totalSpentMinor).toBe(45000);
      expect(canvas.ledgerRows).toHaveLength(1);
      expect(canvas.ledgerRows[0]?.categoryName).toBe('Food & Dining');

      const backupB64 = await service.exportEncryptedBackupBase64('my-strong-passphrase');
      expect(backupB64.length).toBeGreaterThan(50);

      await service.transactions.softDelete(tx.id);
      const afterDelete = await service.transactions.search({});
      expect(afterDelete.totalCount).toBe(0);

      const restored = await service.restoreEncryptedBackupBase64(
        backupB64,
        'my-strong-passphrase',
      );
      expect(restored.transactions).toBe(1);

      // Export CSV must include >200 transactions without truncation
      for (let i = 0; i < 205; i++) {
        await service.transactions.create({
          accountId: acc.id,
          categoryId: catRes.categoryId,
          amountMinor: -1000,
          occurredOn: '2026-12-06',
          merchant: `Bulk-${i}`,
        });
      }
      const csv = await service.transactions.exportCsv();
      const lines = csv.trim().split('\n');
      expect(lines.length).toBe(207); // header + 206 transactions

      const verified = await service.backup.verifyBase64(backupB64, 'my-strong-passphrase');
      expect(verified.transactions).toBe(1);
      expect(verified.accounts).toBe(1);
    } finally {
      await service.close();
    }
  }, 30_000);

  it('rejects new writes after shutdown begins and closes idempotently (T6.10)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-desktop-shutdown-'));
    tempDirs.push(dir);
    const service = await createDesktopBackendService({
      vaultPath: join(dir, 'desktop.vault'),
      keychain: createMemoryKeychainProvider(),
    });

    await service.close();
    await expect(
      Promise.resolve().then(() => service.accounts.create({ name: 'After Close', type: 'cash' })),
    ).rejects.toThrow(/shutting down/i);
    await expect(service.close()).resolves.toBeUndefined();
  });

  it('closes and reloads the encrypted vault delegate across app lock (F-19)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-desktop-lock-'));
    tempDirs.push(dir);
    const service = await createDesktopBackendService({
      vaultPath: join(dir, 'desktop.vault'),
      keychain: createMemoryKeychainProvider(),
    });

    await service.accounts.create({ name: 'Locked Account', type: 'cash' });
    await service.lock();
    await expect(Promise.resolve().then(() => service.accounts.listWithBalances())).rejects.toThrow(
      /locked/i,
    );

    await service.unlock();
    await expect(service.accounts.listWithBalances()).resolves.toHaveLength(1);
    await service.close();
  });

  it('enforces trusted Electron renderer origins and allowed external URLs (SEC-1, SEC-2)', () => {
    expect(isTrustedRendererUrl('file:///C:/Tallyo/index.html')).toBe(false);
    expect(
      isTrustedRendererUrl('file:///C:/Tallyo/index.html', undefined, 'C:/Tallyo/index.html'),
    ).toBe(true);
    expect(
      isTrustedRendererUrl('file:///C:/Other/index.html', undefined, 'C:/Tallyo/index.html'),
    ).toBe(false);
    expect(isTrustedRendererUrl('http://127.0.0.1:5173/', 'http://127.0.0.1:5173')).toBe(true);
    expect(isTrustedRendererUrl('http://127.0.0.1.evil.test:5173/', 'http://127.0.0.1:5173')).toBe(
      false,
    );
    expect(isTrustedRendererUrl('https://evil.example.com/')).toBe(false);
    expect(isTrustedRendererUrl('app://tallyo/index.html', undefined, PACKAGED_RENDERER_URL)).toBe(
      true,
    );
    expect(
      isTrustedRendererUrl('app://evil.test/index.html', undefined, PACKAGED_RENDERER_URL),
    ).toBe(false);
    expect(
      isTrustedRendererUrl('app://tallyo/assets/other.html', undefined, PACKAGED_RENDERER_URL),
    ).toBe(false);
    expect(resolveAppDistFilePath('app://tallyo/index.html', 'C:/Tallyo/dist')).toBe(
      resolve('C:/Tallyo/dist', 'index.html'),
    );
    expect(resolveAppDistFilePath('app://tallyo/../secret.txt', 'C:/Tallyo/dist')).toBeNull();
    expect(resolveAppDistFilePath('app://evil.test/index.html', 'C:/Tallyo/dist')).toBeNull();
    expect(getStaticMimeType('app://tallyo/assets/app.js')).toBe('text/javascript; charset=utf-8');
    expect(resolveDesktopApiUrl('https://tallyo-livid.vercel.app/api', true)).toBe(
      'https://tallyo-livid.vercel.app',
    );
    expect(resolveDesktopApiUrl('http://evil.example', true)).toBe(
      'https://tallyo-livid.vercel.app',
    );
    expect(() => resolveDesktopApiUrl('https://evil.example', false)).toThrow(/not approved/);
    expect(isAllowedExternalUrl('https://tallyo-livid.vercel.app/')).toBe(true);
    expect(isAllowedExternalUrl('https://evil.example.com/')).toBe(false);
  });

  it('blocks data IPC while the renderer lock is active (F-19)', () => {
    expect(() => assertRendererVaultUnlocked(true, 'tallyo:transactions:search')).toThrow(
      /locked/i,
    );
    expect(() => assertRendererVaultUnlocked(true, 'tallyo:app:lockState')).not.toThrow();
    expect(() => assertRendererVaultUnlocked(false, 'tallyo:transactions:search')).not.toThrow();
  });

  it('classifies startup failures without exposing raw vault details (T6.11)', () => {
    expect(describeStartupFailure(new Error('safeStorage unavailable'))).toMatchObject({
      kind: 'protected-storage',
      canStartFreshVault: false,
    });
    expect(
      describeStartupFailure(
        new Error('Local database file exists, but key not found in the OS keychain'),
      ),
    ).toMatchObject({
      kind: 'missing-key',
      canStartFreshVault: true,
    });
    expect(describeStartupFailure(new Error('SQLite migration 0007 failed'))).toMatchObject({
      kind: 'migration',
      canStartFreshVault: true,
    });
    expect(
      describeStartupFailure(
        new Error('Local database file exists, but key not found in the OS keychain'),
      ),
    ).toMatchObject({
      kind: 'missing-key',
      canStartFreshVault: true,
    });
    expect(describeStartupFailure(new Error('SQLite migration 0007 failed'))).toMatchObject({
      kind: 'migration',
      canStartFreshVault: true,
    });
    expect(describeStartupFailure(new Error('authentication tag mismatch'))).toMatchObject({
      kind: 'vault-recovery',
      canStartFreshVault: true,
    });
    expect(describeStartupFailure(new Error('merchant secret 123'))).toMatchObject({
      kind: 'unknown',
    });
    expect(describeStartupFailure(new Error('merchant secret 123')).detail).not.toContain('123');
  });

  it('archives unopenable vaults intact for guided recovery and starts offline when server is unreachable (T6.11)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-recovery-ux-'));
    tempDirs.push(dir);
    const vaultFile = join(dir, 'tallyo.vault');
    const keychain = createMemoryKeychainProvider();

    // Seed initial data and export encrypted backup
    const initial = await createDesktopBackendService({ vaultPath: vaultFile, keychain });
    await initial.accounts.create({ name: 'Recovery Bank', type: 'cash' });
    const backupB64 = await initial.exportEncryptedBackupBase64('recover-123');
    await initial.close();

    // Corrupt vault on disk so startup throws DatabaseKeyError
    writeFileSync(vaultFile, 'CORRUPTED_VAULT_BYTES', 'utf8');
    await expect(createDesktopBackendService({ vaultPath: vaultFile, keychain })).rejects.toThrow();

    // Guided recovery preserves the old vault bytes and lets the user reopen cleanly + restore backup
    const { archivedPath } = await archiveVaultForRecovery({
      vaultPath: vaultFile,
      keychain,
      nowMs: 1766000000000,
    });
    expect(archivedPath).toBe(`${vaultFile}.recovery-1766000000000.bak`);
    expect(readFileSync(archivedPath ?? '', 'utf8')).toBe('CORRUPTED_VAULT_BYTES');

    // Server unreachable must not block offline vault startup
    const offlineFetch: typeof fetch = async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:3000');
    };
    const recovered = await createDesktopBackendService({
      vaultPath: vaultFile,
      keychain,
      fetchImpl: offlineFetch,
    });
    const restored = await recovered.restoreEncryptedBackupBase64(backupB64, 'recover-123');
    expect(restored.accounts).toBe(1);
    await recovered.close();
  });

  it('validates GitHub HTTPS update feed and safely handles offline/failed update checks (T6.9)', async () => {
    let errorReported = false;
    const rejectedHttp = await checkDesktopUpdatesSafely(
      { checkForUpdatesAndNotify: async () => undefined },
      {
        feedUrl: 'http://github.com/Likinesh/tallyo',
        onError: () => {
          errorReported = true;
        },
      },
    );
    expect(rejectedHttp.checked).toBe(false);
    expect(rejectedHttp.errorMessage).toMatch(/HTTPS/i);
    expect(errorReported).toBe(true);

    const rejectedHost = await checkDesktopUpdatesSafely(
      { checkForUpdatesAndNotify: async () => undefined },
      { feedUrl: 'https://evil.example.com/updates' },
    );
    expect(rejectedHost.checked).toBe(false);

    const fakeUpdater: {
      autoDownload?: boolean;
      checkForUpdatesAndNotify: () => Promise<unknown>;
    } = {
      autoDownload: true,
      checkForUpdatesAndNotify: async () => {
        throw new Error('net::ERR_NAME_NOT_RESOLVED');
      },
    };
    const offlineCheck = await checkDesktopUpdatesSafely(fakeUpdater, {
      feedUrl: 'https://github.com/Likinesh/tallyo',
    });
    expect(fakeUpdater.autoDownload).toBe(false);
    expect(offlineCheck.checked).toBe(false);
    expect(offlineCheck.errorMessage).toContain('ERR_NAME_NOT_RESOLVED');

    const okCheck = await checkDesktopUpdatesSafely(
      { checkForUpdatesAndNotify: async () => ({ updateInfo: { version: '1.0.1' } }) },
      { feedUrl: 'https://github.com/Likinesh/tallyo' },
    );
    expect(okCheck).toEqual({ checked: true, errorMessage: null });
  });

  it('refuses startup without plaintext key fallback when OS safeStorage is unavailable and recovers via backup (T6.5)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-keychain-test-'));
    tempDirs.push(dir);
    const keyFile = join(dir, 'keychain.json');
    const vaultFile = join(dir, 'tallyo.vault');

    // 1. Fail-closed when OS protected storage is unavailable
    const unavailableKeychain = createProtectedKeychainProvider(keyFile, {
      isEncryptionAvailable: () => false,
      encryptString: () => {
        throw new Error('should not encrypt');
      },
      decryptString: () => {
        throw new Error('should not decrypt');
      },
    });

    await expect(
      createDesktopBackendService({ vaultPath: vaultFile, keychain: unavailableKeychain }),
    ).rejects.toThrow(/Secure OS storage is unavailable/);
    expect(existsSync(keyFile)).toBe(false);
    expect(existsSync(vaultFile)).toBe(false);

    // 2. Stores sealed ciphertext only (never raw hex key or auth token in plaintext)
    const sealedStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (plain: string) =>
        Buffer.from(`SEALED:${Buffer.from(plain, 'utf8').toString('base64')}`, 'utf8'),
      decryptString: (enc: Buffer) => {
        const text = enc.toString('utf8');
        if (!text.startsWith('SEALED:')) throw new Error('bad sealed blob');
        return Buffer.from(text.slice('SEALED:'.length), 'base64').toString('utf8');
      },
    };
    const sealedKeychain = createProtectedKeychainProvider(keyFile, sealedStorage);
    const secretToken = 'secret-auth-bearer-xyz';
    await sealedKeychain.setKey('tallyo.auth.token', secretToken);

    const service = await createDesktopBackendService({
      vaultPath: vaultFile,
      keychain: sealedKeychain,
    });
    const acc = await service.accounts.create({ name: 'Sealed Bank', type: 'bank' });
    const backupB64 = await service.exportEncryptedBackupBase64('recover-passphrase');
    await service.close();

    const diskKeyJson = readFileSync(keyFile, 'utf8');
    expect(diskKeyJson).not.toContain(secretToken);

    // 3. Corrupted keychain file fails safely and encrypted backup restores cleanly onto fresh vault
    writeFileSync(keyFile, '{corrupt-json', 'utf8');
    await expect(
      createDesktopBackendService({ vaultPath: vaultFile, keychain: sealedKeychain }),
    ).rejects.toThrow(/corrupted/i);

    const recoveryDir = mkdtempSync(join(tmpdir(), 'tallyo-keychain-recovery-'));
    tempDirs.push(recoveryDir);
    const recoveredKeychain = createProtectedKeychainProvider(
      join(recoveryDir, 'keychain.json'),
      sealedStorage,
    );
    const recoveredService = await createDesktopBackendService({
      vaultPath: join(recoveryDir, 'recovered.vault'),
      keychain: recoveredKeychain,
    });
    const restored = await recoveredService.restoreEncryptedBackupBase64(
      backupB64,
      'recover-passphrase',
    );
    expect(restored.accounts).toBe(1);
    const recoveredAccounts = await recoveredService.accounts.listWithBalances(false);
    expect(recoveredAccounts.some((a) => a.id === acc.id && a.name === 'Sealed Bank')).toBe(true);
    await recoveredService.close();
  });

  it('validates network endpoints, rejects malformed/oversized auth responses, and locks packaged API URL (T6.12)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-net-test-'));
    tempDirs.push(dir);

    // Packaged builds ignore arbitrary endpoints / localhost overrides and stay pinned to HTTPS prod
    expect(resolveDesktopApiUrl('http://evil.example', true)).toBe(
      'https://tallyo-livid.vercel.app',
    );
    expect(resolveDesktopApiUrl('http://localhost:3000', true)).toBe(
      'https://tallyo-livid.vercel.app',
    );

    const keychain = createMemoryKeychainProvider();
    await expect(
      createDesktopBackendService({
        vaultPath: join(dir, 'bad-url.vault'),
        keychain,
        serverBaseUrl: 'http://evil.example:3000',
      }),
    ).rejects.toThrow(/not approved/i);

    let mode: 'invalid-shape' | 'bad-json' | 'oversized' | 'valid' = 'invalid-shape';
    const mockedFetch: typeof fetch = async () => {
      if (mode === 'bad-json') {
        return new Response('<html>bad gateway</html>', { status: 200 });
      }
      if (mode === 'oversized') {
        return new Response('{"token":"x"}', {
          status: 200,
          headers: { 'Content-Length': String(5 * 1024 * 1024) },
        });
      }
      if (mode === 'invalid-shape') {
        return new Response(JSON.stringify({ token: '', user: { email: 'not-an-email' } }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({ token: 'tok-123', user: { email: 'alice@example.com' } }),
        { status: 200 },
      );
    };

    const service = await createDesktopBackendService({
      vaultPath: join(dir, 'net.vault'),
      keychain,
      serverBaseUrl: 'https://tallyo-livid.vercel.app',
      packaged: true,
      fetchImpl: mockedFetch,
    });

    await expect(service.auth.signIn('alice@example.com', 'password123')).rejects.toThrow(
      /invalid response/i,
    );
    mode = 'bad-json';
    await expect(service.auth.signIn('alice@example.com', 'password123')).rejects.toThrow(
      /invalid response/i,
    );
    mode = 'oversized';
    await expect(service.auth.signIn('alice@example.com', 'password123')).rejects.toThrow(
      /invalid response/i,
    );
    mode = 'valid';
    await expect(service.auth.signIn('alice@example.com', 'password123')).resolves.toEqual({
      email: 'alice@example.com',
    });

    // Unauthorized error responses never leak raw server payloads
    const errFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ secretDebug: 'token-abc', error: 'denied' }), { status: 401 });
    const errService = await createDesktopBackendService({
      vaultPath: join(dir, 'err.vault'),
      keychain: createMemoryKeychainProvider(),
      serverBaseUrl: 'http://localhost:3000',
      fetchImpl: errFetch,
    });
    await expect(errService.auth.signIn('alice@example.com', 'password123')).rejects.toThrow(
      /^Sign in failed \(401\)\.$/,
    );

    await service.close();
    await errService.close();
  });

  it('rejects oversized, deeply nested, and non-finite IPC payloads', () => {
    expect(() => assertBoundedIpcArguments(Array.from({ length: 13 }, () => null))).toThrow();
    expect(() => assertBoundedIpcArguments(['x'.repeat(12_000_001)])).toThrow(/permitted size/);
    expect(() => assertBoundedIpcArguments([Number.NaN])).toThrow(/finite/);
    const tooDeep = Array.from({ length: 13 }).reduce<unknown>((inner) => [inner], null);
    expect(() => assertBoundedIpcArguments([tooDeep])).toThrow(/nested/);
    expect(() => assertBoundedIpcArguments([{ amount: 12 }])).not.toThrow();
  });

  it('validates channel-specific IPC payloads before service dispatch (T6.2)', () => {
    expect(
      parseIpcArguments(IPC_CHANNELS.TX_CREATE, [
        {
          accountId: 'account-1',
          amountMinor: -4500,
          occurredOn: '2026-12-08',
          merchant: 'Cafe',
        },
      ]),
    ).toHaveLength(1);
    expect(() =>
      parseIpcArguments(IPC_CHANNELS.TX_CREATE, [
        {
          accountId: 'account-1',
          amountMinor: 12.5,
          occurredOn: 'not-a-date',
        },
      ]),
    ).toThrow();
    expect(() =>
      parseIpcArguments(IPC_CHANNELS.ACCOUNTS_CREATE, [
        { name: 'Bank', type: 'bank', unexpectedPath: 'C:\\secrets' },
      ]),
    ).toThrow();
    expect(() => parseIpcArguments(IPC_CHANNELS.BACKUP_RESTORE, ['payload', 'short'])).toThrow();
  });

  it('supports split transactions, v4 command screens, housing presets/meters, migration, and device pairing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-desktop-v4-'));
    tempDirs.push(dir);
    const service = await createDesktopBackendService({
      vaultPath: join(dir, 'desktop.vault'),
      keychain: createMemoryKeychainProvider(),
    });
    try {
      const bank = await service.accounts.create({ name: 'ICICI', type: 'bank' });
      const cats = await service.categories.list();
      const firstCat = cats[0]?.id ?? null;
      const splitRes = await service.splits?.create({
        accountId: bank.id,
        totalMinor: -12000,
        occurredOn: '2026-12-09',
        merchant: 'Split Test',
        lines: [
          { categoryId: firstCat, amountMinor: -8000, note: 'Rent' },
          { categoryId: null, amountMinor: -4000, note: 'Deposit' },
        ],
      });
      expect(splitRes?.lines).toHaveLength(2);
      const fetchedSplit = await service.splits?.getById(splitRes?.group.id ?? '');
      expect(fetchedSplit?.group.totalMinor).toBe(-12000);

      const presetRes = await service.housing.importRecommendedAgreements?.();
      expect(presetRes?.createdCount).toBe(2);
      const agreements = await service.housing.listAgreements();
      const firstAgreement = agreements[0];
      expect(firstAgreement).toBeDefined();
      if (firstAgreement) {
        const writeInput = toHousingAgreementWriteInput(firstAgreement, {
          propertyName: `${firstAgreement.propertyName} Updated`,
          monthlyRentMinor: 1250000,
        });
        expect(() =>
          parseIpcArguments(IPC_CHANNELS.HOUSING_AGREEMENT_UPDATE, [firstAgreement.id, writeInput]),
        ).not.toThrow();
        const updatedAgreement = await service.housing.updateAgreement(
          firstAgreement.id,
          writeInput,
        );
        expect(updatedAgreement.propertyName).toBe(`${firstAgreement.propertyName} Updated`);
        expect(updatedAgreement.monthlyRentMinor).toBe(1250000);
      }

      const cashflow = await service.reports.getCashflow?.('2026-12');
      expect(cashflow?.month).toBe('2026-12');
      const calendar = await service.reports.getCalendar?.('2026-12');
      expect(Array.isArray(calendar)).toBe(true);

      const pairing = await service.auth.createPairingCode?.('749201');
      expect(pairing?.qrText).toContain('tallyo://pair');
      expect(await service.auth.verifyPairingCode?.(pairing?.qrText ?? '', '749201')).toBe(true);
      expect(await service.auth.verifyPairingCode?.(pairing?.qrText ?? '', '000000')).toBe(false);

      // Budget delete + Goal update & delete via DesktopBackendService
      const budget = await service.budgets.upsert({
        categoryId: firstCat ?? '0192f0c4-0000-7000-8000-000000000101',
        month: '2026-12',
        limitMinor: 500000,
      });
      expect(await service.budgets.listProgressByMonth('2026-12')).toHaveLength(1);
      await service.budgets.softDelete(budget.id);
      expect(await service.budgets.listProgressByMonth('2026-12')).toHaveLength(0);

      const goal = await service.goals.create({ name: 'Laptop', targetMinor: 8000000 });
      await service.goals.update(goal.id, { name: 'Laptop Pro', targetMinor: 9000000 });
      const goalsAfterUpdate = await service.goals.listWithProgress();
      expect(goalsAfterUpdate[0]?.name).toBe('Laptop Pro');
      await service.goals.softDelete(goal.id);
      expect(await service.goals.listWithProgress()).toHaveLength(0);
    } finally {
      await service.close();
    }
  });

  it('isolates encrypted local vaults per signed-in user across sign-in and sign-out', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-desktop-multiuser-'));
    tempDirs.push(dir);
    const baseVaultPath = join(dir, 'tallyo.vault');
    const keychain = createMemoryKeychainProvider();

    expect(resolveUserVaultTarget(baseVaultPath, null).vaultPath).toBe(baseVaultPath);
    const targetA = resolveUserVaultTarget(baseVaultPath, 'Alice@Example.com');
    const targetB = resolveUserVaultTarget(baseVaultPath, 'bob@example.com');
    expect(targetA.vaultPath).not.toBe(targetB.vaultPath);
    expect(targetA.keyAlias).not.toBe(targetB.keyAlias);

    const mockAuthServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = raw ? (JSON.parse(raw) as { email?: string }) : {};
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/api/auth/sign-in' || req.url === '/api/auth/sign-up') {
          const email = body.email ?? 'alice@example.com';
          res.end(JSON.stringify({ token: `tok-${email}`, user: { email } }));
          return;
        }
        if (req.url === '/api/devices' || req.url === '/api/auth/sign-out') {
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        res.statusCode = 404;
        res.end('{}');
      });
    });
    await new Promise<void>((resolveListen) =>
      mockAuthServer.listen(0, '127.0.0.1', resolveListen),
    );
    const address = mockAuthServer.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    const service = await createDesktopBackendService({
      vaultPath: baseVaultPath,
      keychain,
      serverBaseUrl: `http://127.0.0.1:${port}`,
    });

    try {
      await service.accounts.create({ name: 'Guest Cash', type: 'cash' });
      expect((await service.accounts.listWithBalances()).map((a) => a.name)).toEqual([
        'Guest Cash',
      ]);

      await service.auth.signIn('alice@example.com', 'password1234');
      expect(await service.accounts.listWithBalances()).toHaveLength(0);
      await service.accounts.create({ name: 'Alice Bank', type: 'bank' });
      expect((await service.accounts.listWithBalances()).map((a) => a.name)).toEqual([
        'Alice Bank',
      ]);

      await service.auth.signOut();
      expect((await service.accounts.listWithBalances()).map((a) => a.name)).toEqual([
        'Guest Cash',
      ]);

      await service.auth.signIn('bob@example.com', 'password1234');
      expect(await service.accounts.listWithBalances()).toHaveLength(0);
      await service.accounts.create({ name: 'Bob Bank', type: 'bank' });
      expect((await service.accounts.listWithBalances()).map((a) => a.name)).toEqual(['Bob Bank']);

      await service.auth.signOut();
      await service.auth.signIn('ALICE@example.com', 'password1234');
      expect((await service.accounts.listWithBalances()).map((a) => a.name)).toEqual([
        'Alice Bank',
      ]);
    } finally {
      await service.close();
      await new Promise<void>((resolveClose) => mockAuthServer.close(() => resolveClose()));
    }
  }, 30_000);

  it('calls forgot-password and reset-password endpoints with clean error extraction', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-reset-'));
    const vaultPath = join(dir, 'tallyo.vault');
    const keychain = createMemoryKeychainProvider();
    const seen: { url: string; body: unknown }[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      seen.push({ url, body });
      if (url.endsWith('/api/auth/forgot-password')) {
        return new Response(
          JSON.stringify({
            ok: true,
            message: 'Reset link sent.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/auth/reset-password')) {
        const parsed = body as { token?: string };
        if (parsed.token === 'bad-token') {
          return new Response(
            JSON.stringify({
              error: { code: 'INVALID_RESET_TOKEN', message: 'Invalid or expired reset token.' },
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ ok: true, message: 'Password updated.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    };

    const service = await createDesktopBackendService({
      vaultPath,
      keychain,
      serverBaseUrl: 'http://127.0.0.1:3000',
      fetchImpl: mockFetch,
    });

    try {
      const forgot = await service.auth.requestPasswordReset?.('  user@example.com  ');
      expect(forgot?.message).toBe('Reset link sent.');
      expect(seen[0]).toEqual({
        url: 'http://127.0.0.1:3000/api/auth/forgot-password',
        body: { email: 'user@example.com' },
      });

      await expect(service.auth.resetPassword?.('bad-token', 'newPassword123')).rejects.toThrow(
        'Invalid or expired reset token.',
      );

      const ok = await service.auth.resetPassword?.('good-token', 'newPassword123');
      expect(ok?.message).toBe('Password updated.');
    } finally {
      await service.close();
    }
  });
});
