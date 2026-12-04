import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/errors.js';
import { healthzResponseSchema, readyzResponseSchema } from './health.schemas.js';
import type { HealthService } from './health.service.js';

export interface HealthRoutesOptions {
  healthService: HealthService;
}

/** `GET /healthz` and `GET /readyz` (docs/API_SPECIFICATION.md §9). Public. */
export const healthRoutes: FastifyPluginAsyncZod<HealthRoutesOptions> = async (app, options) => {
  const { healthService } = options;

  app.get('/healthz', { schema: { response: { 200: healthzResponseSchema } } }, async () => ({
    status: 'ok' as const,
  }));

  app.get('/readyz', { schema: { response: { 200: readyzResponseSchema } } }, async (request) => {
    const { ready, checks } = await healthService.readiness(request.log);
    if (!ready) {
      throw new AppError({
        status: 503,
        code: 'NOT_READY',
        detail: 'One or more dependencies are unavailable.',
        extensions: { checks },
      });
    }
    return { status: 'ready' as const, checks };
  });
};
