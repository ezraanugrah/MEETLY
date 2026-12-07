import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import type { WebhookVerifier } from '../livekit/livekit.gateway.js';
import type { RoomEventsService } from './room-events.service.js';

export interface LiveKitWebhookRoutesOptions {
  verifyWebhook: WebhookVerifier;
  roomEvents: RoomEventsService;
}

/** LiveKit's events are a few kilobytes; this leaves room without accepting anything large. */
export const WEBHOOK_BODY_LIMIT_BYTES = 256 * 1024;

const webhookResultSchema = z.object({ outcome: z.enum(['handled', 'duplicate']) });

/**
 * `POST /webhooks/livekit` (API §8, ADR 030). Public, but only LiveKit can sign a body with our
 * API secret. The signature covers the raw body, so this route reads it as text, not JSON.
 */
export const liveKitWebhookRoutes: FastifyPluginAsyncZod<LiveKitWebhookRoutesOptions> = async (
  app,
  options,
) => {
  const { verifyWebhook, roomEvents } = options;

  // Content-type parsers are scoped to this plugin: other routes keep the normal JSON parser.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser(
    ['application/webhook+json', 'application/json'],
    { parseAs: 'string', bodyLimit: WEBHOOK_BODY_LIMIT_BYTES },
    (_request, body, done) => done(null, body),
  );

  app.post(
    '/webhooks/livekit',
    {
      schema: {
        consumes: ['application/webhook+json'],
        security: [{ liveKitSignature: [] }],
        response: { 200: webhookResultSchema },
      },
      // Read as raw text, not validated by a schema: the signature covers the exact bytes.
      config: {
        openapiRequestBody: {
          type: 'string',
          description: 'A LiveKit webhook event (JSON), exactly as LiveKit signed it.',
        },
      },
    },
    async (request) => {
      if (typeof request.body !== 'string') {
        throw new AppError({
          status: 400,
          code: 'BAD_REQUEST',
          detail: 'A webhook body is required.',
        });
      }
      const event = await verifyWebhook(request.body, request.headers.authorization);
      if (event.id === '') {
        throw new AppError({ status: 400, code: 'BAD_REQUEST', detail: 'The event has no id.' });
      }
      const outcome = await roomEvents.handle(event);
      request.log.info(
        { webhook: event.event, eventId: event.id, room: event.room?.name, outcome },
        'livekit webhook',
      );
      return { outcome };
    },
  );
};
