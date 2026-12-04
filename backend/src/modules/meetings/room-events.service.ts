import { isUuid } from '../../lib/uuid.js';
import {
  type LiveKitGateway,
  type LiveKitWebhookEvent,
  viaLiveKit,
} from '../livekit/livekit.gateway.js';
import { isGuestMember } from './host-controls.service.js';
import type { MeetingRecord, MeetingsRepository, MemberRecord } from './meetings.repository.js';
import { isClosed } from './meetings.service.js';
import type { MembersRepository } from './members.repository.js';
import type { NewSession, RoomEventsRepository } from './room-events.repository.js';

export type RoomEventsService = ReturnType<typeof createRoomEventsService>;

/** `handled`: applied now. `duplicate`: this event id was handled before; nothing changed. */
export type WebhookOutcome = 'handled' | 'duplicate';

/** Why someone in the room is sent out again (audit `participant.rejected`). */
type Rejection = 'not_a_member' | 'not_admitted' | 'removed';

const MEETING_ROOM = /^mtg_[0-9a-f-]{36}$/;
const IDENTITY = /^m_([0-9a-f-]{36})$/;

/**
 * Applies LiveKit webhooks (API §8, ADR 030). Every decision reads the database as it is now,
 * so a late or repeated event cannot undo a newer state: a removed member is removed again
 * whenever they connect, and a meeting that went live in a newer room is not ended by an old
 * room's `room_finished`.
 */
