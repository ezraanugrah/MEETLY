import { generateKeyPairSync, type KeyObject, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { createLocalJWKSet, decodeJwt, exportJWK, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, buildApp } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { createTokenService, hashRefreshToken } from '../../src/lib/tokens.js';
import { createGoogleVerifier } from '../../src/modules/auth/google.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';

const GOOGLE_CLIENT_ID = 'meetly-test.apps.googleusercontent.com';
const PASSWORD = 'kopi susu gula aren';

interface TokensBody {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

let prisma: PrismaClient;
let app: App;
let googleKey: KeyObject;

/** Every test uses its own email and IP, so tests (and re-runs) never share rate-limit counters. */
const uniqueEmail = (name = 'user') => `${name}.${randomUUID()}@example.test`;
const uniqueIp = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;

async function post(url: string, body: unknown, options: { token?: string; ip?: string } = {}) {
  return app.inject({
    method: 'POST',
    url,
    payload: body as object,
    remoteAddress: options.ip ?? uniqueIp(),
    headers: options.token ? { authorization: `Bearer ${options.token}` } : {},
  });
}

async function register(email = uniqueEmail(), displayName = 'Ana Putri', password = PASSWORD) {
  const response = await post('/v1/auth/register', { email, password, displayName });
  expect(response.statusCode).toBe(201);
  return response.json() as { user: { id: string; email: string }; tokens: TokensBody };
}

async function login(email: string, password = PASSWORD) {
  const response = await post('/v1/auth/login', { email, password });
  expect(response.statusCode).toBe(200);
  return response.json() as { user: { id: string }; tokens: TokensBody };
}

const refresh = (refreshToken: string) => post('/v1/auth/refresh', { refreshToken });

const getMe = (token: string) =>
  app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${token}` } });

function googleIdToken(claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: 'https://accounts.google.com',
    aud: GOOGLE_CLIENT_ID,
    iat: now,
    exp: now + 300,
    email_verified: true,
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .sign(googleKey);
}

beforeAll(async () => {
  googleKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwk = await exportJWK(googleKey);
  const keys = createLocalJWKSet({
    keys: [{ kty: jwk.kty, n: jwk.n, e: jwk.e, kid: 'test', alg: 'RS256' }],
  });
  prisma = createPrismaClient(testDatabaseUrl());
  app = buildApp(testConfig(), {
    prisma,
    googleVerifier: createGoogleVerifier([GOOGLE_CLIENT_ID], { keys }),
    rateLimiter: { cleanupProbability: 0 },
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('FR-AUTH-01 register', () => {
  it('creates the account and signs in', async () => {
    const email = uniqueEmail('Ana.Putri');
    const response = await post('/v1/auth/register', {
      email: `  ${email.toUpperCase()} `,
      password: PASSWORD,
      displayName: '  Ana Putri ',
      deviceLabel: 'Pixel 8',
    });
    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.user).toEqual({
      id: expect.any(String),
      email: email.toLowerCase(),
      displayName: 'Ana Putri',
      avatarUrl: null,
      hasPassword: true,
      providers: [],
      createdAt: expect.any(String),
    });
    expect(body.tokens.refreshToken).toMatch(/^rt_/);
    const refreshDays =
      (Date.parse(body.tokens.refreshTokenExpiresAt) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(refreshDays).toBeGreaterThan(29.9);
    expect(refreshDays).toBeLessThanOrEqual(30);

    // The password is stored as an argon2id hash; the refresh token only as its SHA-256.
    const row = await prisma.user.findUniqueOrThrow({ where: { id: body.user.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    const token = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: new Uint8Array(hashRefreshToken(body.tokens.refreshToken)) },
    });
    expect(token.deviceLabel).toBe('Pixel 8');

    expect((await getMe(body.tokens.accessToken)).json()).toEqual(body.user);
  });

  it('answers EMAIL_TAKEN for an email already used, in any letter case', async () => {
    const { user } = await register();
    const response = await post('/v1/auth/register', {
      email: user.email.toUpperCase(),
      password: PASSWORD,
      displayName: 'Someone Else',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'EMAIL_TAKEN' });
  });

  it.each([
    ['short', 'Short7!', 'must be at least 8 characters'],
    ['common', 'Password123', 'is too common; choose a less common password'],
  ])('refuses a %s password with a field error', async (_kind, password, message) => {
    const response = await post('/v1/auth/register', {
      email: uniqueEmail(),
      password,
      displayName: 'Ana',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ in: 'body', field: 'password', message }],
    });
  });

  it('refuses unknown fields', async () => {
    const response = await post('/v1/auth/register', {
      email: uniqueEmail(),
      password: PASSWORD,
      displayName: 'Ana',
      isAdmin: true,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('validates the email and display name', async () => {
    const response = await post('/v1/auth/register', {
      email: 'not-an-email',
      password: PASSWORD,
      displayName: '   ',
    });
    expect(response.statusCode).toBe(400);
    const fields = (response.json().errors as { field: string }[]).map((e) => e.field).sort();
    expect(fields).toEqual(['displayName', 'email']);
  });
});

describe('FR-AUTH-02 sign in', () => {
  it('signs in with the right password', async () => {
    const { user } = await register();
    const response = await post('/v1/auth/login', { email: user.email, password: PASSWORD });
    expect(response.statusCode).toBe(200);
    expect(response.json().user.id).toBe(user.id);
  });

  it('gives the same generic error for a wrong password and an unknown email', async () => {
    const { user } = await register();
    const wrong = await post('/v1/auth/login', { email: user.email, password: 'wrong password' });
    const unknown = await post('/v1/auth/login', { email: uniqueEmail(), password: PASSWORD });
    for (const response of [wrong, unknown]) {
      expect(response.statusCode).toBe(401);
      const { requestId: _ignored, ...problem } = response.json();
      expect(problem).toEqual({
        type: 'https://meetly.app/problems/invalid-credentials',
        title: 'Unauthorized',
        status: 401,
        code: 'INVALID_CREDENTIALS',
        detail: 'The email or password is not correct.',
      });
    }
  });

  it('answers RATE_LIMITED with Retry-After after 10 attempts in 15 minutes for one email', async () => {
    const { user } = await register();
    for (let i = 0; i < 10; i++) {
      const response = await post('/v1/auth/login', { email: user.email, password: `wrong ${i}` });
      expect(response.statusCode).toBe(401);
    }
    const blocked = await post('/v1/auth/login', { email: user.email, password: PASSWORD });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ code: 'RATE_LIMITED' });
    const retryAfter = Number(blocked.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
  });

  it('limits attempts per IP across different emails', async () => {
    const ip = uniqueIp();
    for (let i = 0; i < 10; i++) {
      await post('/v1/auth/login', { email: uniqueEmail(), password: PASSWORD }, { ip });
    }
    const blocked = await post(
      '/v1/auth/login',
      { email: uniqueEmail(), password: PASSWORD },
      { ip },
    );
    expect(blocked.statusCode).toBe(429);
  });
});

describe('FR-AUTH-04 stay signed in (refresh)', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const { user, tokens } = await register();
    const response = await refresh(tokens.refreshToken);
    expect(response.statusCode).toBe(200);
    const next = response.json().tokens as TokensBody;
    expect(next.refreshToken).not.toBe(tokens.refreshToken);
    expect((await getMe(next.accessToken)).json().id).toBe(user.id);
    // The new token keeps working.
    expect((await refresh(next.refreshToken)).statusCode).toBe(200);
  });

  it('revokes the whole session family when an old refresh token is reused', async () => {
    const { tokens } = await register();
    const next = (await refresh(tokens.refreshToken)).json().tokens as TokensBody;

    const reused = await refresh(tokens.refreshToken);
    expect(reused.statusCode).toBe(401);
    expect(reused.json()).toMatchObject({ code: 'UNAUTHENTICATED' });
    // The legitimate newer token is revoked too: the attacker and the victim both sign in again.
    expect((await refresh(next.refreshToken)).statusCode).toBe(401);
  });

  it('allows only one of two parallel refreshes with the same token', async () => {
    const { tokens } = await register();
    const results = await Promise.all([refresh(tokens.refreshToken), refresh(tokens.refreshToken)]);
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 401]);
    const winner = results.find((r) => r.statusCode === 200)?.json().tokens as TokensBody;
    // Treated as reuse: the family is revoked, including the winner's new token.
    expect((await refresh(winner.refreshToken)).statusCode).toBe(401);
  });

  it('refuses expired and unknown refresh tokens', async () => {
    const { tokens } = await register();
    await prisma.refreshToken.update({
      where: { tokenHash: new Uint8Array(hashRefreshToken(tokens.refreshToken)) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
    expect((await refresh('rt_unknown')).statusCode).toBe(401);
  });
});

describe('access tokens on protected routes', () => {
  it('requires a valid bearer token', async () => {
    const missing = await app.inject({ method: 'GET', url: '/v1/me' });
    expect(missing.statusCode).toBe(401);
    expect(missing.headers['www-authenticate']).toBe('Bearer');
    expect(missing.json()).toMatchObject({ code: 'UNAUTHENTICATED' });

    const { tokens } = await register();
    const tampered = `${tokens.accessToken.slice(0, -4)}AAAA`;
    expect((await getMe(tampered)).statusCode).toBe(401);
    expect((await getMe(tokens.refreshToken)).statusCode).toBe(401);
  });
});

describe('FR-AUTH-05 sign out', () => {
  it('sign out ends this session only', async () => {
    const { user, tokens } = await register();
    const other = await login(user.email);

    const response = await post(
      '/v1/auth/logout',
      { refreshToken: tokens.refreshToken },
      { token: tokens.accessToken },
    );
    expect(response.statusCode).toBe(204);
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
    expect((await refresh(other.tokens.refreshToken)).statusCode).toBe(200);
  });

  it("cannot end someone else's session", async () => {
    const victim = await register();
    const attacker = await register();
    const response = await post(
      '/v1/auth/logout',
      { refreshToken: victim.tokens.refreshToken },
      { token: attacker.tokens.accessToken },
    );
    expect(response.statusCode).toBe(204);
    expect((await refresh(victim.tokens.refreshToken)).statusCode).toBe(200);
  });

  it('sign out of all devices revokes every session', async () => {
    const { user, tokens } = await register();
    const second = await login(user.email);
    const response = await post('/v1/auth/logout-all', undefined, { token: tokens.accessToken });
    expect(response.statusCode).toBe(204);
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
    expect((await refresh(second.tokens.refreshToken)).statusCode).toBe(401);
  });
});

describe('FR-AUTH-06 change password', () => {
  it('requires the current password', async () => {
    const { tokens } = await register();
    const response = await post(
      '/v1/auth/password/change',
      { currentPassword: 'not it', newPassword: 'teh manis hangat' },
      { token: tokens.accessToken },
    );
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('applies the password rules to the new password', async () => {
    const { tokens } = await register();
    const response = await post(
      '/v1/auth/password/change',
      { currentPassword: PASSWORD, newPassword: 'qwerty123' },
      { token: tokens.accessToken },
    );
    expect(response.statusCode).toBe(400);
    expect(response.json().errors).toEqual([
      { in: 'body', field: 'newPassword', message: 'is too common; choose a less common password' },
    ]);
  });

  it('changes the password and revokes the other sessions, keeping this one', async () => {
    const { user, tokens } = await register();
    const other = await login(user.email);
    const response = await post(
      '/v1/auth/password/change',
      { currentPassword: PASSWORD, newPassword: 'teh manis hangat' },
      { token: tokens.accessToken },
    );
    expect(response.statusCode).toBe(204);
    expect((await refresh(other.tokens.refreshToken)).statusCode).toBe(401);
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(200);

    const oldPassword = await post('/v1/auth/login', { email: user.email, password: PASSWORD });
    expect(oldPassword.statusCode).toBe(401);
    await login(user.email, 'teh manis hangat');
  });
});

describe('GET/PATCH /me', () => {
  it('updates the display name and avatar', async () => {
    const { tokens } = await register();
    const response = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      payload: { displayName: ' Ana P. ', avatarUrl: 'https://example.test/a.png' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      displayName: 'Ana P.',
      avatarUrl: 'https://example.test/a.png',
    });

    const cleared = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      payload: { avatarUrl: null },
    });
    expect(cleared.json()).toMatchObject({ displayName: 'Ana P.', avatarUrl: null });

    const insecure = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: { authorization: `Bearer ${tokens.accessToken}` },
      payload: { avatarUrl: 'http://example.test/a.png' },
    });
    expect(insecure.statusCode).toBe(400);
  });
});

describe('FR-ACC-01 delete account', () => {
  const deleteMe = (token: string, body?: object) =>
    app.inject({
      method: 'DELETE',
      url: '/v1/me',
      headers: { authorization: `Bearer ${token}` },
      ...(body ? { payload: body } : {}),
    });

  it('requires the password, then deletes everything and blocks signing in again', async () => {
    const { user, tokens } = await register();

    expect((await deleteMe(tokens.accessToken)).statusCode).toBe(401);
    expect((await deleteMe(tokens.accessToken, { password: 'nope' })).statusCode).toBe(401);

    const response = await deleteMe(tokens.accessToken, { password: PASSWORD });
    expect(response.statusCode).toBe(204);

    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0);
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
    expect((await getMe(tokens.accessToken)).statusCode).toBe(401);
    const again = await post('/v1/auth/login', { email: user.email, password: PASSWORD });
    expect(again.statusCode).toBe(401);
  });
});

describe('guests (FR-GUEST-01 API side)', () => {
  it('creates a 24-hour guest session without an account', async () => {
    const response = await post('/v1/auth/guest', { displayName: ' Tamu Rapat ' });
    expect(response.statusCode).toBe(201);
    const { guest, tokens } = response.json();
    expect(guest.displayName).toBe('Tamu Rapat');
    const hours = (Date.parse(guest.expiresAt) - Date.now()) / (60 * 60 * 1000);
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    expect(tokens.refreshTokenExpiresAt).toBe(guest.expiresAt);

    // Refresh never extends a guest beyond the 24 hours.
    const next = (await refresh(tokens.refreshToken)).json().tokens as TokensBody;
    expect(next.refreshTokenExpiresAt).toBe(guest.expiresAt);
  });

  it('cannot use account endpoints (FR-GUEST-02)', async () => {
    const { tokens } = (await post('/v1/auth/guest', { displayName: 'Tamu' })).json();
    const me = await getMe(tokens.accessToken);
    expect(me.statusCode).toBe(403);
    expect(me.json()).toMatchObject({ code: 'FORBIDDEN' });
    const all = await post('/v1/auth/logout-all', undefined, { token: tokens.accessToken });
    expect(all.statusCode).toBe(403);

    const logout = await post(
      '/v1/auth/logout',
      { refreshToken: tokens.refreshToken },
      { token: tokens.accessToken },
    );
    expect(logout.statusCode).toBe(204);
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
  });

  it('stops refreshing once the guest session has expired', async () => {
    const { guest, tokens } = (await post('/v1/auth/guest', { displayName: 'Tamu' })).json();
    await prisma.guestSession.update({
      where: { id: guest.id },
      data: {
        createdAt: new Date(Date.now() - 25 * 3600_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
  });
});

describe('FR-AUTH-03 Google sign-in (API side)', () => {
  it('creates an account on first sign-in, then signs in to the same account', async () => {
    const sub = `google-${randomUUID()}`;
    const email = uniqueEmail('Budi');
    const idToken = await googleIdToken({ sub, email, name: 'Budi Santoso' });

    const first = await post('/v1/auth/google', { idToken });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      isNewUser: true,
      user: {
        email: email.toLowerCase(),
        displayName: 'Budi Santoso',
        hasPassword: false,
        providers: ['google'],
      },
    });

    const second = await post('/v1/auth/google', { idToken: await googleIdToken({ sub, email }) });
    expect(second.json()).toMatchObject({ isNewUser: false, user: { id: first.json().user.id } });
  });

  it('links to an existing account with the same email, and removes an unverified password', async () => {
    // Someone registered this email with a password before its owner signed in with Google.
    const squatter = await register(uniqueEmail('owner'));
    const sub = `google-${randomUUID()}`;
    const response = await post('/v1/auth/google', {
      idToken: await googleIdToken({ sub, email: squatter.user.email }),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      isNewUser: false,
      user: { id: squatter.user.id, hasPassword: false, providers: ['google'] },
    });
    // The earlier password and sessions no longer work.
    expect((await refresh(squatter.tokens.refreshToken)).statusCode).toBe(401);
    const byPassword = await post('/v1/auth/login', {
      email: squatter.user.email,
      password: PASSWORD,
    });
    expect(byPassword.statusCode).toBe(401);
  });

  it('refuses tokens that are not valid for our app', async () => {
    const idToken = await googleIdToken({ sub: 'x', email: uniqueEmail(), aud: 'another-app' });
    const response = await post('/v1/auth/google', { idToken });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('answers NOT_CONFIGURED when no Google client id is set', async () => {
    const plain = buildApp(testConfig({ googleClientIds: [] }), { prisma });
    await plain.ready();
    const response = await plain.inject({
      method: 'POST',
      url: '/v1/auth/google',
      payload: { idToken: 'anything' },
      remoteAddress: uniqueIp(),
    });
    await plain.close();
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: 'NOT_CONFIGURED' });
  });

  it('lets a Google-only account delete itself only within 10 minutes of signing in', async () => {
    const sub = `google-${randomUUID()}`;
    const signedIn = (
      await post('/v1/auth/google', { idToken: await googleIdToken({ sub, email: uniqueEmail() }) })
    ).json();
    const deleteWith = (token: string) =>
      app.inject({
        method: 'DELETE',
        url: '/v1/me',
        headers: { authorization: `Bearer ${token}` },
      });

    // Same session, but the Google sign-in was 11 minutes ago (as after many refreshes).
    const { sub: userId, sid } = decodeJwt(signedIn.tokens.accessToken) as {
      sub: string;
      sid: string;
    };
    const stale = await createTokenService(testConfig().jwt).signAccessToken({
      sub: userId,
      typ: 'user',
      sid,
      authTime: new Date(Date.now() - 11 * 60_000),
    });
    const tooLate = await deleteWith(stale.token);
    expect(tooLate.statusCode).toBe(403);
    expect(tooLate.json()).toMatchObject({
      code: 'FORBIDDEN',
      reason: 'REAUTHENTICATION_REQUIRED',
    });

    expect((await deleteWith(signedIn.tokens.accessToken)).statusCode).toBe(204);
  });
});

describe('logs', () => {
  it('never contain passwords or tokens', async () => {
    const lines: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });
    const logged = buildApp(testConfig({ logLevel: 'trace' }), {
      prisma,
      logStream,
      rateLimiter: { cleanupProbability: 0 },
    });
    await logged.ready();
    const send = (url: string, payload: object, token?: string) =>
      logged.inject({
        method: 'POST',
        url,
        payload,
        remoteAddress: uniqueIp(),
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });

    const email = uniqueEmail();
    const registered = (
      await send('/v1/auth/register', { email, password: PASSWORD, displayName: 'Log Test' })
    ).json();
    await send('/v1/auth/login', { email, password: 'a wrong password' });
    const refreshed = (
      await send('/v1/auth/refresh', { refreshToken: registered.tokens.refreshToken })
    ).json();
    await send('/v1/auth/refresh', { refreshToken: registered.tokens.refreshToken }); // reuse → warn
    await send(
      '/v1/auth/logout',
      { refreshToken: refreshed.tokens.refreshToken },
      refreshed.tokens.accessToken,
    );
    await logged.close();

    const output = lines.join('');
    expect(output).toContain('refresh_token_reuse');
    for (const secret of [
      PASSWORD,
      'a wrong password',
      registered.tokens.accessToken,
      registered.tokens.refreshToken,
      refreshed.tokens.accessToken,
      refreshed.tokens.refreshToken,
    ]) {
      expect(output).not.toContain(secret);
    }
  });
});
