import { createHash } from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import type { RateLimitRepository } from './rate-limit.repository.js';

/** One limit: at most `limit` requests per `windowSeconds` for one subject (IP, email, user). */
export interface RateLimitRule {
  /** Stable name, part of the counter key, e.g. `login:ip`. */
  name: string;
  limit: number;
  windowSeconds: number;
}

const ONE_MINUTE = 60;
const FIFTEEN_MINUTES = 15 * 60;
const ONE_HOUR = 60 * 60;

/**
 * Initial limits from docs/API_SPECIFICATION.md §10 (tuned after testing). Many phones in
 * Indonesia share one public IP (carrier-grade NAT), so the per-IP limits may need raising.
 */
export const RATE_LIMITS = {
  loginPerIp: { name: 'login:ip', limit: 10, windowSeconds: FIFTEEN_MINUTES },
  loginPerEmail: { name: 'login:email', limit: 10, windowSeconds: FIFTEEN_MINUTES },
  registerPerIp: { name: 'register:ip', limit: 10, windowSeconds: FIFTEEN_MINUTES },
  registerPerEmail: { name: 'register:email', limit: 10, windowSeconds: FIFTEEN_MINUTES },
  guestPerIp: { name: 'guest:ip', limit: 10, windowSeconds: ONE_HOUR },
  passwordCheckPerUser: { name: 'password:user', limit: 10, windowSeconds: FIFTEEN_MINUTES },
  /** Per account or guest session. */
  lookupPerSubject: { name: 'lookup:subject', limit: 30, windowSeconds: ONE_MINUTE },
  lookupPerIp: { name: 'lookup:ip', limit: 60, windowSeconds: ONE_MINUTE },
  /** Per account or guest session. */
  joinPerSubject: { name: 'join:subject', limit: 30, windowSeconds: ONE_MINUTE },
  joinPerIp: { name: 'join:ip', limit: 60, windowSeconds: ONE_MINUTE },
  /** Wrong meeting passwords, per meeting and caller (FR-PASS-01). Counted only on failure. */
  meetingPasswordWrong: { name: 'meeting-password', limit: 5, windowSeconds: FIFTEEN_MINUTES },
  /** Host and co-host actions, per member. */
  hostControlPerMember: { name: 'host-control:member', limit: 60, windowSeconds: ONE_MINUTE },
} as const satisfies Record<string, RateLimitRule>;

export interface RateLimitHit {
  rule: RateLimitRule;
  /** IP address, email or user id. Stored only as a hash. */
  subject: string;
}

export interface RateLimiter {
  /** Counts one request against every rule; throws `429 RATE_LIMITED` if any is over its limit. */
  consume(hits: readonly RateLimitHit[]): Promise<void>;
  /**
   * Throws `429 RATE_LIMITED` if any rule has already used its whole limit, without counting.
   * For limits that count only failures: check first, `consume` on failure.
   */
  check(hits: readonly RateLimitHit[]): Promise<void>;
}

export interface RateLimiterOptions {
  now?: () => Date;
  /** Chance per call of deleting old counters (cheap housekeeping until Phase 3's cleanup job). */
  cleanupProbability?: number;
  random?: () => number;
}

/** Counters older than this are deleted by the housekeeping step. */
const KEEP_COUNTERS_MS = 24 * 60 * 60 * 1000;

/** Emails and IPs are personal data: the counter key holds a hash, not the value. */
function counterKey(rule: RateLimitRule, subject: string): string {
  const digest = createHash('sha256').update(subject.toLowerCase(), 'utf8').digest('base64url');
  return `${rule.name}:${digest.slice(0, 32)}`;
}

/**
 * Fixed-window rate limiter backed by PostgreSQL (ADR 023): serverless instances share no
 * memory, so counters live in the database.
 */
export function createRateLimiter(
  repository: RateLimitRepository,
  options: RateLimiterOptions = {},
): RateLimiter {
  const now = options.now ?? (() => new Date());
  const cleanupProbability = options.cleanupProbability ?? 0.01;
  const random = options.random ?? Math.random;

  function windowOf(rule: RateLimitRule, time: Date) {
    const windowMs = rule.windowSeconds * 1000;
    const start = new Date(Math.floor(time.getTime() / windowMs) * windowMs);
    const secondsLeft = Math.ceil((start.getTime() + windowMs - time.getTime()) / 1000);
    return { start, secondsLeft: Math.max(secondsLeft, 1) };
  }

  function rateLimited(retryAfterSeconds: number): AppError {
    return new AppError({
      status: 429,
      code: 'RATE_LIMITED',
      title: 'Too many requests',
      detail: 'Too many attempts. Try again later.',
      extensions: { retryAfterSeconds },
      headers: { 'retry-after': String(retryAfterSeconds) },
    });
  }

  return {
    async consume(hits) {
      const time = now();
      let retryAfterSeconds = 0;

      for (const { rule, subject } of hits) {
        const window = windowOf(rule, time);
        const count = await repository.hit(counterKey(rule, subject), window.start);
        if (count > rule.limit) {
          retryAfterSeconds = Math.max(retryAfterSeconds, window.secondsLeft);
        }
      }

      if (cleanupProbability > 0 && random() < cleanupProbability) {
        await repository.deleteBefore(new Date(time.getTime() - KEEP_COUNTERS_MS));
      }

      if (retryAfterSeconds > 0) throw rateLimited(retryAfterSeconds);
    },

    async check(hits) {
      const time = now();
      let retryAfterSeconds = 0;
      for (const { rule, subject } of hits) {
        const window = windowOf(rule, time);
        const count = await repository.count(counterKey(rule, subject), window.start);
        if (count >= rule.limit)
          retryAfterSeconds = Math.max(retryAfterSeconds, window.secondsLeft);
      }
      if (retryAfterSeconds > 0) throw rateLimited(retryAfterSeconds);
    },
  };
}
