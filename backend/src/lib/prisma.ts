import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export type { PrismaClient };

/** Give up connecting after this long, so readiness checks fail fast when the database is down. */
const CONNECTION_TIMEOUT_MS = 5_000;

/**
 * Creates a Prisma client using the `pg` driver adapter (Prisma 7).
 * Only repositories may use it (docs/ARCHITECTURE.md §6). Connections are opened lazily.
 */
export function createPrismaClient(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  return new PrismaClient({ adapter });
}
