import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { DatabaseKeyError, ValidationError } from '@tallyo/core';
import {
  accountsTable,
  budgetsTable,
  categoriesTable,
  goalsTable,
  merchantRulesTable,
  recurringRulesTable,
  tagsTable,
  transactionsTable,
  transactionTagsTable,
  type TallyoSqliteDb,
} from '@tallyo/db';

const BACKUP_MAGIC = new TextEncoder().encode('TALLYO_BK_V1\0\0\0\0'); // 16 bytes
const SALT_LEN = 16;
const IV_LEN = 12;

const BackupPayloadSchema = z.object({
  formatVersion: z.literal(1),
  exportedAt: z.number().int(),
  accounts: z.array(z.record(z.string(), z.unknown())),
  categories: z.array(z.record(z.string(), z.unknown())),
  recurringRules: z.array(z.record(z.string(), z.unknown())),
  transactions: z.array(z.record(z.string(), z.unknown())),
  tags: z.array(z.record(z.string(), z.unknown())),
  transactionTags: z.array(z.record(z.string(), z.unknown())),
  budgets: z.array(z.record(z.string(), z.unknown())),
  goals: z.array(z.record(z.string(), z.unknown())),
  merchantRules: z.array(z.record(z.string(), z.unknown())),
});

/** Summary of restored row counts returned after restoreEncryptedBackup. */
export interface BackupRestoreSummary {
  accounts: number;
  categories: number;
  recurringRules: number;
  transactions: number;
  tags: number;
  transactionTags: number;
  budgets: number;
  goals: number;
  merchantRules: number;
}

async function deriveAesGcmKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new DatabaseKeyError('WebCrypto SubtleCrypto is unavailable in this runtime.');
  }
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: 150_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Export the local SQLite database into a passphrase-encrypted portable backup byte array. */
export async function createEncryptedBackup(
  db: TallyoSqliteDb,
  passphrase: string,
  exportedAt: number = Date.now(),
): Promise<Uint8Array> {
  if (passphrase.length < 6) {
    throw new ValidationError('Backup passphrase must be at least 6 characters.');
  }

  const [
    accounts,
    categories,
    recurringRules,
    transactions,
    tags,
    transactionTags,
    budgets,
    goals,
    merchantRules,
  ] = await Promise.all([
    db.select().from(accountsTable),
    db.select().from(categoriesTable),
    db.select().from(recurringRulesTable),
    db.select().from(transactionsTable),
    db.select().from(tagsTable),
    db.select().from(transactionTagsTable),
    db.select().from(budgetsTable),
    db.select().from(goalsTable),
    db.select().from(merchantRulesTable),
  ]);

  const jsonBytes = new TextEncoder().encode(
    JSON.stringify({
      formatVersion: 1,
      exportedAt,
      accounts,
      categories,
      recurringRules,
      transactions,
      tags,
      transactionTags,
      budgets,
      goals,
      merchantRules,
    }),
  );

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveAesGcmKey(passphrase, salt);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    jsonBytes,
  );
  const cipherBytes = new Uint8Array(cipherBuffer);

  const result = new Uint8Array(BACKUP_MAGIC.length + SALT_LEN + IV_LEN + cipherBytes.length);
  result.set(BACKUP_MAGIC, 0);
  result.set(salt, BACKUP_MAGIC.length);
  result.set(iv, BACKUP_MAGIC.length + SALT_LEN);
  result.set(cipherBytes, BACKUP_MAGIC.length + SALT_LEN + IV_LEN);
  return result;
}

async function decryptAndParseBackupPayload(
  encryptedBytes: Uint8Array,
  passphrase: string,
): Promise<z.infer<typeof BackupPayloadSchema>> {
  const minLen = BACKUP_MAGIC.length + SALT_LEN + IV_LEN + 16;
  if (encryptedBytes.length < minLen) {
    throw new DatabaseKeyError('Backup file is corrupted or truncated.');
  }
  for (let i = 0; i < BACKUP_MAGIC.length; i++) {
    if (encryptedBytes[i] !== BACKUP_MAGIC[i]) {
      throw new DatabaseKeyError('Invalid Tallyo backup file header.');
    }
  }

  const saltStart = BACKUP_MAGIC.length;
  const ivStart = saltStart + SALT_LEN;
  const dataStart = ivStart + IV_LEN;
  const salt = encryptedBytes.slice(saltStart, ivStart);
  const iv = encryptedBytes.slice(ivStart, dataStart);
  const ciphertext = encryptedBytes.slice(dataStart);

  let plaintextBytes: ArrayBuffer;
  try {
    const key = await deriveAesGcmKey(passphrase, salt);
    plaintextBytes = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    );
  } catch (err) {
    throw new DatabaseKeyError('Incorrect backup passphrase or corrupted backup file.', err);
  }

  const parsedJson = JSON.parse(new TextDecoder().decode(plaintextBytes)) as unknown;
  const validated = BackupPayloadSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ValidationError(`Invalid backup payload: ${validated.error.message}`);
  }
  return validated.data;
}

