import { z } from 'zod';
import { displayNameSchema } from '../auth/auth.schemas.js';
import type { LiveKitCredentials } from '../livekit/livekit.gateway.js';
import type { Admission } from './join.service.js';
import type { JoinRequestRecord } from './join-requests.repository.js';
import { meetingCodeSchema } from './meetings.schemas.js';

// Requests ------------------------------------------------------------------

export const joinBodySchema = z.strictObject({
  code: meetingCodeSchema,
  /** Users only (defaults to the profile name); guests always use their guest name. */
  displayName: displayNameSchema.optional(),
  /** Any string: a wrong one is a wrong password, not a validation error. */
  password: z.string().max(1024).optional(),
});

export const joinRequestParamsSchema = z.object({ requestId: z.string().max(64) });

export const meetingJoinRequestParamsSchema = z.object({
  meetingId: z.string().max(64),
  requestId: z.string().max(64),
});

export const listJoinRequestsQuerySchema = z.object({
  status: z.enum(['pending']).default('pending'),
});

// Responses (docs/API_SPECIFICATION.md §2, §6, §7) -------------------------

const joinRequestStatusSchema = z.enum(['pending', 'admitted', 'denied', 'cancelled', 'expired']);

export const joinRequestSchema = z.object({
  id: z.string(),
  status: joinRequestStatusSchema,
  displayName: z.string(),
  isGuest: z.boolean(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});

export const liveKitCredentialsSchema = z.object({
  url: z.string(),
  token: z.string(),
  expiresAt: z.iso.datetime(),
});

const admissionMeetingSchema = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  options: z.object({ muteOnEntry: z.boolean(), allowScreenShare: z.boolean() }),
});

const admissionMemberSchema = z.object({
  id: z.string(),
  role: z.enum(['host', 'cohost', 'participant']),
  livekitIdentity: z.string(),
});

/** `200` from join and rejoin: connect now. */
export const admittedSchema = z.object({
  status: z.literal('admitted'),
  meeting: admissionMeetingSchema,
  member: admissionMemberSchema,
  livekit: liveKitCredentialsSchema,
});

/** `202` from join: wait for the host. */
export const waitingSchema = z.object({
  status: z.literal('waiting'),
  meeting: z.object({ id: z.string(), title: z.string() }),
  joinRequest: joinRequestSchema,
  pollAfterMs: z.number().int(),
});

/** `GET /join-requests/{id}`: once admitted, the same connection details as a `200` join. */
export const pollSchema = z.object({
  joinRequest: joinRequestSchema,
  pollAfterMs: z.number().int().optional(),
  meeting: admissionMeetingSchema.optional(),
  member: admissionMemberSchema.optional(),
  livekit: liveKitCredentialsSchema.optional(),
});

export const joinRequestListSchema = z.object({ items: z.array(joinRequestSchema) });

export const decidedSchema = z.object({ joinRequest: joinRequestSchema });

export const admitAllSchema = z.object({
  admitted: z.number().int(),
  pending: z.number().int(),
});

// Mapping -------------------------------------------------------------------

export function toJoinRequestDto(request: JoinRequestRecord): z.infer<typeof joinRequestSchema> {
  return {
    id: request.id,
    status: request.status,
    displayName: request.member.displayName,
    isGuest: request.member.userId === null,
    createdAt: request.createdAt.toISOString(),
    expiresAt: request.expiresAt.toISOString(),
  };
}

export function toCredentialsDto(
  credentials: LiveKitCredentials,
): z.infer<typeof liveKitCredentialsSchema> {
  return {
    url: credentials.url,
    token: credentials.token,
    expiresAt: credentials.expiresAt.toISOString(),
  };
}

export function toAdmittedDto({
  meeting,
  member,
  credentials,
}: Admission): z.infer<typeof admittedSchema> {
  return {
    status: 'admitted',
    meeting: {
      id: meeting.id,
      code: meeting.code,
      title: meeting.title,
      options: { muteOnEntry: meeting.muteOnEntry, allowScreenShare: meeting.allowScreenShare },
    },
    member: { id: member.id, role: member.role, livekitIdentity: member.livekitIdentity },
    livekit: toCredentialsDto(credentials),
  };
}
