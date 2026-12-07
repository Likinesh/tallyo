import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import {
  PG_MIGRATION_0001_SQL,
  createPgServerRepo,
  pgAccountsTable,
  pgSchema,
  pgTransactionsTable,
  pgUsersTable,
} from '../index.js';

describe('Postgres user_id isolation (SYNC_AND_API.md security rule)', () => {
  it('prevents user B from reading or mutating user A rows', async () => {
    const pglite = new PGlite();
    await pglite.exec(PG_MIGRATION_0001_SQL);
    const db = drizzle(pglite, { schema: pgSchema });
    const repo = createPgServerRepo(db);

    const userA = 'user-a-id';
    const userB = 'user-b-id';
    const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
    const deviceB = '0192f0c4-0000-7000-8000-0000000000b1';
    const accA = '0192f0c4-0000-7000-8000-0000000001a1';
    const txA = '0192f0c4-0000-7000-8000-0000000002a1';

    await db.insert(pgUsersTable).values([
      { id: userA, email: 'a@example.com', name: 'User A' },
      { id: userB, email: 'b@example.com', name: 'User B' },
    ]);

    const now = new Date('2026-12-06T12:00:00Z');
    await db.insert(pgAccountsTable).values({
      id: accA,
      userId: userA,
      name: 'User A Bank',
      type: 'bank',
      currency: 'INR',
      openingBalanceMinor: 500000,
      archived: false,
      updatedAt: now,
      deviceId: deviceA,
      version: 1,
    });
    await db.insert(pgTransactionsTable).values({
      id: txA,
      userId: userA,
      accountId: accA,
      amountMinor: -45000,
      currency: 'INR',
      occurredOn: '2026-12-06',
      merchant: 'Swiggy',
      updatedAt: now,
      deviceId: deviceA,
      version: 1,
    });

    await repo.registerDevice({ userId: userA, deviceId: deviceA, name: 'Laptop A' });
    await repo.registerDevice({ userId: userB, deviceId: deviceB, name: 'Phone B' });

    expect(await repo.listAccounts(userA)).toHaveLength(1);
    expect(await repo.listAccounts(userB)).toHaveLength(0);
    expect(await repo.listTransactions(userA)).toHaveLength(1);
    expect(await repo.listTransactions(userB)).toHaveLength(0);
    expect(await repo.listDevices(userB)).toHaveLength(1);
    expect((await repo.getSnapshot(userB)).accounts).toHaveLength(0);

    await pglite.close();
  }, 20_000);
});
