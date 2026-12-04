import type { AccessClaims } from '../../lib/tokens.js';
import { isUuid } from '../../lib/uuid.js';
import { type LiveKitGateway, type MuteSource, viaLiveKit } from '../livekit/livekit.gateway.js';
import type { RateLimiter } from '../rate-limit/rate-limit.service.js';
import { forbidden, meetingEnded, notFound } from './meeting-errors.js';
import type {
  MeetingRecord,
  MeetingsRepository,
  MemberRecord,
  MemberRole,
} from './meetings.repository.js';
import { isClosed } from './meetings.service.js';
import type { MembersRepository } from './members.repository.js';
import { createStaffGuard } from './staff.js';

/** LiveKit data topic for messages from the API to one participant (API §8). */
export const CONTROL_TOPIC = 'meetly.control';

export type HostControlsService = ReturnType<typeof createHostControlsService>;

/** Host and co-hosts act only on people ranked below them (ADR 029). */
const RANK: Record<MemberRole, number> = { host: 3, cohost: 2, participant: 1 };

/** A member without an account: a guest (or someone whose account was deleted). */
export const isGuestMember = (member: MemberRecord) => member.userId === null;

/**
 * Host controls inside a meeting (API §7, FR-HOST-01…09). Every call checks the caller's role in
 * the database and writes an audit event when it takes effect. The database changes first, so
 * a removed member can never get a new token; LiveKit follows. If LiveKit fails, removing and
 * ending answer `503` and are safe to repeat.
 */
