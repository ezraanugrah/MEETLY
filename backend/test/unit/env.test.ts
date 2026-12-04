import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ConfigError, parseEnv } from '../../src/config/env.js';

const DATABASE_URL = 'postgresql://meetly@localhost:5432/meetly_dev';
const JWT_PRIVATE_KEY = generateKeyPairSync('ed25519')
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString()
  .trim();
/** The variables without a default. */
const REQUIRED = { DATABASE_URL, JWT_PRIVATE_KEY };
const DEFAULT_JWT = {
  privateKeyPem: JWT_PRIVATE_KEY,
  issuer: 'meetly-api',
  audience: 'meetly-app',
};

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
  it('applies defaults when only the required variables are set', () => {
    expect(parseEnv(REQUIRED)).toEqual({
      nodeEnv: 'development',
      host: '0.0.0.0',
      port: 3000,
      databaseUrl: DATABASE_URL,
      logLevel: 'info',
      jwt: DEFAULT_JWT,
      googleClientIds: [],
      trustProxy: false,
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
        JWT_PRIVATE_KEY,
        JWT_ISSUER: 'https://api.example.test',
        JWT_AUDIENCE: 'meetly-android',
        GOOGLE_CLIENT_IDS: ' web.apps.googleusercontent.com , android.apps.googleusercontent.com ,',
        TRUST_PROXY: 'true',
      }),
    ).toEqual({
      nodeEnv: 'production',
      host: '127.0.0.1',
      port: 8080,
      databaseUrl: 'postgres://app:pw@db.internal:6543/meetly',
      logLevel: 'warn',
      jwt: {
        privateKeyPem: JWT_PRIVATE_KEY,
        issuer: 'https://api.example.test',
        audience: 'meetly-android',
      },
      googleClientIds: ['web.apps.googleusercontent.com', 'android.apps.googleusercontent.com'],
      trustProxy: true,
    });
  });

  it('accepts a PEM written on one line with \\n escapes (as `npm run keys:jwt` prints it)', () => {
    const oneLine = JWT_PRIVATE_KEY.replaceAll('\n', '\\n');
    expect(parseEnv({ DATABASE_URL, JWT_PRIVATE_KEY: oneLine }).jwt.privateKeyPem).toBe(
      JWT_PRIVATE_KEY,
    );
  });

  it('requires an Ed25519 private key and never echoes the given value', () => {
    expect(expectConfigError({ DATABASE_URL }).issues).toEqual([
      'JWT_PRIVATE_KEY: is required (generate one with `npm run keys:jwt`)',
    ]);
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    for (const value of [rsa, 'not-a-key-placeholder-secret']) {
      const error = expectConfigError({ DATABASE_URL, JWT_PRIVATE_KEY: value });
      expect(error.issues).toEqual([
        'JWT_PRIVATE_KEY: must be an Ed25519 private key in PKCS#8 PEM format (`npm run keys:jwt`)',
      ]);
      expect(error.message).not.toContain('placeholder-secret');
      expect(error.message).not.toContain('PRIVATE KEY-----');
    }
  });

  it('rejects TRUST_PROXY values other than true or false', () => {
    expect(expectConfigError({ ...REQUIRED, TRUST_PROXY: 'yes' }).issues).toEqual([
      'TRUST_PROXY: must be true or false',
    ]);
  });

  it('treats empty values as unset', () => {
    const config = parseEnv({
      ...REQUIRED,
      PORT: '',
      HOST: ' ',
      LOG_LEVEL: '',
      NODE_ENV: '',
      GOOGLE_CLIENT_IDS: '',
    });
    expect(config).toMatchObject({ port: 3000, host: '0.0.0.0', logLevel: 'info' });
    expect(config.nodeEnv).toBe('development');
    expect(config.googleClientIds).toEqual([]);
  });

  it('ignores unrelated variables', () => {
    expect(parseEnv({ ...REQUIRED, PATH: '/usr/bin', HOME: '/home/x' }).port).toBe(3000);
  });

  it('requires DATABASE_URL', () => {
    const error = expectConfigError({ JWT_PRIVATE_KEY });
    expect(error.issues).toEqual(['DATABASE_URL: is required']);
    expect(error.message).toContain('Invalid environment configuration');
  });

  it('rejects a DATABASE_URL that is not a PostgreSQL URL', () => {
    expect(
      expectConfigError({ JWT_PRIVATE_KEY, DATABASE_URL: 'mysql://localhost/db' }).issues,
    ).toEqual(['DATABASE_URL: must be a PostgreSQL connection URL (postgresql://...)']);
    expect(expectConfigError({ JWT_PRIVATE_KEY, DATABASE_URL: 'not a url' }).issues).toHaveLength(
      1,
    );
  });

  it.each([
    ['0', 'PORT: must be between 1 and 65535'],
    ['65536', 'PORT: must be between 1 and 65535'],
    ['3000.5', 'PORT: must be an integer'],
    ['abc', 'PORT: must be a number'],
  ])('rejects PORT=%s', (port, message) => {
    expect(expectConfigError({ ...REQUIRED, PORT: port }).issues).toEqual([message]);
  });

  it('rejects unknown NODE_ENV and LOG_LEVEL values', () => {
    expect(
      expectConfigError({ ...REQUIRED, NODE_ENV: 'staging', LOG_LEVEL: 'verbose' }).issues,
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
      'JWT_PRIVATE_KEY',
    ]);
    expect(error.message.split('\n')).toHaveLength(5);
  });

  it('never echoes the value of an invalid variable', () => {
    const secret = 'postgresql-but-wrong://user:placeholder-pass@host/db';
    expect(expectConfigError({ JWT_PRIVATE_KEY, DATABASE_URL: secret }).message).not.toContain(
      'placeholder-pass',
    );
  });
});
