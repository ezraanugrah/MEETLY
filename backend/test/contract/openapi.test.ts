import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { openApiYaml } from '../../src/plugins/openapi.js';
import { buildApp } from '../app.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';
import {
  checkedResponses,
  checkResponse,
  OPENAPI_FILE,
  openApiDocument,
  openApiPath,
  takeViolations,
} from './responses.js';

const API_SPECIFICATION = new URL('../../../docs/API_SPECIFICATION.md', import.meta.url);
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

let prisma: PrismaClient;
let app: App;
/** Every route of the app (`GET /v1/meetings/{meetingId}`), and whether it is hidden. */
const routes = new Map<string, { hidden: boolean }>();

beforeAll(async () => {
  prisma = createPrismaClient(testDatabaseUrl());
  app = buildApp(testConfig(), { prisma });
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) {
      if (!METHODS.includes(method)) continue; // HEAD routes Fastify adds for each GET
      const hidden = (route.schema as { hide?: boolean } | undefined)?.hide === true;
      routes.set(`${method} ${openApiPath(route.url)}`, { hidden });
    }
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

/** The operations openapi.yaml describes, as `METHOD /path`. */
function documentedOperations(): string[] {
  return Object.entries(openApiDocument().paths).flatMap(([path, operations]) =>
    Object.keys(operations).map((method) => `${method.toUpperCase()} ${path}`),
  );
}

/** `POST /v1/meetings/{meetingId}/end` → `POST /meetings/{}/end` (the spec leaves out `/v1`). */
const specForm = (operation: string) =>
  operation.replace(' /v1/', ' /').replace(/\{[^}]+\}/g, '{}');

/** Endpoints named in docs/API_SPECIFICATION.md; `optional`: marked *(Should)*, not built yet. */
function specifiedEndpoints() {
  const named = new Map<string, { optional: boolean }>();
  for (const line of readFileSync(API_SPECIFICATION, 'utf8').split('\n')) {
    for (const match of line.matchAll(/`(GET|POST|PUT|PATCH|DELETE) (\/[^`?\s]*)[^`]*`/g)) {
      const endpoint = specForm(`${match[1]} ${match[2]}`);
      const optional = line.includes('*(Should)*') || (named.get(endpoint)?.optional ?? false);
      named.set(endpoint, { optional });
    }
  }
  return named;
}

describe('openapi.yaml', () => {
  it('is what `npm run openapi` writes for the current code', () => {
    const current = openApiYaml(app);
    const committed = readFileSync(OPENAPI_FILE, 'utf8');
    expect(committed === current, 'openapi.yaml is out of date: run `npm run openapi`').toBe(true);
  });

  it('describes every route of the app, except the hidden ones, and nothing else', () => {
    const expected = [...routes].filter(([, route]) => !route.hidden).map(([name]) => name);
    expect(documentedOperations().sort()).toEqual(expected.sort());
  });

  it('marks the routes that need an access token, and which kinds', () => {
    type Operation = { security?: Record<string, unknown>[]; 'x-token-types'?: string[] };
    const paths = openApiDocument().paths as unknown as Record<string, Record<string, Operation>>;
    const auth = (path: string, method: string) => {
      const operation = paths[path]?.[method];
      return { security: operation?.security, tokens: operation?.['x-token-types'] };
    };
    const accessToken = [{ accessToken: [] }];
    expect(auth('/v1/me', 'get')).toEqual({ security: accessToken, tokens: ['user'] });
    expect(auth('/v1/meetings/join', 'post')).toEqual({
      security: accessToken,
      tokens: ['user', 'guest'],
    });
    expect(auth('/v1/auth/login', 'post')).toEqual({ security: undefined, tokens: undefined });
    expect(auth('/webhooks/livekit', 'post')).toEqual({
      security: [{ liveKitSignature: [] }],
      tokens: undefined,
    });
  });
});

describe('docs/API_SPECIFICATION.md', () => {
  it('names every route of the app, and no route that does not exist', () => {
    const specified = specifiedEndpoints();
    const implemented = new Set([...routes.keys()].map(specForm));
    const missingFromSpec = [...implemented].filter((endpoint) => !specified.has(endpoint));
    const notImplemented = [...specified]
      .filter(([endpoint, { optional }]) => !optional && !implemented.has(endpoint))
      .map(([endpoint]) => endpoint);
    expect({ missingFromSpec, notImplemented }).toEqual({
      missingFromSpec: [],
      notImplemented: [],
    });
  });
});

describe('response check (test/app.ts)', () => {
  it('runs on the responses of apps built for tests', async () => {
    const before = checkedResponses();
    const response = await app.inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(checkedResponses()).toBe(before + 1);
  });

  it('reports a status, content type or body that the file does not allow', () => {
    const base = {
      method: 'GET',
      route: '/healthz',
      url: '/healthz',
      contentType: 'application/json; charset=utf-8',
    };
    checkResponse({ ...base, status: 200, payload: '{"status":"ok"}' });
    expect(takeViolations()).toEqual([]);

    checkResponse({ ...base, status: 200, payload: '{"status":"fine"}' });
    checkResponse({ ...base, status: 200, payload: '{"status":"ok","extra":1}' });
    checkResponse({ ...base, status: 201, payload: '{"status":"ok"}' });
    checkResponse({ ...base, status: 200, contentType: 'text/plain', payload: 'ok' });
    checkResponse({ ...base, status: 404, payload: '{"code":"NOT_FOUND"}' });
    checkResponse({
      ...base,
      method: 'POST',
      route: '/v1/auth/logout',
      url: '/v1/auth/logout',
      status: 204,
      contentType: undefined,
      payload: undefined,
    });
    const reported = takeViolations();
    expect(reported).toHaveLength(5);
    expect(reported.join('\n')).toMatch(/→ 200: body does not match the schema/);
    expect(reported.join('\n')).toMatch(/→ 201: status not documented/);
    expect(reported.join('\n')).toMatch(/→ 200: content type "text\/plain" not documented/);
    expect(reported.join('\n')).toMatch(/→ 404: content type "application\/json" not documented/);
  });
});
