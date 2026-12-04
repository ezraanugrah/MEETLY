import type { IncomingMessage } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { genReqId, isWellFormedRequestId } from '../../src/plugins/request-id.js';
import { testConfig, UNREACHABLE_DATABASE_URL } from '../helpers.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const requestWith = (headers: IncomingMessage['headers']) => ({ headers }) as IncomingMessage;

describe('isWellFormedRequestId', () => {
  it.each([
    '0b8a5a52-6f0e-4a8e-9a43-5b1d9c3f2e11',
    '01JD9V3K6Q8X2M4N5P7R9T1V3W',
    'trace.span:42_a-b',
    'a'.repeat(128),
  ])('accepts %s', (id) => {
    expect(isWellFormedRequestId(id)).toBe(true);
  });

  it.each(['', 'a'.repeat(129), 'has space', 'id1, id2', 'line\nbreak', '<script>', 'ünïcode'])(
    'rejects %j',
    (id) => {
      expect(isWellFormedRequestId(id)).toBe(false);
    },
  );

  it('rejects non-strings', () => {
    expect(isWellFormedRequestId(undefined)).toBe(false);
    expect(isWellFormedRequestId(['a', 'b'])).toBe(false);
  });
});

describe('genReqId', () => {
  it('reuses a well-formed incoming X-Request-Id', () => {
    expect(genReqId(requestWith({ 'x-request-id': 'client-abc-123' }))).toBe('client-abc-123');
  });

  it('generates a UUID when the header is missing or malformed', () => {
    expect(genReqId(requestWith({}))).toMatch(UUID);
    expect(genReqId(requestWith({ 'x-request-id': 'bad id' }))).toMatch(UUID);
  });

  it('generates a different id per request', () => {
    expect(genReqId(requestWith({}))).not.toBe(genReqId(requestWith({})));
  });
});

describe('X-Request-Id response header', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    // Never connects: these routes do not touch the database.
    prisma = createPrismaClient(UNREACHABLE_DATABASE_URL);
    app = buildApp(testConfig(), { prisma });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('echoes a well-formed incoming id', async () => {
    const response = await app.inject({
      url: '/healthz',
      headers: { 'x-request-id': 'android-7f3c' },
    });
    expect(response.headers['x-request-id']).toBe('android-7f3c');
  });

  it('replaces a malformed incoming id with a UUID', async () => {
    const response = await app.inject({
      url: '/healthz',
      headers: { 'x-request-id': 'not valid!' },
    });
    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('sets the header on error responses and matches the problem requestId', async () => {
    const response = await app.inject({ url: '/no-such-route' });
    const id = response.headers['x-request-id'];
    expect(id).toMatch(UUID);
    expect(response.json().requestId).toBe(id);
  });
});
