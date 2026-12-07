import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { unauthenticated } from '../modules/auth/auth.service.js';
import type { CleanupJob } from './cleanup.job.js';

export interface CleanupRoutesOptions {
  cleanup: CleanupJob;
  /** `CRON_SECRET`; `null` turns the endpoint off (`503`). */
  cronSecret: string | null;
}

const count = z.number().int().nonnegative();

const cleanupReportSchema = z.object({
  startedAt: z.string(),
  durationMs: count,
  waitingRequestsExpired: count,
  meetingsNotStartedEnded: count,
  liveMeetings: z.object({ checked: count, ended: count, skipped: count }).nullable(),
  deleted: z.object({
    meetings: count,
    auditEvents: count,
    webhookEvents: count,
    refreshTokens: count,
    guestSessions: count,
    rateLimitCounters: count,
  }),
});

const BEARER = /^Bearer (.+)$/;

/** Compares hashes, so neither the length nor the content of the secret leaks through timing. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * `GET /internal/cleanup` (ADR 031): runs the cleanup job once. Called daily by Vercel Cron,
 * which sends `Authorization: Bearer $CRON_SECRET`. Not part of the public API, so it is left
 * out of `openapi.yaml`. Safe to call again at any time: a run only changes what is still due.
 */
export const cleanupRoutes: FastifyPluginAsyncZod<CleanupRoutesOptions> = async (app, options) => {
  const { cleanup, cronSecret } = options;

  app.get(
    '/internal/cleanup',
    { schema: { hide: true, response: { 200: cleanupReportSchema } } },
    async (request, reply) => {
      if (cronSecret === null) {
        throw new AppError({
          status: 503,
          code: 'NOT_CONFIGURED',
          detail: 'CRON_SECRET is not set on this server.',
        });
      }
      const given = BEARER.exec(request.headers.authorization ?? '')?.[1];
      if (given === undefined || !sameSecret(given, cronSecret)) {
        throw unauthenticated('A valid cron secret is required.');
      }
      const report = await cleanup.run();
      request.log.info({ cleanup: report }, 'cleanup finished');
      reply.header('cache-control', 'no-store');
      return report;
    },
  );
};
