import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { type MemberRecord, toMember } from './meetings.repository.js';

export type JoinRequestStatus = 'pending' | 'admitted' | 'denied' | 'cancelled' | 'expired';

export interface JoinRequestRecord {
  id: string;
  meetingId: string;
  memberId: string;
  status: JoinRequestStatus;
  createdAt: Date;
  expiresAt: Date;
  decidedAt: Date | null;
  member: MemberRecord;
}

/** One `audit_events` row, written in the same transaction as the change it describes. */
export interface AuditEntry {
  actorMemberId: string | null;
  action: string;
  data?: Record<string, string | number | boolean>;
}

export interface JoinRequestsRepository {
  findById(id: string): Promise<JoinRequestRecord | null>;
  /** The member's newest request, whatever its status. */
  findLatestForMember(memberId: string): Promise<JoinRequestRecord | null>;
  /**
   * The member's open (pending, not expired) request, or a new one lasting `lifetimeMs`.
   * A pending request past its expiry is closed as `expired` first.
   */
  openPending(
    meetingId: string,
    memberId: string,
    now: Date,
    lifetimeMs: number,
  ): Promise<{ request: JoinRequestRecord; created: boolean }>;
  /** Pending requests past their expiry become `expired` (one request, or a whole meeting). */
  expireStale(where: { requestId: string } | { meetingId: string }, now: Date): Promise<number>;
  /** Every pending request of a meeting becomes `expired` (the meeting ended). */
  expireAllPending(meetingId: string, now: Date): Promise<number>;
  /** Open requests of a meeting, oldest first (stale ones are expired first). */
  listPending(meetingId: string, now: Date): Promise<JoinRequestRecord[]>;
  /**
   * Admits or denies an open request (admitting also admits its member) and writes `audit`.
   * `null` when the request is no longer open.
   */
  decide(
    id: string,
    decision: 'admitted' | 'denied',
    now: Date,
    audit: AuditEntry,
  ): Promise<JoinRequestRecord | null>;
  /** Pending → cancelled by the person waiting. False when it was not pending. */
  cancel(id: string, now: Date): Promise<boolean>;
  /**
   * Admits the oldest open requests, at most `limit` (`null`: all), and writes one `audit` row
   * with the counts. Returns the admitted requests and how many are still waiting.
   */
  admitAll(
    meetingId: string,
    now: Date,
    limit: number | null,
    audit: AuditEntry,
  ): Promise<{ admitted: JoinRequestRecord[]; pending: number }>;
}

const include = { member: true } as const satisfies Prisma.JoinRequestInclude;
type Row = Prisma.JoinRequestGetPayload<{ include: typeof include }>;

