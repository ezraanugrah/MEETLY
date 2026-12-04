import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { AppError } from '../../lib/errors.js';
import {
  checkPasswordRules,
  dummyPasswordHash,
  hashPassword,
  type PasswordProblem,
  verifyPassword,
} from '../../lib/password.js';
import {
  type AccessClaims,
  generateRefreshToken,
  hashRefreshToken,
  type SubjectType,
  type TokenService,
} from '../../lib/tokens.js';
import { type GoogleVerifier, InvalidGoogleTokenError } from './google.js';
import type { GuestRecord, SessionOwner, SessionsRepository } from './sessions.repository.js';
import type { UserRecord, UsersRepository } from './users.repository.js';

/** Users stay signed in 30 days, sliding with each refresh (docs/SECURITY.md §3). */
export const USER_SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
/** Guests: 24 hours from creation, never extended. */
export const GUEST_SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;
/** Sensitive actions without a password need a Google sign-in this recent. */
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

export interface Tokens {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

export interface SignedIn {
  user: UserRecord;
  tokens: Tokens;
}

export interface AuthServiceDeps {
  users: UsersRepository;
  sessions: SessionsRepository;
  tokens: TokenService;
  /** Undefined when no Google client id is configured. */
  google: GoogleVerifier | undefined;
  now?: () => Date;
}

const PASSWORD_MESSAGES: Record<PasswordProblem, string> = {
  too_short: 'must be at least 8 characters',
  too_long: 'must be at most 128 characters',
  too_common: 'is too common; choose a less common password',
};

function passwordRuleError(field: string, problem: PasswordProblem): AppError {
  return new AppError({
    status: 400,
    code: 'VALIDATION_FAILED',
    title: 'Validation failed',
    detail: 'The request body is invalid.',
    extensions: { errors: [{ in: 'body', field, message: PASSWORD_MESSAGES[problem] }] },
  });
}

const invalidCredentials = () =>
  new AppError({
    status: 401,
    code: 'INVALID_CREDENTIALS',
    detail: 'The email or password is not correct.',
  });

export const unauthenticated = (detail = 'Sign in again.') =>
  new AppError({
    status: 401,
    code: 'UNAUTHENTICATED',
    detail,
    headers: { 'www-authenticate': 'Bearer' },
  });

/** `ana.putri@x.io` → `ana.putri`, trimmed to the 60-character display-name limit. */
function nameFromEmail(email: string): string {
  return [...(email.split('@')[0] || 'Meetly user')].slice(0, 60).join('');
}

export type AuthService = ReturnType<typeof createAuthService>;

/** Sign-up, sign-in, sessions and password changes (docs/API_SPECIFICATION.md §3). */
export function createAuthService(deps: AuthServiceDeps) {
  const { users, sessions, tokens, google } = deps;
  const now = deps.now ?? (() => new Date());

  /** Starts a new session family and returns its first token pair. */
  async function startSession(
    owner: SessionOwner,
    options: { deviceLabel?: string; authenticatedAt: Date; refreshExpiresAt: Date },
  ): Promise<Tokens> {
    const familyId = randomUUID();
    const refreshToken = generateRefreshToken();
    await sessions.createRefreshToken({
      owner,
      familyId,
      tokenHash: hashRefreshToken(refreshToken),
      deviceLabel: options.deviceLabel ?? null,
      authenticatedAt: options.authenticatedAt,
      expiresAt: options.refreshExpiresAt,
    });
    const access = await tokens.signAccessToken(
      accessClaims(owner, familyId, options.authenticatedAt),
    );
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken,
      refreshTokenExpiresAt: options.refreshExpiresAt,
    };
  }

  function accessClaims(owner: SessionOwner, sid: string, authTime: Date): AccessClaims {
    const [sub, typ]: [string, SubjectType] =
      owner.kind === 'user' ? [owner.userId, 'user'] : [owner.guestSessionId, 'guest'];
    return { sub, typ, sid, authTime };
  }

  function signInUser(user: UserRecord, deviceLabel: string | undefined): Promise<Tokens> {
    const time = now();
    return startSession(
      { kind: 'user', userId: user.id },
      {
        deviceLabel,
        authenticatedAt: time,
        refreshExpiresAt: new Date(time.getTime() + USER_SESSION_LIFETIME_MS),
      },
    );
  }

