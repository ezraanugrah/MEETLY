import { z } from 'zod';
import { isGuestMember } from './host-controls.service.js';
import type { MemberRecord } from './meetings.repository.js';

// Request and response shapes for host controls (docs/API_SPECIFICATION.md §2 and §7).

export const memberParamsSchema = z.object({
  meetingId: z.string().max(64),
  memberId: z.string().max(64),
});

const sourceSchema = z.enum(['microphone', 'camera']);

export const muteBodySchema = z.strictObject({ source: sourceSchema });

export const askToUnmuteBodySchema = z.strictObject({ source: sourceSchema });

/** Mute all is for microphones only (API §7). */
export const muteAllBodySchema = z.strictObject({ source: z.literal('microphone') });

export const changeRoleBodySchema = z.strictObject({ role: z.enum(['cohost', 'participant']) });

export const transferHostBodySchema = z.strictObject({ memberId: z.string().max(64) });

export const memberSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  role: z.enum(['host', 'cohost', 'participant']),
  isGuest: z.boolean(),
  livekitIdentity: z.string(),
  /** `null` only for a host who has not joined yet. */
  admittedAt: z.iso.datetime().nullable(),
});

export const memberListSchema = z.object({ items: z.array(memberSchema) });

export const muteResultSchema = z.object({ tracksMuted: z.number().int() });

export const muteAllResultSchema = z.object({ participantsMuted: z.number().int() });

export const transferHostResultSchema = z.object({
  host: memberSchema,
  previousHost: memberSchema,
});

export function toMemberDto(member: MemberRecord): z.infer<typeof memberSchema> {
  return {
    id: member.id,
    displayName: member.displayName,
    role: member.role,
    isGuest: isGuestMember(member),
    livekitIdentity: member.livekitIdentity,
    admittedAt: member.admittedAt?.toISOString() ?? null,
  };
}
