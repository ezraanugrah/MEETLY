import type { PrismaClient } from '../../lib/prisma.js';

export interface RateLimitRepository {
  /** Adds one hit to the counter of `key` in the window starting at `windowStart`; returns the new count. */
  hit(key: string, windowStart: Date): Promise<number>;
  /** The counter of `key` in the window starting at `windowStart` (0 when there is none). */
  count(key: string, windowStart: Date): Promise<number>;
  /** Deletes counters of windows that started before `cutoff`; returns how many. */
  deleteBefore(cutoff: Date): Promise<number>;
}

export function createRateLimitRepository(prisma: PrismaClient): RateLimitRepository {
  return {
    async hit(key, windowStart) {
      // One atomic statement, so parallel requests (or serverless instances) never lose a hit.
      const rows = await prisma.$queryRaw<{ count: number }[]>`
        INSERT INTO rate_limit_counters (key, window_start, count)
        VALUES (${key}, ${windowStart}, 1)
        ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_counters.count + 1
        RETURNING count`;
      return Number(rows[0]?.count ?? 1);
    },

    async count(key, windowStart) {
      const row = await prisma.rateLimitCounter.findUnique({
        where: { key_windowStart: { key, windowStart } },
        select: { count: true },
      });
      return row?.count ?? 0;
    },

    async deleteBefore(cutoff) {
      const { count } = await prisma.rateLimitCounter.deleteMany({
        where: { windowStart: { lt: cutoff } },
      });
      return count;
    },
  };
}
