import type { AccessClaims } from '../../lib/tokens.js';
import { isUuid } from '../../lib/uuid.js';
import { type LiveKitGateway, viaLiveKit } from '../livekit/livekit.gateway.js';
import type { RateLimiter } from '../rate-limit/rate-limit.service.js';
import type { JoinRequestRecord, JoinRequestsRepository } from './join-requests.repository.js';
import type { LobbyNotifier } from './lobby-notifier.js';
import { meetingEnded, notFound } from './meeting-errors.js';
import type { MeetingRecord, MeetingsRepository } from './meetings.repository.js';
import { isClosed } from './meetings.service.js';
import { createStaffGuard } from './staff.js';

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
  const { joinRequests, liveKit, notifyLobby } = deps;
  const now = deps.now ?? (() => new Date());
  const staffContext = createStaffGuard(deps);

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
      const connected = await viaLiveKit(() => liveKit.listParticipants(meeting.livekitRoomName));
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
