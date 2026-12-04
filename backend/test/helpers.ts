import { type AppConfig, parseEnv } from '../src/config/env.js';

/** Port 1 on localhost refuses connections immediately: a database that is down. */
export const UNREACHABLE_DATABASE_URL = 'postgresql://127.0.0.1:1/unreachable';

/** App config for tests: the test database from the environment, silent logs. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return { ...parseEnv(process.env), logLevel: 'silent', ...overrides };
}

export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set for tests (see vitest.config.ts).');
  return url;
}
