import type { Clock } from './clock.js';
import { ValidationError } from './errors.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_V7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Generate an RFC 9562 UUIDv7 string purely from an epoch ms timestamp and 10 random bytes. */
export function generateUuidV7(nowMs: number, randomBytes: Uint8Array): string {
  if (!Number.isInteger(nowMs) || nowMs < 0 || nowMs > 0xffff_ffff_ffff) {
    throw new ValidationError(`UUIDv7 timestamp out of 48-bit unsigned range: ${nowMs}`);
  }
  if (randomBytes.length < 10) {
    throw new ValidationError(
      `UUIDv7 requires at least 10 entropy bytes, got ${randomBytes.length}`,
    );
  }

  const bytes = new Uint8Array(16);
  // 48-bit big-endian unix_ts_ms
  bytes[0] = Math.floor(nowMs / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(nowMs / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(nowMs / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(nowMs / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(nowMs / 2 ** 8) & 0xff;
  bytes[5] = nowMs & 0xff;

  // version 7 (0111) + 12 bits rand_a
  const r0 = randomBytes[0] ?? 0;
  const r1 = randomBytes[1] ?? 0;
  bytes[6] = 0x70 | (r0 & 0x0f);
  bytes[7] = r1;

  // variant (10) + 62 bits rand_b
  const r2 = randomBytes[2] ?? 0;
  bytes[8] = 0x80 | (r2 & 0x3f);
  for (let i = 3; i < 10; i++) {
    bytes[6 + i] = randomBytes[i] ?? 0;
  }

  const hex: string[] = [];
  for (const byte of bytes) {
    hex.push(byte.toString(16).padStart(2, '0'));
  }

  return (
    hex.slice(0, 4).join('') +
    '-' +
    hex.slice(4, 6).join('') +
    '-' +
    hex.slice(6, 8).join('') +
    '-' +
    hex.slice(8, 10).join('') +
    '-' +
    hex.slice(10, 16).join('')
  );
}

/** Validate whether a string is a syntactically valid UUID. */
export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

/** Extract the 48-bit UTC epoch millisecond timestamp from a UUIDv7 string. */
export function extractUuidV7Timestamp(id: string): number {
  if (!UUID_V7_REGEX.test(id)) {
    throw new ValidationError(`Invalid UUIDv7: ${id}`);
  }
  const hex = id.replaceAll('-', '').slice(0, 12);
  return Number.parseInt(hex, 16);
}

/** Create a UUIDv7 generator bound to an injected clock and random-byte provider. */
export function createIdGenerator(
  clock: Clock,
  getRandomBytes: (length: number) => Uint8Array,
): () => string {
  return () => generateUuidV7(clock.now(), getRandomBytes(10));
}
