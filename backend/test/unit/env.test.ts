import { describe, expect, it } from 'vitest';
import { ConfigError, parseEnv } from '../../src/config/env.js';

const DATABASE_URL = 'postgresql://meetly@localhost:5432/meetly_dev';

function expectConfigError(env: Record<string, string | undefined>): ConfigError {
  try {
    parseEnv(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return error as ConfigError;
  }
  throw new Error('expected parseEnv to throw');
}

describe('parseEnv', () => {
  it('applies defaults when only DATABASE_URL is set', () => {
    expect(parseEnv({ DATABASE_URL })).toEqual({
      nodeEnv: 'development',
      host: '0.0.0.0',
      port: 3000,
      databaseUrl: DATABASE_URL,
      logLevel: 'info',
    });
  });

  it('reads every variable', () => {
    expect(
      parseEnv({
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '8080',
        DATABASE_URL: 'postgres://app:pw@db.internal:6543/meetly',
        LOG_LEVEL: 'warn',
      }),
    ).toEqual({
      nodeEnv: 'production',
      host: '127.0.0.1',
      port: 8080,
      databaseUrl: 'postgres://app:pw@db.internal:6543/meetly',
      logLevel: 'warn',
    });
  });

  it('treats empty values as unset', () => {
    const config = parseEnv({ DATABASE_URL, PORT: '', HOST: ' ', LOG_LEVEL: '', NODE_ENV: '' });
    expect(config).toMatchObject({ port: 3000, host: '0.0.0.0', logLevel: 'info' });
    expect(config.nodeEnv).toBe('development');
  });

  it('ignores unrelated variables', () => {
    expect(parseEnv({ DATABASE_URL, PATH: '/usr/bin', HOME: '/home/x' }).port).toBe(3000);
  });

  it('requires DATABASE_URL', () => {
    const error = expectConfigError({});
    expect(error.issues).toEqual(['DATABASE_URL: is required']);
    expect(error.message).toContain('Invalid environment configuration');
  });

  it('rejects a DATABASE_URL that is not a PostgreSQL URL', () => {
    expect(expectConfigError({ DATABASE_URL: 'mysql://localhost/db' }).issues).toEqual([
      'DATABASE_URL: must be a PostgreSQL connection URL (postgresql://...)',
    ]);
    expect(expectConfigError({ DATABASE_URL: 'not a url' }).issues).toHaveLength(1);
  });

  it.each([
    ['0', 'PORT: must be between 1 and 65535'],
    ['65536', 'PORT: must be between 1 and 65535'],
    ['3000.5', 'PORT: must be an integer'],
    ['abc', 'PORT: must be a number'],
  ])('rejects PORT=%s', (port, message) => {
    expect(expectConfigError({ DATABASE_URL, PORT: port }).issues).toEqual([message]);
  });

  it('rejects unknown NODE_ENV and LOG_LEVEL values', () => {
    expect(
      expectConfigError({ DATABASE_URL, NODE_ENV: 'staging', LOG_LEVEL: 'verbose' }).issues,
    ).toEqual([
      'NODE_ENV: must be one of: development, test, production',
      'LOG_LEVEL: must be one of: fatal, error, warn, info, debug, trace, silent',
    ]);
  });

  it('lists every invalid variable at once', () => {
    const error = expectConfigError({ PORT: 'x', NODE_ENV: 'nope' });
    expect(error.issues.map((issue) => issue.split(':')[0])).toEqual([
      'NODE_ENV',
      'PORT',
      'DATABASE_URL',
    ]);
    expect(error.message.split('\n')).toHaveLength(4);
  });

  it('never echoes the value of an invalid variable', () => {
    const secret = 'postgresql-but-wrong://user:placeholder-pass@host/db';
    expect(expectConfigError({ DATABASE_URL: secret }).message).not.toContain('placeholder-pass');
  });
});
