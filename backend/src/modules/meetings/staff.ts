import type { AccessClaims } from '../../lib/tokens.js';
import { isUuid } from '../../lib/uuid.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import { forbidden, notFound } from './meeting-errors.js';
import type { MeetingRecord, MeetingsRepository, MemberRecord } from './meetings.repository.js';
import { canSee } from './meetings.service.js';

export interface StaffContext {
  meeting: MeetingRecord;
  /** The caller as host or co-host. */
  staff: MemberRecord;
}

export type StaffGuard = (
  auth: AccessClaims,
  meetingId: string,
  options?: { hostOnly?: boolean },
) => Promise<StaffContext>;

/**
 * Checks, in the database, that the caller is host or co-host (or the host, for `hostOnly`) of
 * the meeting, and counts the call against the per-member limit for host controls (API §7,
 * FR-HOST-09). People who cannot see the meeting get `404`, so ids reveal nothing; participants
 * get `403`. Guests never get this far: host routes accept user tokens only.
 */
export function createStaffGuard(deps: {
  meetings: MeetingsRepository;
  rateLimiter: RateLimiter;
}): StaffGuard {
  const { meetings, rateLimiter } = deps;
  return async (auth, meetingId, options = {}) => {
    if (!isUuid(meetingId)) throw notFound('Meeting not found.');
    const meeting = await meetings.findById(meetingId);
    if (!meeting) throw notFound('Meeting not found.');
    const member = await meetings.findMemberForUser(meeting.id, auth.sub);
    if (!member || !canSee(meeting, member, auth.sub) || member.removedAt) {
      throw notFound('Meeting not found.');
    }
    if (options.hostOnly && member.role !== 'host') {
      throw forbidden('Only the host can do this.');
    }
    if (member.role !== 'host' && member.role !== 'cohost') {
      throw forbidden('Only the host or a co-host can do this.');
    }
    await rateLimiter.consume([{ rule: RATE_LIMITS.hostControlPerMember, subject: member.id }]);
    return { meeting, staff: member };
  };
}
