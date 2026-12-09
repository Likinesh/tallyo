import { z } from 'zod';

/** Stored App Lock configuration (zero plaintext passphrases or recovery keys stored). */
export const AppLockConfigSchema = z.object({
  enabled: z.boolean(),
  passphraseSalt: z.string(),
  passphraseHash: z.string(),
  recoveryKeySalt: z.string(),
  recoveryKeyHash: z.string(),
  idleTimeoutMinutes: z.number().int().min(1).max(120).default(5),
});

/** Local App Lock metadata persisted inside encrypted SQLite settings. */
export type AppLockConfig = z.infer<typeof AppLockConfigSchema>;

/** Backup freshness status displayed in Settings and Overview (F-18 / SEC-9). */
export interface BackupHealthSummary {
  status: 'good' | 'stale' | 'missing';
  ageDays: number | null;
  label: string;
}

const DEFAULT_LOCK_CONFIG: AppLockConfig = {
  enabled: false,
  passphraseSalt: '',
  passphraseHash: '',
  recoveryKeySalt: '',
  recoveryKeyHash: '',
  idleTimeoutMinutes: 5,
};

/** Validate minimum passphrase length for App Lock and encrypted backups. */
export function isPassphraseValidFormat(passphrase: string): boolean {
  return passphrase.trim().length >= 6;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function encodeUtf8(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      const cp = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function sha256Hex(message: string): string {
  const bytes = encodeUtf8(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x1_0000_0000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (v: number, n: number) => (v >>> n) | (v << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15] ?? 0, 7) ^ rotr(w[i - 15] ?? 0, 18) ^ ((w[i - 15] ?? 0) >>> 3);
      const s1 = rotr(w[i - 2] ?? 0, 17) ^ rotr(w[i - 2] ?? 0, 19) ^ ((w[i - 2] ?? 0) >>> 10);
      w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0;
    }
    let a = h[0] ?? 0;
    let b = h[1] ?? 0;
    let c = h[2] ?? 0;
    let d = h[3] ?? 0;
    let e = h[4] ?? 0;
    let f = h[5] ?? 0;
    let g = h[6] ?? 0;
    let hh = h[7] ?? 0;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = ((h[0] ?? 0) + a) >>> 0;
    h[1] = ((h[1] ?? 0) + b) >>> 0;
    h[2] = ((h[2] ?? 0) + c) >>> 0;
    h[3] = ((h[3] ?? 0) + d) >>> 0;
    h[4] = ((h[4] ?? 0) + e) >>> 0;
    h[5] = ((h[5] ?? 0) + f) >>> 0;
    h[6] = ((h[6] ?? 0) + g) >>> 0;
    h[7] = ((h[7] ?? 0) + hh) >>> 0;
  }

  return Array.from(h)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

/** Hash a passphrase or recovery key with iterated salted SHA-256 (works purely offline on all runtimes). */
export async function hashSecretWithSalt(secret: string, salt: string): Promise<string> {
  let acc = `tallyo:lock:v1:${salt}:${secret}`;
  for (let i = 0; i < 64; i++) {
    acc = sha256Hex(`${salt}:${acc}`);
  }
  return acc;
}

/** Constant-time-style equality check verifying a secret against stored salt and hash. */
export async function verifySecretHash(
  secret: string,
  salt: string,
  expectedHash: string,
): Promise<boolean> {
  if (!salt || !expectedHash) return false;
  const computed = await hashSecretWithSalt(secret, salt);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

/** Format 16-byte (32-hex) entropy into readable dash-grouped recovery key segments. */
export function formatRecoveryKeyFromHex(hexEntropy: string): string {
  const clean = hexEntropy
    .replace(/[^a-f0-9]/gi, '')
    .toUpperCase()
    .slice(0, 32);
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    groups.push(clean.slice(i, i + 4));
  }
  return groups.join('-');
}

/** Normalize user-entered recovery key ignoring spaces, dashes, and case. */
export function normalizeRecoveryKeyInput(raw: string): string {
  return raw.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

/** Parse persisted App Lock configuration safely with disabled fallback. */
export function parseAppLockConfigJson(raw: string | undefined | null): AppLockConfig {
  if (!raw || !raw.trim()) {
    return { ...DEFAULT_LOCK_CONFIG };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const validated = AppLockConfigSchema.safeParse(parsedJson);
    return validated.success ? validated.data : { ...DEFAULT_LOCK_CONFIG };
  } catch {
    return { ...DEFAULT_LOCK_CONFIG };
  }
}

/** Serialize App Lock configuration to JSON for settings storage. */
export function serializeAppLockConfigJson(config: AppLockConfig): string {
  return JSON.stringify(AppLockConfigSchema.parse(config));
}

/** Compute encrypted backup age badge warning when backup is missing or older than 7 days. */
export function getBackupHealth(
  lastBackupAtMs: string | number | null | undefined,
  nowMs: number,
): BackupHealthSummary {
  if (
    lastBackupAtMs === null ||
    lastBackupAtMs === undefined ||
    String(lastBackupAtMs).trim() === ''
  ) {
    return {
      status: 'missing',
      ageDays: null,
      label: 'No backup yet — export an encrypted backup',
    };
  }
  const ts = typeof lastBackupAtMs === 'number' ? lastBackupAtMs : Number(lastBackupAtMs);
  if (!Number.isFinite(ts) || ts <= 0) {
    return {
      status: 'missing',
      ageDays: null,
      label: 'No backup yet — export an encrypted backup',
    };
  }
  const ageDays = Math.max(0, Math.floor((nowMs - ts) / 86_400_000));
  if (ageDays > 7) {
    return {
      status: 'stale',
      ageDays,
      label: `Last backup: ${ageDays} days ago (backup recommended)`,
    };
  }
  return {
    status: 'good',
    ageDays,
    label: ageDays === 0 ? 'Last backup: today' : `Last backup: ${ageDays} day(s) ago`,
  };
}
