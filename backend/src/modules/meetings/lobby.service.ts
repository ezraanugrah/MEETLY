import { AppError } from '../../lib/errors.js';
import type { AccessClaims } from '../../lib/tokens.js';
import { isUuid } from '../../lib/uuid.js';
import { type LiveKitGateway, liveKitUnavailable } from '../livekit/livekit.gateway.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import type { JoinRequestRecord, JoinRequestsRepository } from './join-requests.repository.js';
import type { LobbyNotifier } from './lobby-notifier.js';
import { forbidden, meetingEnded, notFound } from './meeting-errors.js';
import type { MeetingRecord, MeetingsRepository, MemberRecord } from './meetings.repository.js';
import { canSee, isClosed } from './meetings.service.js';

export type LobbyService = ReturnType<typeof createLobbyService>;

/**
 * The waiting room as hosts and co-hosts see it (API §7, FR-WAIT-02). Every call checks the
 * caller's role in the database and is rate-limited per member; decisions write audit events.
 */
export function createLobbyService(deps: {
  meetings: MeetingsRepository;
  joinRequests: JoinRequestsRepository;
  liveKit: LiveKitGateway;
  rateLimiter: RateLimiter;
  notifyLobby: LobbyNotifier;
  now?: () => Date;
}) {
  const { meetings, joinRequests, liveKit, rateLimiter, notifyLobby } = deps;
  const now = deps.now ?? (() => new Date());

  /** The meeting and the caller as host or co-host; 404 if they cannot see it, 403 if a participant. */
  async function staffContext(
    auth: AccessClaims,
    meetingId: string,
  ): Promise<{ meeting: MeetingRecord; staff: MemberRecord }> {
    if (!isUuid(meetingId)) throw notFound('Meeting not found.');
    const meeting = await meetings.findById(meetingId);
    if (!meeting) throw notFound('Meeting not found.');
    const member = await meetings.findMemberForUser(meeting.id, auth.sub);
    if (!member || !canSee(meeting, member, auth.sub) || member.removedAt) {
      throw notFound('Meeting not found.');
    }
    if (member.role !== 'host' && member.role !== 'cohost') {
      throw forbidden('Only the host or a co-host can do this.');
    }
    await rateLimiter.consume([{ rule: RATE_LIMITS.hostControlPerMember, subject: member.id }]);
    return { meeting, staff: member };
  }

  async function requestOf(meeting: MeetingRecord, requestId: string): Promise<JoinRequestRecord> {
    const request = isUuid(requestId) ? await joinRequests.findById(requestId) : null;
    if (!request || request.meetingId !== meeting.id) throw notFound('Join request not found.');
    return request;
  }

  async function decide(
    auth: AccessClaims,
    meetingId: string,
    requestId: string,
    decision: 'admitted' | 'denied',
  ): Promise<JoinRequestRecord> {
    const at = now();
    const { meeting, staff } = await staffContext(auth, meetingId);
    if (isClosed(meeting)) throw meetingEnded();
    const request = await requestOf(meeting, requestId);
    const decided = await joinRequests.decide(request.id, decision, at, {
      actorMemberId: staff.id,
      action: decision === 'admitted' ? 'join_request.admitted' : 'join_request.denied',
    });
    if (decided) {
      await notifyLobby(meeting, 'join_request.updated', decided);
      return decided;
    }
    // Already decided, cancelled or expired: answer with what it is now.
    await joinRequests.expireStale({ requestId: request.id }, at);
    return (await joinRequests.findById(request.id)) ?? request;
  }

  return {
    async list(auth: AccessClaims, meetingId: string): Promise<JoinRequestRecord[]> {
      const { meeting } = await staffContext(auth, meetingId);
      return joinRequests.listPending(meeting.id, now());
    },

    admit: (auth: AccessClaims, meetingId: string, requestId: string) =>
      decide(auth, meetingId, requestId, 'admitted'),

    deny: (auth: AccessClaims, meetingId: string, requestId: string) =>
      decide(auth, meetingId, requestId, 'denied'),

    /** Admits the oldest waiting people, as many as the room has free places. */
    async admitAll(
      auth: AccessClaims,
      meetingId: string,
    ): Promise<{ admitted: number; pending: number }> {
      const at = now();
      const { meeting, staff } = await staffContext(auth, meetingId);
      if (isClosed(meeting)) throw meetingEnded();
      let connected: string[];
      try {
        connected = await liveKit.listParticipants(meeting.livekitRoomName);
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw liveKitUnavailable(undefined, error);
      }
      const free = Math.max(0, meeting.maxParticipants - connected.length);
      const result = await joinRequests.admitAll(meeting.id, at, free, {
        actorMemberId: staff.id,
        action: 'join_request.admitted_all',
      });
      for (const request of result.admitted) {
        await notifyLobby(meeting, 'join_request.updated', request);
      }
      return { admitted: result.admitted.length, pending: result.pending };
    },
  };
}
