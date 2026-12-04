/**
 * Request handler for Vercel Functions (entrypoint: `backend/index.ts`).
 *
 * Builds the app once per function instance and hands every request to Fastify's own HTTP
 * server, as in Fastify's serverless guide. If the environment is invalid (for example
 * `DATABASE_URL` is not set in the Vercel project), every request gets a 503
 * `NOT_CONFIGURED` problem instead of a crashed function; the reason is in the function log.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { RawServerDefault } from 'fastify';
import { buildApp } from './app.js';
import { ConfigError, parseEnv } from './config/env.js';
import {
  PROBLEM_CONTENT_TYPE,
  type ProblemDetails,
  problemType,
  statusTitle,
} from './lib/errors.js';
import { createPrismaClient } from './lib/prisma.js';
import { genReqId, REQUEST_ID_HEADER } from './plugins/request-id.js';

export interface VercelHandler {
  (req: IncomingMessage, res: ServerResponse): Promise<void>;
  /** Closes the app and its database pool. Used by tests; Vercel stops instances itself. */
  close(): Promise<void>;
}

function sendNotConfigured(req: IncomingMessage, res: ServerResponse): void {
  const requestId = genReqId(req);
  const problem: ProblemDetails = {
    type: problemType('NOT_CONFIGURED'),
    title: statusTitle(503),
    status: 503,
    code: 'NOT_CONFIGURED',
    detail: 'The server is not configured yet.',
    requestId,
  };
  res.statusCode = 503;
  res.setHeader('content-type', `${PROBLEM_CONTENT_TYPE}; charset=utf-8`);
  res.setHeader(REQUEST_ID_HEADER, requestId);
  res.end(JSON.stringify(problem));
}

/** Hands a request to Fastify's HTTP server, which routes it like any other request. */
function forward(server: RawServerDefault, req: IncomingMessage, res: ServerResponse): void {
  server.emit('request', req, res);
}

/** Builds the request handler from an environment (`index.ts` passes `process.env`). */
export function createVercelHandler(
  env: Readonly<Record<string, string | undefined>>,
): VercelHandler {
  let config: ReturnType<typeof parseEnv>;
  try {
    config = parseEnv(env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    // Variable names and reasons only: ConfigError never contains the values.
    console.error(
      `${error.message}\nSet them in the Vercel project's Environment Variables (see backend/.env.example).`,
    );
    return Object.assign(
      async (req: IncomingMessage, res: ServerResponse) => sendNotConfigured(req, res),
      {
        close: async () => {},
      },
    );
  }

  const prisma = createPrismaClient(config.databaseUrl);
  // Vercel's edge overwrites X-Forwarded-For with the real client IP, so it can be trusted
  // (per-IP rate limits); the socket address would be Vercel's own.
  const app = buildApp({ ...config, trustProxy: true }, { prisma });
  const ready = (async () => {
    await app.ready();
  })();
  // Requests still see the failure (they await `ready`); this only logs it once.
  ready.catch((error: unknown) => app.log.fatal({ err: error }, 'failed to start'));
  return Object.assign(
    async (req: IncomingMessage, res: ServerResponse) => {
      await ready;
      forward(app.server, req, res);
    },
    {
      close: async () => {
        await app.close();
        await prisma.$disconnect();
      },
    },
  );
}
