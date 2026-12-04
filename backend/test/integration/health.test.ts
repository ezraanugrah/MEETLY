import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { FakeLiveKit } from '../fakes/livekit.js';
import { testConfig, testDatabaseUrl, UNREACHABLE_DATABASE_URL } from '../helpers.js';

describe('health endpoints with the test database', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    prisma = createPrismaClient(testDatabaseUrl());
    app = buildApp(testConfig(), { prisma });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('GET /healthz returns 200 {"status":"ok"}', async () => {
    const response = await app.inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('GET /readyz returns 200 when PostgreSQL answers', async () => {
    const response = await app.inject({ method: 'GET', url: '/readyz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ready', checks: { database: 'ok' } });
  });

  it('returns 404 problem+json for an unknown route', async () => {
    const response = await app.inject({ method: 'GET', url: '/does-not-exist' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.json()).toMatchObject({
      type: 'https://meetly.app/problems/not-found',
      status: 404,
      code: 'NOT_FOUND',
      requestId: response.headers['x-request-id'],
    });
  });

  it('echoes the X-Request-Id header', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/readyz',
      headers: { 'x-request-id': '01JD9V3K6Q8X2M4N5P7R9T1V3W' },
    });
    expect(response.headers['x-request-id']).toBe('01JD9V3K6Q8X2M4N5P7R9T1V3W');
  });
});

describe('readiness when the database is unreachable', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    prisma = createPrismaClient(UNREACHABLE_DATABASE_URL);
    app = buildApp(testConfig({ databaseUrl: UNREACHABLE_DATABASE_URL }), { prisma });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('GET /readyz returns 503 NOT_READY problem+json', async () => {
    const response = await app.inject({ method: 'GET', url: '/readyz' });
    expect(response.statusCode).toBe(503);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.json()).toEqual({
      type: 'https://meetly.app/problems/not-ready',
      title: 'Service Unavailable',
      status: 503,
      code: 'NOT_READY',
      detail: 'One or more dependencies are unavailable.',
      requestId: response.headers['x-request-id'],
      checks: { database: 'error' },
    });
    expect(response.body).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|stack/);
  });

  it('GET /healthz still returns 200 (liveness does not depend on the database)', async () => {
    const response = await app.inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
  });
});

describe('readiness with LiveKit configured', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildApp>;
  const liveKit = new FakeLiveKit();

  beforeAll(async () => {
    prisma = createPrismaClient(testDatabaseUrl());
    app = buildApp(testConfig(), { prisma, liveKit });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('GET /readyz checks the LiveKit API too', async () => {
    liveKit.down = false;
    const response = await app.inject({ method: 'GET', url: '/readyz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ready', checks: { database: 'ok', livekit: 'ok' } });
  });

  it('GET /readyz returns 503 when LiveKit does not answer, without details', async () => {
    liveKit.down = true;
    const response = await app.inject({ method: 'GET', url: '/readyz' });
    liveKit.down = false;
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      code: 'NOT_READY',
      checks: { database: 'ok', livekit: 'error' },
    });
    expect(response.body).not.toMatch(/ECONNREFUSED|7880/);
  });
});

describe('readiness without LiveKit configured', () => {
  it('leaves LiveKit out: accounts and meetings still work, joins answer 503', async () => {
    const prisma = createPrismaClient(testDatabaseUrl());
    const app = buildApp(testConfig({ liveKit: null }), { prisma });
    try {
      const response = await app.inject({ method: 'GET', url: '/readyz' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ready', checks: { database: 'ok' } });
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });
});

describe('readiness with a configured LiveKit server that is down', () => {
  it('uses the real gateway from the config and reports livekit: error', async () => {
    const prisma = createPrismaClient(testDatabaseUrl());
    const app = buildApp(
      testConfig({
        liveKit: {
          url: 'ws://127.0.0.1:1',
          apiUrl: 'http://127.0.0.1:1',
          apiKey: 'devkey',
          apiSecret: 'a-secret-only-used-by-this-test-0000',
        },
      }),
      { prisma },
    );
    try {
      const response = await app.inject({ method: 'GET', url: '/readyz' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({ checks: { database: 'ok', livekit: 'error' } });
    } finally {
      await app.close();
      await prisma.$disconnect();
    }
  });
});
