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

/**
 * A fixed clock `seconds` into the current minute, for rate-limit tests: the window and its
 * `Retry-After` are predictable, and the counters are recent. A fixed date in the past would
 * break once it is a day old: the cleanup tests, running alongside, delete older counters.
 */
export function secondsIntoThisMinute(seconds: number): Date {
  return new Date(Math.floor(Date.now() / 60_000) * 60_000 + seconds * 1000);
}
