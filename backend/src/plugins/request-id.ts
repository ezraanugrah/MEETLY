import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';

export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Accepted incoming ids: 1–128 characters of letters, digits and `-_.:`.
 * Covers UUIDs, ULIDs and most tracing ids, and keeps log lines and headers safe
 * (no spaces, commas, quotes or control characters).
 */
const WELL_FORMED_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

export function isWellFormedRequestId(value: unknown): value is string {
  return typeof value === 'string' && WELL_FORMED_REQUEST_ID.test(value);
}

/**
 * Fastify `genReqId`: reuses a well-formed incoming `X-Request-Id`, otherwise
 * generates a random UUID. A repeated header arrives joined with ", " and is replaced.
 */
export function genReqId(request: IncomingMessage): string {
  const incoming = request.headers[REQUEST_ID_HEADER];
  return isWellFormedRequestId(incoming) ? incoming : randomUUID();
}

async function requestId(app: FastifyInstance): Promise<void> {
  // onRequest runs before routing, validation and the 404 handler, so every
  // response (errors included) carries the header.
  app.addHook('onRequest', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });
}

/** Echoes the request id in the `X-Request-Id` response header. Pair with `genReqId`. */
export const requestIdPlugin = fp(requestId, { name: 'meetly-request-id' });
