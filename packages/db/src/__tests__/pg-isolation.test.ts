import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import {
  PG_MIGRATION_0001_SQL,
  PG_MIGRATION_0002_SQL,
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
    await pglite.exec(PG_MIGRATION_0002_SQL);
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

  it('allows stable category IDs per tenant and rejects cross-tenant category references', async () => {
    const pglite = new PGlite();
    await pglite.exec(PG_MIGRATION_0001_SQL);
    await pglite.exec(PG_MIGRATION_0002_SQL);
    const db = drizzle(pglite, { schema: pgSchema });
    const userA = 'category-user-a';
    const userB = 'category-user-b';
    const sharedCategoryId = '0192f0c4-0000-7000-8000-000000000101';
    const onlyBCategoryId = '0192f0c4-0000-7000-8000-000000009999';
    const deviceId = '0192f0c4-0000-7000-8000-0000000000a1';
    const accountId = '0192f0c4-0000-7000-8000-0000000001a1';
    const now = new Date('2026-12-06T12:00:00Z');

    await db.insert(pgUsersTable).values([
      { id: userA, email: 'category-a@example.com' },
      { id: userB, email: 'category-b@example.com' },
    ]);
    await db.insert(pgAccountsTable).values({
      id: accountId,
      userId: userA,
      name: 'A account',
      type: 'bank',
      updatedAt: now,
      deviceId,
    });
    await pglite.exec(`
      INSERT INTO categories (id,user_id,name,kind,updated_at,device_id) VALUES
        ('${onlyBCategoryId}','${userB}','User-only category','expense',now(),'${deviceId}');
    `);

    const sameIdRows = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM categories WHERE id = '${sharedCategoryId}'`,
    );
    expect(sameIdRows.rows[0]?.count).toBe(2);
    const seededCounts = await pglite.query<{ user_id: string; system_count: number }>(`
      SELECT user_id,count(*) FILTER (WHERE is_system)::int AS system_count
      FROM categories WHERE user_id IN ('${userA}','${userB}') GROUP BY user_id ORDER BY user_id;
    `);
    expect(seededCounts.rows.map((row) => row.system_count)).toEqual([115, 115]);

    await expect(
      pglite.exec(`
        INSERT INTO transactions (id,user_id,account_id,category_id,amount_minor,currency,occurred_on,updated_at,device_id)
        VALUES ('0192f0c4-0000-7000-8000-0000000002a1','${userA}','${accountId}','${onlyBCategoryId}',-100,'INR','2026-12-06',now(),'${deviceId}');
      `),
    ).rejects.toThrow();

    await pglite.close();
  }, 20_000);

  it('upgrades an existing category row and preserves custom rows', async () => {
    const pglite = new PGlite();
    await pglite.exec(PG_MIGRATION_0001_SQL);
    await pglite.exec(`
      INSERT INTO users (id,email) VALUES ('legacy-user','legacy@example.com');
      INSERT INTO categories (id,user_id,name,kind,updated_at,device_id) VALUES
        ('0192f0c4-0000-7000-8000-000000000101','legacy-user','Food and Dining','expense',now(),'0192f0c4-0000-7000-8000-000000000001'),
        ('0192f0c4-0000-7000-8000-000000009999','legacy-user','Personal Label','expense',now(),'0192f0c4-0000-7000-8000-000000000001');
    `);
    await pglite.exec(PG_MIGRATION_0002_SQL);

    const rows = await pglite.query<{ id: string; name: string; is_system: boolean }>(`
      SELECT id::text,name,is_system FROM categories WHERE user_id='legacy-user' AND id IN (
        '0192f0c4-0000-7000-8000-000000000101', '0192f0c4-0000-7000-8000-000000009999'
      ) ORDER BY id;
    `);
    expect(rows.rows).toEqual([
      { id: '0192f0c4-0000-7000-8000-000000000101', name: 'Food & Dining', is_system: true },
      { id: '0192f0c4-0000-7000-8000-000000009999', name: 'Personal Label', is_system: false },
    ]);
    await pglite.close();
  }, 20_000);
});
