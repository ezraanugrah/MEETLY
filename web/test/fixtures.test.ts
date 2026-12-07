// @vitest-environment node
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import * as fixtures from './fixtures';

// The web app's fixtures must be responses the API can send: each is validated against the
// committed backend/openapi.yaml (ADR 031), so a changed API breaks this test, not the page.

interface OpenApi {
  paths: Record<
    string,
    Record<string, { responses: Record<string, { content?: Record<string, { schema: object }> }> }>
  >;
  components: { schemas: Record<string, object> };
}

const document = parse(
  readFileSync(new URL('../../backend/openapi.yaml', import.meta.url), 'utf8'),
) as OpenApi;

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);
ajv.addSchema({ $id: 'openapi', components: document.components });

function schemaOf(method: string, path: string, status: string): object {
  const response = document.paths[path]?.[method]?.responses[status];
  const content =
    response?.content?.['application/json'] ?? response?.content?.['application/problem+json'];
  if (!content) throw new Error(`${method} ${path} → ${status} is not in openapi.yaml`);
  // `#/components/...` references resolve against the document added above.
  return JSON.parse(
    JSON.stringify(content.schema).replaceAll('"#/components/', '"openapi#/components/'),
  );
}

const cases: [string, string, string, unknown][] = [
  ['post', '/v1/auth/login', '200', fixtures.userSession()],
  ['post', '/v1/auth/register', '201', fixtures.userSession()],
  ['post', '/v1/auth/guest', '201', fixtures.guestSession()],
  ['post', '/v1/auth/refresh', '200', { tokens: fixtures.webTokens() }],
  ['get', '/v1/me', '200', fixtures.user],
  ['post', '/v1/meetings', '201', fixtures.meetingResponse],
  ['post', '/v1/meetings/join', '200', fixtures.joinAdmitted],
  ['post', '/v1/meetings/join', '202', fixtures.joinWaiting],
  ['get', '/v1/join-requests/{requestId}', '200', fixtures.pollPending],
  ['get', '/v1/join-requests/{requestId}', '200', fixtures.pollAdmitted],
  ['get', '/v1/meetings/{meetingId}/join-requests', '200', { items: [fixtures.joinRequest] }],
  ['post', '/v1/meetings/join', '4XX', fixtures.problem(401, 'PASSWORD_REQUIRED')],
];

describe('test fixtures', () => {
  it.each(cases)('%s %s → %s matches openapi.yaml', (method, path, status, body) => {
    const validate = ajv.compile(schemaOf(method, path, status));
    expect(validate(body), ajv.errorsText(validate.errors)).toBe(true);
  });

  it('keep the refresh token out of web responses, as the API does for the web app', () => {
    expect(fixtures.userSession().tokens).not.toHaveProperty('refreshToken');
  });
});
