import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';

/** Google's public signing keys for ID tokens (cached and refreshed by jose). */
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface GoogleProfile {
  /** Google's stable user id (`sub`). */
  subject: string;
  email: string;
  name: string | undefined;
}

/** The ID token is not a valid Google token for our app. Maps to `INVALID_CREDENTIALS`. */
export class InvalidGoogleTokenError extends Error {
  constructor(reason: string, cause?: unknown) {
    super(`invalid Google ID token: ${reason}`, { cause });
    this.name = 'InvalidGoogleTokenError';
  }
}

export interface GoogleVerifier {
  verify(idToken: string): Promise<GoogleProfile>;
}

/**
 * Verifies Google ID tokens from Android Credential Manager (docs/API_SPECIFICATION.md §3):
 * signature (Google's keys, RS256 only), issuer, audience (one of our OAuth client ids),
 * expiry, and a verified email.
 */
export function createGoogleVerifier(
  clientIds: readonly string[],
  options: { keys?: JWTVerifyGetKey; now?: () => Date } = {},
): GoogleVerifier {
  const keys = options.keys ?? createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  const now = options.now ?? (() => new Date());

  return {
    async verify(idToken) {
      let payload: Awaited<ReturnType<typeof jwtVerify>>['payload'];
      try {
        ({ payload } = await jwtVerify(idToken, keys, {
          algorithms: ['RS256'],
          issuer: GOOGLE_ISSUERS,
          audience: [...clientIds],
          currentDate: now(),
          requiredClaims: ['sub', 'exp', 'iat'],
        }));
      } catch (error) {
        throw new InvalidGoogleTokenError('verification failed', error);
      }

      const { sub, email, email_verified: emailVerified, name } = payload;
      if (typeof sub !== 'string' || sub === '') throw new InvalidGoogleTokenError('no subject');
      if (typeof email !== 'string' || email === '') throw new InvalidGoogleTokenError('no email');
      if (emailVerified !== true) throw new InvalidGoogleTokenError('email not verified');
      return {
        subject: sub,
        email,
        name: typeof name === 'string' && name.trim() !== '' ? name.trim() : undefined,
      };
    },
  };
}
