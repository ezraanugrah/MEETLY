import { generateKeyPairSync } from 'node:crypto';
import { defineConfig } from 'vitest/config';

// `npm test` starts Vitest with `node --env-file-if-exists=.env`; CI sets the variable directly.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Add it to backend/.env (see .env.example) or export it.',
  );
}

// A fresh signing key for every test run: tests never need a real secret.
const testJwtKey = generateKeyPairSync('ed25519')
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Fails any test that received a response openapi.yaml does not describe (test/app.ts).
    setupFiles: ['test/contract/setup.ts'],
    // Tests never see the development DATABASE_URL.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      LOG_LEVEL: 'silent',
      JWT_PRIVATE_KEY: testJwtKey,
      GOOGLE_CLIENT_IDS: '',
      TRUST_PROXY: 'false',
      // Tests never talk to a real LiveKit server, even if backend/.env points to one.
      LIVEKIT_URL: '',
      LIVEKIT_API_URL: '',
      LIVEKIT_API_KEY: '',
      LIVEKIT_API_SECRET: '',
      // The cleanup endpoint is tested with its own secret.
      CRON_SECRET: '',
    },
  },
});
