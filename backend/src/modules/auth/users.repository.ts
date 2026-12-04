import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../lib/prisma.js';

export type IdentityProvider = 'google';

/** A user as the services see it. `passwordHash` never leaves the backend. */
export interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  providers: IdentityProvider[];
}

export interface NewIdentity {
  provider: IdentityProvider;
  subject: string;
  email: string;
}

export interface UsersRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findByIdentity(provider: IdentityProvider, subject: string): Promise<UserRecord | null>;
  /** Returns `null` when the email is already used. */
  createWithPassword(input: {
    email: string;
    displayName: string;
    passwordHash: string;
  }): Promise<UserRecord | null>;
  /** Creates a user signed up through a provider (email already verified by it). `null` if the email is taken. */
  createWithIdentity(input: {
    email: string;
    displayName: string;
    identity: NewIdentity;
    now: Date;
  }): Promise<UserRecord | null>;
  /**
   * Links a provider identity to an existing user. When the user's email was never
   * verified, the password is removed and every session revoked: whoever registered that
   * email before its real owner signed in with Google loses access (account pre-hijacking).
   */
  linkIdentity(userId: string, identity: NewIdentity, now: Date): Promise<UserRecord>;
  updateProfile(
    id: string,
    changes: { displayName?: string; avatarUrl?: string | null },
  ): Promise<UserRecord | null>;
  updatePasswordHash(id: string, passwordHash: string): Promise<void>;
  /**
   * Deletes the user; identities and sessions go with it (ON DELETE CASCADE). Their upcoming
   * meetings are cancelled and their name in meetings becomes "Deleted user".
   */
  delete(id: string): Promise<boolean>;
}

/** Shown in meetings in place of a deleted account's name (docs/DATABASE.md §7). */
export const DELETED_USER_NAME = 'Deleted user';

const userInclude = { identities: { select: { provider: true } } } as const;

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

function toRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    passwordHash: row.passwordHash,
    emailVerifiedAt: row.emailVerifiedAt,
    createdAt: row.createdAt,
    providers: [
      ...new Set(row.identities.map((identity) => identity.provider as IdentityProvider)),
    ],
  };
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const isNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';

export function createUsersRepository(prisma: PrismaClient): UsersRepository {
  return {
    async findById(id) {
      const row = await prisma.user.findUnique({ where: { id }, include: userInclude });
      return row ? toRecord(row) : null;
    },

    async findByEmail(email) {
      const row = await prisma.user.findUnique({ where: { email }, include: userInclude });
      return row ? toRecord(row) : null;
    },

    async findByIdentity(provider, subject) {
      const identity = await prisma.authIdentity.findUnique({
        where: { provider_providerSubject: { provider, providerSubject: subject } },
        include: { user: { include: userInclude } },
      });
      return identity ? toRecord(identity.user) : null;
    },

    async createWithPassword({ email, displayName, passwordHash }) {
      try {
        const row = await prisma.user.create({
          data: { email, displayName, passwordHash },
          include: userInclude,
        });
        return toRecord(row);
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },

    async createWithIdentity({ email, displayName, identity, now }) {
      try {
        const row = await prisma.user.create({
          data: {
            email,
            displayName,
            emailVerifiedAt: now,
            identities: {
              create: {
                provider: identity.provider,
                providerSubject: identity.subject,
                email: identity.email,
              },
            },
          },
          include: userInclude,
        });
        return toRecord(row);
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },

    async linkIdentity(userId, identity, now) {
      const row = await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
        const unverified = user.emailVerifiedAt === null;
        if (unverified) {
          await tx.refreshToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: now },
          });
        }
        await tx.authIdentity.create({
          data: {
            userId,
            provider: identity.provider,
            providerSubject: identity.subject,
            email: identity.email,
          },
        });
        return tx.user.update({
          where: { id: userId },
          data: unverified ? { emailVerifiedAt: now, passwordHash: null } : {},
          include: userInclude,
        });
      });
      return toRecord(row);
    },

    async updateProfile(id, changes) {
      try {
        const row = await prisma.user.update({
          where: { id },
          data: changes,
          include: userInclude,
        });
        return toRecord(row);
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async updatePasswordHash(id, passwordHash) {
      await prisma.user.update({ where: { id }, data: { passwordHash } });
    },

    async delete(id) {
      const now = new Date();
      const deleted = await prisma.$transaction(async (tx) => {
        // docs/DATABASE.md §7: upcoming meetings are cancelled (and their waiting rooms
        // closed), the name disappears from every meeting, and past meetings lose their
        // creator through ON DELETE SET NULL.
        await tx.joinRequest.updateMany({
          where: { status: 'pending', meeting: { hostUserId: id, status: 'upcoming' } },
          data: { status: 'expired', decidedAt: now },
        });
        await tx.meeting.updateMany({
          where: { hostUserId: id, status: 'upcoming' },
          data: { status: 'cancelled', endedAt: now },
        });
        await tx.meetingMember.updateMany({
          where: { userId: id },
          data: { displayName: DELETED_USER_NAME },
        });
        const { count } = await tx.user.deleteMany({ where: { id } });
        return count > 0;
      });
      return deleted;
    },
  };
}
