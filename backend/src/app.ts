import cookie from '@fastify/cookie';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { AppConfig } from './config/env.js';
import { type CleanupJob, createCleanupJob } from './jobs/cleanup.job.js';
import { createCleanupRepository } from './jobs/cleanup.repository.js';
import { cleanupRoutes } from './jobs/cleanup.routes.js';
import { createLogController, loggerOptions } from './lib/logger.js';
import type { PrismaClient } from './lib/prisma.js';
import { createTokenService } from './lib/tokens.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createGoogleVerifier, type GoogleVerifier } from './modules/auth/google.js';
import { createSessionsRepository } from './modules/auth/sessions.repository.js';
import { createUsersRepository } from './modules/auth/users.repository.js';
import { createHealthRepository } from './modules/health/health.repository.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { createHealthService } from './modules/health/health.service.js';
import { homeRoutes } from './modules/home/home.routes.js';
import {
  createUnconfiguredLiveKitGateway,
  type LiveKitGateway,
  unconfiguredWebhookVerifier,
} from './modules/livekit/livekit.gateway.js';
import {
  createLiveKitGateway,
  createLiveKitWebhookVerifier,
} from './modules/livekit/livekit.sdk-gateway.js';
import { meRoutes } from './modules/me/me.routes.js';
import { createMeService } from './modules/me/me.service.js';
import { hostControlsRoutes } from './modules/meetings/host-controls.routes.js';
import { createHostControlsService } from './modules/meetings/host-controls.service.js';
import { joinRoutes } from './modules/meetings/join.routes.js';
import { createJoinService } from './modules/meetings/join.service.js';
import { createJoinRequestsRepository } from './modules/meetings/join-requests.repository.js';
import { liveKitWebhookRoutes } from './modules/meetings/livekit-webhook.routes.js';
import { createLobbyService } from './modules/meetings/lobby.service.js';
import { createLobbyNotifier } from './modules/meetings/lobby-notifier.js';
import { createMeetingsRepository } from './modules/meetings/meetings.repository.js';
import { meetingsRoutes } from './modules/meetings/meetings.routes.js';
import { createMeetingsService } from './modules/meetings/meetings.service.js';
import { createMembersRepository } from './modules/meetings/members.repository.js';
import { createRoomEventsRepository } from './modules/meetings/room-events.repository.js';
import { createRoomEventsService } from './modules/meetings/room-events.service.js';
import { createRateLimitRepository } from './modules/rate-limit/rate-limit.repository.js';
import {
  createRateLimiter,
  type RateLimiterOptions,
} from './modules/rate-limit/rate-limit.service.js';
import { authenticatePlugin } from './plugins/authenticate.js';
import { errorHandlerPlugin } from './plugins/error-handler.js';
import { openApiPlugin } from './plugins/openapi.js';
import { genReqId, requestIdPlugin } from './plugins/request-id.js';