  return {
    async register(input: {
      email: string;
      password: string;
      displayName: string;
      deviceLabel?: string;
    }): Promise<SignedIn> {
      const problem = checkPasswordRules(input.password);
      if (problem) throw passwordRuleError('password', problem);

      const user = await users.createWithPassword({
        email: input.email,
        displayName: input.displayName,
        passwordHash: await hashPassword(input.password),
      });
      if (!user) {
        throw new AppError({
          status: 409,
          code: 'EMAIL_TAKEN',
          detail: 'An account with this email already exists.',
        });
      }
      return { user, tokens: await signInUser(user, input.deviceLabel) };
    },

    async login(input: {
      email: string;
      password: string;
      deviceLabel?: string;
    }): Promise<SignedIn> {
      const user = await users.findByEmail(input.email);
      // Always run one hash check, so a missing account answers as slowly as a wrong password.
      const valid = await verifyPassword(
        input.password,
        user?.passwordHash ?? (await dummyPasswordHash()),
      );
      if (!user?.passwordHash || !valid) throw invalidCredentials();
      return { user, tokens: await signInUser(user, input.deviceLabel) };
    },

    async google(input: {
      idToken: string;
      deviceLabel?: string;
    }): Promise<SignedIn & { isNewUser: boolean }> {
      if (!google) {
        throw new AppError({
          status: 503,
          code: 'NOT_CONFIGURED',
          detail: 'Google sign-in is not set up on this server yet.',
        });
      }
      let profile: Awaited<ReturnType<GoogleVerifier['verify']>>;
      try {
        profile = await google.verify(input.idToken);
      } catch (error) {
        if (error instanceof InvalidGoogleTokenError) {
          throw new AppError({
            status: 401,
            code: 'INVALID_CREDENTIALS',
            detail: 'The Google sign-in could not be verified.',
            cause: error,
          });
        }
        throw error;
      }

      const time = now();
      const identity = {
        provider: 'google' as const,
        subject: profile.subject,
        email: profile.email,
      };
      const email = profile.email.toLowerCase();

      let user = await users.findByIdentity('google', profile.subject);
      let isNewUser = false;
      if (!user) {
        const existing = await users.findByEmail(email);
        if (existing) {
          user = await users.linkIdentity(existing.id, identity, time);
        } else {
          user = await users.createWithIdentity({
            email,
            displayName: profile.name
              ? [...profile.name].slice(0, 60).join('')
              : nameFromEmail(email),
            identity,
            now: time,
          });
          if (!user) {
            // Someone registered this email a moment ago: link to that account instead.
            const raced = await users.findByEmail(email);
            if (!raced) throw new Error('user vanished during Google sign-up');
            user = await users.linkIdentity(raced.id, identity, time);
          } else {
            isNewUser = true;
          }
        }
      }
      return { user, isNewUser, tokens: await signInUser(user, input.deviceLabel) };
    },

    async guest(input: { displayName: string }): Promise<{ guest: GuestRecord; tokens: Tokens }> {
      const time = now();
      const expiresAt = new Date(time.getTime() + GUEST_SESSION_LIFETIME_MS);
      const guest = await sessions.createGuest(input.displayName, expiresAt);
      const tokens = await startSession(
        { kind: 'guest', guestSessionId: guest.id },
        { authenticatedAt: time, refreshExpiresAt: expiresAt },
      );
      return { guest, tokens };
    },

    async refresh(refreshToken: string, log: FastifyBaseLogger): Promise<Tokens> {
      const newRefreshToken = generateRefreshToken();
      const result = await sessions.rotate({
        tokenHash: hashRefreshToken(refreshToken),
        newTokenHash: hashRefreshToken(newRefreshToken),
        now: now(),
        userLifetimeMs: USER_SESSION_LIFETIME_MS,
      });

      switch (result.kind) {
        case 'rotated': {
          const access = await tokens.signAccessToken(
            accessClaims(result.owner, result.familyId, result.authenticatedAt),
          );
          return {
            accessToken: access.token,
            accessTokenExpiresAt: access.expiresAt,
            refreshToken: newRefreshToken,
            refreshTokenExpiresAt: result.expiresAt,
          };
        }
        case 'reused':
          // Security event: a stolen or replayed token. Ids only, never the token.
          log.warn(
            { event: 'refresh_token_reuse', familyId: result.familyId, owner: result.owner },
            'refresh token reused; session family revoked',
          );
          throw unauthenticated('This session has ended. Sign in again.');
        case 'expired':
          throw unauthenticated('This session has expired. Sign in again.');
        case 'invalid':
          throw unauthenticated('This session is not valid. Sign in again.');
      }
    },

    /** Ends the session of `refreshToken` if it belongs to the caller; silent otherwise. */
    async logout(auth: AccessClaims, refreshToken: string): Promise<void> {
      const owner: SessionOwner =
        auth.typ === 'user'
          ? { kind: 'user', userId: auth.sub }
          : { kind: 'guest', guestSessionId: auth.sub };
      await sessions.revokeFamilyOfToken(hashRefreshToken(refreshToken), owner, now());
    },

    async logoutAll(auth: AccessClaims): Promise<void> {
      await sessions.revokeAllForUser(auth.sub, now());
    },

    /** Requires the current password; ends every other session (FR-AUTH-06). */
    async changePassword(
      auth: AccessClaims,
      input: { currentPassword: string; newPassword: string },
    ): Promise<void> {
      const user = await users.findById(auth.sub);
      if (!user) throw unauthenticated();
      if (!user.passwordHash) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          detail: 'This account signs in with Google and has no password to change.',
        });
      }
      if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
        throw invalidCredentials();
      }
      const problem = checkPasswordRules(input.newPassword);
      if (problem) throw passwordRuleError('newPassword', problem);

      await users.updatePasswordHash(user.id, await hashPassword(input.newPassword));
      await sessions.revokeAllForUser(user.id, now(), auth.sid);
    },
  };
}
