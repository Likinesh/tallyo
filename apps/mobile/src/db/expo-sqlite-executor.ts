import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import type { SQLiteBindValue } from 'expo-sqlite';
import type { SqliteExecutor } from '@tallyo/db';

function toBindValue(val: unknown): SQLiteBindValue {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string' || typeof val === 'number' || val instanceof Uint8Array) {
    return val;
  }
  return String(val);
}

const DB_KEY_ALIAS = 'tallyo.mobile_db.master_key';

function generateHexKey(): string {
  const bytes = new Uint8Array(32);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Open an expo-sqlite database (SQLCipher-keyed via SecureStore) and wrap it in SqliteExecutor. */
export async function createExpoSqliteExecutor(dbName = 'tallyo.db'): Promise<SqliteExecutor> {
  let keyHex = await mobileSecureKeychain.get(DB_KEY_ALIAS);
  if (!keyHex) {
    keyHex = generateHexKey();
    await mobileSecureKeychain.set(DB_KEY_ALIAS, keyHex);
  }
  const db = await SQLite.openDatabaseAsync(dbName);
  try {
    await db.execAsync(`PRAGMA key = "x'${keyHex}'";`);
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.execAsync('PRAGMA journal_mode = WAL;');
  } catch (err) {
    await db.closeAsync().catch(() => undefined);
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('not a database') || msg.includes('hmac') || msg.includes('decrypt')) {
      throw new Error(
        'Local database could not be unlocked with the device key. Reset local storage to re-sync from your account.',
      );
    }
    throw err;
  }

  return {
    async execute(sql, params, method) {
      const bound = params.map(toBindValue);
      const stmt = await db.prepareAsync(sql);
      try {
        if (method === 'run') {
          await stmt.executeAsync(bound);
          return { rows: [] };
        }
        const res = await stmt.executeForRawResultAsync<Record<string, unknown>>(bound);
        const rows = await res.getAllAsync();
        if (method === 'get') {
          return { rows: (rows[0] ?? undefined) as unknown[] };
        }
        return { rows };
      } finally {
        await stmt.finalizeAsync();
      }
    },
    async execScript(sql) {
      await db.execAsync(sql);
    },
    async close() {
      await db.closeAsync();
    },
  };
}

/** Delete the local mobile SQLite database and key so the app can re-initialize cleanly. */
export async function resetMobileDatabase(dbName = 'tallyo.db'): Promise<void> {
  await SQLite.deleteDatabaseAsync(dbName).catch(() => undefined);
  await mobileSecureKeychain.remove(DB_KEY_ALIAS).catch(() => undefined);
}

/** SecureStore-backed keychain/Keystore helper for auth tokens and database secrets on mobile. */
export const mobileSecureKeychain = {
  async get(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },
  async remove(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(key);
  },
};