/** External dependencies, created by the caller (server.ts or a test) and closed by it. */
export interface AppDeps {
  prisma: PrismaClient;
  /** Tests: a verifier with local keys. Default: Google's keys, if client ids are configured. */
  googleVerifier?: GoogleVerifier;
  /** Tests: rate-limiter clock. */
  rateLimiter?: RateLimiterOptions;
  /**
   * LiveKit (Phase 3). Tests pass a fake. Default: the real server from `config.liveKit`, or,
   * when LiveKit is not configured, a gateway that answers `503 LIVEKIT_UNAVAILABLE`, so no call
   * pretends to start.
   */
  liveKit?: LiveKitGateway;
  /** Tests: where log lines go (default: stdout). */
  logStream?: NodeJS.WritableStream;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** The cleanup job (ADR 031): run hourly by server.ts, daily by Vercel Cron. */
    cleanup: CleanupJob;
  }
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
  const logger = loggerOptions(config) as Exclude<
    FastifyServerOptions['logger'],
    boolean | undefined
  >;
  const app = Fastify({
    logger: deps.logStream ? { ...logger, stream: deps.logStream } : logger,
    trustProxy: config.trustProxy,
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
  // Reads and sets the web app's refresh-token cookie (ADR 032); no other cookies are used.
  app.register(cookie);
  // Before any route: it documents the routes registered after it (openapi.yaml).
  app.register(openApiPlugin);

  // LiveKit (ADR 028): only the gateway touches the SDK.
  const liveKitConfigured = deps.liveKit !== undefined || config.liveKit !== null;
  const liveKit =
    deps.liveKit ??
    (config.liveKit ? createLiveKitGateway(config.liveKit) : createUnconfiguredLiveKitGateway());

  const healthRepository = createHealthRepository(deps.prisma);
  const healthService = createHealthService({
    database: () => healthRepository.pingDatabase(),
    // A server without LiveKit is still ready for accounts and meetings; joins answer 503.
    ...(liveKitConfigured ? { livekit: () => liveKit.ping() } : {}),
  });
  app.register(healthRoutes, { healthService });
  app.register(homeRoutes, { healthService });

  // Accounts and sessions (Phase 2).
  const tokens = createTokenService(config.jwt);
  const users = createUsersRepository(deps.prisma);
  const sessions = createSessionsRepository(deps.prisma);
  const rateLimiter = createRateLimiter(createRateLimitRepository(deps.prisma), deps.rateLimiter);
  const google =
    deps.googleVerifier ??
    (config.googleClientIds.length > 0 ? createGoogleVerifier(config.googleClientIds) : undefined);
  const authService = createAuthService({ users, sessions, tokens, google });
  const meService = createMeService({ users });

  // Meetings, joining and the waiting room (Phase 3).
  const meetings = createMeetingsRepository(deps.prisma);
  const joinRequests = createJoinRequestsRepository(deps.prisma);
  const notifyLobby = createLobbyNotifier({
    meetings,
    liveKit,
    onError: (error, context) => app.log.warn({ err: error }, `${context} failed`),
  });
  const members = createMembersRepository(deps.prisma);
  const meetingsService = createMeetingsService({ meetings, joinRequests, members, users });
  const joinService = createJoinService({
    meetings,
    joinRequests,
    users,
    sessions,
    liveKit,
    rateLimiter,
    notifyLobby,
  });
  const lobbyService = createLobbyService({
    meetings,
    joinRequests,
    liveKit,
    rateLimiter,
    notifyLobby,
  });
  const hostControls = createHostControlsService({
    meetings,
    members,
    liveKit,
    rateLimiter,
    onLiveKitError: (error, context) => app.log.warn({ err: error }, `${context} failed`),
  });

  // LiveKit webhooks (ADR 030): signed with the API secret from config.liveKit.
  const roomEventsRepository = createRoomEventsRepository(deps.prisma);
  const roomEvents = createRoomEventsService({
    roomEvents: roomEventsRepository,
    meetings,
    members,
    liveKit,
    onLiveKitError: (error, context) => app.log.warn({ err: error }, `${context} failed`),
  });
  const verifyWebhook = config.liveKit
    ? createLiveKitWebhookVerifier(config.liveKit)
    : unconfiguredWebhookVerifier;
  app.register(liveKitWebhookRoutes, { verifyWebhook, roomEvents });

  // Housekeeping (ADR 031).
  const cleanup = createCleanupJob({
    cleanup: createCleanupRepository(deps.prisma),
    roomEvents: roomEventsRepository,
    liveKit,
    liveKitConfigured,
    onLiveKitError: (error, context) => app.log.warn({ err: error }, `${context} failed`),
  });
  app.decorate('cleanup', cleanup);
  app.register(cleanupRoutes, { cleanup, cronSecret: config.cronSecret });

  app.register(authenticatePlugin, { tokens });
  app.register(
    async (v1) => {
      v1.register(authRoutes, {
        authService,
        rateLimiter,
        secureCookies: config.nodeEnv === 'production',
      });
      v1.register(meRoutes, { meService, rateLimiter });
      v1.register(meetingsRoutes, { meetingsService, rateLimiter });
      v1.register(joinRoutes, { joinService, lobbyService, rateLimiter });
      v1.register(hostControlsRoutes, { hostControls });
    },
    { prefix: '/v1' },
  );

  return app;
}

export type App = ReturnType<typeof buildApp>;
