import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CloudAiProvider } from '@tallyo/ai';
import {
  PG_MIGRATION_0001_SQL,
  PG_MIGRATION_0002_SQL,
  PG_MIGRATION_0003_SQL,
  pgSchema,
} from '@tallyo/db';
import { setAiProviderForTests } from '../lib/ai.js';
import { setServerDbForTests } from '../lib/db.js';
import { setPasswordResetEmailSenderForTests } from '../lib/email.js';
import { resetRateLimitsForTests } from '../lib/rate-limit.js';
import { DELETE as deleteAccount } from '../app/api/account/route.js';
import { POST as categorizePost } from '../app/api/ai/categorize/route.js';
import { POST as summarizePost } from '../app/api/ai/summarize/route.js';
import { POST as authAllPost } from '../app/api/auth/[...all]/route.js';
import { POST as forgotPasswordPost } from '../app/api/auth/forgot-password/route.js';
import { POST as resetPasswordPost } from '../app/api/auth/reset-password/route.js';
import { POST as signInPost } from '../app/api/auth/sign-in/route.js';
import { POST as signOutPost } from '../app/api/auth/sign-out/route.js';
import { POST as signUpPost } from '../app/api/auth/sign-up/route.js';
import { GET as cronGet } from '../app/api/cron/daily/route.js';
import { GET as dashboardGet } from '../app/api/dashboard/route.js';
import {
  DELETE as devicesDelete,
  GET as devicesGet,
  PATCH as devicesPatch,
  POST as devicesPost,
} from '../app/api/devices/route.js';
import { GET as healthGet } from '../app/api/health/route.js';
import { GET as pullGet } from '../app/api/sync/pull/route.js';
import { POST as pushPost } from '../app/api/sync/push/route.js';
import { GET as snapshotGet } from '../app/api/sync/snapshot/route.js';

let pglite: PGlite;
let aiCallCount = 0;

