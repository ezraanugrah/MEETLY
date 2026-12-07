import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { expectProblem, PASSWORD, uniqueEmail, uniqueIp, useApp } from '../api.js';
import { buildApp } from '../app.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';

// The web app's session (task 6.2, ADR 032): refresh token in an HttpOnly cookie.

let prisma: PrismaClient;
let app: App;

beforeAll(async () => {
  prisma = createPrismaClient(testDatabaseUrl());
  app = buildApp(testConfig(), { prisma });
  await app.ready();
  useApp(app);
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const WEB = { 'x-meetly-client': 'web' };

function post(
  url: string,
  options: { body?: object; headers?: Record<string, string>; target?: App } = {},
) {
  return (options.target ?? app).inject({
    method: 'POST',
    url,
    remoteAddress: uniqueIp(),
    headers: options.headers ?? {},
    payload: options.body ?? {},
  });
}

/** The `meetly_rt` cookie a response set, with its attributes. */
function refreshCookie(response: Awaited<ReturnType<typeof post>>) {
  return response.cookies.find((cookie) => cookie.name === 'meetly_rt');
}

const cookieHeader = (value: string) => ({ ...WEB, cookie: `meetly_rt=${value}` });

async function registerOnWeb() {
  const response = await post('/v1/auth/register', {
    headers: WEB,
    body: { email: uniqueEmail(), password: PASSWORD, displayName: 'Ana Web' },
  });
  expect(response.statusCode, response.body).toBe(201);
  const cookie = refreshCookie(response);
  if (!cookie) throw new Error('no refresh cookie');
  const body = response.json() as { tokens: Record<string, string> };
  return { cookie, tokens: body.tokens };
}

describe('web sign-in (X-Meetly-Client: web)', () => {
  it('sets the refresh token as an HttpOnly, SameSite=Strict cookie and leaves it out of the body', async () => {
    const { cookie, tokens } = await registerOnWeb();
    expect(tokens.refreshToken).toBeUndefined();
    expect(tokens.accessToken).toEqual(expect.any(String));
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/v1/auth' });
    expect(cookie.secure).toBeUndefined(); // not production: http://localhost in development
    expect(cookie.maxAge).toBeGreaterThan(29 * 24 * 3600);
    expect(cookie.value.length).toBeGreaterThan(30);
  });

  it('marks the cookie Secure in production', async () => {
    const production = buildApp(testConfig({ nodeEnv: 'production' }), { prisma });
    try {
      const response = await post('/v1/auth/guest', {
        headers: WEB,
        body: { displayName: 'Tamu' },
        target: production,
      });
      expect(response.statusCode).toBe(201);
      expect(refreshCookie(response)).toMatchObject({ secure: true, httpOnly: true });
    } finally {
      await production.close();
    }
  });

  it('works the same for login and guests', async () => {
    const email = uniqueEmail();
    await post('/v1/auth/register', {
      body: { email, password: PASSWORD, displayName: 'Ana' },
    });
    const login = await post('/v1/auth/login', {
      headers: WEB,
      body: { email, password: PASSWORD },
    });
    expect(login.statusCode).toBe(200);
    expect(refreshCookie(login)?.httpOnly).toBe(true);
    expect((login.json() as { tokens: object }).tokens).not.toHaveProperty('refreshToken');

    const guest = await post('/v1/auth/guest', { headers: WEB, body: { displayName: 'Tamu' } });
    expect(guest.statusCode).toBe(201);
    expect(refreshCookie(guest)?.httpOnly).toBe(true);
  });

  it('refreshes from the cookie, rotating it; the old one then ends the session', async () => {
    const { cookie } = await registerOnWeb();
    const refreshed = await post('/v1/auth/refresh', { headers: cookieHeader(cookie.value) });
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    const next = refreshCookie(refreshed);
    expect(next?.value).not.toBe(cookie.value);
    expect((refreshed.json() as { tokens: object }).tokens).not.toHaveProperty('refreshToken');

    // Reusing the old token revokes the family (ADR 022), so the new one stops working too.
    expectProblem(
      await post('/v1/auth/refresh', { headers: cookieHeader(cookie.value) }),
      401,
      'UNAUTHENTICATED',
    );
    expectProblem(
      await post('/v1/auth/refresh', { headers: cookieHeader(next?.value ?? '') }),
      401,
      'UNAUTHENTICATED',
    );
  });

  it('ignores the cookie without the web header (CSRF: other sites cannot send it)', async () => {
    const { cookie } = await registerOnWeb();
    const response = await post('/v1/auth/refresh', {
      headers: { cookie: `meetly_rt=${cookie.value}` },
    });
    expectProblem(response, 401, 'UNAUTHENTICATED');
    // The token was not used: the web app can still refresh with it.
    expect(
      (await post('/v1/auth/refresh', { headers: cookieHeader(cookie.value) })).statusCode,
    ).toBe(200);
  });

  it('answers 401 when the web app has no cookie', async () => {
    expectProblem(await post('/v1/auth/refresh', { headers: WEB }), 401, 'UNAUTHENTICATED');
  });

  it('signs out from the cookie and clears it', async () => {
    const { cookie, tokens } = await registerOnWeb();
    const response = await post('/v1/auth/logout', {
      headers: { ...cookieHeader(cookie.value), authorization: `Bearer ${tokens.accessToken}` },
    });
    expect(response.statusCode).toBe(204);
    const cleared = refreshCookie(response);
    expect(cleared?.value).toBe('');
    expect(cleared?.path).toBe('/v1/auth');
    expectProblem(
      await post('/v1/auth/refresh', { headers: cookieHeader(cookie.value) }),
      401,
      'UNAUTHENTICATED',
    );
  });
});

describe('the Android flow is unchanged', () => {
  it('returns the refresh token in the body and sets no cookie', async () => {
    const response = await post('/v1/auth/register', {
      body: { email: uniqueEmail(), password: PASSWORD, displayName: 'Ana Android' },
    });
    expect(response.statusCode).toBe(201);
    expect(refreshCookie(response)).toBeUndefined();
    const { refreshToken } = (response.json() as { tokens: { refreshToken: string } }).tokens;
    const refreshed = await post('/v1/auth/refresh', { body: { refreshToken } });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshCookie(refreshed)).toBeUndefined();
  });

  it('still needs a refresh token in the body', async () => {
    expectProblem(await post('/v1/auth/refresh'), 401, 'UNAUTHENTICATED');
  });
});
