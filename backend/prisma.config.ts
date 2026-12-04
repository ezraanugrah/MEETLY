// Prisma CLI configuration (Prisma 7). Prisma no longer loads `.env` itself:
// the npm `db:*` scripts start the CLI with `node --env-file-if-exists=.env`.
//
// `process.env` is read directly (instead of `env()` from 'prisma/config', which
// throws when a variable is missing) so that `prisma generate` works without a
// database URL, e.g. in CI type-check jobs. Commands that need a database
// (`migrate dev`, `migrate deploy`, `migrate diff --from-config-datasource`) fail
// with a clear Prisma error when DATABASE_URL is not set.
import { defineConfig } from 'prisma/config';

const { DATABASE_URL, SHADOW_DATABASE_URL } = process.env;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    ...(DATABASE_URL ? { url: DATABASE_URL } : {}),
    // Optional. Without it, `prisma migrate dev` creates and drops a temporary shadow database.
    ...(SHADOW_DATABASE_URL ? { shadowDatabaseUrl: SHADOW_DATABASE_URL } : {}),
  },
});
