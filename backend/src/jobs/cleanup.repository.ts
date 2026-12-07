import type { PrismaClient } from '../lib/prisma.js';

/** A live meeting the cleanup job asks LiveKit about. */
export interface IdleLiveMeeting {
  id: string;
  livekitRoomName: string;
  /** The last join or leave we know of (or the start): the best guess of when it ended. */
  lastActivityAt: Date;
}

/** Rows deleted by the retention step (docs/DATABASE.md §7). */
export interface RetentionCounts {
  meetings: number;
  auditEvents: number;
  webhookEvents: number;
  refreshTokens: number;
  guestSessions: number;
  rateLimitCounters: number;
}

/**
 * Database side of the cleanup job (ADR 031). Every method is one statement, or one
 * transaction, that only touches rows still matching its condition: running it twice, or two
 * runs at the same time, changes nothing more.
 */
export interface CleanupRepository {
  /** Pending waiting-room requests past their expiry, or of an ended or cancelled meeting → `expired`. */
  expireWaitingRequests(now: Date): Promise<number>;
  /**
   * Meetings that never started → `ended`: instant ones `unstartedAfterMs` after creation,
   * scheduled ones `unstartedAfterMs` after their planned end (start + duration, 60 min when
   * none was given). Their pending requests expire; `meeting.ended` is written with reason
   * `not_started`.
   */
  endUnstartedMeetings(now: Date, unstartedAfterMs: number): Promise<number>;
  /**
   * Live meetings that went live before `quietSince` and had no connection begin or end since
   * then, oldest first. Candidates only: LiveKit decides whether the room is really empty.
   */
  idleLiveMeetings(quietSince: Date, limit: number): Promise<IdleLiveMeeting[]>;
  /** Deletes what is past its retention period. */
  deleteExpired(now: Date): Promise<RetentionCounts>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

function monthsBefore(now: Date, months: number): Date {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date;
}

/** Planned length of a scheduled meeting without a duration (API §5: optional). */
const DEFAULT_SCHEDULED_MINUTES = 60;

export function createCleanupRepository(prisma: PrismaClient): CleanupRepository {
  return {
    async expireWaitingRequests(now) {
      const { count } = await prisma.joinRequest.updateMany({
        where: {
          status: 'pending',
          OR: [
            { expiresAt: { lte: now } },
            { meeting: { status: { in: ['ended', 'cancelled'] } } },
          ],
        },
        data: { status: 'expired', decidedAt: now },
      });
      return count;
    },

    async endUnstartedMeetings(now, unstartedAfterMs) {
      const cutoff = new Date(now.getTime() - unstartedAfterMs);
      // One statement: the meetings, their waiting requests and the audit rows change together.
      const rows = await prisma.$queryRaw<{ count: number }[]>`
        WITH ended AS (
          UPDATE meetings
          SET status = 'ended', ended_at = ${now}, updated_at = ${now}
          WHERE status = 'upcoming'
            AND (
              (kind = 'instant' AND created_at < ${cutoff})
              OR (
                kind = 'scheduled'
                AND scheduled_start_at
                  + make_interval(mins => COALESCE(scheduled_duration_minutes, ${DEFAULT_SCHEDULED_MINUTES}::int))
                  < ${cutoff}
              )
            )
          RETURNING id
        ),
        expired AS (
          UPDATE join_requests
          SET status = 'expired', decided_at = ${now}
          WHERE status = 'pending' AND meeting_id IN (SELECT id FROM ended)
          RETURNING id
        ),
        audited AS (
          INSERT INTO audit_events (meeting_id, action, data, created_at)
          SELECT id, 'meeting.ended', '{"reason":"not_started"}'::jsonb, ${now} FROM ended
          RETURNING id
        )
        SELECT count(*)::int AS count FROM ended`;
      return Number(rows[0]?.count ?? 0);
    },

    async idleLiveMeetings(quietSince, limit) {
      // GREATEST skips NULLs: a meeting without sessions counts from its start.
      return prisma.$queryRaw<IdleLiveMeeting[]>`
        SELECT m.id, m.livekit_room_name AS "livekitRoomName",
          GREATEST(m.started_at, MAX(s.joined_at), MAX(s.left_at)) AS "lastActivityAt"
        FROM meetings m
        LEFT JOIN participant_sessions s ON s.meeting_id = m.id
        WHERE m.status = 'live' AND m.started_at < ${quietSince}
        GROUP BY m.id
        HAVING GREATEST(m.started_at, MAX(s.joined_at), MAX(s.left_at)) < ${quietSince}
        ORDER BY m.started_at
        LIMIT ${limit}`;
    },

    async deleteExpired(now) {
      // Meetings (with their members, requests, attendance and audit rows, by cascade).
      const meetings = await prisma.meeting.deleteMany({
        where: { status: { in: ['ended', 'cancelled'] }, endedAt: { lt: monthsBefore(now, 12) } },
      });
      const auditEvents = await prisma.auditEvent.deleteMany({
        where: { createdAt: { lt: daysBefore(now, 90) } },
      });
      const webhookEvents = await prisma.livekitWebhookEvent.deleteMany({
        where: { receivedAt: { lt: daysBefore(now, 7) } },
      });
      const weekAgo = daysBefore(now, 7);
      const refreshTokens = await prisma.refreshToken.deleteMany({
        where: { OR: [{ expiresAt: { lt: weekAgo } }, { revokedAt: { lt: weekAgo } }] },
      });
      // Their refresh tokens go with them; meeting members keep the name (DATABASE §7).
      const guestSessions = await prisma.guestSession.deleteMany({
        where: { expiresAt: { lt: weekAgo } },
      });
      const rateLimitCounters = await prisma.rateLimitCounter.deleteMany({
        where: { windowStart: { lt: daysBefore(now, 1) } },
      });
      return {
        meetings: meetings.count,
        auditEvents: auditEvents.count,
        webhookEvents: webhookEvents.count,
        refreshTokens: refreshTokens.count,
        guestSessions: guestSessions.count,
        rateLimitCounters: rateLimitCounters.count,
      };
    },
  };
}
