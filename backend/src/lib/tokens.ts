import {
  createHash,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
  randomBytes,
} from 'node:crypto';
import { calculateJwkThumbprint, exportJWK, jwtVerify, SignJWT } from 'jose';
import type { JwtConfig } from '../config/env.js';

/** Access tokens live 15 minutes (docs/API_SPECIFICATION.md §1). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** JWT `typ` header of our access tokens (RFC 9068). */
const ACCESS_TOKEN_TYPE = 'at+jwt';
const ALGORITHM = 'EdDSA';

export type SubjectType = 'user' | 'guest';
export const SUBJECT_TYPES: readonly SubjectType[] = ['user', 'guest'];

/** Who an access token speaks for. */
export interface AccessClaims {
  /** User id or guest session id. */
  sub: string;
  typ: SubjectType;
  /** Session family id: every refresh of one sign-in shares it. */
  sid: string;
  /** When the person last proved who they are (password or Google) in this session. */
  authTime: Date;
}

export interface SignedAccessToken {
  token: string;
  expiresAt: Date;
}

/** The access token is missing, malformed, expired, or not ours. Maps to 401. */
export class InvalidAccessTokenError extends Error {
  constructor(cause?: unknown) {
    super('invalid access token', { cause });
    this.name = 'InvalidAccessTokenError';
  }
}

export interface TokenService {
  signAccessToken(claims: AccessClaims): Promise<SignedAccessToken>;
  /** Throws `InvalidAccessTokenError` unless the token is valid right now. */
  verifyAccessToken(token: string): Promise<AccessClaims>;
}

const toSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

/**
 * Signs and verifies access tokens with the Ed25519 key from the config. Verification
 * pins the algorithm, issuer, audience and token type, so a token signed any other way
 * (including `alg: none`) is refused (docs/SECURITY.md §3).
 */
export function createTokenService(
  config: JwtConfig,
  options: { now?: () => Date } = {},
): TokenService {
  const now = options.now ?? (() => new Date());
  const privateKey: KeyObject = createPrivateKey(config.privateKeyPem);
  const publicKey: KeyObject = createPublicKey(privateKey);
  // Key id = JWK thumbprint of the public key, so a future key rotation can tell keys apart.
  const keyId = exportJWK(publicKey).then((jwk) => calculateJwkThumbprint(jwk));

  return {
    async signAccessToken(claims) {
      // Whole seconds, so `expiresAt` equals the `exp` claim exactly.
      const issuedAt = new Date(toSeconds(now()) * 1000);
      const expiresAt = new Date(issuedAt.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000);
      const token = await new SignJWT({
        typ: claims.typ,
        sid: claims.sid,
        auth_time: toSeconds(claims.authTime),
      })
        .setProtectedHeader({ alg: ALGORITHM, typ: ACCESS_TOKEN_TYPE, kid: await keyId })
        .setSubject(claims.sub)
        .setIssuer(config.issuer)
        .setAudience(config.audience)
        .setIssuedAt(toSeconds(issuedAt))
        .setExpirationTime(toSeconds(expiresAt))
        .sign(privateKey);
      return { token, expiresAt };
    },

    async verifyAccessToken(token) {
      try {
        const { payload } = await jwtVerify(token, publicKey, {
          algorithms: [ALGORITHM],
          issuer: config.issuer,
          audience: config.audience,
          typ: ACCESS_TOKEN_TYPE,
          currentDate: now(),
          requiredClaims: ['sub', 'iat', 'exp', 'sid', 'auth_time'],
        });
        const { sub, typ, sid, auth_time: authTime } = payload;
        if (
          typeof sub !== 'string' ||
          typeof sid !== 'string' ||
          typeof authTime !== 'number' ||
          !SUBJECT_TYPES.includes(typ as SubjectType)
        ) {
          throw new Error('unexpected claims');
        }
        return { sub, typ: typ as SubjectType, sid, authTime: new Date(authTime * 1000) };
      } catch (error) {
        throw new InvalidAccessTokenError(error);
      }
    },
  };
}

const REFRESH_TOKEN_PREFIX = 'rt_';

/** A new opaque refresh token: `rt_` + 256 random bits (base64url). */
export function generateRefreshToken(): string {
  return `${REFRESH_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
}

/** SHA-256 of a refresh token: what the database stores instead of the token. */
export function hashRefreshToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}
