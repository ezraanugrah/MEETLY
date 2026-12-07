/**
 * Writes `openapi.yaml` (OpenAPI 3.1) from the route schemas: `npm run openapi`.
 *
 * The document does not depend on the environment: the app is built with a throwaway signing
 * key and a database address it never connects to. Commit the file with the change that
 * altered it; the contract test fails while it is out of date.
 */
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { openApiYaml } from '../src/plugins/openapi.js';

const OUTPUT = new URL('../openapi.yaml', import.meta.url);

const config = parseEnv({
  NODE_ENV: 'development',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://openapi@127.0.0.1:1/never-connected',
  JWT_PRIVATE_KEY: generateKeyPairSync('ed25519')
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString(),
});
const prisma = createPrismaClient(config.databaseUrl);
const app = buildApp(config, { prisma });
try {
  await app.ready();
  writeFileSync(OUTPUT, openApiYaml(app));
  console.log(`Wrote ${OUTPUT.pathname}`);
} finally {
  await app.close();
  await prisma.$disconnect();
}
