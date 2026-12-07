import { readFileSync } from 'node:fs';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import formats from 'ajv-formats';
import { parse } from 'yaml';

// Checks responses against openapi.yaml (task 3.6). `test/app.ts` runs it on every response of
// every app the tests build; `setup.ts` fails the test that received a response the file does
// not describe.

export const OPENAPI_FILE = new URL('../../openapi.yaml', import.meta.url);

interface Operation {
  responses: Record<string, { content?: Record<string, unknown> }>;
}

export interface OpenApiDocument {
  paths: Record<string, Record<string, Operation>>;
}

let loaded: { document: OpenApiDocument; ajv: Ajv2020 } | undefined;
const validators = new Map<string, ValidateFunction>();
let violations: string[] = [];
let checked = 0;

/** openapi.yaml as an object, loaded once per test file. */
export function openApiDocument(): OpenApiDocument {
  return spec().document;
}

function spec() {
  if (!loaded) {
    const document = parse(readFileSync(OPENAPI_FILE, 'utf8')) as OpenApiDocument;
    // Not strict: the document holds OpenAPI keywords next to the JSON Schemas.
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    formats.default(ajv);
    ajv.addSchema(document, 'openapi');
    loaded = { document, ajv };
  }
  return loaded;
}

/** `/v1/meetings/:meetingId` (Fastify) → `/v1/meetings/{meetingId}` (OpenAPI). */
export const openApiPath = (route: string) => route.replace(/:(\w+)/g, '{$1}');

const pointer = (...segments: string[]) =>
  segments.map((s) => s.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');

function validator(path: string, method: string, status: string, mediaType: string) {
  const ref = `openapi#/${pointer('paths', path, method, 'responses', status, 'content', mediaType, 'schema')}`;
  let validate = validators.get(ref);
  if (!validate) {
    validate = spec().ajv.getSchema(ref);
    if (!validate) throw new Error(`No schema at ${ref}`);
    validators.set(ref, validate);
  }
  return validate;
}

export interface SentResponse {
  method: string;
  /** The route's path pattern; `undefined` when no route matched (a 404). */
  route: string | undefined;
  url: string;
  status: number;
  contentType: string | undefined;
  payload: unknown;
}

/**
 * Records a violation when a response of a documented operation has a status, content type or
 * body that openapi.yaml does not allow. Routes that are not in the file are skipped here (test
 * routes, hidden ones): `openapi.test.ts` checks that every real route is in it.
 */
export function checkResponse(response: SentResponse): void {
  const problem = problemWith(response);
  if (problem) {
    violations.push(`${response.method} ${response.url} → ${response.status}: ${problem}`);
  }
}

function problemWith(response: SentResponse): string | undefined {
  if (response.route === undefined) return undefined;
  const path = openApiPath(response.route);
  const method = response.method.toLowerCase();
  const operation = spec().document.paths[path]?.[method];
  if (!operation) return undefined;
  checked += 1;

  const { responses } = operation;
  const status = [String(response.status), `${String(response.status)[0]}XX`, 'default'].find(
    (key) => key in responses,
  );
  if (!status) return `status not documented (${Object.keys(responses).join(', ')})`;

  const content = responses[status]?.content;
  // HTTP sends no body with 204 or 304 (Fastify drops the serialized `null` it passes to onSend).
  if (response.status === 204 || response.status === 304) {
    return content ? 'documented with a body, but this status never has one' : undefined;
  }
  const payload =
    typeof response.payload === 'string' || Buffer.isBuffer(response.payload)
      ? response.payload.toString()
      : response.payload;
  if (!content) {
    const empty = payload === undefined || payload === null || payload === '';
    return empty ? undefined : 'documented without a body, but one was sent';
  }
  if (typeof payload !== 'string') return undefined; // a stream: none of the API's responses are
  const mediaType = (response.contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (!(mediaType in content)) {
    return `content type "${mediaType}" not documented (${Object.keys(content).join(', ')})`;
  }
  let body: unknown = payload;
  if (mediaType.endsWith('json')) {
    try {
      body = JSON.parse(payload);
    } catch {
      return 'body is not valid JSON';
    }
  }
  const validate = validator(path, method, status, mediaType);
  return validate(body)
    ? undefined
    : `body does not match the schema: ${spec().ajv.errorsText(validate.errors)}`;
}

/** How many responses of documented operations were checked in this test file. */
export const checkedResponses = () => checked;

/** Violations since the last call; clears them. */
export function takeViolations(): string[] {
  const taken = violations;
  violations = [];
  return taken;
}
