import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { AppConfig } from './config/env.js';
import { createLogController, loggerOptions } from './lib/logger.js';
import type { PrismaClient } from './lib/prisma.js';
import { createHealthRepository } from './modules/health/health.repository.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { createHealthService } from './modules/health/health.service.js';
import { homeRoutes } from './modules/home/home.routes.js';
import { errorHandlerPlugin } from './plugins/error-handler.js';
import { genReqId, requestIdPlugin } from './plugins/request-id.js';

/** External dependencies, created by the caller (server.ts or a test) and closed by it. */
export interface AppDeps {
  prisma: PrismaClient;
}

/** Health probes: called every few seconds, so their request lines are not logged. */
const PROBE_ROUTES = ['/healthz', '/readyz'];

/** Request body limit (docs/SECURITY.md §8). */
const BODY_LIMIT_BYTES = 64 * 1024;

/**
 * Builds the Fastify app without starting it. Tests call this with their own
 * config and dependencies and use `app.inject()`.
 */
export function buildApp(config: AppConfig, deps: AppDeps) {
  const app = Fastify({
    logger: loggerOptions(config),
    genReqId,
    requestIdHeader: false,
    logController: createLogController(PROBE_ROUTES),
    bodyLimit: BODY_LIMIT_BYTES,
  }).withTypeProvider<ZodTypeProvider>();

  // Route schemas are zod schemas: they validate input and serialize output.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.register(requestIdPlugin);
  app.register(errorHandlerPlugin);

  const healthRepository = createHealthRepository(deps.prisma);
  const healthService = createHealthService({
    database: () => healthRepository.pingDatabase(),
    // Phase 3: livekit: () => liveKitGateway.ping(),
  });
  app.register(healthRoutes, { healthService });
  app.register(homeRoutes, { healthService });

  return app;
}

export type App = ReturnType<typeof buildApp>;
