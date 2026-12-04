import { randomInt } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.js';
import { isUuid, uuidv7 } from '../../src/lib/uuid.js';
import {
  CodeTakenError,
  generateMeetingCode,
  MAX_CODE_ATTEMPTS,
  MAX_MEETING_CODE,
  MIN_MEETING_CODE,
  normalizeMeetingCode,
  withUniqueCode,
} from '../../src/modules/meetings/meeting-code.js';
import { defaultMeetingTitle } from '../../src/modules/meetings/meetings.service.js';

describe('meeting codes (docs/DATABASE.md §6)', () => {
  it('covers exactly 1 000 000 000 – 9 999 999 999', () => {
    expect(generateMeetingCode((min) => min)).toBe('1000000000');
    expect(generateMeetingCode((_min, max) => max - 1)).toBe('9999999999');
    let seen: [number, number] | undefined;
    generateMeetingCode((min, max) => {
      seen = [min, max];
      return min;
    });
    expect(seen).toEqual([MIN_MEETING_CODE, MAX_MEETING_CODE + 1]);
  });

  it('draws from the cryptographic generator: 10 digits, never a leading 0, every first digit used', () => {
    const firstDigits = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const code = generateMeetingCode();
      expect(code).toMatch(/^[1-9][0-9]{9}$/);
      firstDigits.add(code[0] ?? '');
    }
    expect([...firstDigits].sort().join('')).toBe('123456789');
  });

  // FR-MEET-02. Plain random draws can repeat (10 000 of 9 × 10⁹ codes collide with a chance of
  // about 0.6 %), which is why creation retries against the unique index. This test runs that
  // same path against an in-memory "index".
  it('allocates 10 000 codes without a duplicate', async () => {
    const taken = new Set<string>();
    const insert = async (code: string) => {
      if (taken.has(code)) throw new CodeTakenError();
      taken.add(code);
      return code;
    };
    for (let i = 0; i < 10_000; i++) await withUniqueCode(insert, randomInt);
    expect(taken.size).toBe(10_000);
  });

  it('retries a taken code with a new one', async () => {
    const draws = [1_234_567_890, 1_234_567_890, 2_222_222_222];
    const taken = new Set(['1234567890']);
    const tried: string[] = [];
    const code = await withUniqueCode(
      async (candidate) => {
        tried.push(candidate);
        if (taken.has(candidate)) throw new CodeTakenError();
        return candidate;
      },
      () => draws.shift() ?? 0,
    );
    expect(code).toBe('2222222222');
    expect(tried).toEqual(['1234567890', '1234567890', '2222222222']);
  });

  it(`gives up after ${MAX_CODE_ATTEMPTS} taken codes with 503`, async () => {
    let attempts = 0;
    const error = await withUniqueCode(async () => {
      attempts++;
      throw new CodeTakenError();
    }).catch((caught: unknown) => caught);
    expect(attempts).toBe(MAX_CODE_ATTEMPTS);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).status).toBe(503);
    expect((error as AppError).headers['retry-after']).toBe('1');
  });

  it('passes other errors through without retrying', async () => {
    let attempts = 0;
    await expect(
      withUniqueCode(async () => {
        attempts++;
        throw new Error('database down');
      }),
    ).rejects.toThrow('database down');
    expect(attempts).toBe(1);
  });

  it.each([
    ['1234567890', '1234567890'],
    ['123 456 7890', '1234567890'],
    ['123-456-7890', '1234567890'],
    [' 123-456 7890 ', '1234567890'],
  ])('normalises %j', (input, expected) => {
    expect(normalizeMeetingCode(input)).toBe(expected);
  });

  it.each([
    '0123456789',
    '123456789',
    '12345678901',
    '12345abcde',
    '123.456.7890',
    '١٢٣٤٥٦٧٨٩٠',
    '',
  ])('refuses %j', (input) => {
    expect(normalizeMeetingCode(input)).toBeNull();
  });
});

describe('uuidv7', () => {
  it('is a version 7, variant 10 UUID that starts with the time', () => {
    const at = Date.UTC(2026, 11, 4, 8, 0, 0);
    const id = uuidv7(at);
    expect(isUuid(id)).toBe(true);
    expect(id[14]).toBe('7');
    expect(['8', '9', 'a', 'b']).toContain(id[19]);
    expect(Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16)).toBe(at);
  });

  it('sorts by time and is unique', () => {
    const ids = Array.from({ length: 1000 }, (_, i) => uuidv7(1_800_000_000_000 + i));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(Array.from({ length: 1000 }, () => uuidv7())).size).toBe(1000);
  });

  it('isUuid refuses other strings', () => {
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid(`${uuidv7()}x`)).toBe(false);
  });
});

describe('default meeting title', () => {
  it('follows the creator language', () => {
    expect(defaultMeetingTitle('Ana Putri', 'id')).toBe('Rapat Ana Putri');
    expect(defaultMeetingTitle('Ana Putri', 'en')).toBe("Ana Putri's meeting");
  });

  it('fits the 100-character limit', () => {
    expect(defaultMeetingTitle('x'.repeat(60), 'en')).toHaveLength(70);
    expect(defaultMeetingTitle('x'.repeat(99), 'en').length).toBeLessThanOrEqual(100);
  });
});
