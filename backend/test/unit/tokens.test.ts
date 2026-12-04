import { generateKeyPairSync } from 'node:crypto';
import { decodeJwt, decodeProtectedHeader, SignJWT, UnsecuredJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import type { JwtConfig } from '../../src/config/env.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createTokenService,
  generateRefreshToken,
  hashRefreshToken,
  InvalidAccessTokenError,
} from '../../src/lib/tokens.js';

const newPem = () =>
  generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const config: JwtConfig = { privateKeyPem: newPem(), issuer: 'meetly-api', audience: 'meetly-app' };
const claims = {
  sub: '01938a5e-0000-7000-8000-000000000001',
  typ: 'user' as const,
  sid: '7d3f1c2e-1111-4222-8333-444455556666',
  authTime: new Date('2026-12-04T03:00:00Z'),
};

async function expectInvalid(promise: Promise<unknown>) {
  await expect(promise).rejects.toBeInstanceOf(InvalidAccessTokenError);
}

describe('access tokens', () => {
  it('signs EdDSA JWTs with the documented claims and verifies them', async () => {
    const service = createTokenService(config);
    const { token, expiresAt } = await service.signAccessToken(claims);

    const header = decodeProtectedHeader(token);
    expect(header).toMatchObject({ alg: 'EdDSA', typ: 'at+jwt' });
    expect(header.kid).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const payload = decodeJwt(token);
    expect(payload).toMatchObject({
      sub: claims.sub,
      typ: 'user',
      sid: claims.sid,
      iss: 'meetly-api',
      aud: 'meetly-app',
      auth_time: Math.floor(claims.authTime.getTime() / 1000),
    });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(ACCESS_TOKEN_TTL_SECONDS);
    expect(expiresAt.getTime()).toBe((payload.exp ?? 0) * 1000);

    expect(await service.verifyAccessToken(token)).toEqual(claims);
  });

  it('refuses expired tokens', async () => {
    let now = new Date('2026-12-04T03:00:00Z');
    const service = createTokenService(config, { now: () => now });
    const { token } = await service.signAccessToken(claims);
    now = new Date(now.getTime() + (ACCESS_TOKEN_TTL_SECONDS - 1) * 1000);
    await expect(service.verifyAccessToken(token)).resolves.toBeTruthy();
    now = new Date(now.getTime() + 2000);
    await expectInvalid(service.verifyAccessToken(token));
  });

  it('refuses tokens signed with another key, or for another issuer or audience', async () => {
    const service = createTokenService(config);
    const other = await createTokenService({ ...config, privateKeyPem: newPem() }).signAccessToken(
      claims,
    );
    await expectInvalid(service.verifyAccessToken(other.token));

    const otherIssuer = await createTokenService({ ...config, issuer: 'evil' }).signAccessToken(
      claims,
    );
    await expectInvalid(service.verifyAccessToken(otherIssuer.token));

    const otherAudience = await createTokenService({ ...config, audience: 'x' }).signAccessToken(
      claims,
    );
    await expectInvalid(service.verifyAccessToken(otherAudience.token));
  });

  it('refuses unsigned (alg: none), HMAC and tampered tokens', async () => {
    const service = createTokenService(config);
    const body = { typ: 'user', sid: claims.sid, auth_time: 1 };

    const unsigned = new UnsecuredJWT(body)
      .setSubject(claims.sub)
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .encode();
    await expectInvalid(service.verifyAccessToken(unsigned));

    const hmac = await new SignJWT(body)
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setSubject(claims.sub)
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a'.repeat(32)));
    await expectInvalid(service.verifyAccessToken(hmac));

    const { token } = await service.signAccessToken(claims);
    const [header, payload, signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...decodeJwt(token), sub: 'someone-else' }),
    ).toString('base64url');
    expect(payload).not.toBe(forged);
    await expectInvalid(service.verifyAccessToken(`${header}.${forged}.${signature}`));
    await expectInvalid(service.verifyAccessToken('not.a.jwt'));
  });

  it('refuses a token whose typ claim is neither user nor guest', async () => {
    const service = createTokenService(config);
    const { token } = await service.signAccessToken({ ...claims, typ: 'admin' as 'user' });
    await expectInvalid(service.verifyAccessToken(token));
  });
});

describe('refresh tokens', () => {
  it('are rt_ + 256 random bits, and stored only as a SHA-256 hash', () => {
    const token = generateRefreshToken();
    expect(token).toMatch(/^rt_[A-Za-z0-9_-]{43}$/);
    expect(generateRefreshToken()).not.toBe(token);
    const hash = hashRefreshToken(token);
    expect(hash).toHaveLength(32);
    expect(hashRefreshToken(token).equals(hash)).toBe(true);
  });
});
