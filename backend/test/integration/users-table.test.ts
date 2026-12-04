import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { testDatabaseUrl } from '../helpers.js';

// Checks that the first migration built `users` as in docs/DATABASE.md §3,
// including what Prisma cannot express (citext, CHECK, uuidv7 default).
const DOMAIN = '@users-table.test';

describe('users table (first migration)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = createPrismaClient(testDatabaseUrl());
  });

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await prisma.$disconnect();
  });

  it('creates a user with a UUIDv7 id and server-side timestamps', async () => {
    const user = await prisma.user.create({
      data: { email: `ana${DOMAIN}`, displayName: 'Ana' },
    });
    expect(user.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user).toMatchObject({ emailVerifiedAt: null, passwordHash: null, avatarUrl: null });
  });

  it('treats email as case-insensitive and unique (citext)', async () => {
    await prisma.user.create({ data: { email: `Budi${DOMAIN}`, displayName: 'Budi' } });
    await expect(
      prisma.user.create({ data: { email: `budi${DOMAIN}`.toUpperCase(), displayName: 'B' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(await prisma.user.findUnique({ where: { email: `BUDI${DOMAIN}` } })).not.toBeNull();
  });

  it('rejects a blank display name (CHECK constraint)', async () => {
    await expect(
      prisma.user.create({ data: { email: `blank${DOMAIN}`, displayName: '   ' } }),
    ).rejects.toThrow(/users_display_name_check|check constraint/i);
  });
});
