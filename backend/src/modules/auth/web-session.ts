import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { toTokensDto } from './auth.schemas.js';
import type { Tokens } from './auth.service.js';

/**
 * The web app's session (task 6.2, ADR 032): the refresh token travels in an `HttpOnly` cookie
 * instead of the response body, so page scripts never see it. Only requests that say they come
 * from the web app (`X-Meetly-Client: web`) use the cookie. A page on another site cannot send
 * that header without passing CORS, and the API allows no other origin, so the header is the
 * CSRF protection (together with `SameSite=Strict`). The Android app keeps the body flow.
 */

export const WEB_CLIENT_HEADER = 'x-meetly-client';
export const REFRESH_COOKIE = 'meetly_rt';
/** Sent to the refresh and logout endpoints only. */
const COOKIE_PATH = '/v1/auth';

/** Documents the header in openapi.yaml; other headers pass through untouched. */
export const webClientHeadersSchema = z.looseObject({
  [WEB_CLIENT_HEADER]: z
    .string()
    .optional()
    .describe(
      '`web` from the web app: the refresh token is set as an HttpOnly cookie (`meetly_rt`, path /v1/auth) instead of being returned, and refresh and logout read it from there.',
    ),
});

export const isWebClient = (request: FastifyRequest) =>
  request.headers[WEB_CLIENT_HEADER] === 'web';

export interface WebSessionOptions {
  /** `Secure` cookies (production: the API is only served over HTTPS). */
  secureCookies: boolean;
}

/**
 * Tokens for the response: for the web app the refresh token goes into the cookie and is left
 * out of the body; for everyone else the body carries it, as before.
 */
export function issueTokens(
  request: FastifyRequest,
  reply: FastifyReply,
  tokens: Tokens,
  options: WebSessionOptions,
) {
  const dto = toTokensDto(tokens);
  if (!isWebClient(request)) return dto;
  const maxAge = Math.max(
    0,
    Math.floor((tokens.refreshTokenExpiresAt.getTime() - Date.now()) / 1000),
  );
  reply.setCookie(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: options.secureCookies,
    path: COOKIE_PATH,
    maxAge,
  });
  const { refreshToken: _inCookie, ...rest } = dto;
  return rest;
}

/** The refresh token of this request: the body's, or for the web app the cookie's. */
export function refreshTokenOf(
  request: FastifyRequest,
  body: { refreshToken?: string | undefined },
): string | undefined {
  if (body.refreshToken !== undefined) return body.refreshToken;
  return isWebClient(request) ? request.cookies[REFRESH_COOKIE] : undefined;
}

export function clearRefreshCookie(
  request: FastifyRequest,
  reply: FastifyReply,
  options: WebSessionOptions,
): void {
  if (!isWebClient(request)) return;
  reply.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    sameSite: 'strict',
    secure: options.secureCookies,
    path: COOKIE_PATH,
  });
}
