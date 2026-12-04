import { randomInt } from 'node:crypto';
import { AppError } from '../../lib/errors.js';

/** Smallest and largest meeting ID (docs/DATABASE.md §6): 10 digits, never starting with 0. */
export const MIN_MEETING_CODE = 1_000_000_000;
export const MAX_MEETING_CODE = 9_999_999_999;

/** Insert attempts before giving up with 503 (docs/DATABASE.md §6). */
export const MAX_CODE_ATTEMPTS = 5;

export const MEETING_CODE_PATTERN = /^[1-9][0-9]{9}$/;

/** Returns a random integer in [min, max) — `crypto.randomInt` by default. */
export type RandomInt = (min: number, max: number) => number;

/** A random meeting ID from a cryptographically secure generator. */
export function generateMeetingCode(random: RandomInt = randomInt): string {
  return String(random(MIN_MEETING_CODE, MAX_MEETING_CODE + 1));
}

/**
 * `123 456 7890`, `123-456-7890` and `1234567890` all become `1234567890`.
 * Returns `null` when the result is not a valid meeting ID.
 */
export function normalizeMeetingCode(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  return MEETING_CODE_PATTERN.test(digits) ? digits : null;
}

/** Thrown by an `insert` callback when the code it tried is already taken. */
export class CodeTakenError extends Error {
  constructor() {
    super('Meeting code already taken');
    this.name = 'CodeTakenError';
  }
}

/**
 * Tries `insert` with fresh random codes until one is free (at most 5 attempts). The
 * database's unique index decides; with 9 × 10⁹ codes a retry is rare.
 */
export async function withUniqueCode<T>(
  insert: (code: string) => Promise<T>,
  random: RandomInt = randomInt,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
    try {
      return await insert(generateMeetingCode(random));
    } catch (error) {
      if (!(error instanceof CodeTakenError)) throw error;
    }
  }
  throw new AppError({
    status: 503,
    code: 'SERVICE_UNAVAILABLE',
    detail: 'Could not allocate a meeting ID. Try again.',
    headers: { 'retry-after': '1' },
  });
}
