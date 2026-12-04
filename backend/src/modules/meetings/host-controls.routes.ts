import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf } from '../../plugins/authenticate.js';
import {
  askToUnmuteBodySchema,
  changeRoleBodySchema,
  memberListSchema,
  memberParamsSchema,
  memberSchema,
  muteAllBodySchema,
  muteAllResultSchema,
  muteBodySchema,
  muteResultSchema,
  toMemberDto,
  transferHostBodySchema,
  transferHostResultSchema,
} from './host-controls.schemas.js';
import type { HostControlsService } from './host-controls.service.js';
import { meetingParamsSchema } from './meetings.schemas.js';

export interface HostControlsRoutesOptions {
  hostControls: HostControlsService;
}

const noContent = { 204: z.null().describe('No content') };

/**
 * Host controls (docs/API_SPECIFICATION.md §7). User tokens only: guests are never host or
 * co-host, so they get `403` before anything else (FR-HOST-09).
 */
export const hostControlsRoutes: FastifyPluginAsyncZod<HostControlsRoutesOptions> = async (
  app,
  options,
) => {
  const { hostControls } = options;
  const usersOnly = app.requireAuth(['user']);

  app.get(
    '/meetings/:meetingId/members',
    {
      preHandler: usersOnly,
      schema: { params: meetingParamsSchema, response: { 200: memberListSchema } },
    },
    async (request) => ({
      items: (await hostControls.listMembers(authOf(request), request.params.meetingId)).map(
        toMemberDto,
      ),
    }),
  );

  app.post(
    '/meetings/:meetingId/members/:memberId/mute',
    {
      preHandler: usersOnly,
      schema: {
        params: memberParamsSchema,
        body: muteBodySchema,
        response: { 200: muteResultSchema },
      },
    },
    async (request) => {
      const { meetingId, memberId } = request.params;
      const tracks = await hostControls.mute(
        authOf(request),
        meetingId,
        memberId,
        request.body.source,
      );
      return { tracksMuted: tracks };
    },
  );

  app.post(
    '/meetings/:meetingId/mute-all',
    {
      preHandler: usersOnly,
      schema: {
        params: meetingParamsSchema,
        body: muteAllBodySchema,
        response: { 200: muteAllResultSchema },
      },
    },
    async (request) => ({
      participantsMuted: await hostControls.muteAll(authOf(request), request.params.meetingId),
    }),
  );

  app.post(
    '/meetings/:meetingId/members/:memberId/ask-unmute',
    {
      preHandler: usersOnly,
      schema: { params: memberParamsSchema, body: askToUnmuteBodySchema, response: noContent },
    },
    async (request, reply) => {
      const { meetingId, memberId } = request.params;
      await hostControls.askToUnmute(authOf(request), meetingId, memberId, request.body.source);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/meetings/:meetingId/members/:memberId/remove',
    { preHandler: usersOnly, schema: { params: memberParamsSchema, response: noContent } },
    async (request, reply) => {
      const { meetingId, memberId } = request.params;
      await hostControls.remove(authOf(request), meetingId, memberId);
      return reply.status(204).send(null);
    },
  );

  app.patch(
    '/meetings/:meetingId/members/:memberId',
    {
      preHandler: usersOnly,
      schema: {
        params: memberParamsSchema,
        body: changeRoleBodySchema,
        response: { 200: memberSchema },
      },
    },
    async (request) => {
      const { meetingId, memberId } = request.params;
      return toMemberDto(
        await hostControls.changeRole(authOf(request), meetingId, memberId, request.body.role),
      );
    },
  );

  app.post(
    '/meetings/:meetingId/transfer-host',
    {
      preHandler: usersOnly,
      schema: {
        params: meetingParamsSchema,
        body: transferHostBodySchema,
        response: { 200: transferHostResultSchema },
      },
    },
    async (request) => {
      const result = await hostControls.transferHost(
        authOf(request),
        request.params.meetingId,
        request.body.memberId,
      );
      return { host: toMemberDto(result.host), previousHost: toMemberDto(result.previousHost) };
    },
  );

  app.post(
    '/meetings/:meetingId/end',
    { preHandler: usersOnly, schema: { params: meetingParamsSchema, response: noContent } },
    async (request, reply) => {
      await hostControls.end(authOf(request), request.params.meetingId);
      return reply.status(204).send(null);
    },
  );
};