function summarizeBackupPayload(data: z.infer<typeof BackupPayloadSchema>): BackupRestoreSummary {
  return {
    accounts: data.accounts.length,
    categories: data.categories.length,
    recurringRules: data.recurringRules.length,
    transactions: data.transactions.length,
    tags: data.tags.length,
    transactionTags: data.transactionTags.length,
    budgets: data.budgets.length,
    goals: data.goals.length,
    merchantRules: data.merchantRules.length,
  };
}

/** Verify an encrypted backup in memory without mutating any local database table (F-18 / SEC-9). */
export async function verifyEncryptedBackup(
  encryptedBytes: Uint8Array,
  passphrase: string,
): Promise<BackupRestoreSummary & { exportedAt: number }> {
  const data = await decryptAndParseBackupPayload(encryptedBytes, passphrase);
  return {
    ...summarizeBackupPayload(data),
    exportedAt: data.exportedAt,
  };
}

/** Decrypt and restore a Tallyo encrypted backup into a clean or existing SQLite database. */
export async function restoreEncryptedBackup(
  db: TallyoSqliteDb,
  encryptedBytes: Uint8Array,
  passphrase: string,
): Promise<BackupRestoreSummary> {
  const data = await decryptAndParseBackupPayload(encryptedBytes, passphrase);

  await db.transaction(async (tx) => {
    for (const row of data.accounts as (typeof accountsTable.$inferInsert)[]) {
      await tx.insert(accountsTable).values(row).onConflictDoUpdate({
        target: accountsTable.id,
        set: row,
      });
    }
    for (const row of data.categories as (typeof categoriesTable.$inferInsert)[]) {
      await tx.insert(categoriesTable).values(row).onConflictDoUpdate({
        target: categoriesTable.id,
        set: row,
      });
    }
    for (const row of data.recurringRules as (typeof recurringRulesTable.$inferInsert)[]) {
      await tx.insert(recurringRulesTable).values(row).onConflictDoUpdate({
        target: recurringRulesTable.id,
        set: row,
      });
    }
    for (const row of data.transactions as (typeof transactionsTable.$inferInsert)[]) {
      await tx.insert(transactionsTable).values(row).onConflictDoUpdate({
        target: transactionsTable.id,
        set: row,
      });
    }
    for (const row of data.tags as (typeof tagsTable.$inferInsert)[]) {
      const conflictByName = (
        await tx.select().from(tagsTable).where(eq(tagsTable.name, row.name)).limit(1)
      )[0];
      if (conflictByName && conflictByName.id !== row.id) {
        const oldLinks = await tx
          .select()
          .from(transactionTagsTable)
          .where(eq(transactionTagsTable.tagId, conflictByName.id));
        await tx
          .delete(transactionTagsTable)
          .where(eq(transactionTagsTable.tagId, conflictByName.id));
        await tx.delete(tagsTable).where(eq(tagsTable.id, conflictByName.id));
        await tx.insert(tagsTable).values(row);
        for (const link of oldLinks) {
          await tx
            .insert(transactionTagsTable)
            .values({ transactionId: link.transactionId, tagId: row.id })
            .onConflictDoNothing();
        }
      } else {
        await tx.insert(tagsTable).values(row).onConflictDoUpdate({
          target: tagsTable.id,
          set: row,
        });
      }
    }
    for (const row of data.transactionTags as (typeof transactionTagsTable.$inferInsert)[]) {
      await tx.insert(transactionTagsTable).values(row).onConflictDoNothing();
    }
    for (const row of data.budgets as (typeof budgetsTable.$inferInsert)[]) {
      const conflictByKey = (
        await tx
          .select()
          .from(budgetsTable)
          .where(
            and(eq(budgetsTable.categoryId, row.categoryId), eq(budgetsTable.month, row.month)),
          )
          .limit(1)
      )[0];
      if (conflictByKey && conflictByKey.id !== row.id) {
        await tx.delete(budgetsTable).where(eq(budgetsTable.id, conflictByKey.id));
      }
      await tx.insert(budgetsTable).values(row).onConflictDoUpdate({
        target: budgetsTable.id,
        set: row,
      });
    }
    for (const row of data.goals as (typeof goalsTable.$inferInsert)[]) {
      await tx.insert(goalsTable).values(row).onConflictDoUpdate({
        target: goalsTable.id,
        set: row,
      });
    }
    for (const row of data.merchantRules as (typeof merchantRulesTable.$inferInsert)[]) {
      await tx.insert(merchantRulesTable).values(row).onConflictDoUpdate({
        target: merchantRulesTable.id,
        set: row,
      });
    }
  });

  return {
    accounts: data.accounts.length,
    categories: data.categories.length,
    recurringRules: data.recurringRules.length,
    transactions: data.transactions.length,
    tags: data.tags.length,
    transactionTags: data.transactionTags.length,
    budgets: data.budgets.length,
    goals: data.goals.length,
    merchantRules: data.merchantRules.length,
  };
}
