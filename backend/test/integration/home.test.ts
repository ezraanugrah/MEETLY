import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { testConfig, testDatabaseUrl, UNREACHABLE_DATABASE_URL } from '../helpers.js';

const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

describe('GET / with the test database', () => {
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

  it('serves the landing page to browsers, in the browser language', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/',
      headers: { accept: BROWSER_ACCEPT, 'accept-language': 'id-ID,id;q=0.9,en;q=0.8' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(response.headers['content-language']).toBe('id');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.body).toContain('Server aktif');
    expect(response.body).toContain('<dd class="ok">Terhubung</dd>');
  });

  it('lets ?lang= override the browser language and ignores unknown values', async () => {
    const english = await app.inject({
      method: 'GET',
      url: '/?lang=en',
      headers: { accept: BROWSER_ACCEPT, 'accept-language': 'id' },
    });
    expect(english.statusCode).toBe(200);
    expect(english.body).toContain('Server online');

    const unknown = await app.inject({
      method: 'GET',
      url: '/?lang=xx',
      headers: { accept: BROWSER_ACCEPT, 'accept-language': 'id' },
    });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.body).toContain('Server aktif');
  });

  it('answers JSON to API clients', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/',
      headers: { accept: 'application/json' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual({
      name: 'Meetly API',
      status: 'ok',
      checks: { database: 'ok', livekit: 'not_configured' },
      links: {
        healthz: '/healthz',
        readyz: '/readyz',
        source: 'https://github.com/ezraanugrah/MEETLY',
      },
    });
  });

  it('answers HEAD /', async () => {
    const response = await app.inject({ method: 'HEAD', url: '/' });
    expect(response.statusCode).toBe(200);
  });
});

describe('GET / when the database is unreachable', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    prisma = createPrismaClient(UNREACHABLE_DATABASE_URL);
    app = buildApp(testConfig(), { prisma });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('still serves the page and shows the database as not reachable', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/',
      headers: { accept: BROWSER_ACCEPT, 'accept-language': 'en' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('<dd class="bad">Not reachable</dd>');
  });
});