export function createRoomEventsService(deps: {
  roomEvents: RoomEventsRepository;
  meetings: MeetingsRepository;
  members: MembersRepository;
  liveKit: LiveKitGateway;
  /** Badge updates after an automatic host change are best effort; failures end up here (logged). */
  onLiveKitError: (error: unknown, context: string) => void;
  now?: () => Date;
}) {
  const { roomEvents, meetings, members, liveKit, onLiveKitError } = deps;
  const now = deps.now ?? (() => new Date());

  /** Our meeting rooms only; other rooms on a shared LiveKit project are none of our business. */
  async function meetingOf(event: LiveKitWebhookEvent) {
    const name = event.room?.name ?? '';
    if (!MEETING_ROOM.test(name)) return { ours: false as const };
    return { ours: true as const, roomName: name, meeting: await meetings.findByRoomName(name) };
  }

  /** The member behind a LiveKit identity, if it is one of this meeting's members. */
  async function memberOf(meeting: MeetingRecord, identity: string): Promise<MemberRecord | null> {
    const memberId = IDENTITY.exec(identity)?.[1];
    if (!memberId || !isUuid(memberId)) return null;
    const member = await meetings.findMemberById(memberId);
    return member?.meetingId === meeting.id && member.livekitIdentity === identity ? member : null;
  }

  function rejectionOf(member: MemberRecord | null): Rejection | null {
    if (!member) return 'not_a_member';
    if (member.removedAt !== null) return 'removed';
    if (member.admittedAt === null && member.role !== 'host') return 'not_admitted';
    return null;
  }

  /** A room for a meeting that is over (or gone) is closed again, with everyone in it. */
  async function closeRoom(roomName: string): Promise<void> {
    await viaLiveKit(() => liveKit.deleteRoom(roomName));
  }

  async function onRoomStarted(event: LiveKitWebhookEvent): Promise<void> {
    const room = await meetingOf(event);
    if (!room.ours) return;
    // "Live" starts with the first person, not with the room: the API creates the room on join.
    if (!room.meeting || isClosed(room.meeting)) await closeRoom(room.roomName);
  }

  async function onRoomFinished(event: LiveKitWebhookEvent, at: Date): Promise<void> {
    const room = await meetingOf(event);
    if (!room.ours || !room.meeting) return;
    await roomEvents.finishRoom(room.meeting.id, at);
  }

  async function onParticipantJoined(event: LiveKitWebhookEvent, at: Date): Promise<void> {
    const { participant } = event;
    if (!participant?.standard) return; // agents and recorders are not members
    const room = await meetingOf(event);
    if (!room.ours) return;
    const { meeting, roomName } = room;
    if (!meeting || isClosed(meeting)) {
      await closeRoom(roomName);
      return;
    }
    const member = await memberOf(meeting, participant.identity);
    const rejection = rejectionOf(member);
    if (rejection) {
      // LiveKit accepts a token until it expires, even after removal (ADR 029): send them out.
      await viaLiveKit(() => liveKit.removeParticipant(roomName, participant.identity));
      await members.audit(
        meeting.id,
        { actorMemberId: null, action: 'participant.rejected', data: { reason: rejection } },
        member?.id ?? null,
      );
      return;
    }
    if (!member) return; // unreachable: no rejection means a member
    await roomEvents.recordJoin(sessionOf(meeting, member, participant, at));
  }

  async function onParticipantLeft(event: LiveKitWebhookEvent, at: Date): Promise<void> {
    const { participant } = event;
    if (!participant?.standard) return;
    const room = await meetingOf(event);
    if (!room.ours || !room.meeting) return;
    const { meeting } = room;
    const member = await memberOf(meeting, participant.identity);
    // Attendance: admitted members who were in the call. Someone sent out again does not count,
    // nor an aborted connection (it never got into the call, so it had no participant_joined).
    const fallback =
      event.event === 'participant_left' && member && !rejectionOf(member)
        ? sessionOf(meeting, member, participant, at)
        : null;
    await roomEvents.recordLeave(participant.sid, at, fallback);
    if (
      event.event === 'participant_left' &&
      participant.leftOnPurpose &&
      member?.role === 'host' &&
      member.removedAt === null &&
      !isClosed(meeting)
    ) {
      await handOverHost(meeting, member);
    }
  }

  function sessionOf(
    meeting: MeetingRecord,
    member: MemberRecord,
    participant: NonNullable<LiveKitWebhookEvent['participant']>,
    at: Date,
  ): NewSession {
    return {
      meetingId: meeting.id,
      memberId: member.id,
      livekitParticipantSid: participant.sid,
      joinedAt: participant.joinedAt ?? at,
    };
  }

  /**
   * The host left without ending (USER_FLOW §6): a co-host who is in the call becomes host, the
   * old host co-host. With no co-host there, the host keeps the role and has it on rejoining.
   */
  async function handOverHost(meeting: MeetingRecord, host: MemberRecord): Promise<void> {
    const connected = new Set(
      await viaLiveKit(() => liveKit.listParticipants(meeting.livekitRoomName)),
    );
    if (connected.has(host.livekitIdentity)) return; // back already, or still in on another device
    const successor = (await members.listAdmitted(meeting.id)).find(
      (member) =>
        member.role === 'cohost' && !isGuestMember(member) && connected.has(member.livekitIdentity),
    );
    if (!successor) return;
    const result = await members.transferHost(
      meeting.id,
      successor.id,
      { memberId: host.id },
      {
        actorMemberId: null,
        action: 'meeting.host_transferred',
        data: { reason: 'host_left', from: host.id },
      },
    );
    if (!result) return; // the host handed over or ended meanwhile
    try {
      await liveKit.updateAttributes(meeting.livekitRoomName, result.host.livekitIdentity, {
        role: result.host.role,
      });
    } catch (error) {
      onLiveKitError(error, 'role attribute update');
    }
  }

  async function apply(event: LiveKitWebhookEvent): Promise<void> {
    const at = event.createdAt ?? now();
    switch (event.event) {
      case 'room_started':
        return onRoomStarted(event);
      case 'room_finished':
        return onRoomFinished(event, at);
      case 'participant_joined':
        return onParticipantJoined(event, at);
      case 'participant_left':
      case 'participant_connection_aborted':
        return onParticipantLeft(event, at);
      default:
        return; // track, egress and ingress events: not used in the MVP
    }
  }

  return {
    /**
     * Applies a verified event once (NFR-REL-03). A failure forgets the event id and is thrown,
     * so the webhook answers an error and the next delivery of the same event is applied.
     */
    async handle(event: LiveKitWebhookEvent): Promise<WebhookOutcome> {
      if (!(await roomEvents.claim(event.id, event.event))) return 'duplicate';
      try {
        await apply(event);
      } catch (error) {
        await roomEvents.release(event.id);
        throw error;
      }
      return 'handled';
    },
  };
}
