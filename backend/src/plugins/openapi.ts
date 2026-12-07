import swagger, { type FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import type { FastifyInstance, RouteOptions } from 'fastify';
import fp from 'fastify-plugin';
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod';
import { PROBLEM_CONTENT_TYPE, PROBLEM_TYPE_BASE } from '../lib/errors.js';

/**
 * OpenAPI 3.1 document of the API (task 3.6, ADR 031), built from the same zod schemas the
 * routes validate and serialize with. `npm run openapi` writes it to `backend/openapi.yaml`; a
 * contract test fails when that file is out of date, and checks every response the tests get.
 */

/** Set by `requireAuth` on the preHandlers it makes: the token kinds the route accepts. */
export const ACCEPTED_TOKENS = Symbol('meetly.acceptedTokens');

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * Documents a request body the route reads itself, without a validation schema (the
     * LiveKit webhook reads the raw text to check its signature). JSON Schema.
     */
    openapiRequestBody?: Record<string, unknown>;
  }
}

/** Written at the top of `openapi.yaml`. */
const FILE_HEADER = [
  '# Meetly API: generated from the route schemas by `npm run openapi` (backend/).',
  '# Do not edit by hand: a test fails when this file differs from the code.',
  '',
].join('\n');

const problemResponse = (description: string) => ({
  description,
  content: { [PROBLEM_CONTENT_TYPE]: { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
});

/** Every operation can fail with problem details (API §1): which `code`s is in the API spec. */
const ERROR_RESPONSES = {
  '4XX': problemResponse('Client error: RFC 9457 problem details; `code` says which.'),
  '5XX': problemResponse(
    'Server error or a dependency down (`LIVEKIT_UNAVAILABLE`, `NOT_READY`, …): problem details.',
  ),
};

type ComponentSchemas = NonNullable<
  NonNullable<NonNullable<FastifyDynamicSwaggerOptions['openapi']>['components']>['schemas']
>;

const PROBLEM_SCHEMAS: ComponentSchemas = {
  ProblemDetails: {
    type: 'object',
    description:
      'RFC 9457 problem details with Meetly `code` and `requestId` (API §1). Some codes add members, e.g. `errors` (VALIDATION_FAILED), `retryAfterSeconds` (RATE_LIMITED), `checks` (NOT_READY).',
    required: ['type', 'title', 'status', 'code', 'requestId'],
    properties: {
      type: { type: 'string', format: 'uri', examples: [`${PROBLEM_TYPE_BASE}meeting-full`] },
      title: { type: 'string' },
      status: { type: 'integer', minimum: 400, maximum: 599 },
      code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]*$', examples: ['MEETING_FULL'] },
      detail: { type: 'string' },
      requestId: { type: 'string' },
      errors: { type: 'array', items: { $ref: '#/components/schemas/FieldError' } },
    },
    additionalProperties: true,
  },
  FieldError: {
    type: 'object',
    required: ['in', 'field', 'message'],
    properties: {
      in: { type: 'string', examples: ['body'] },
      field: { type: 'string', examples: ['participants.0.name'] },
      message: { type: 'string' },
    },
    additionalProperties: false,
  },
};

/** Tag of an operation, from its path. */
function tagOf(url: string): string {
  if (url.startsWith('/v1/auth/')) return 'Auth';
  if (url === '/v1/me' || url.startsWith('/v1/me/')) return 'Account';
  if (url.startsWith('/v1/')) return 'Meetings';
  if (url.startsWith('/webhooks/')) return 'Webhooks';
  return 'Service';
}

function acceptedTokens(route: RouteOptions): readonly string[] | undefined {
  const handlers = [route.preHandler ?? []].flat();
  for (const handler of handlers) {
    const tokens = (handler as unknown as { [ACCEPTED_TOKENS]?: readonly string[] })[
      ACCEPTED_TOKENS
    ];
    if (tokens) return tokens;
  }
  return undefined;
}

type TransformInput = Parameters<typeof jsonSchemaTransform>[0];

/** zod → JSON Schema, plus what the route schemas do not say: auth, errors and tags. */
function transform(input: TransformInput) {
  const result = jsonSchemaTransform(input);
  const schema = result.schema as Record<string, unknown>;
  if (schema.hide) return result;

  const { route } = input;
  const tokens = acceptedTokens(route);
  const extraBody = route.config?.openapiRequestBody;
  return {
    url: result.url,
    schema: {
      ...schema,
      tags: [tagOf(result.url)],
      ...(tokens ? { security: [{ accessToken: [] }], 'x-token-types': [...tokens] } : {}),
      ...(extraBody && !schema.body ? { body: extraBody } : {}),
      response: { ...(schema.response as object | undefined), ...ERROR_RESPONSES },
    },
  };
}

const swaggerOptions: FastifyDynamicSwaggerOptions = {
  openapi: {
    openapi: '3.1.0',
    info: {
      title: 'Meetly API',
      version: '1',
      description:
        'Accounts, meetings, the waiting room and host controls, and LiveKit access tokens. Media never passes through this API. Rules, error codes and the LiveKit contract: docs/API_SPECIFICATION.md.',
      license: { name: 'See the repository', url: 'https://github.com/ezraanugrah/MEETLY' },
    },
    servers: [{ url: 'http://localhost:3000', description: 'Local development server' }],
    tags: [
      { name: 'Auth', description: 'Sign-in, guests and sessions (API §3)' },
      { name: 'Account', description: 'The signed-in user (API §4)' },
      { name: 'Meetings', description: 'Meetings, joining and host controls (API §5–7)' },
      { name: 'Webhooks', description: 'Events from the LiveKit server (API §8)' },
      { name: 'Service', description: 'Health checks and the landing page (API §9)' },
    ],
    components: {
      securitySchemes: {
        accessToken: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description:
            'Access token from /v1/auth/*. `x-token-types` on each operation says whether user tokens, guest tokens or both are accepted; a guest token where only users may call answers 403.',
        },
        liveKitSignature: {
          type: 'apiKey',
          in: 'header',
          name: 'Authorization',
          description:
            'JWT signed by the LiveKit server with the API secret; its `sha256` claim is the hash of the raw body.',
        },
      },
      schemas: PROBLEM_SCHEMAS,
    },
  },
  transform,
  transformObject: jsonSchemaTransformObject,
};

async function openApi(app: FastifyInstance) {
  await app.register(swagger, swaggerOptions);
}

/** Collects the routes registered after it into the OpenAPI document (`app.swagger()`). */
export const openApiPlugin = fp(openApi, { name: 'meetly-openapi' });

/** The document as written to `openapi.yaml`. Call after `app.ready()`. */
export function openApiYaml(app: FastifyInstance): string {
  return FILE_HEADER + app.swagger({ yaml: true });
}