export function createHostControlsService(deps: {
  meetings: MeetingsRepository;
  members: MembersRepository;
  liveKit: LiveKitGateway;
  rateLimiter: RateLimiter;
  /** Attribute updates after a role change are best effort; failures end up here (logged). */
  onLiveKitError: (error: unknown, context: string) => void;
  now?: () => Date;
}) {
  const { meetings, members, liveKit, onLiveKitError } = deps;
  const now = deps.now ?? (() => new Date());
  const staffContext = createStaffGuard(deps);

  function openOnly(meeting: MeetingRecord): void {
    if (isClosed(meeting)) throw meetingEnded();
  }

  /** A member of this meeting who is in it (or, with `removedToo`, was removed from it). */
  async function targetOf(
    meeting: MeetingRecord,
    memberId: string,
    options: { removedToo?: boolean } = {},
  ): Promise<MemberRecord> {
    const target = isUuid(memberId) ? await meetings.findMemberById(memberId) : null;
    const inMeeting =
      target !== null &&
      target.meetingId === meeting.id &&
      (target.admittedAt !== null || target.role === 'host') &&
      (target.removedAt === null || options.removedToo === true);
    if (!inMeeting) throw notFound('Member not found.');
    return target;
  }

  function mustOutrank(staff: MemberRecord, target: MemberRecord): void {
    if (target.id === staff.id) throw forbidden('You cannot do this to yourself.');
    if (target.role === 'host') throw forbidden('Nobody can do this to the host.');
    if (RANK[staff.role] <= RANK[target.role]) {
      throw forbidden('A co-host cannot do this to another co-host.');
    }
  }

  /** Every device shows the new badge (FR-HOST-05); a failure is logged, the role change stands. */
  async function showRole(meeting: MeetingRecord, member: MemberRecord): Promise<void> {
    try {
      await liveKit.updateAttributes(meeting.livekitRoomName, member.livekitIdentity, {
        role: member.role,
      });
    } catch (error) {
      onLiveKitError(error, 'role attribute update');
    }
  }

  return {
    /** Members in the meeting with their roles (live mic and camera state comes from LiveKit). */
    async listMembers(auth: AccessClaims, meetingId: string): Promise<MemberRecord[]> {
      const { meeting } = await staffContext(auth, meetingId);
      return members.listAdmitted(meeting.id);
    },

    /** FR-HOST-01. Returns how many tracks were muted (0: nothing published or not connected). */
    async mute(
      auth: AccessClaims,
      meetingId: string,
      memberId: string,
      source: MuteSource,
    ): Promise<number> {
      const { meeting, staff } = await staffContext(auth, meetingId);
      openOnly(meeting);
      const target = await targetOf(meeting, memberId);
      mustOutrank(staff, target);
      const tracks = await viaLiveKit(() =>
        liveKit.muteTracks(meeting.livekitRoomName, target.livekitIdentity, source),
      );
      await members.audit(
        meeting.id,
        { actorMemberId: staff.id, action: 'participant.muted', data: { source, tracks } },
        target.id,
      );
      return tracks;
    },

    /** FR-HOST-02: every connected participant's microphone; hosts and co-hosts keep theirs. */
    async muteAll(auth: AccessClaims, meetingId: string): Promise<number> {
      const { meeting, staff } = await staffContext(auth, meetingId);
      openOnly(meeting);
      const room = meeting.livekitRoomName;
      const participants = (await members.listAdmitted(meeting.id)).filter(
        (member) => member.role === 'participant',
      );
      const connected = new Set(await viaLiveKit(() => liveKit.listParticipants(room)));
      let muted = 0;
      for (const participant of participants) {
        if (!connected.has(participant.livekitIdentity)) continue;
        const tracks = await viaLiveKit(() =>
          liveKit.muteTracks(room, participant.livekitIdentity, 'microphone'),
        );
        if (tracks > 0) muted += 1;
      }
      await members.audit(
        meeting.id,
        {
          actorMemberId: staff.id,
          action: 'participants.muted_all',
          data: { source: 'microphone', participants: muted },
        },
        null,
      );
      return muted;
    },

    /** FR-HOST-03: a prompt on `meetly.control`; nobody can unmute someone else. */
    async askToUnmute(
      auth: AccessClaims,
      meetingId: string,
      memberId: string,
      source: MuteSource,
    ): Promise<void> {
      const { meeting, staff } = await staffContext(auth, meetingId);
      openOnly(meeting);
      const target = await targetOf(meeting, memberId);
      mustOutrank(staff, target);
      await viaLiveKit(() =>
        liveKit.sendData(meeting.livekitRoomName, CONTROL_TOPIC, { type: 'ask_unmute', source }, [
          target.livekitIdentity,
        ]),
      );
      await members.audit(
        meeting.id,
        { actorMemberId: staff.id, action: 'participant.asked_to_unmute', data: { source } },
        target.id,
      );
    },

    /**
     * FR-HOST-04: blocks rejoining (database first: no new tokens), then disconnects them.
     * Repeating it after a LiveKit failure disconnects them again. LiveKit does not revoke the
     * token they hold; webhooks (task 3.5) remove them again if they reconnect with it.
     */
    async remove(auth: AccessClaims, meetingId: string, memberId: string): Promise<void> {
      const { meeting, staff } = await staffContext(auth, meetingId);
      openOnly(meeting);
      const target = await targetOf(meeting, memberId, { removedToo: true });
      mustOutrank(staff, target);
      if (target.removedAt === null) {
        await members.remove(target.id, now(), {
          actorMemberId: staff.id,
          action: 'participant.removed',
        });
      }
      await viaLiveKit(() =>
        liveKit.removeParticipant(meeting.livekitRoomName, target.livekitIdentity),
      );
    },

    /** FR-HOST-05 (host only): make or unmake a co-host. Guests cannot be co-hosts. */
    async changeRole(
      auth: AccessClaims,
      meetingId: string,
      memberId: string,
      role: 'cohost' | 'participant',
    ): Promise<MemberRecord> {
      const { meeting, staff } = await staffContext(auth, meetingId, { hostOnly: true });
      openOnly(meeting);
      const target = await targetOf(meeting, memberId);
      if (target.id === staff.id) {
        throw forbidden('The host role is handed over with transfer-host.');
      }
      if (role === 'cohost' && isGuestMember(target)) {
        throw forbidden('Guests cannot be co-hosts.');
      }
      const result = await members.changeRole(
        target.id,
        role,
        { memberId: staff.id },
        { actorMemberId: staff.id, action: 'member.role_changed' },
      );
      if (!result) throw forbidden('Only the host can do this.'); // lost the host role meanwhile
      await showRole(meeting, result.member);
      return result.member;
    },

    /** FR-HOST-06 (host only): the target becomes host, the caller co-host. */
    async transferHost(
      auth: AccessClaims,
      meetingId: string,
      memberId: string,
    ): Promise<{ host: MemberRecord; previousHost: MemberRecord }> {
      const { meeting, staff } = await staffContext(auth, meetingId, { hostOnly: true });
      openOnly(meeting);
      const target = await targetOf(meeting, memberId);
      if (target.id === staff.id) throw forbidden('You are already the host.');
      if (isGuestMember(target)) throw forbidden('Guests cannot be the host.');
      const result = await members.transferHost(
        meeting.id,
        target.id,
        { memberId: staff.id },
        { actorMemberId: staff.id, action: 'meeting.host_transferred' },
      );
      if (!result) throw forbidden('Only the host can do this.');
      await showRole(meeting, result.host);
      await showRole(meeting, result.previousHost);
      return result;
    },

    /**
     * End for everyone (host only): status `ended` first, so nobody gets a new token, then the
     * LiveKit room is deleted, which disconnects everyone. Repeating it deletes the room again.
     */
    async end(auth: AccessClaims, meetingId: string): Promise<void> {
      const { meeting, staff } = await staffContext(auth, meetingId, { hostOnly: true });
      if (meeting.status === 'cancelled') throw meetingEnded();
      if (meeting.status !== 'ended') {
        const ended = await members.endMeeting(
          meeting.id,
          now(),
          { memberId: staff.id },
          { actorMemberId: staff.id, action: 'meeting.ended' },
        );
        if (!ended) {
          const current = await meetings.findById(meeting.id);
          if (current?.status === 'cancelled') throw meetingEnded();
          if (current?.status !== 'ended') throw forbidden('Only the host can do this.');
        }
      }
      await viaLiveKit(() => liveKit.deleteRoom(meeting.livekitRoomName));
    },
  };
}
