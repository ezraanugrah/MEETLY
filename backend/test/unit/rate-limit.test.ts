import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.js';
import type { RateLimitRepository } from '../../src/modules/rate-limit/rate-limit.repository.js';
import {
  createRateLimiter,
  type RateLimitRule,
} from '../../src/modules/rate-limit/rate-limit.service.js';

/** In-memory stand-in for the PostgreSQL counters table. */
function memoryRepository() {
  const counters = new Map<string, number>();
  const deletes: Date[] = [];
  const repository: RateLimitRepository = {
    async hit(key, windowStart) {
      const id = `${key}@${windowStart.toISOString()}`;
      const count = (counters.get(id) ?? 0) + 1;
      counters.set(id, count);
      return count;
    },
    async count(key, windowStart) {
      return counters.get(`${key}@${windowStart.toISOString()}`) ?? 0;
    },
    async deleteBefore(cutoff) {
      deletes.push(cutoff);
      return 0;
    },
  };
  return { repository, counters, deletes };
}

const rule: RateLimitRule = { name: 'login:ip', limit: 3, windowSeconds: 900 };

describe('rate limiter', () => {
  it('allows up to the limit, then answers 429 RATE_LIMITED with Retry-After', async () => {
    let now = new Date('2026-12-04T03:05:00Z'); // window 03:00–03:15
    const { repository } = memoryRepository();
    const limiter = createRateLimiter(repository, { now: () => now, cleanupProbability: 0 });
    const hit = [{ rule, subject: '203.0.113.7' }];

    for (let i = 0; i < 3; i++) await limiter.consume(hit);
    const error = await limiter.consume(hit).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      headers: { 'retry-after': '600' },
      extensions: { retryAfterSeconds: 600 },
    });

    // A new window starts fresh.
    now = new Date('2026-12-04T03:15:00Z');
    await expect(limiter.consume(hit)).resolves.toBeUndefined();
  });

  it('counts each subject separately and checks every rule', async () => {
    const now = new Date('2026-12-04T03:00:00Z');
    const { repository } = memoryRepository();
    const limiter = createRateLimiter(repository, { now: () => now, cleanupProbability: 0 });
    const email = { rule: { ...rule, name: 'login:email' }, subject: 'ana@example.test' };

    for (let i = 0; i < 3; i++) {
      await limiter.consume([{ rule, subject: `198.51.100.${i}` }, email]);
    }
    // New IP, same email: the email rule trips.
    await expect(
      limiter.consume([{ rule, subject: '198.51.100.99' }, email]),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    // Email subjects are case-insensitive.
    await expect(
      limiter.consume([{ ...email, subject: 'ANA@example.test' }]),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('stores hashed keys, never the IP or email itself', async () => {
    const { repository, counters } = memoryRepository();
    const limiter = createRateLimiter(repository, { cleanupProbability: 0 });
    await limiter.consume([{ rule, subject: 'ana@example.test' }]);
    const [key] = [...counters.keys()];
    expect(key).toMatch(/^login:ip:[A-Za-z0-9_-]{32}@/);
    expect(key).not.toContain('ana');
  });

  it('deletes counters older than a day now and then', async () => {
    const now = new Date('2026-12-04T03:00:00Z');
    const { repository, deletes } = memoryRepository();
    const limiter = createRateLimiter(repository, {
      now: () => now,
      cleanupProbability: 0.5,
      random: () => 0.1,
    });
    await limiter.consume([{ rule, subject: 'x' }]);
    expect(deletes).toEqual([new Date('2026-12-03T03:00:00Z')]);
  });

  it('check refuses once the limit is used up, without counting itself', async () => {
    const now = new Date('2026-12-04T03:05:00Z');
    const { repository, counters } = memoryRepository();
    const limiter = createRateLimiter(repository, { now: () => now, cleanupProbability: 0 });
    const hit = [{ rule, subject: 'meeting-1:user-1' }];

    for (let i = 0; i < 5; i++) await limiter.check(hit);
    expect(counters.size).toBe(0);

    for (let i = 0; i < 3; i++) await limiter.consume(hit); // three failures
    const error = await limiter.check(hit).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    expect((error as AppError).headers['retry-after']).toBe('600');
  });
});
