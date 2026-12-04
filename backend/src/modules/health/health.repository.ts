import type { PrismaClient } from '../../lib/prisma.js';

export interface HealthRepository {
  /** Resolves when the database answers `SELECT 1`; rejects otherwise. */
  pingDatabase(): Promise<void>;
}

export function createHealthRepository(prisma: PrismaClient): HealthRepository {
  return {
    async pingDatabase() {
      await prisma.$queryRaw`SELECT 1`;
    },
  };
}
