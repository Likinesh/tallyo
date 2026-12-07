import { describe, expect, it } from 'vitest';
import {
  ValidationError,
  createIdGenerator,
  createFixedClock,
  extractUuidV7Timestamp,
  generateUuidV7,
  isValidUuid,
} from '../index.js';

describe('id', () => {
  it('generates valid RFC 9562 UUIDv7 strings', () => {
    const entropy = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const id = generateUuidV7(1765000000000, entropy);

    expect(isValidUuid(id)).toBe(true);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(extractUuidV7Timestamp(id)).toBe(1765000000000);
  });

  it('sorts lexicographically by creation timestamp', () => {
    const entropy = new Uint8Array(10).fill(0xaa);
    const id1 = generateUuidV7(1765000000000, entropy);
    const id2 = generateUuidV7(1765000000001, entropy);
    const id3 = generateUuidV7(1765000060000, entropy);

    const sorted = [id3, id1, id2].sort();
    expect(sorted).toEqual([id1, id2, id3]);
  });

  it('supports injectable clock and random byte provider', () => {
    const clock = createFixedClock(1765100000123);
    let counter = 0;
    const gen = createIdGenerator(clock, (len) => {
      const buf = new Uint8Array(len);
      buf.fill(++counter);
      return buf;
    });

    const a = gen();
    const b = gen();
    expect(a).not.toBe(b);
    expect(extractUuidV7Timestamp(a)).toBe(1765100000123);
  });

  it('throws ValidationError on negative timestamps or insufficient entropy', () => {
    expect(() => generateUuidV7(-1, new Uint8Array(10))).toThrow(ValidationError);
    expect(() => generateUuidV7(1000, new Uint8Array(4))).toThrow(ValidationError);
  });
});
