import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { uuidv7 } from '../../lib/uuid.js';
import { CodeTakenError } from './meeting-code.js';

export type MeetingStatus = 'upcoming' | 'live' | 'ended' | 'cancelled';
export type MeetingKind = 'instant' | 'scheduled';
export type MemberRole = 'host' | 'cohost' | 'participant';
export type MeetingScope = 'upcoming' | 'past';

/** A meeting as the services see it. `passwordHash` never leaves the backend. */
export interface MeetingRecord {
  id: string;
  code: string;
  /** The account that created the meeting; `null` after that account is deleted. */
  hostUserId: string | null;
  title: string;
  kind: MeetingKind;
  status: MeetingStatus;
  scheduledStartAt: Date | null;
  durationMinutes: number | null;
  startedAt: Date | null;
  endedAt: Date | null;
  waitingRoomEnabled: boolean;
  passwordHash: string | null;
  muteOnEntry: boolean;
  allowScreenShare: boolean;
  locked: boolean;
  maxParticipants: number;
  livekitRoomName: string;
  createdAt: Date;
  /** Name of the member who is host now; `null` when nobody is (the host left without a successor). */
  hostDisplayName: string | null;
}

export interface MemberRecord {
  id: string;
  meetingId: string;
  userId: string | null;
  guestSessionId: string | null;
  displayName: string;
  role: MemberRole;
  livekitIdentity: string;
  admittedAt: Date | null;
  removedAt: Date | null;
  createdAt: Date;
}

export interface NewMeeting {
  title: string;
  kind: MeetingKind;
  scheduledStartAt: Date | null;
  durationMinutes: number | null;
  waitingRoomEnabled: boolean;
  passwordHash: string | null;
  muteOnEntry: boolean;
  allowScreenShare: boolean;
  /** The creator, who becomes the host member. */
  host: { userId: string; displayName: string };
  now: Date;
}

/** A user (`userId`) or a guest (`guestSessionId`) joining a meeting. */
export interface NewMember {
  userId?: string;
  guestSessionId?: string;
  displayName: string;
}

export interface MeetingChanges {
  title?: string;
  scheduledStartAt?: Date;
  durationMinutes?: number;
  waitingRoomEnabled?: boolean;
  /** `null` removes the password. */
  passwordHash?: string | null;
  muteOnEntry?: boolean;
  allowScreenShare?: boolean;
  locked?: boolean;
}

/** Position after the last item of a page: the item's sort key (µs since 1970) and id. */
export interface ListCursor {
  sortKeyUs: string;
  id: string;
}

export interface MeetingListItem {
  meeting: MeetingRecord;
  /** The caller's role, or `null` when the caller created the meeting but is no longer a member. */
  myRole: MemberRole | null;
}

export interface MeetingsRepository {
  /**
   * Inserts the meeting and its creator as the host member, in one statement.
   * Throws `CodeTakenError` when `code` is already used.
   */
  createWithHost(
    code: string,
    input: NewMeeting,
  ): Promise<{ meeting: MeetingRecord; host: MemberRecord }>;
  findById(id: string): Promise<MeetingRecord | null>;
  findByCode(code: string): Promise<MeetingRecord | null>;
  /** The meeting whose LiveKit room this is (`mtg_<id>`). */
  findByRoomName(roomName: string): Promise<MeetingRecord | null>;
  findMemberForUser(meetingId: string, userId: string): Promise<MemberRecord | null>;
  findMemberForGuest(meetingId: string, guestSessionId: string): Promise<MemberRecord | null>;
  findMemberById(memberId: string): Promise<MemberRecord | null>;
  /**
   * Adds a person to a meeting (not admitted yet). If they became a member in a parallel
   * request, returns that membership instead.
   */
  createMember(meetingId: string, person: NewMember, now: Date): Promise<MemberRecord>;
  /** Marks the member admitted (once) and closes their pending waiting-room request as admitted. */
  admitMember(memberId: string, now: Date): Promise<MemberRecord>;
  /** LiveKit identities of the host and co-hosts who were not removed (waiting-room notices). */
  listStaffIdentities(meetingId: string): Promise<string[]>;
  /**
   * Meetings the user created, or joined (admitted and not removed), newest-relevant first:
   * `upcoming` (upcoming and live) by start time ascending, `past` (ended and cancelled) by
   * end time descending.
   */
  listForUser(
    userId: string,
    scope: MeetingScope,
    limit: number,
    after: ListCursor | null,
  ): Promise<{ items: MeetingListItem[]; nextCursor: ListCursor | null }>;
  /** Applies `changes` unless the meeting has ended or was cancelled meanwhile (`null` then). */
  updateOpen(id: string, changes: MeetingChanges): Promise<MeetingRecord | null>;
  /**
   * Cancels an upcoming meeting and expires its pending waiting-room requests.
   * `null` when the meeting is no longer upcoming.
   */
  cancelUpcoming(id: string, now: Date): Promise<MeetingRecord | null>;
}

