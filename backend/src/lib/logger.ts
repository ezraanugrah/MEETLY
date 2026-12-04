import { type FastifyServerOptions, LogController } from 'fastify';
import type { AppConfig } from '../config/env.js';

const SENSITIVE_KEYS = [
  'authorization',
  'cookie',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'idToken',
] as const;

/**
 * Pino redaction paths (docs/SECURITY.md §8). Sensitive keys are censored at the
 * top level of a log object and up to two levels below it (e.g. `body.password`,
 * `body.user.password`), plus request/response headers.
 */
export const REDACT_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
];

export function loggerOptions(config: Pick<AppConfig, 'logLevel'>): FastifyServerOptions['logger'] {
  return {
    level: config.logLevel,
    redact: { paths: [...REDACT_PATHS], censor: '[Redacted]' },
  };
}

/**
 * Logs the request id as `requestId` and skips Fastify's per-request
 * "incoming request" / "request completed" lines for `quietRoutes` (health probes).
 * Errors on those routes are still logged by the error handler.
 */
export function createLogController(quietRoutes: readonly string[] = []): LogController {
  const quiet = new Set(quietRoutes);
  return new LogController({
    requestIdLogLabel: 'requestId',
    disableRequestLogging: (request) => quiet.has(request.routeOptions.url ?? ''),
  });
}
