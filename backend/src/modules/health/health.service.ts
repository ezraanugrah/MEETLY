import type { FastifyBaseLogger } from 'fastify';
import { withTimeout } from '../../lib/async.js';

export type CheckStatus = 'ok' | 'error';

/** A dependency check: resolves when the dependency is usable, rejects otherwise. */
export type ReadinessCheck = () => Promise<void>;

export interface ReadinessResult {
  ready: boolean;
  checks: Record<string, CheckStatus>;
}

export interface HealthService {
  readiness(log: FastifyBaseLogger): Promise<ReadinessResult>;
}

export const DEFAULT_CHECK_TIMEOUT_MS = 3_000;

/**
 * Runs every named readiness check in parallel, each with a timeout.
 * Phase 1 has `database`; Phase 3 adds `livekit` by passing one more check.
 */
export function createHealthService(
  checks: Readonly<Record<string, ReadinessCheck>>,
  options: { timeoutMs?: number } = {},
): HealthService {
  const timeoutMs = options.timeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;

  return {
    async readiness(log) {
      const entries = Object.entries(checks);
      const outcomes = await Promise.allSettled(
        entries.map(([name, check]) => withTimeout(check(), timeoutMs, `${name} check`)),
      );

      const results: Record<string, CheckStatus> = {};
      outcomes.forEach((outcome, index) => {
        const name = entries[index]?.[0] ?? `check-${index}`;
        if (outcome.status === 'fulfilled') {
          results[name] = 'ok';
        } else {
          results[name] = 'error';
          // Details stay in the logs; clients only see "error".
          log.warn({ err: outcome.reason, check: name }, 'readiness check failed');
        }
      });

      return { ready: Object.values(results).every((status) => status === 'ok'), checks: results };
    },
  };
}
