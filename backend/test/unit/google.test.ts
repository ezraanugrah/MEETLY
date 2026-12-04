import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { createLocalJWKSet, exportJWK, type JWTPayload, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createGoogleVerifier,
  type GoogleVerifier,
  InvalidGoogleTokenError,
} from '../../src/modules/auth/google.js';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
let googleKey: KeyObject;
let verifier: GoogleVerifier;

/** An ID token shaped like Google's, signed with our stand-in "Google" key. */
function idToken(claims: JWTPayload = {}, key: KeyObject = googleKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    sub: 'google-sub-1',
    iat: now,
    exp: now + 300,
    email: 'ana@gmail.test',
    email_verified: true,
    name: 'Ana Putri',
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'google-test' })
    .sign(key);
}

beforeAll(async () => {
  googleKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwk = await exportJWK(googleKey);
  const publicJwk = { kty: jwk.kty, n: jwk.n, e: jwk.e, kid: 'google-test', alg: 'RS256' };
  verifier = createGoogleVerifier([CLIENT_ID, 'other-client'], {
    keys: createLocalJWKSet({ keys: [publicJwk] }),
  });
});

const rejects = (token: Promise<string>) =>
  expect(token.then((t) => verifier.verify(t))).rejects.toBeInstanceOf(InvalidGoogleTokenError);

describe('Google ID token verifier', () => {
  it('returns the profile of a valid token', async () => {
    await expect(verifier.verify(await idToken())).resolves.toEqual({
      subject: 'google-sub-1',
      email: 'ana@gmail.test',
      name: 'Ana Putri',
    });
  });

  it('accepts the short issuer form and a missing name', async () => {
    const token = await idToken({
      iss: 'accounts.google.com',
      aud: 'other-client',
      sub: 'google-sub-2',
      email: 'b@gmail.test',
      name: undefined,
    });
    await expect(verifier.verify(token)).resolves.toEqual({
      subject: 'google-sub-2',
      email: 'b@gmail.test',
      name: undefined,
    });
  });

  it('refuses a token for another app, issuer, or with an unverified email', async () => {
    await rejects(idToken({ aud: 'someone-elses-client' }));
    await rejects(idToken({ iss: 'https://evil.example' }));
    await rejects(idToken({ email_verified: false }));
    await rejects(idToken({ email: undefined }));
  });

  it('refuses expired tokens and tokens not signed by Google', async () => {
    await rejects(idToken({ exp: Math.floor(Date.now() / 1000) - 60 }));
    const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    await rejects(idToken({}, stranger));
    await rejects(Promise.resolve('garbage'));
  });
});
