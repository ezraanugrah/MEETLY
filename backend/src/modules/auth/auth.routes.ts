import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf } from '../../plugins/authenticate.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import {
  changePasswordBodySchema,
  googleBodySchema,
  googleSignedInSchema,
  guestBodySchema,
  guestSignedInSchema,
  loginBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  refreshedSchema,
  registerBodySchema,
  signedInSchema,
  toGuestDto,
  toTokensDto,
  toUserDto,
} from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export interface AuthRoutesOptions {
  authService: AuthService;
  rateLimiter: RateLimiter;
}

const noContent = { 204: z.null().describe('No content') };

/** `/auth/*` (docs/API_SPECIFICATION.md §3). Registered under the `/v1` prefix. */
export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, options) => {
  const { authService, rateLimiter } = options;

  app.post(
    '/auth/register',
    { schema: { body: registerBodySchema, response: { 201: signedInSchema } } },
    async (request, reply) => {
      await rateLimiter.consume([
        { rule: RATE_LIMITS.registerPerIp, subject: request.ip },
        { rule: RATE_LIMITS.registerPerEmail, subject: request.body.email },
      ]);
      const { user, tokens } = await authService.register(request.body);
      return reply.status(201).send({ user: toUserDto(user), tokens: toTokensDto(tokens) });
    },
  );

  app.post(
    '/auth/login',
    { schema: { body: loginBodySchema, response: { 200: signedInSchema } } },
    async (request) => {
      await rateLimiter.consume([
        { rule: RATE_LIMITS.loginPerIp, subject: request.ip },
        { rule: RATE_LIMITS.loginPerEmail, subject: request.body.email },
      ]);
      const { user, tokens } = await authService.login(request.body);
      return { user: toUserDto(user), tokens: toTokensDto(tokens) };
    },
  );

  app.post(
    '/auth/google',
    { schema: { body: googleBodySchema, response: { 200: googleSignedInSchema } } },
    async (request) => {
      await rateLimiter.consume([{ rule: RATE_LIMITS.loginPerIp, subject: request.ip }]);
      const { user, tokens, isNewUser } = await authService.google(request.body);
      return { user: toUserDto(user), tokens: toTokensDto(tokens), isNewUser };
    },
  );

  app.post(
    '/auth/guest',
    { schema: { body: guestBodySchema, response: { 201: guestSignedInSchema } } },
    async (request, reply) => {
      await rateLimiter.consume([{ rule: RATE_LIMITS.guestPerIp, subject: request.ip }]);
      const { guest, tokens } = await authService.guest(request.body);
      return reply.status(201).send({ guest: toGuestDto(guest), tokens: toTokensDto(tokens) });
    },
  );

  app.post(
    '/auth/refresh',
    { schema: { body: refreshBodySchema, response: { 200: refreshedSchema } } },
    async (request) => {
      const tokens = await authService.refresh(request.body.refreshToken, request.log);
      return { tokens: toTokensDto(tokens) };
    },
  );

  app.post(
    '/auth/logout',
    {
      preHandler: app.requireAuth(['user', 'guest']),
      schema: { body: logoutBodySchema, response: noContent },
    },
    async (request, reply) => {
      await authService.logout(authOf(request), request.body.refreshToken);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/auth/logout-all',
    { preHandler: app.requireAuth(['user']), schema: { response: noContent } },
    async (request, reply) => {
      await authService.logoutAll(authOf(request));
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/auth/password/change',
    {
      preHandler: app.requireAuth(['user']),
      schema: { body: changePasswordBodySchema, response: noContent },
    },
    async (request, reply) => {
      const auth = authOf(request);
      await rateLimiter.consume([{ rule: RATE_LIMITS.passwordCheckPerUser, subject: auth.sub }]);
      await authService.changePassword(auth, request.body);
      return reply.status(204).send(null);
    },
  );
};
