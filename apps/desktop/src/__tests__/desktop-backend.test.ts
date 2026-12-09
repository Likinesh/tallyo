import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryKeychainProvider } from '@tallyo/db/node';
import { createDesktopBackendService } from '../main/bridge-service.js';
import { isAllowedExternalUrl, isTrustedRendererUrl } from '../main/security.js';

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
      expect(catRes.categoryName).toBe('Food and Dining');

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
      expect(canvas.ledgerRows[0]?.categoryName).toBe('Food and Dining');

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
  });

  it('enforces trusted Electron renderer origins and allowed external URLs (SEC-1, SEC-2)', () => {
    expect(isTrustedRendererUrl('file:///C:/Tallyo/index.html')).toBe(true);
    expect(isTrustedRendererUrl('http://127.0.0.1:5173/')).toBe(true);
    expect(isTrustedRendererUrl('https://evil.example.com/')).toBe(false);
    expect(isAllowedExternalUrl('https://tallyo-livid.vercel.app/')).toBe(true);
    expect(isAllowedExternalUrl('https://evil.example.com/')).toBe(false);
  });
});
