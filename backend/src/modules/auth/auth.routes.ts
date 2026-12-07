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
  toUserDto,
} from './auth.schemas.js';
import { type AuthService, unauthenticated } from './auth.service.js';
import {
  clearRefreshCookie,
  webClientHeadersSchema as headers,
  issueTokens,
  refreshTokenOf,
  type WebSessionOptions,
} from './web-session.js';

export interface AuthRoutesOptions extends WebSessionOptions {
  authService: AuthService;
  rateLimiter: RateLimiter;
}

const noContent = { 204: z.null().describe('No content') };

/** `/auth/*` (docs/API_SPECIFICATION.md §3). Registered under the `/v1` prefix. */
export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, options) => {
  const { authService, rateLimiter } = options;
  const tokensFor = (
    request: Parameters<typeof issueTokens>[0],
    reply: Parameters<typeof issueTokens>[1],
    tokens: Parameters<typeof issueTokens>[2],
  ) => issueTokens(request, reply, tokens, options);

  app.post(
    '/auth/register',
    { schema: { headers, body: registerBodySchema, response: { 201: signedInSchema } } },
    async (request, reply) => {
      await rateLimiter.consume([
        { rule: RATE_LIMITS.registerPerIp, subject: request.ip },
        { rule: RATE_LIMITS.registerPerEmail, subject: request.body.email },
      ]);
      const { user, tokens } = await authService.register(request.body);
      return reply
        .status(201)
        .send({ user: toUserDto(user), tokens: tokensFor(request, reply, tokens) });
    },
  );

  app.post(
    '/auth/login',
    { schema: { headers, body: loginBodySchema, response: { 200: signedInSchema } } },
    async (request, reply) => {
      await rateLimiter.consume([
        { rule: RATE_LIMITS.loginPerIp, subject: request.ip },
        { rule: RATE_LIMITS.loginPerEmail, subject: request.body.email },
      ]);
      const { user, tokens } = await authService.login(request.body);
      return { user: toUserDto(user), tokens: tokensFor(request, reply, tokens) };
    },
  );

  app.post(
    '/auth/google',
    { schema: { headers, body: googleBodySchema, response: { 200: googleSignedInSchema } } },
    async (request, reply) => {
      await rateLimiter.consume([{ rule: RATE_LIMITS.loginPerIp, subject: request.ip }]);
      const { user, tokens, isNewUser } = await authService.google(request.body);
      return { user: toUserDto(user), tokens: tokensFor(request, reply, tokens), isNewUser };
    },
  );

  app.post(
    '/auth/guest',
    { schema: { headers, body: guestBodySchema, response: { 201: guestSignedInSchema } } },
    async (request, reply) => {
      await rateLimiter.consume([{ rule: RATE_LIMITS.guestPerIp, subject: request.ip }]);
      const { guest, tokens } = await authService.guest(request.body);
      return reply
        .status(201)
        .send({ guest: toGuestDto(guest), tokens: tokensFor(request, reply, tokens) });
    },
  );

  app.post(
    '/auth/refresh',
    { schema: { headers, body: refreshBodySchema, response: { 200: refreshedSchema } } },
    async (request, reply) => {
      const refreshToken = refreshTokenOf(request, request.body);
      if (refreshToken === undefined) throw unauthenticated('A refresh token is required.');
      const tokens = await authService.refresh(refreshToken, request.log);
      return { tokens: tokensFor(request, reply, tokens) };
    },
  );

  app.post(
    '/auth/logout',
    {
      preHandler: app.requireAuth(['user', 'guest']),
      schema: { headers, body: logoutBodySchema, response: noContent },
    },
    async (request, reply) => {
      const refreshToken = refreshTokenOf(request, request.body);
      // The web app may have no cookie left (signed out in another tab): nothing to revoke.
      if (refreshToken !== undefined) await authService.logout(authOf(request), refreshToken);
      clearRefreshCookie(request, reply, options);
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
