import { z } from 'zod';
import type { Tokens } from './auth.service.js';
import type { GuestRecord } from './sessions.repository.js';
import type { UserRecord } from './users.repository.js';

// Requests ------------------------------------------------------------------
// Strict: unknown fields are refused with VALIDATION_FAILED (docs/SECURITY.md §8).

/** Trimmed and lower-cased; the column is citext, so case never matters anyway. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: 'must be a valid email address' }));

/** 1–60 characters after trimming, no control characters (Database §3 CHECK). */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'must not be empty' })
  .max(60, { error: 'must be at most 60 characters' })
  .regex(/^[^\p{Cc}]*$/u, { error: 'must not contain control characters' });

/** Upper bound only: the rules (8–128 characters, not common) are checked by the service. */
const passwordInput = z.string().max(1024, { error: 'is too long' });

const deviceLabelSchema = z.string().trim().min(1).max(80).optional();

const refreshTokenSchema = z.string().min(1).max(200);

export const registerBodySchema = z.strictObject({
  email: emailSchema,
  password: passwordInput,
  displayName: displayNameSchema,
  deviceLabel: deviceLabelSchema,
});

export const loginBodySchema = z.strictObject({
  email: emailSchema,
  password: passwordInput.min(1, { error: 'is required' }),
  deviceLabel: deviceLabelSchema,
});

export const googleBodySchema = z.strictObject({
  idToken: z.string().min(1).max(4096),
  deviceLabel: deviceLabelSchema,
});

export const guestBodySchema = z.strictObject({ displayName: displayNameSchema });

/** `refreshToken` may be left out only by the web app, whose token is in a cookie (ADR 032). */
export const refreshBodySchema = z.strictObject({ refreshToken: refreshTokenSchema.optional() });

export const logoutBodySchema = z.strictObject({ refreshToken: refreshTokenSchema.optional() });

export const changePasswordBodySchema = z.strictObject({
  currentPassword: passwordInput.min(1, { error: 'is required' }),
  newPassword: passwordInput,
});

// Responses (docs/API_SPECIFICATION.md §2) --------------------------------

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  hasPassword: z.boolean(),
  providers: z.array(z.string()),
  createdAt: z.iso.datetime(),
});

export const tokensSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: z
    .string()
    .optional()
    .describe('Absent for the web app (`X-Meetly-Client: web`): it is in an HttpOnly cookie.'),
  refreshTokenExpiresAt: z.iso.datetime(),
});

export const guestSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  expiresAt: z.iso.datetime(),
});

export const signedInSchema = z.object({ user: userSchema, tokens: tokensSchema });

export const googleSignedInSchema = signedInSchema.extend({ isNewUser: z.boolean() });

export const guestSignedInSchema = z.object({ guest: guestSchema, tokens: tokensSchema });

export const refreshedSchema = z.object({ tokens: tokensSchema });

export function toUserDto(user: UserRecord): z.infer<typeof userSchema> {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    hasPassword: user.passwordHash !== null,
    providers: user.providers,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toTokensDto(tokens: Tokens): z.infer<typeof tokensSchema> {
  return {
    accessToken: tokens.accessToken,
    accessTokenExpiresAt: tokens.accessTokenExpiresAt.toISOString(),
    refreshToken: tokens.refreshToken,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt.toISOString(),
  };
}

export function toGuestDto(guest: GuestRecord): z.infer<typeof guestSchema> {
  return {
    id: guest.id,
    displayName: guest.displayName,
    expiresAt: guest.expiresAt.toISOString(),
  };
}
