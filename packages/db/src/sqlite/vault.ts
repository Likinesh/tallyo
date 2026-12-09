import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseKeyError } from '@tallyo/core';
import { createSqliteConnection, type TallyoSqliteConnection } from './connection.js';
import { createNodeSqliteExecutor } from './node-client.js';

const MAGIC_HEADER_V1 = Buffer.from('TALLYO_ENC_V1\0\0\0', 'utf8'); // 16 bytes
const MAGIC_HEADER_V2 = Buffer.from('TALLYO_ENC_V2\0\0\0', 'utf8'); // 16 bytes (bound via GCM AAD)
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_BYTES = 32;

/** OS keychain / Keystore abstraction for storing the local database encryption key. */
export interface KeychainProvider {
  /** Retrieve the hex-encoded 256-bit database key, or null if not found. */
  getKey(alias: string): Promise<string | null>;
  /** Persist the hex-encoded 256-bit database key securely. */
  setKey(alias: string, hexKey: string): Promise<void>;
  /** Remove the stored key (e.g. during account reset or key loss simulation). */
  deleteKey(alias: string): Promise<void>;
}

/** In-memory KeychainProvider useful for tests and headless verification. */
export function createMemoryKeychainProvider(initial?: Record<string, string>): KeychainProvider {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    async getKey(alias) {
      return store.get(alias) ?? null;
    },
    async setKey(alias, hexKey) {
      store.set(alias, hexKey);
    },
    async deleteKey(alias) {
      store.delete(alias);
    },
  };
}

/** Derive a 32-byte key from a user passphrase and 16-byte salt via scrypt (for encrypted backups). */
export function deriveKeyFromPassphrase(passphrase: string, salt: Uint8Array): Buffer {
  return scryptSync(passphrase, salt, KEY_BYTES);
}

/** Encrypt a raw byte buffer with AES-256-GCM and a self-describing version-authenticated header. */
export function encryptBufferWithKey(plaintext: Uint8Array, keyHex: string): Buffer {
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== KEY_BYTES) {
    throw new DatabaseKeyError('Database encryption key must be a 32-byte (64-hex) key.');
  }
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(MAGIC_HEADER_V2);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_HEADER_V2, iv, authTag, ciphertext]);
}

/** Decrypt a buffer produced by encryptBufferWithKey (supporting V2 AAD and legacy V1), throwing DatabaseKeyError on wrong/corrupt key. */
export function decryptBufferWithKey(encrypted: Uint8Array, keyHex: string): Buffer {
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== KEY_BYTES) {
    throw new DatabaseKeyError('Database encryption key must be a 32-byte (64-hex) key.');
  }
  const buf = Buffer.from(encrypted);
  const minLen = MAGIC_HEADER_V2.length + IV_LENGTH + AUTH_TAG_LENGTH;
  const headerSlice = buf.subarray(0, MAGIC_HEADER_V2.length);
  const isV2 = headerSlice.equals(MAGIC_HEADER_V2);
  const isV1 = headerSlice.equals(MAGIC_HEADER_V1);

  if (buf.length < minLen || (!isV2 && !isV1)) {
    throw new DatabaseKeyError(
      'Encrypted database file is corrupted or does not match Tallyo vault format.',
    );
  }
  const ivStart = MAGIC_HEADER_V2.length;
  const tagStart = ivStart + IV_LENGTH;
  const dataStart = tagStart + AUTH_TAG_LENGTH;

  const iv = buf.subarray(ivStart, tagStart);
  const authTag = buf.subarray(tagStart, dataStart);
  const ciphertext = buf.subarray(dataStart);

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    if (isV2) {
      decipher.setAAD(MAGIC_HEADER_V2);
    }
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    throw new DatabaseKeyError(
      'Unable to unlock encrypted database. The keychain key does not match this database file. Restore from an encrypted backup if your OS keychain was reset.',
      err,
    );
  }
}

/** Encrypted SQLite vault that keeps plaintext strictly in memory and persists AES-256-GCM bytes to disk. */
export interface EncryptedSqliteVault extends TallyoSqliteConnection {
  /** Atomically encrypt and flush the current SQLite state to the encrypted vault file. */
  persist(): Promise<void>;
}

/** Open or initialize an encrypted local SQLite vault backed by an OS keychain key (zero plaintext on disk). */
export async function openEncryptedSqliteVault(
  vaultFilePath: string,
  keychain: KeychainProvider,
  options?: { keyAlias?: string; migrate?: boolean },
): Promise<EncryptedSqliteVault> {
  const keyAlias = options?.keyAlias ?? 'tallyo.local_db.master_key';
  const vaultExists = existsSync(vaultFilePath);
  let keyHex = await keychain.getKey(keyAlias);

  if (vaultExists && !keyHex) {
    throw new DatabaseKeyError(
      'Local database file exists, but its encryption key was not found in the OS keychain. Please restore from your encrypted backup or reconnect your keychain.',
    );
  }

  if (!keyHex) {
    keyHex = randomBytes(KEY_BYTES).toString('hex');
    await keychain.setKey(keyAlias, keyHex);
  }
  const activeKeyHex: string = keyHex;

  mkdirSync(dirname(vaultFilePath), { recursive: true });
  const { executor, raw } = createNodeSqliteExecutor(':memory:', { enableWal: false });

  if (vaultExists) {
    const encryptedBytes = readFileSync(vaultFilePath);
    const plaintextSqlite = decryptBufferWithKey(encryptedBytes, activeKeyHex);
    raw.deserialize(plaintextSqlite);
    raw.exec('PRAGMA foreign_keys = ON;');
  }

  const conn = createSqliteConnection(executor);

  if (options?.migrate !== false) {
    await conn.migrate();
  }

  const persist = async (): Promise<void> => {
    const sqliteBytes = raw.serialize();
    const encrypted = encryptBufferWithKey(sqliteBytes, activeKeyHex);
    const stagingPath = `${vaultFilePath}.enc.tmp`;
    writeFileSync(stagingPath, encrypted);
    renameSync(stagingPath, vaultFilePath);
  };

  await persist();

  return {
    ...conn,
    persist,
    async close() {
      await persist();
      await conn.close();
    },
  };
}
