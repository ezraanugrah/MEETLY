import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { pickLanguage } from '../../lib/language.js';
import { authOf } from '../../plugins/authenticate.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import {
  createMeetingBodySchema,
  decodeCursor,
  encodeCursor,
  listMeetingsQuerySchema,
  lookupBodySchema,
  lookupResultSchema,
  meetingListSchema,
  meetingParamsSchema,
  meetingSchema,
  toMeetingDto,
  updateMeetingBodySchema,
} from './meetings.schemas.js';
import type { MeetingsService } from './meetings.service.js';

export interface MeetingsRoutesOptions {
  meetingsService: MeetingsService;
  rateLimiter: RateLimiter;
}

/** `/meetings` (docs/API_SPECIFICATION.md §5). Joining (§6) comes in task 3.2. */
export const meetingsRoutes: FastifyPluginAsyncZod<MeetingsRoutesOptions> = async (
  app,
  options,
) => {
  const { meetingsService, rateLimiter } = options;
  const usersOnly = app.requireAuth(['user']);
  const usersAndGuests = app.requireAuth(['user', 'guest']);

  app.post(
    '/meetings',
    {
      preHandler: usersOnly,
      schema: { body: createMeetingBodySchema, response: { 201: meetingSchema } },
    },
    async (request, reply) => {
      const language = pickLanguage(request.headers['accept-language']);
      const view = await meetingsService.create(authOf(request), request.body, language);
      return reply.status(201).send(toMeetingDto(view));
    },
  );

  app.get(
    '/meetings',
    {
      preHandler: usersOnly,
      schema: { querystring: listMeetingsQuerySchema, response: { 200: meetingListSchema } },
    },
    async (request) => {
      const { scope, limit, cursor } = request.query;
      const page = await meetingsService.list(
        authOf(request),
        scope,
        limit,
        cursor === undefined ? null : decodeCursor(cursor),
      );
      return {
        items: page.items.map(toMeetingDto),
        nextCursor: page.nextCursor === null ? null : encodeCursor(page.nextCursor),
      };
    },
  );

  app.post(
    '/meetings/lookup',
    {
      preHandler: usersAndGuests,
      schema: { body: lookupBodySchema, response: { 200: lookupResultSchema } },
    },
    async (request) => {
      await rateLimiter.consume([
        { rule: RATE_LIMITS.lookupPerSubject, subject: authOf(request).sub },
        { rule: RATE_LIMITS.lookupPerIp, subject: request.ip },
      ]);
      return meetingsService.lookup(request.body.code);
    },
  );

  app.get(
    '/meetings/:meetingId',
    {
      preHandler: usersOnly,
      schema: { params: meetingParamsSchema, response: { 200: meetingSchema } },
    },
    async (request) =>
      toMeetingDto(await meetingsService.get(authOf(request), request.params.meetingId)),
  );

  app.patch(
    '/meetings/:meetingId',
    {
      preHandler: usersOnly,
      schema: {
        params: meetingParamsSchema,
        body: updateMeetingBodySchema,
        response: { 200: meetingSchema },
      },
    },
    async (request) =>
      toMeetingDto(
        await meetingsService.update(authOf(request), request.params.meetingId, request.body),
      ),
  );

  app.post(
    '/meetings/:meetingId/cancel',
    {
      preHandler: usersOnly,
      schema: { params: meetingParamsSchema, response: { 200: meetingSchema } },
    },
    async (request) =>
      toMeetingDto(await meetingsService.cancel(authOf(request), request.params.meetingId)),
  );
};
