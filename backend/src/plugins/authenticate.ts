import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../lib/errors.js';
import {
  type AccessClaims,
  InvalidAccessTokenError,
  type SubjectType,
  type TokenService,
} from '../lib/tokens.js';
import { unauthenticated } from '../modules/auth/auth.service.js';
import { ACCEPTED_TOKENS } from './openapi.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `requireAuth` on protected routes; `null` elsewhere. */
    auth: AccessClaims | null;
  }
  interface FastifyInstance {
    /** Route `preHandler` that accepts a valid access token of one of `allowed` kinds. */
    requireAuth(allowed: readonly SubjectType[]): preHandlerAsyncHookHandler;
  }
}

const BEARER = /^Bearer ([A-Za-z0-9\-_.]+)$/;

async function authenticate(app: FastifyInstance, options: { tokens: TokenService }) {
  app.decorateRequest('auth', null);

  app.decorate('requireAuth', (allowed: readonly SubjectType[]) => {
    const handler: preHandlerAsyncHookHandler = async (request) => {
      const match = BEARER.exec(request.headers.authorization ?? '');
      if (!match?.[1]) throw unauthenticated('An access token is required.');

      let claims: AccessClaims;
      try {
        claims = await options.tokens.verifyAccessToken(match[1]);
      } catch (error) {
        if (error instanceof InvalidAccessTokenError) {
          throw unauthenticated('The access token is invalid or expired.');
        }
        throw error;
      }
      if (!allowed.includes(claims.typ)) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          detail: claims.typ === 'guest' ? 'Guests cannot do this.' : 'Not allowed.',
        });
      }
      request.auth = claims;
    };
    // Read by the OpenAPI document: this route needs an access token of these kinds.
    return Object.assign(handler, { [ACCEPTED_TOKENS]: allowed });
  });
}

/** The caller of a route protected by `requireAuth`. */
export function authOf(request: FastifyRequest): AccessClaims {
  if (!request.auth) throw unauthenticated('An access token is required.');
  return request.auth;
}

/** Access-token checks for protected routes (docs/API_SPECIFICATION.md §1). */
export const authenticatePlugin = fp(authenticate, { name: 'meetly-authenticate' });
