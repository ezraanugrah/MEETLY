import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export interface JwtConfig {
  /** Ed25519 private key, PKCS#8 PEM. Signs access tokens; never logged. */
  privateKeyPem: string;
  issuer: string;
  audience: string;
}

/** LiveKit server settings (docs/ARCHITECTURE.md §8). Absent: video calls are off. */
export interface LiveKitConfig {
  /** What clients connect to (`ws://` or `wss://`); sent to them with each token. */
  url: string;
  /** What this server calls for room management (`http://` or `https://`). */
  apiUrl: string;
  apiKey: string;
  /** Signs tokens and verifies webhooks; never logged or sent. */
  apiSecret: string;
}

/** LiveKit secrets shorter than this are refused in production (they sign access tokens). */
export const MIN_PRODUCTION_LIVEKIT_SECRET = 32;

/** Cron secrets shorter than this are refused in production (they start the cleanup job). */
export const MIN_PRODUCTION_CRON_SECRET = 32;

export interface AppConfig {
  nodeEnv: NodeEnv;
  host: string;
  port: number;
  databaseUrl: string;
  logLevel: LogLevel;
  jwt: JwtConfig;
  /** OAuth client ids accepted as the `aud` of Google ID tokens. Empty: Google sign-in is off. */
  googleClientIds: readonly string[];
  /**
   * Take the client IP from `X-Forwarded-For` (rate limits). Only behind a proxy that
   * overwrites that header, such as Vercel; otherwise clients could pick their own IP.
   */
  trustProxy: boolean;
  /** `null` until LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are set. */
  liveKit: LiveKitConfig | null;
  /**
   * Bearer secret that `GET /internal/cleanup` requires (Vercel Cron sends it as
   * `Authorization: Bearer <CRON_SECRET>`). `null`: that endpoint answers 503.
   */
  cronSecret: string | null;
}

/** Treats an empty value (e.g. `PORT=` in `.env`) as "not set", so the default applies. */
const unsetIfEmpty = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const isMissing = (input: unknown) => input === undefined;

/** `.env` files and dashboards often hold a PEM on one line with literal `\n`s. */
const unescapeNewlines = (value: unknown) =>
  typeof value === 'string' ? value.replaceAll('\\n', '\n').trim() : value;

function isEd25519PrivateKey(pem: string): boolean {
  try {
    return createPrivateKey(pem).asymmetricKeyType === 'ed25519';
  } catch {
    return false;
  }
}

const commaList = (value: unknown) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '')
    : value;

