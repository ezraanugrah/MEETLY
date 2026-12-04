import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf } from '../../plugins/authenticate.js';
import { displayNameSchema, toUserDto, userSchema } from '../auth/auth.schemas.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import type { MeService } from './me.service.js';

export interface MeRoutesOptions {
  meService: MeService;
  rateLimiter: RateLimiter;
}

const patchMeBodySchema = z.strictObject({
  displayName: displayNameSchema.optional(),
  avatarUrl: z
    .url({ protocol: /^https$/, error: 'must be an https URL' })
    .max(2048)
    .nullable()
    .optional(),
});

/** The body is optional (Google-only accounts send none); Fastify gives `null` then. */
const deleteMeBodySchema = z
  .strictObject({ password: z.string().max(1024).optional() })
  .nullish()
  .transform((body) => body ?? {});

/** `GET/PATCH/DELETE /me` (docs/API_SPECIFICATION.md §4). Users only, not guests. */
export const meRoutes: FastifyPluginAsyncZod<MeRoutesOptions> = async (app, options) => {
  const { meService, rateLimiter } = options;
  const usersOnly = app.requireAuth(['user']);

  app.get(
    '/me',
    { preHandler: usersOnly, schema: { response: { 200: userSchema } } },
    async (request) => toUserDto(await meService.get(authOf(request))),
  );

  app.patch(
    '/me',
    { preHandler: usersOnly, schema: { body: patchMeBodySchema, response: { 200: userSchema } } },
    async (request) => toUserDto(await meService.update(authOf(request), request.body)),
  );

  app.delete(
    '/me',
    {
      preHandler: usersOnly,
      schema: { body: deleteMeBodySchema, response: { 204: z.null().describe('No content') } },
    },
    async (request, reply) => {
      const auth = authOf(request);
      await rateLimiter.consume([{ rule: RATE_LIMITS.passwordCheckPerUser, subject: auth.sub }]);
      await meService.delete(auth, request.body);
      return reply.status(204).send(null);
    },
  );
};
