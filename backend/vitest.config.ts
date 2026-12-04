import { defineConfig } from 'vitest/config';

// `npm test` starts Vitest with `node --env-file-if-exists=.env`; CI sets the variable directly.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Add it to backend/.env (see .env.example) or export it.',
  );
}

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Tests never see the development DATABASE_URL.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      LOG_LEVEL: 'silent',
    },
  },
});