/** The current host's name comes with every meeting. */
const meetingInclude = {
  members: { where: { role: 'host' }, select: { displayName: true }, take: 1 },
} as const satisfies Prisma.MeetingInclude;

type MeetingRow = Prisma.MeetingGetPayload<{ include: typeof meetingInclude }>;
type MemberRow = Prisma.MeetingMemberGetPayload<object>;

function toMeeting(row: MeetingRow): MeetingRecord {
  return {
    id: row.id,
    code: row.code,
    hostUserId: row.hostUserId,
    title: row.title,
    kind: row.kind,
    status: row.status,
    scheduledStartAt: row.scheduledStartAt,
    durationMinutes: row.scheduledDurationMinutes,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    waitingRoomEnabled: row.waitingRoomEnabled,
    passwordHash: row.passwordHash,
    muteOnEntry: row.muteOnEntry,
    allowScreenShare: row.allowScreenShare,
    locked: row.locked,
    maxParticipants: row.maxParticipants,
    livekitRoomName: row.livekitRoomName,
    createdAt: row.createdAt,
    hostDisplayName: row.members[0]?.displayName ?? null,
  };
}

export function toMember(row: MemberRow): MemberRecord {
  return {
    id: row.id,
    meetingId: row.meetingId,
    userId: row.userId,
    guestSessionId: row.guestSessionId,
    displayName: row.displayName,
    role: row.role,
    livekitIdentity: row.livekitIdentity,
    admittedAt: row.admittedAt,
    removedAt: row.removedAt,
    createdAt: row.createdAt,
  };
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const OPEN_STATUSES = ['upcoming', 'live'] as const;

export function createMeetingsRepository(prisma: PrismaClient): MeetingsRepository {
  async function findById(id: string): Promise<MeetingRecord | null> {
    const row = await prisma.meeting.findUnique({ where: { id }, include: meetingInclude });
    return row ? toMeeting(row) : null;
  }

  return {
    async createWithHost(code, input) {
      const meetingId = uuidv7(input.now.getTime());
      const memberId = uuidv7(input.now.getTime());
      try {
        const row = await prisma.meeting.create({
          data: {
            id: meetingId,
            code,
            hostUserId: input.host.userId,
            title: input.title,
            kind: input.kind,
            scheduledStartAt: input.scheduledStartAt,
            scheduledDurationMinutes: input.durationMinutes,
            waitingRoomEnabled: input.waitingRoomEnabled,
            passwordHash: input.passwordHash,
            muteOnEntry: input.muteOnEntry,
            allowScreenShare: input.allowScreenShare,
            livekitRoomName: `mtg_${meetingId}`,
            members: {
              create: {
                id: memberId,
                userId: input.host.userId,
                displayName: input.host.displayName,
                role: 'host',
                livekitIdentity: `m_${memberId}`,
              },
            },
          },
          include: { members: true },
        });
        const host = row.members.find((member) => member.id === memberId);
        if (!host) throw new Error('Host member was not created');
        return {
          meeting: toMeeting({ ...row, members: [{ displayName: host.displayName }] }),
          host: toMember(host),
        };
      } catch (error) {
        // A new meeting has fresh ids, so the only unique value that can clash is the code.
        if (isUniqueViolation(error)) throw new CodeTakenError();
        throw error;
      }
    },

    findById,

    async findByCode(code) {
      const row = await prisma.meeting.findUnique({ where: { code }, include: meetingInclude });
      return row ? toMeeting(row) : null;
    },

    async findByRoomName(roomName) {
      const row = await prisma.meeting.findUnique({
        where: { livekitRoomName: roomName },
        include: meetingInclude,
      });
      return row ? toMeeting(row) : null;
    },

    async findMemberForUser(meetingId, userId) {
      const row = await prisma.meetingMember.findFirst({ where: { meetingId, userId } });
      return row ? toMember(row) : null;
    },

    async findMemberForGuest(meetingId, guestSessionId) {
      const row = await prisma.meetingMember.findFirst({ where: { meetingId, guestSessionId } });
      return row ? toMember(row) : null;
    },

    async findMemberById(memberId) {
      const row = await prisma.meetingMember.findUnique({ where: { id: memberId } });
      return row ? toMember(row) : null;
    },

    async createMember(meetingId, person, now) {
      const id = uuidv7(now.getTime());
      try {
        const row = await prisma.meetingMember.create({
          data: {
            id,
            meetingId,
            userId: person.userId ?? null,
            guestSessionId: person.guestSessionId ?? null,
            displayName: person.displayName,
            livekitIdentity: `m_${id}`,
          },
        });
        return toMember(row);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // One membership per person and meeting (partial unique index): a parallel join won.
        const existing = await prisma.meetingMember.findFirst({
          where: person.userId
            ? { meetingId, userId: person.userId }
            : { meetingId, guestSessionId: person.guestSessionId ?? null },
        });
        if (!existing) throw error;
        return toMember(existing);
      }
    },

    async admitMember(memberId, now) {
      const row = await prisma.$transaction(async (tx) => {
        await tx.meetingMember.updateMany({
          where: { id: memberId, admittedAt: null },
          data: { admittedAt: now },
        });
        await tx.joinRequest.updateMany({
          where: { memberId, status: 'pending' },
          data: { status: 'admitted', decidedAt: now },
        });
        return tx.meetingMember.findUniqueOrThrow({ where: { id: memberId } });
      });
      return toMember(row);
    },

    async listStaffIdentities(meetingId) {
      const rows = await prisma.meetingMember.findMany({
        where: { meetingId, role: { in: ['host', 'cohost'] }, removedAt: null },
        select: { livekitIdentity: true },
      });
      return rows.map((row) => row.livekitIdentity);
    },

    async listForUser(userId, scope, limit, after) {
      // Keyset pagination on (sort key, id). The sort key is compared in whole microseconds
      // so that a cursor round-trips exactly (JavaScript dates only keep milliseconds).
      const upcoming = scope === 'upcoming';
      const sortAt = upcoming
        ? Prisma.sql`COALESCE(m.scheduled_start_at, m.created_at)`
        : Prisma.sql`COALESCE(m.ended_at, m.updated_at)`;
      const sortKeyUs = Prisma.sql`(EXTRACT(EPOCH FROM ${sortAt}) * 1000000)::bigint`;
      const statuses = upcoming
        ? Prisma.sql`m.status IN ('upcoming', 'live')`
        : Prisma.sql`m.status IN ('ended', 'cancelled')`;
      const afterCursor =
        after === null
          ? Prisma.empty
          : upcoming
            ? Prisma.sql`AND (${sortKeyUs}, m.id) > (${after.sortKeyUs}::bigint, ${after.id}::uuid)`
            : Prisma.sql`AND (${sortKeyUs}, m.id) < (${after.sortKeyUs}::bigint, ${after.id}::uuid)`;
      const order = upcoming
        ? Prisma.sql`ORDER BY ${sortKeyUs} ASC, m.id ASC`
        : Prisma.sql`ORDER BY ${sortKeyUs} DESC, m.id DESC`;

      const page = await prisma.$queryRaw<{ id: string; sort_key_us: string }[]>`
        SELECT m.id::text AS id, ${sortKeyUs}::text AS sort_key_us
        FROM meetings m
        WHERE ${statuses}
          AND (
            m.host_user_id = ${userId}::uuid
            OR EXISTS (
              SELECT 1 FROM meeting_members mm
              WHERE mm.meeting_id = m.id
                AND mm.user_id = ${userId}::uuid
                AND mm.removed_at IS NULL
                AND (mm.admitted_at IS NOT NULL OR mm.role = 'host')
            )
          )
          ${afterCursor}
        ${order}
        LIMIT ${limit + 1}`;

      const hasMore = page.length > limit;
      const pageRows = page.slice(0, limit);
      const rows = await prisma.meeting.findMany({
        where: { id: { in: pageRows.map((row) => row.id) } },
        include: {
          members: {
            where: { OR: [{ role: 'host' }, { userId }] },
            select: { displayName: true, role: true, userId: true, removedAt: true },
          },
        },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      const items: MeetingListItem[] = [];
      for (const { id } of pageRows) {
        const row = byId.get(id);
        if (!row) continue; // deleted between the two queries
        const host = row.members.find((member) => member.role === 'host');
        const mine = row.members.find(
          (member) => member.userId === userId && member.removedAt === null,
        );
        items.push({
          meeting: toMeeting({ ...row, members: host ? [{ displayName: host.displayName }] : [] }),
          myRole: mine?.role ?? null,
        });
      }
      const last = pageRows.at(-1);
      return {
        items,
        nextCursor: hasMore && last ? { sortKeyUs: last.sort_key_us, id: last.id } : null,
      };
    },

    async updateOpen(id, changes) {
      const { count } = await prisma.meeting.updateMany({
        where: { id, status: { in: [...OPEN_STATUSES] } },
        data: {
          title: changes.title,
          scheduledStartAt: changes.scheduledStartAt,
          scheduledDurationMinutes: changes.durationMinutes,
          waitingRoomEnabled: changes.waitingRoomEnabled,
          passwordHash: changes.passwordHash,
          muteOnEntry: changes.muteOnEntry,
          allowScreenShare: changes.allowScreenShare,
          locked: changes.locked,
        },
      });
      return count > 0 ? findById(id) : null;
    },

    async cancelUpcoming(id, now) {
      const cancelled = await prisma.$transaction(async (tx) => {
        const { count } = await tx.meeting.updateMany({
          where: { id, status: 'upcoming' },
          data: { status: 'cancelled', endedAt: now },
        });
        if (count === 0) return false;
        await tx.joinRequest.updateMany({
          where: { meetingId: id, status: 'pending' },
          data: { status: 'expired', decidedAt: now },
        });
        return true;
      });
      return cancelled ? findById(id) : null;
    },
  };
}