// Messages never include the received value: DATABASE_URL may contain a password.
const envSchema = z
  .object({
    NODE_ENV: z.preprocess(
      unsetIfEmpty,
      z
        .enum(NODE_ENVS, { error: `must be one of: ${NODE_ENVS.join(', ')}` })
        .default('development'),
    ),
    HOST: z.preprocess(unsetIfEmpty, z.string().trim().default('0.0.0.0')),
    PORT: z.preprocess(
      unsetIfEmpty,
      z.coerce
        .number({ error: 'must be a number' })
        .int({ error: 'must be an integer' })
        .min(1, { error: 'must be between 1 and 65535' })
        .max(65535, { error: 'must be between 1 and 65535' })
        .default(3000),
    ),
    DATABASE_URL: z.preprocess(
      unsetIfEmpty,
      z.url({
        protocol: /^postgres(ql)?$/,
        error: (issue) =>
          isMissing(issue.input)
            ? 'is required'
            : 'must be a PostgreSQL connection URL (postgresql://...)',
      }),
    ),
    LOG_LEVEL: z.preprocess(
      unsetIfEmpty,
      z.enum(LOG_LEVELS, { error: `must be one of: ${LOG_LEVELS.join(', ')}` }).default('info'),
    ),
    JWT_PRIVATE_KEY: z.preprocess(
      (value) => unescapeNewlines(unsetIfEmpty(value)),
      z
        .string({ error: 'is required (generate one with `npm run keys:jwt`)' })
        .refine(isEd25519PrivateKey, {
          error: 'must be an Ed25519 private key in PKCS#8 PEM format (`npm run keys:jwt`)',
        }),
    ),
    JWT_ISSUER: z.preprocess(unsetIfEmpty, z.string().trim().min(1).default('meetly-api')),
    JWT_AUDIENCE: z.preprocess(unsetIfEmpty, z.string().trim().min(1).default('meetly-app')),
    GOOGLE_CLIENT_IDS: z.preprocess(
      (value) => commaList(unsetIfEmpty(value)),
      z
        .array(z.string().regex(/^\S+$/), { error: 'must be a comma-separated list of client ids' })
        .default([]),
    ),
    TRUST_PROXY: z.preprocess(
      unsetIfEmpty,
      z.enum(['true', 'false'], { error: 'must be true or false' }).default('false'),
    ),
    LIVEKIT_URL: z.preprocess(
      unsetIfEmpty,
      z.url({ protocol: /^wss?$/, error: 'must be a ws:// or wss:// URL' }).optional(),
    ),
    LIVEKIT_API_URL: z.preprocess(
      unsetIfEmpty,
      z.url({ protocol: /^https?$/, error: 'must be an http:// or https:// URL' }).optional(),
    ),
    LIVEKIT_API_KEY: z.preprocess(
      unsetIfEmpty,
      z.string().trim().regex(/^\S+$/, { error: 'must not contain spaces' }).optional(),
    ),
    LIVEKIT_API_SECRET: z.preprocess(unsetIfEmpty, z.string().trim().min(1).optional()),
    CRON_SECRET: z.preprocess(
      unsetIfEmpty,
      z.string().trim().regex(/^\S+$/, { error: 'must not contain spaces' }).optional(),
    ),
  })
  .superRefine((env, context) => {
    // LiveKit is all or nothing: a half-configured server would fail at the first join.
    const liveKitVars = ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const;
    const missing = liveKitVars.filter((name) => env[name] === undefined);
    const anySet = missing.length < liveKitVars.length || env.LIVEKIT_API_URL !== undefined;
    if (anySet) {
      for (const name of missing) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'is required when any LIVEKIT_* variable is set (set all of them, or none)',
        });
      }
    }
    if (
      env.NODE_ENV === 'production' &&
      env.LIVEKIT_API_SECRET !== undefined &&
      env.LIVEKIT_API_SECRET.length < MIN_PRODUCTION_LIVEKIT_SECRET
    ) {
      context.addIssue({
        code: 'custom',
        path: ['LIVEKIT_API_SECRET'],
        message: `must be at least ${MIN_PRODUCTION_LIVEKIT_SECRET} characters in production`,
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      env.CRON_SECRET !== undefined &&
      env.CRON_SECRET.length < MIN_PRODUCTION_CRON_SECRET
    ) {
      context.addIssue({
        code: 'custom',
        path: ['CRON_SECRET'],
        message: `must be at least ${MIN_PRODUCTION_CRON_SECRET} characters in production`,
      });
    }
  });

/** `wss://host` → `https://host`, `ws://host:7880` → `http://host:7880`. */
export function liveKitApiUrlFrom(clientUrl: string): string {
  return clientUrl.replace(/^ws(s?):\/\//, 'http$1://');
}

/** Thrown when the environment is invalid. `message` lists every invalid variable. */
export class ConfigError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(
      `Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

/** Validates environment variables and maps them to the app configuration. */
export function parseEnv(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const variable = issue.path.map(String).join('.') || '(environment)';
      return `${variable}: ${issue.message}`;
    });
    throw new ConfigError(issues);
  }

  const parsed = result.data;
  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    logLevel: parsed.LOG_LEVEL,
    jwt: {
      privateKeyPem: parsed.JWT_PRIVATE_KEY,
      issuer: parsed.JWT_ISSUER,
      audience: parsed.JWT_AUDIENCE,
    },
    googleClientIds: parsed.GOOGLE_CLIENT_IDS,
    trustProxy: parsed.TRUST_PROXY === 'true',
    liveKit:
      parsed.LIVEKIT_URL && parsed.LIVEKIT_API_KEY && parsed.LIVEKIT_API_SECRET
        ? {
            url: parsed.LIVEKIT_URL,
            apiUrl: parsed.LIVEKIT_API_URL ?? liveKitApiUrlFrom(parsed.LIVEKIT_URL),
            apiKey: parsed.LIVEKIT_API_KEY,
            apiSecret: parsed.LIVEKIT_API_SECRET,
          }
        : null,
    cronSecret: parsed.CRON_SECRET ?? null,
  };
}
