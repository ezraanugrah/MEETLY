import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { type AuditEntry, writeAudit } from './join-requests.repository.js';
import { type MemberRecord, type MemberRole, toMember } from './meetings.repository.js';

/** Who is acting, for changes only the host may make: checked again inside the transaction. */
export interface HostActor {
  memberId: string;
}

export interface MembersRepository {
  /** Members in the meeting (see `admitted`), host first, then co-hosts, then by admission time. */
  listAdmitted(meetingId: string): Promise<MemberRecord[]>;
  /**
   * Marks the member removed (blocks rejoining) and expires their pending waiting-room request.
   * `null` when they were already removed (nothing written).
   */
  remove(memberId: string, now: Date, audit: AuditEntry): Promise<MemberRecord | null>;
  /**
   * Sets a co-host or participant to `role` while `actor` is still the host. Never touches the
   * host. `null` when the actor is no longer host or the target is not an admitted member.
   * Writes the audit row only when the role changed.
   */
  changeRole(
    memberId: string,
    role: Exclude<MemberRole, 'host'>,
    actor: HostActor,
    audit: AuditEntry,
  ): Promise<{ member: MemberRecord; changed: boolean } | null>;
  /**
   * The actor (still host) becomes co-host and the target becomes host, in one transaction.
   * `null` when the actor is no longer host or the target is not an admitted member.
   */
  transferHost(
    meetingId: string,
    toMemberId: string,
    actor: HostActor,
    audit: AuditEntry,
  ): Promise<{ host: MemberRecord; previousHost: MemberRecord } | null>;
  /**
   * Ends an open meeting while `actor` is still its host, and expires pending waiting-room
   * requests. False when the meeting was not open or the actor is no longer host.
   */
  endMeeting(meetingId: string, now: Date, actor: HostActor, audit: AuditEntry): Promise<boolean>;
  /** An audit row for an action that changes nothing in the database (mute, ask to unmute). */
  audit(meetingId: string, audit: AuditEntry, targetMemberId: string | null): Promise<void>;
}

/** Thrown inside a transaction to roll it back when the target cannot become host. */
class NotTransferable extends Error {}

const ROLE_ORDER: Record<MemberRole, number> = { host: 0, cohost: 1, participant: 2 };

/** In the meeting: admitted (the host counts before joining, as in the meetings list) and not removed. */
const admitted = {
  removedAt: null,
  OR: [{ admittedAt: { not: null } }, { role: 'host' }],
} satisfies Prisma.MeetingMemberWhereInput;

export function createMembersRepository(prisma: PrismaClient): MembersRepository {
  return {
    async listAdmitted(meetingId) {
      const rows = await prisma.meetingMember.findMany({
        where: { meetingId, ...admitted },
        orderBy: [{ admittedAt: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toMember).sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]); // stable: keeps admission order
    },

    async remove(memberId, now, audit) {
      return prisma.$transaction(async (tx) => {
        const { count } = await tx.meetingMember.updateMany({
          where: { id: memberId, removedAt: null },
          data: { removedAt: now, removedByMemberId: audit.actorMemberId },
        });
        if (count === 0) return null;
        await tx.joinRequest.updateMany({
          where: { memberId, status: 'pending' },
          data: { status: 'expired', decidedAt: now },
        });
        const row = await tx.meetingMember.findUniqueOrThrow({ where: { id: memberId } });
        await writeAudit(tx, row.meetingId, audit, memberId);
        return toMember(row);
      });
    },

    async changeRole(memberId, role, actor, audit) {
      return prisma.$transaction(async (tx) => {
        const target = await tx.meetingMember.findFirst({
          where: { id: memberId, ...admitted, role: { in: ['cohost', 'participant'] } },
        });
        if (!target) return null;
        const actorIsHost = await tx.meetingMember.count({
          where: { id: actor.memberId, meetingId: target.meetingId, role: 'host', removedAt: null },
        });
        if (actorIsHost === 0) return null;
        if (target.role === role) return { member: toMember(target), changed: false };
        const row = await tx.meetingMember.update({ where: { id: memberId }, data: { role } });
        await writeAudit(
          tx,
          row.meetingId,
          { ...audit, data: { ...audit.data, from: target.role, to: role } },
          memberId,
        );
        return { member: toMember(row), changed: true };
      });
    },

    async transferHost(meetingId, toMemberId, actor, audit) {
      try {
        return await prisma.$transaction(async (tx) => {
          // Demote first: a partial unique index allows one host per meeting.
          const demoted = await tx.meetingMember.updateMany({
            where: { id: actor.memberId, meetingId, role: 'host', removedAt: null },
            data: { role: 'cohost' },
          });
          if (demoted.count === 0) throw new NotTransferable();
          const promoted = await tx.meetingMember.updateMany({
            where: { id: toMemberId, meetingId, ...admitted, role: { not: 'host' } },
            data: { role: 'host' },
          });
          if (promoted.count === 0) throw new NotTransferable(); // rolls back the demotion
          await writeAudit(tx, meetingId, audit, toMemberId);
          const host = await tx.meetingMember.findUniqueOrThrow({ where: { id: toMemberId } });
          const previousHost = await tx.meetingMember.findUniqueOrThrow({
            where: { id: actor.memberId },
          });
          return { host: toMember(host), previousHost: toMember(previousHost) };
        });
      } catch (error) {
        if (error instanceof NotTransferable) return null;
        throw error;
      }
    },

    async endMeeting(meetingId, now, actor, audit) {
      return prisma.$transaction(async (tx) => {
        const actorIsHost = await tx.meetingMember.count({
          where: { id: actor.memberId, meetingId, role: 'host', removedAt: null },
        });
        if (actorIsHost === 0) return false;
        const { count } = await tx.meeting.updateMany({
          where: { id: meetingId, status: { in: ['upcoming', 'live'] } },
          data: { status: 'ended', endedAt: now },
        });
        if (count === 0) return false;
        await tx.joinRequest.updateMany({
          where: { meetingId, status: 'pending' },
          data: { status: 'expired', decidedAt: now },
        });
        await writeAudit(tx, meetingId, audit, null);
        return true;
      });
    },

    async audit(meetingId, audit, targetMemberId) {
      await prisma.$transaction((tx) => writeAudit(tx, meetingId, audit, targetMemberId));
    },
  };
}
