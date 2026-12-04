import { z } from 'zod';
import { validationFailed } from '../../lib/errors.js';
import { isUuid } from '../../lib/uuid.js';
import { normalizeMeetingCode } from './meeting-code.js';
import type { ListCursor } from './meetings.repository.js';
import type { MeetingView } from './meetings.service.js';

// Requests ------------------------------------------------------------------
// Strict: unknown fields are refused with VALIDATION_FAILED (docs/SECURITY.md §8).

/** 1–100 characters after trimming, no control characters. */
const titleSchema = z
  .string()
  .trim()
  .min(1, { error: 'must not be empty' })
  .max(100, { error: 'must be at most 100 characters' })
  .regex(/^[^\p{Cc}]*$/u, { error: 'must not contain control characters' });

/** Meeting password: 4–64 characters, kept as typed (not trimmed). */
export const MEETING_PASSWORD_MIN = 4;
export const MEETING_PASSWORD_MAX = 64;
const meetingPasswordSchema = z
  .string()
  .min(MEETING_PASSWORD_MIN, { error: `must be at least ${MEETING_PASSWORD_MIN} characters` })
  .max(MEETING_PASSWORD_MAX, { error: `must be at most ${MEETING_PASSWORD_MAX} characters` });

const startTimeSchema = z.iso
  .datetime({ offset: true, error: 'must be an ISO 8601 date-time with a time zone' })
  .transform((value) => new Date(value));

const durationSchema = z
  .number()
  .int({ error: 'must be a whole number of minutes' })
  .min(5, { error: 'must be at least 5 minutes' })
  .max(1440, { error: 'must be at most 1440 minutes (24 hours)' });

/** `1234567890`, `123 456 7890` or `123-456-7890` → `1234567890`. */
export const meetingCodeSchema = z
  .string()
  .max(32)
  .transform((value, context) => {
    const code = normalizeMeetingCode(value);
    if (code === null) {
      context.addIssue({ code: 'custom', message: 'must be a 10-digit meeting ID' });
      return z.NEVER;
    }
    return code;
  });

export const createMeetingBodySchema = z.strictObject({
  kind: z.enum(['instant', 'scheduled']),
  title: titleSchema.optional(),
  scheduledStartAt: startTimeSchema.optional(),
  durationMinutes: durationSchema.optional(),
  options: z
    .strictObject({
      waitingRoomEnabled: z.boolean().default(true),
      password: meetingPasswordSchema.optional(),
      muteOnEntry: z.boolean().default(false),
      allowScreenShare: z.boolean().default(true),
    })
    .default({ waitingRoomEnabled: true, muteOnEntry: false, allowScreenShare: true }),
});

export const updateMeetingBodySchema = z.strictObject({
  title: titleSchema.optional(),
  scheduledStartAt: startTimeSchema.optional(),
  durationMinutes: durationSchema.optional(),
  options: z
    .strictObject({
      waitingRoomEnabled: z.boolean().optional(),
      /** `null` removes the password. */
      password: meetingPasswordSchema.nullable().optional(),
      muteOnEntry: z.boolean().optional(),
      allowScreenShare: z.boolean().optional(),
      locked: z.boolean().optional(),
    })
    .optional(),
});

export const meetingParamsSchema = z.object({ meetingId: z.string().max(64) });

export const listMeetingsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(200).optional(),
});

export const lookupBodySchema = z.strictObject({ code: meetingCodeSchema });

// Cursors -------------------------------------------------------------------

/** Opaque to clients: base64url of `[sortKeyUs, id]`. */
export function encodeCursor(cursor: ListCursor): string {
  return Buffer.from(JSON.stringify([cursor.sortKeyUs, cursor.id]), 'utf8').toString('base64url');
}

export function decodeCursor(value: string): ListCursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      /^-?\d{1,20}$/.test(parsed[0]) &&
      typeof parsed[1] === 'string' &&
      isUuid(parsed[1])
    ) {
      return { sortKeyUs: parsed[0], id: parsed[1] };
    }
  } catch {
    // fall through
  }
  throw validationFailed(
    [{ in: 'querystring', field: 'cursor', message: 'is not valid' }],
    'querystring',
  );
}

// Responses (docs/API_SPECIFICATION.md §2) --------------------------------

const roleSchema = z.enum(['host', 'cohost', 'participant']);

export const meetingSchema = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  kind: z.enum(['instant', 'scheduled']),
  status: z.enum(['upcoming', 'live', 'ended', 'cancelled']),
  scheduledStartAt: z.iso.datetime().nullable(),
  durationMinutes: z.number().int().nullable(),
  startedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
  options: z.object({
    waitingRoomEnabled: z.boolean(),
    passwordSet: z.boolean(),
    muteOnEntry: z.boolean(),
    allowScreenShare: z.boolean(),
    locked: z.boolean(),
    maxParticipants: z.number().int(),
  }),
  /** `null` when the meeting has no host at the moment. */
  host: z.object({ displayName: z.string() }).nullable(),
  myRole: roleSchema.nullable(),
});

export const meetingListSchema = z.object({
  items: z.array(meetingSchema),
  nextCursor: z.string().nullable(),
});

export const lookupResultSchema = z.object({
  code: z.string(),
  status: z.enum(['upcoming', 'live', 'ended', 'cancelled']),
  requiresPassword: z.boolean(),
});

const iso = (date: Date | null) => (date === null ? null : date.toISOString());

export function toMeetingDto({ meeting, myRole }: MeetingView): z.infer<typeof meetingSchema> {
  return {
    id: meeting.id,
    code: meeting.code,
    title: meeting.title,
    kind: meeting.kind,
    status: meeting.status,
    scheduledStartAt: iso(meeting.scheduledStartAt),
    durationMinutes: meeting.durationMinutes,
    startedAt: iso(meeting.startedAt),
    endedAt: iso(meeting.endedAt),
    options: {
      waitingRoomEnabled: meeting.waitingRoomEnabled,
      // Not a secret: lookup tells anyone with the code whether a password is needed.
      passwordSet: meeting.passwordHash !== null,
      muteOnEntry: meeting.muteOnEntry,
      allowScreenShare: meeting.allowScreenShare,
      locked: meeting.locked,
      maxParticipants: meeting.maxParticipants,
    },
    host: meeting.hostDisplayName === null ? null : { displayName: meeting.hostDisplayName },
    myRole,
  };
}
