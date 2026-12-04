import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf } from '../../plugins/authenticate.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import {
  admitAllSchema,
  admittedSchema,
  decidedSchema,
  joinBodySchema,
  joinRequestListSchema,
  joinRequestParamsSchema,
  listJoinRequestsQuerySchema,
  meetingJoinRequestParamsSchema,
  pollSchema,
  toAdmittedDto,
  toJoinRequestDto,
  waitingSchema,
} from './join.schemas.js';
import { type JoinService, POLL_AFTER_MS } from './join.service.js';
import type { LobbyService } from './lobby.service.js';
import { meetingParamsSchema } from './meetings.schemas.js';

export interface JoinRoutesOptions {
  joinService: JoinService;
  lobbyService: LobbyService;
  rateLimiter: RateLimiter;
}

/** Joining and the waiting room (docs/API_SPECIFICATION.md §6 and the waiting-room part of §7). */
export const joinRoutes: FastifyPluginAsyncZod<JoinRoutesOptions> = async (app, options) => {
  const { joinService, lobbyService, rateLimiter } = options;
  const usersAndGuests = app.requireAuth(['user', 'guest']);
  const usersOnly = app.requireAuth(['user']);

  app.post(
    '/meetings/join',
    {
      preHandler: usersAndGuests,
      schema: { body: joinBodySchema, response: { 200: admittedSchema, 202: waitingSchema } },
    },
    async (request, reply) => {
      const auth = authOf(request);
      await rateLimiter.consume([
        { rule: RATE_LIMITS.joinPerSubject, subject: auth.sub },
        { rule: RATE_LIMITS.joinPerIp, subject: request.ip },
      ]);
      const result = await joinService.join(auth, request.body);
      if (result.status === 'admitted')
        return reply.status(200).send(toAdmittedDto(result.admission));
      return reply.status(202).send({
        status: 'waiting',
        meeting: { id: result.meeting.id, title: result.meeting.title },
        joinRequest: toJoinRequestDto(result.request),
        pollAfterMs: POLL_AFTER_MS,
      });
    },
  );

  app.get(
    '/join-requests/:requestId',
    {
      preHandler: usersAndGuests,
      schema: { params: joinRequestParamsSchema, response: { 200: pollSchema } },
    },
    async (request) => {
      const result = await joinService.poll(authOf(request), request.params.requestId);
      const joinRequest = toJoinRequestDto(result.request);
      if (result.admission) {
        const { meeting, member, livekit } = toAdmittedDto(result.admission);
        return { joinRequest, meeting, member, livekit };
      }
      return result.request.status === 'pending'
        ? { joinRequest, pollAfterMs: POLL_AFTER_MS }
        : { joinRequest };
    },
  );

  app.delete(
    '/join-requests/:requestId',
    {
      preHandler: usersAndGuests,
      schema: {
        params: joinRequestParamsSchema,
        response: { 204: z.null().describe('No content') },
      },
    },
    async (request, reply) => {
      await joinService.cancel(authOf(request), request.params.requestId);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/meetings/:meetingId/rejoin',
    {
      preHandler: usersAndGuests,
      schema: { params: meetingParamsSchema, response: { 200: admittedSchema } },
    },
    async (request) =>
      toAdmittedDto(await joinService.rejoin(authOf(request), request.params.meetingId)),
  );

  // Host and co-host side of the waiting room. Guests are never host or co-host.

  app.get(
    '/meetings/:meetingId/join-requests',
    {
      preHandler: usersOnly,
      schema: {
        params: meetingParamsSchema,
        querystring: listJoinRequestsQuerySchema,
        response: { 200: joinRequestListSchema },
      },
    },
    async (request) => ({
      items: (await lobbyService.list(authOf(request), request.params.meetingId)).map(
        toJoinRequestDto,
      ),
    }),
  );

  app.post(
    '/meetings/:meetingId/join-requests/admit-all',
    {
      preHandler: usersOnly,
      schema: { params: meetingParamsSchema, response: { 200: admitAllSchema } },
    },
    async (request) => lobbyService.admitAll(authOf(request), request.params.meetingId),
  );

  app.post(
    '/meetings/:meetingId/join-requests/:requestId/admit',
    {
      preHandler: usersOnly,
      schema: { params: meetingJoinRequestParamsSchema, response: { 200: decidedSchema } },
    },
    async (request) => {
      const { meetingId, requestId } = request.params;
      const decided = await lobbyService.admit(authOf(request), meetingId, requestId);
      return { joinRequest: toJoinRequestDto(decided) };
    },
  );

  app.post(
    '/meetings/:meetingId/join-requests/:requestId/deny',
    {
      preHandler: usersOnly,
      schema: { params: meetingJoinRequestParamsSchema, response: { 200: decidedSchema } },
    },
    async (request) => {
      const { meetingId, requestId } = request.params;
      const decided = await lobbyService.deny(authOf(request), meetingId, requestId);
      return { joinRequest: toJoinRequestDto(decided) };
    },
  );
};