function toRecord(row: Row): JoinRequestRecord {
  return {
    id: row.id,
    meetingId: row.meetingId,
    memberId: row.memberId,
    status: row.status,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    decidedAt: row.decidedAt,
    member: toMember(row.member),
  };
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

type Tx = Prisma.TransactionClient;

function expireStaleIn(
  db: Tx | PrismaClient,
  where: { requestId: string } | { meetingId: string } | { memberId: string },
  now: Date,
) {
  const target =
    'requestId' in where
      ? { id: where.requestId }
      : 'meetingId' in where
        ? { meetingId: where.meetingId }
        : { memberId: where.memberId };
  return db.joinRequest.updateMany({
    where: { ...target, status: 'pending', expiresAt: { lte: now } },
    data: { status: 'expired', decidedAt: now },
  });
}

/** Shared with the members repository: every host action writes one row. */
export function writeAudit(
  tx: Tx,
  meetingId: string,
  audit: AuditEntry,
  targetMemberId: string | null,
) {
  return tx.auditEvent.create({
    data: {
      meetingId,
      actorMemberId: audit.actorMemberId,
      action: audit.action,
      targetMemberId,
      data: audit.data ?? {},
    },
  });
}

export function createJoinRequestsRepository(prisma: PrismaClient): JoinRequestsRepository {
  async function findById(id: string) {
    const row = await prisma.joinRequest.findUnique({ where: { id }, include });
    return row ? toRecord(row) : null;
  }

  async function findOpen(memberId: string, now: Date) {
    const row = await prisma.joinRequest.findFirst({
      where: { memberId, status: 'pending', expiresAt: { gt: now } },
      include,
    });
    return row ? toRecord(row) : null;
  }

  return {
    findById,

    async findLatestForMember(memberId) {
      const row = await prisma.joinRequest.findFirst({
        where: { memberId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include,
      });
      return row ? toRecord(row) : null;
    },

    async openPending(meetingId, memberId, now, lifetimeMs) {
      await expireStaleIn(prisma, { memberId }, now);
      const open = await findOpen(memberId, now);
      if (open) return { request: open, created: false };
      try {
        const row = await prisma.joinRequest.create({
          data: {
            meetingId,
            memberId,
            createdAt: now,
            expiresAt: new Date(now.getTime() + lifetimeMs),
          },
          include,
        });
        return { request: toRecord(row), created: true };
      } catch (error) {
        // At most one pending request per member (partial unique index): a parallel join won.
        if (!isUniqueViolation(error)) throw error;
        const winner = await findOpen(memberId, now);
        if (!winner) throw error;
        return { request: winner, created: false };
      }
    },

    async expireStale(where, now) {
      const { count } = await expireStaleIn(prisma, where, now);
      return count;
    },

    async expireAllPending(meetingId, now) {
      const { count } = await prisma.joinRequest.updateMany({
        where: { meetingId, status: 'pending' },
        data: { status: 'expired', decidedAt: now },
      });
      return count;
    },

    async listPending(meetingId, now) {
      await expireStaleIn(prisma, { meetingId }, now);
      const rows = await prisma.joinRequest.findMany({
        where: { meetingId, status: 'pending' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include,
      });
      return rows.map(toRecord);
    },

    async decide(id, decision, now, audit) {
      const row = await prisma.$transaction(async (tx) => {
        const { count } = await tx.joinRequest.updateMany({
          where: { id, status: 'pending', expiresAt: { gt: now } },
          data: { status: decision, decidedAt: now, decidedByMemberId: audit.actorMemberId },
        });
        if (count === 0) return null;
        const request = await tx.joinRequest.findUniqueOrThrow({ where: { id } });
        if (decision === 'admitted') {
          await tx.meetingMember.updateMany({
            where: { id: request.memberId, admittedAt: null },
            data: { admittedAt: now },
          });
        }
        await writeAudit(tx, request.meetingId, audit, request.memberId);
        return tx.joinRequest.findUniqueOrThrow({ where: { id }, include });
      });
      return row ? toRecord(row) : null;
    },

    async cancel(id, now) {
      const { count } = await prisma.joinRequest.updateMany({
        where: { id, status: 'pending' },
        data: { status: 'cancelled', decidedAt: now },
      });
      return count > 0;
    },

    async admitAll(meetingId, now, limit, audit) {
      return prisma.$transaction(async (tx) => {
        await expireStaleIn(tx, { meetingId }, now);
        const chosen =
          limit === 0
            ? []
            : await tx.joinRequest.findMany({
                where: { meetingId, status: 'pending' },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                select: { id: true, memberId: true },
                ...(limit === null ? {} : { take: limit }),
              });
        const ids = chosen.map((request) => request.id);
        if (ids.length > 0) {
          await tx.joinRequest.updateMany({
            where: { id: { in: ids }, status: 'pending' },
            data: { status: 'admitted', decidedAt: now, decidedByMemberId: audit.actorMemberId },
          });
          await tx.meetingMember.updateMany({
            where: { id: { in: chosen.map((request) => request.memberId) }, admittedAt: null },
            data: { admittedAt: now },
          });
        }
        const pending = await tx.joinRequest.count({ where: { meetingId, status: 'pending' } });
        await writeAudit(
          tx,
          meetingId,
          { ...audit, data: { ...audit.data, admitted: ids.length, pending } },
          null,
        );
        const admitted = await tx.joinRequest.findMany({
          where: { id: { in: ids } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include,
        });
        return { admitted: admitted.map(toRecord), pending };
      });
    },
  };
}