function jsonReq(url: string, method: string, body?: unknown, headers?: Record<string, string>) {
  return new Request(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(headers ?? {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Tallyo server API routes with Better Auth + PGlite', () => {
  beforeAll(async () => {
    pglite = new PGlite();
    await pglite.exec(PG_MIGRATION_0001_SQL);
    await pglite.exec(PG_MIGRATION_0002_SQL);
    await pglite.exec(PG_MIGRATION_0003_SQL);
    const db = drizzle(pglite, { schema: pgSchema });
    setServerDbForTests(db);
    process.env.CRON_SECRET = 'test-cron-secret';
    process.env.AUTH_SECRET = 'test-auth-secret-with-at-least-32-characters';

    const mockAi: CloudAiProvider = {
      name: 'mock-gemini',
      async categorize() {
        aiCallCount++;
        return { categoryName: 'Food and Dining', confidence: 0.92 };
      },
      async parseNaturalLanguage() {
        return {
          amountMinor: -45000,
          currency: 'INR',
          occurredOn: '2026-12-06',
          merchant: 'Swiggy',
          type: 'expense',
          categoryName: 'Food and Dining',
        };
      },
      async summarize(agg) {
        aiCallCount++;
        return `Total expense: ${agg.totalExpenseMinor / 100} INR.`;
      },
      async chatWithTools() {
        return { answer: 'ok', toolCalls: [] };
      },
    };
    setAiProviderForTests(mockAi);
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    aiCallCount = 0;
  });

  afterAll(async () => {
    setServerDbForTests(null);
    setAiProviderForTests(null);
    await pglite.close();
  });

  it('serves /api/health and authenticates sign-up, sign-in, invalid password, sign-out, devices', async () => {
    const health = await healthGet();
    expect(health.status).toBe(200);

    const signUpRes = await signUpPost(
      jsonReq('http://localhost/api/auth/sign-up', 'POST', {
        email: 'likith@example.com',
        password: 'password1234',
        name: 'Likith',
      }),
    );
    expect(signUpRes.status).toBe(201);
    const signUpBody = (await signUpRes.json()) as { token: string; user: { id: string } };
    expect(signUpBody.token).toBeTruthy();

    // Invalid credentials rejected with 401
    const badLogin = await signInPost(
      jsonReq('http://localhost/api/auth/sign-in', 'POST', {
        email: 'likith@example.com',
        password: 'wrong-password',
      }),
    );
    expect(badLogin.status).toBe(401);

    // Valid sign-in succeeds
    const goodLogin = await signInPost(
      jsonReq('http://localhost/api/auth/sign-in', 'POST', {
        email: 'likith@example.com',
        password: 'password1234',
      }),
    );
    expect(goodLogin.status).toBe(200);
    const loginBody = (await goodLogin.json()) as { token: string };

    // Device registration
    const deviceId = '0192f0c4-0000-7000-8000-000000000001';
    const devRes = await devicesPost(
      jsonReq(
        'http://localhost/api/devices',
        'POST',
        { deviceId, name: 'Windows Laptop', platform: 'desktop' },
        { Authorization: `Bearer ${loginBody.token}` },
      ),
    );
    expect(devRes.status).toBe(200);

    // HttpOnly cookie authenticates /api/dashboard without Authorization header
    const dashByCookie = await dashboardGet(
      new Request('http://localhost/api/dashboard', {
        headers: { cookie: `tallyo_session=${encodeURIComponent(loginBody.token)}` },
      }),
    );
    expect(dashByCookie.status).toBe(200);

    // Rename, list, and revoke device (F-20)
    const renameRes = await devicesPatch(
      jsonReq(
        'http://localhost/api/devices',
        'PATCH',
        { deviceId, name: 'Workstation Renamed' },
        { Authorization: `Bearer ${loginBody.token}` },
      ),
    );
    expect(renameRes.status).toBe(200);
    const listRes = await devicesGet(
      new Request('http://localhost/api/devices', {
        headers: { Authorization: `Bearer ${loginBody.token}` },
      }),
    );
    const listBody = (await listRes.json()) as { devices: { name: string }[] };
    expect(listBody.devices[0]?.name).toBe('Workstation Renamed');

    const revokeOne = await devicesDelete(
      new Request(`http://localhost/api/devices?deviceId=${deviceId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${loginBody.token}` },
      }),
    );
    expect(revokeOne.status).toBe(200);
    const afterList = (await (
      await devicesGet(
        new Request('http://localhost/api/devices', {
          headers: { Authorization: `Bearer ${loginBody.token}` },
        }),
      )
    ).json()) as { devices: unknown[] };
    expect(afterList.devices).toHaveLength(0);

    // Sign out revokes session token
    const outRes = await signOutPost(
      new Request('http://localhost/api/auth/sign-out', {
        method: 'POST',
        headers: { Authorization: `Bearer ${loginBody.token}` },
      }),
    );
    expect(outRes.status).toBe(200);

    const afterRevoke = await devicesPost(
      jsonReq(
        'http://localhost/api/devices',
        'POST',
        { deviceId, name: 'Windows Laptop', platform: 'desktop' },
        { Authorization: `Bearer ${loginBody.token}` },
      ),
    );
    expect(afterRevoke.status).toBe(401);
  }, 20_000);

  it('handles sync push/pull/snapshot, PWA dashboard, AI quota/redaction, cron, and account deletion', async () => {
    const signUpRes = await signUpPost(
      jsonReq('http://localhost/api/auth/sign-up', 'POST', {
        email: 'syncuser@example.com',
        password: 'password1234',
        name: 'Sync User',
      }),
    );
    const { token } = (await signUpRes.json()) as { token: string };
    const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
    const deviceB = '0192f0c4-0000-7000-8000-0000000000b1';
    const accId = '0192f0c4-0000-7000-8000-000000000101';

    const pushRes = await pushPost(
      jsonReq(
        'http://localhost/api/sync/push',
        'POST',
        {
          changes: [
            {
              table: 'accounts',
              rowId: accId,
              op: 'upsert',
              version: 1,
              updatedAt: 1765100000000,
              deviceId: deviceA,
              data: {
                name: 'HDFC',
                type: 'bank',
                currency: 'INR',
                openingBalanceMinor: 500000,
                archived: false,
              },
            },
          ],
        },
        { Authorization: `Bearer ${token}`, 'X-Device-Id': deviceA },
      ),
    );
    expect(pushRes.status).toBe(200);
    const pushJson = (await pushRes.json()) as { accepted: string[]; serverSeq: number };
    expect(pushJson.accepted).toEqual([accId]);

    const pullRes = await pullGet(
      new Request('http://localhost/api/sync/pull?cursor=0&limit=500', {
        headers: { Authorization: `Bearer ${token}`, 'X-Device-Id': deviceB },
      }),
    );
    expect(pullRes.status).toBe(200);
    const pullJson = (await pullRes.json()) as { changes: unknown[] };
    expect(pullJson.changes).toHaveLength(1);

    const snapRes = await snapshotGet(
      new Request('http://localhost/api/sync/snapshot', {
        headers: { Authorization: `Bearer ${token}`, 'X-Device-Id': deviceB },
      }),
    );
    expect(snapRes.status).toBe(200);

    const dashRes = await dashboardGet(
      new Request('http://localhost/api/dashboard?month=2026-12', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(dashRes.status).toBe(200);
    const dashJson = (await dashRes.json()) as {
      netWorthMinor: number;
      canvas?: { transactions: unknown[]; categories: unknown[]; budgets: unknown[] };
    };
    expect(dashJson.netWorthMinor).toBe(500000);
    expect(Array.isArray(dashJson.canvas?.transactions)).toBe(true);
    expect(Array.isArray(dashJson.canvas?.categories)).toBe(true);
    expect(Array.isArray(dashJson.canvas?.budgets)).toBe(true);

    // Reject unredacted PII on /api/ai/categorize
    const unredactedRes = await categorizePost(
      jsonReq(
        'http://localhost/api/ai/categorize',
        'POST',
        {
          redactedMerchant: 'UPI rahul@okicici Swiggy',
          amountBucket: '100-500 INR',
          categories: ['Food and Dining', 'Other'],
        },
        { Authorization: `Bearer ${token}` },
      ),
    );
    expect(unredactedRes.status).toBe(400);

    // Caching: two identical calls invoke provider only once
    const cat1 = await categorizePost(
      jsonReq(
        'http://localhost/api/ai/categorize',
        'POST',
        {
          redactedMerchant: 'Swiggy',
          amountBucket: '100-500 INR',
          categories: ['Food and Dining', 'Other'],
        },
        { Authorization: `Bearer ${token}` },
      ),
    );
    expect(cat1.status).toBe(200);
    const cat2 = await categorizePost(
      jsonReq(
        'http://localhost/api/ai/categorize',
        'POST',
        {
          redactedMerchant: 'Swiggy',
          amountBucket: '100-500 INR',
          categories: ['Food and Dining', 'Other'],
        },
        { Authorization: `Bearer ${token}` },
      ),
    );
    expect(cat2.status).toBe(200);
    expect(aiCallCount).toBe(1);

    // Summarize endpoint works
    const sumRes = await summarizePost(
      jsonReq(
        'http://localhost/api/ai/summarize',
        'POST',
        {
          month: '2026-12',
          totalIncomeMinor: 100000,
          totalExpenseMinor: 45000,
          netMinor: 55000,
          momChangePercent: null,
          byCategory: [{ categoryName: 'Food and Dining', spentMinor: 45000 }],
          topMerchants: [{ merchant: 'Swiggy', spentMinor: 45000 }],
          budgets: [],
          unusualCount: 0,
        },
        { Authorization: `Bearer ${token}` },
      ),
    );
    expect(sumRes.status).toBe(200);

    // Exceed 10/day quota across unique uncached payloads (resetting per-minute rate limit bucket)
    resetRateLimitsForTests();
    for (let i = 0; i < 8; i++) {
      const r = await categorizePost(
        jsonReq(
          'http://localhost/api/ai/categorize',
          'POST',
          {
            redactedMerchant: `Merchant-${i}`,
            amountBucket: '100-500 INR',
            categories: ['Food and Dining', 'Other'],
          },
          { Authorization: `Bearer ${token}` },
        ),
      );
      expect(r.status).toBe(200);
    }
    const overQuota = await categorizePost(
      jsonReq(
        'http://localhost/api/ai/categorize',
        'POST',
        {
          redactedMerchant: 'Merchant-11th',
          amountBucket: '100-500 INR',
          categories: ['Food and Dining', 'Other'],
        },
        { Authorization: `Bearer ${token}` },
      ),
    );
    expect(overQuota.status).toBe(429);
    expect(overQuota.headers.get('Retry-After')).toBeTruthy();

    // Cron secret protection
    const badCron = await cronGet(new Request('http://localhost/api/cron/daily'));
    expect(badCron.status).toBe(401);
    const okCron = await cronGet(
      new Request('http://localhost/api/cron/daily', {
        headers: { Authorization: 'Bearer test-cron-secret' },
      }),
    );
    expect(okCron.status).toBe(200);

    // Delete account permanently removes user & invalidates token
    const delRes = await deleteAccount(
      new Request('http://localhost/api/account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(delRes.status).toBe(200);

    const postDelete = await dashboardGet(
      new Request('http://localhost/api/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(postDelete.status).toBe(401);
  }, 20_000);

  it('enforces ALLOWED_SIGNUP_EMAILS allowlist across both /api/auth/sign-up and Better Auth catch-all', async () => {
    const prevAllowlist = process.env.ALLOWED_SIGNUP_EMAILS;
    process.env.ALLOWED_SIGNUP_EMAILS = 'friend1@example.com, Friend2@Example.com';
    try {
      const blockedRes = await signUpPost(
        jsonReq('http://localhost/api/auth/sign-up', 'POST', {
          email: 'stranger@example.com',
          password: 'password1234',
          name: 'Stranger',
        }),
      );
      expect(blockedRes.status).toBe(403);

      const blockedCatchAll = await authAllPost(
        jsonReq('http://localhost/api/auth/sign-up/email', 'POST', {
          email: 'stranger2@example.com',
          password: 'password1234',
          name: 'Stranger 2',
        }),
      );
      expect(blockedCatchAll.status).toBe(403);

      const allowedRes = await signUpPost(
        jsonReq('http://localhost/api/auth/sign-up', 'POST', {
          email: 'FRIEND2@example.com',
          password: 'password1234',
          name: 'Friend 2',
        }),
      );
      expect(allowedRes.status).toBe(201);
    } finally {
      if (prevAllowlist === undefined) delete process.env.ALLOWED_SIGNUP_EMAILS;
      else process.env.ALLOWED_SIGNUP_EMAILS = prevAllowlist;
    }
  }, 20_000);

  it('supports forgot-password and reset-password with one-time token', async () => {
    const email = 'reset-user@example.com';
    const signUpRes = await signUpPost(
      jsonReq('http://localhost/api/auth/sign-up', 'POST', {
        email,
        password: 'oldPassword123',
        name: 'Reset User',
      }),
    );
    expect(signUpRes.status).toBe(201);

    let capturedToken = '';
    setPasswordResetEmailSenderForTests(async ({ to, token, url }) => {
      expect(to).toBe(email);
      expect(url).toContain('/reset-password');
      capturedToken = token;
    });

    try {
      const forgotRes = await forgotPasswordPost(
        jsonReq('http://localhost/api/auth/forgot-password', 'POST', { email }),
      );
      expect(forgotRes.status).toBe(200);
      expect(capturedToken.length).toBeGreaterThan(5);

      const unknownRes = await forgotPasswordPost(
        jsonReq('http://localhost/api/auth/forgot-password', 'POST', {
          email: 'nobody@example.com',
        }),
      );
      expect(unknownRes.status).toBe(200);

      const badReset = await resetPasswordPost(
        jsonReq('http://localhost/api/auth/reset-password', 'POST', {
          token: 'invalid-token-xyz',
          newPassword: 'newPassword123',
        }),
      );
      expect(badReset.status).toBe(400);

      const resetRes = await resetPasswordPost(
        jsonReq('http://localhost/api/auth/reset-password', 'POST', {
          token: capturedToken,
          newPassword: 'newPassword123',
        }),
      );
      expect(resetRes.status).toBe(200);

      const oldLogin = await signInPost(
        jsonReq('http://localhost/api/auth/sign-in', 'POST', {
          email,
          password: 'oldPassword123',
        }),
      );
      expect(oldLogin.status).toBe(401);

      const newLogin = await signInPost(
        jsonReq('http://localhost/api/auth/sign-in', 'POST', {
          email,
          password: 'newPassword123',
        }),
      );
      expect(newLogin.status).toBe(200);
    } finally {
      setPasswordResetEmailSenderForTests(null);
    }
  }, 20_000);
});
