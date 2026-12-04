import type { PrismaClient } from '../../lib/prisma.js';

/** Who a session belongs to: a registered user or a guest. */
export type SessionOwner =
  | { kind: 'user'; userId: string }
  | { kind: 'guest'; guestSessionId: string };

export interface GuestRecord {
  id: string;
  displayName: string;
  expiresAt: Date;
}

export interface NewRefreshToken {
  owner: SessionOwner;
  familyId: string;
  tokenHash: Buffer;
  deviceLabel: string | null;
  authenticatedAt: Date;
  expiresAt: Date;
}

export type RotateResult =
  | {
      kind: 'rotated';
      owner: SessionOwner;
      familyId: string;
      authenticatedAt: Date;
      expiresAt: Date;
    }
  /** Unknown token, or one revoked by sign-out. */
  | { kind: 'invalid' }
  | { kind: 'expired' }
  /** An already rotated token was used again: the whole family is now revoked. */
  | { kind: 'reused'; owner: SessionOwner; familyId: string };

export interface SessionsRepository {
  createGuest(displayName: string, expiresAt: Date): Promise<GuestRecord>;
  findGuest(id: string): Promise<GuestRecord | null>;
  createRefreshToken(token: NewRefreshToken): Promise<void>;
  /**
   * Replaces a refresh token with a new one in one transaction (docs/SECURITY.md §3).
   * Users' sessions slide by `userLifetimeMs`; guests' never outlive the guest session.
   */
  rotate(input: {
    tokenHash: Buffer;
    newTokenHash: Buffer;
    now: Date;
    userLifetimeMs: number;
  }): Promise<RotateResult>;
  /** Revokes the family of `tokenHash` if it belongs to `owner`. Returns whether it did. */
  revokeFamilyOfToken(tokenHash: Buffer, owner: SessionOwner, now: Date): Promise<boolean>;
  /** Revokes every session of a user, except the family `exceptFamilyId` when given. */
  revokeAllForUser(userId: string, now: Date, exceptFamilyId?: string): Promise<number>;
}

type TokenOwnerColumns = { userId: string | null; guestSessionId: string | null };

function ownerOf(row: TokenOwnerColumns): SessionOwner {
  if (row.userId !== null) return { kind: 'user', userId: row.userId };
  if (row.guestSessionId !== null) return { kind: 'guest', guestSessionId: row.guestSessionId };
  throw new Error('refresh token without an owner'); // impossible: CHECK constraint
}

const ownerColumns = (owner: SessionOwner) =>
  owner.kind === 'user'
    ? { userId: owner.userId, guestSessionId: null }
    : { userId: null, guestSessionId: owner.guestSessionId };

const sameOwner = (a: SessionOwner, b: SessionOwner) =>
  a.kind === 'user' && b.kind === 'user'
    ? a.userId === b.userId
    : a.kind === 'guest' && b.kind === 'guest' && a.guestSessionId === b.guestSessionId;

export function createSessionsRepository(prisma: PrismaClient): SessionsRepository {
  return {
    async createGuest(displayName, expiresAt) {
      return prisma.guestSession.create({
        data: { displayName, expiresAt },
        select: { id: true, displayName: true, expiresAt: true },
      });
    },

    async findGuest(id) {
      return prisma.guestSession.findUnique({
        where: { id },
        select: { id: true, displayName: true, expiresAt: true },
      });
    },

    async createRefreshToken(token) {
      await prisma.refreshToken.create({
        data: {
          ...ownerColumns(token.owner),
          familyId: token.familyId,
          tokenHash: new Uint8Array(token.tokenHash),
          deviceLabel: token.deviceLabel,
          authenticatedAt: token.authenticatedAt,
          expiresAt: token.expiresAt,
        },
      });
    },

    async rotate({ tokenHash, newTokenHash, now, userLifetimeMs }) {
      return prisma.$transaction(async (tx): Promise<RotateResult> => {
        const current = await tx.refreshToken.findUnique({
          where: { tokenHash: new Uint8Array(tokenHash) },
          include: { guestSession: { select: { expiresAt: true } } },
        });
        if (!current) return { kind: 'invalid' };
        const owner = ownerOf(current);

        const revokeFamily = () =>
          tx.refreshToken.updateMany({
            where: { familyId: current.familyId, revokedAt: null },
            data: { revokedAt: now },
          });

        if (current.replacedById !== null) {
          await revokeFamily();
          return { kind: 'reused', owner, familyId: current.familyId };
        }
        if (current.revokedAt !== null) return { kind: 'invalid' };
        if (current.expiresAt <= now) return { kind: 'expired' };

        const guestExpiresAt = current.guestSession?.expiresAt;
        if (guestExpiresAt !== undefined && guestExpiresAt <= now) return { kind: 'expired' };
        const expiresAt = guestExpiresAt ?? new Date(now.getTime() + userLifetimeMs);

        // Claim the token. If a parallel request claimed it first, this is a reuse: the
        // row lock makes us wait for that request's commit, so revoking the family below
        // also revokes the token it just created.
        const claimed = await tx.refreshToken.updateMany({
          where: { id: current.id, revokedAt: null, replacedById: null },
          data: { revokedAt: now },
        });
        if (claimed.count === 0) {
          await revokeFamily();
          return { kind: 'reused', owner, familyId: current.familyId };
        }

        const next = await tx.refreshToken.create({
          data: {
            ...ownerColumns(owner),
            familyId: current.familyId,
            tokenHash: new Uint8Array(newTokenHash),
            deviceLabel: current.deviceLabel,
            authenticatedAt: current.authenticatedAt,
            expiresAt,
          },
          select: { id: true },
        });
        await tx.refreshToken.update({
          where: { id: current.id },
          data: { replacedById: next.id },
        });

        return {
          kind: 'rotated',
          owner,
          familyId: current.familyId,
          authenticatedAt: current.authenticatedAt,
          expiresAt,
        };
      });
    },

    async revokeFamilyOfToken(tokenHash, owner, now) {
      const token = await prisma.refreshToken.findUnique({
        where: { tokenHash: new Uint8Array(tokenHash) },
        select: { familyId: true, userId: true, guestSessionId: true },
      });
      if (!token || !sameOwner(ownerOf(token), owner)) return false;
      await prisma.refreshToken.updateMany({
        where: { familyId: token.familyId, revokedAt: null },
        data: { revokedAt: now },
      });
      return true;
    },

    async revokeAllForUser(userId, now, exceptFamilyId) {
      const { count } = await prisma.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(exceptFamilyId === undefined ? {} : { familyId: { not: exceptFamilyId } }),
        },
        data: { revokedAt: now },
      });
      return count;
    },
  };
}
