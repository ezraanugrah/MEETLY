import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { writeAudit } from './join-requests.repository.js';

/** One connection of a member to the meeting's LiveKit room (attendance). */
export interface NewSession {
  meetingId: string;
  memberId: string;
  livekitParticipantSid: string;
  joinedAt: Date;
}

/** Database side of LiveKit webhooks (API §8, ADR 030). */
export interface RoomEventsRepository {
  /** Records a webhook event id. False when it was recorded before: a duplicate delivery. */
  claim(eventId: string, event: string): Promise<boolean>;
  /** Forgets an event id after a failed attempt, so the next delivery handles it. */
  release(eventId: string): Promise<void>;
  /**
   * Records an admitted member's connection (once per LiveKit participant sid) and marks an
   * upcoming meeting live, with `startedAt` = this join, in one transaction.
   */
  recordJoin(session: NewSession): Promise<void>;
  /**
   * Sets `leftAt` on the connection (never before its join). If its join was not recorded
   * (webhooks can arrive out of order), `fallback` is recorded as a finished connection; `null`
   * records nothing.
   */
  recordLeave(
    livekitParticipantSid: string,
    leftAt: Date,
    fallback: NewSession | null,
  ): Promise<void>;
  /**
   * The room finished at `at` (whole seconds): connections still open that began before then are
   * closed, and a live meeting that went live before then ends (pending requests expire, `meeting.ended`
   * is written with `reason`). Returns whether the meeting ended. `room_finished`: LiveKit's webhook;
   * `room_gone`: the cleanup job found the room empty or gone (the webhook was lost).
   */
  finishRoom(meetingId: string, at: Date, reason?: FinishReason): Promise<boolean>;
}

export type FinishReason = 'room_finished' | 'room_gone';

const laterOf = (a: Date, b: Date) => (a.getTime() >= b.getTime() ? a : b);

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

export function createRoomEventsRepository(prisma: PrismaClient): RoomEventsRepository {
  return {
    async claim(eventId, event) {
      try {
        await prisma.livekitWebhookEvent.create({ data: { id: eventId, event } });
        return true;
      } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    },

    async release(eventId) {
      await prisma.livekitWebhookEvent.deleteMany({ where: { id: eventId } });
    },

    async recordJoin(session) {
      await prisma.$transaction(async (tx) => {
        await tx.participantSession.createMany({ data: [session], skipDuplicates: true });
        await tx.meeting.updateMany({
          where: { id: session.meetingId, status: 'upcoming' },
          data: { status: 'live', startedAt: session.joinedAt },
        });
      });
    },

    async recordLeave(livekitParticipantSid, leftAt, fallback) {
      // Event times are whole seconds, join times milliseconds: a leave never comes before its join.
      const close = () => prisma.$executeRaw`
        UPDATE participant_sessions SET left_at = GREATEST(${leftAt}, joined_at)
        WHERE livekit_participant_sid = ${livekitParticipantSid} AND left_at IS NULL`;
      const count = await close();
      if (count > 0 || !fallback) return;
      const known = await prisma.participantSession.count({ where: { livekitParticipantSid } });
      if (known > 0) return; // already closed: a second leave event for the same connection
      try {
        await prisma.participantSession.create({
          data: { ...fallback, leftAt: laterOf(leftAt, fallback.joinedAt) },
        });
      } catch (error) {
        // Its join was recorded meanwhile: close that one.
        if (!isUniqueViolation(error)) throw error;
        await close();
      }
    },

    async finishRoom(meetingId, at, reason = 'room_finished') {
      // LiveKit dates events in whole seconds: whatever began within that second counts as before.
      const before = new Date(at.getTime() + 1000);
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          UPDATE participant_sessions SET left_at = GREATEST(${at}, joined_at)
          WHERE meeting_id = ${meetingId}::uuid AND left_at IS NULL AND joined_at < ${before}`;
        // A meeting that went live after `at` is in a newer room: a late event must not end it.
        const meeting = await tx.meeting.findUnique({
          where: { id: meetingId },
          select: { startedAt: true },
        });
        const { count } = await tx.meeting.updateMany({
          where: { id: meetingId, status: 'live', startedAt: { lt: before } },
          data: { status: 'ended', endedAt: laterOf(at, meeting?.startedAt ?? at) },
        });
        if (count === 0) return false;
        await tx.joinRequest.updateMany({
          where: { meetingId, status: 'pending' },
          data: { status: 'expired', decidedAt: at },
        });
        await writeAudit(
          tx,
          meetingId,
          { actorMemberId: null, action: 'meeting.ended', data: { reason } },
          null,
        );
        return true;
      });
    },
  };
}
