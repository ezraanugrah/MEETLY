import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../../src/app.js';
import { AppError } from '../../src/lib/errors.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { toProblem } from '../../src/plugins/error-handler.js';
import { testConfig, UNREACHABLE_DATABASE_URL } from '../helpers.js';

const REQUEST_ID = 'req-1';

describe('toProblem', () => {
  it('maps an AppError with its code, status, detail and extensions', () => {
    const error = new AppError({
      status: 409,
      code: 'MEETING_FULL',
      title: 'Meeting is full',
      detail: 'This meeting already has 10 participants.',
      extensions: { limit: 10, status: 999 },
    });
    expect(toProblem(error, REQUEST_ID)).toEqual({
      type: 'https://meetly.app/problems/meeting-full',
      title: 'Meeting is full',
      status: 409, // extensions cannot override standard members
      code: 'MEETING_FULL',
      detail: 'This meeting already has 10 participants.',
      requestId: REQUEST_ID,
      limit: 10,
    });
  });

  it('defaults the title to the HTTP reason phrase and omits a missing detail', () => {
    const problem = toProblem(new AppError({ status: 403, code: 'FORBIDDEN' }), REQUEST_ID);
    expect(problem.title).toBe('Forbidden');
    expect(problem).not.toHaveProperty('detail');
  });

  it('maps schema validation errors to 400 VALIDATION_FAILED with errors[]', () => {
    const error = Object.assign(new Error('body/email Invalid email'), {
      statusCode: 400,
      validationContext: 'body',
      validation: [
        { instancePath: '/email', keyword: 'invalid_format', message: 'Invalid email address' },
        { instancePath: '/participants/0/name', keyword: 'too_small', message: 'Too small' },
        {
          instancePath: '',
          keyword: 'required',
          message: 'missing',
          params: { missingProperty: 'code' },
        },
      ],
    });
    expect(toProblem(error, REQUEST_ID)).toEqual({
      type: 'https://meetly.app/problems/validation-failed',
      title: 'Validation failed',
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'The request body is invalid.',
      requestId: REQUEST_ID,
      errors: [
        { in: 'body', field: 'email', message: 'Invalid email address' },
        { in: 'body', field: 'participants.0.name', message: 'Too small' },
        { in: 'body', field: 'code', message: 'missing' },
      ],
    });
  });

  it.each([
    [400, 'VALIDATION_FAILED'],
    [401, 'UNAUTHENTICATED'],
    [404, 'NOT_FOUND'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [429, 'RATE_LIMITED'],
    [405, 'BAD_REQUEST'],
  ])('keeps the status of a %i client error from the framework (%s)', (status, code) => {
    const error = Object.assign(new Error('client message'), { statusCode: status });
    expect(toProblem(error, REQUEST_ID)).toMatchObject({
      status,
      code,
      detail: 'client message',
    });
  });

  it.each([
    ['an Error', new Error('connect ECONNREFUSED 10.0.0.5:5432 SELECT * FROM users')],
    ['a 5xx framework error', Object.assign(new Error('internal detail'), { statusCode: 502 })],
    ['a string', 'boom'],
    ['null', null],
  ])('maps %s to a generic 500 INTERNAL without internals', (_label, error) => {
    const problem = toProblem(error, REQUEST_ID);
    expect(problem).toEqual({
      type: 'https://meetly.app/problems/internal',
      title: 'Internal Server Error',
      status: 500,
      code: 'INTERNAL',
      detail: 'An unexpected error occurred.',
      requestId: REQUEST_ID,
    });
  });
});

describe('error responses', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    prisma = createPrismaClient(UNREACHABLE_DATABASE_URL); // never connects
    app = buildApp(testConfig(), { prisma });
    // Throwaway routes that exercise the zod type provider and the error handler.
    app.post(
      '/test/echo',
      { schema: { body: z.object({ email: z.email(), count: z.int().min(1) }).strict() } },
      async (request) => request.body,
    );
    app.get('/test/crash', async () => {
      throw new Error('relation "secret_table" does not exist at SELECT password_hash FROM users');
    });
    app.get('/test/app-error', async () => {
      throw new AppError({ status: 410, code: 'MEETING_ENDED', detail: 'The meeting has ended.' });
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('accepts a valid zod-validated body', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/test/echo',
      payload: { email: 'ana@example.com', count: 2 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ email: 'ana@example.com', count: 2 });
  });

  it('returns 400 VALIDATION_FAILED problem+json for an invalid body', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/test/echo',
      payload: { email: 'not-an-email', count: 0, extra: true },
    });
    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    const body = response.json();
    expect(body).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(body.requestId).toBe(response.headers['x-request-id']);
    expect(body.errors.map((error: { field: string }) => error.field).sort()).toEqual([
      '',
      'count',
      'email',
    ]);
  });

  it('returns 400 VALIDATION_FAILED for malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/test/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"email":',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'VALIDATION_FAILED', errors: [] });
  });

  it('returns 413 PAYLOAD_TOO_LARGE above the 64 KB body limit', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/test/echo',
      payload: { email: 'a@example.com', count: 1, pad: 'x'.repeat(70 * 1024) },
    });
    expect(response.statusCode).toBe(413);
    expect(response.json().code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 500 INTERNAL without the message, stack or SQL', async () => {
    const response = await app.inject({ url: '/test/crash' });
    expect(response.statusCode).toBe(500);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.json()).toMatchObject({ code: 'INTERNAL', title: 'Internal Server Error' });
    expect(response.body).not.toMatch(/secret_table|SELECT|password_hash|stack|at .*\.ts/);
  });

  it('returns an AppError as its own problem', async () => {
    const response = await app.inject({ url: '/test/app-error' });
    expect(response.statusCode).toBe(410);
    expect(response.json()).toMatchObject({
      type: 'https://meetly.app/problems/meeting-ended',
      title: 'Gone',
      code: 'MEETING_ENDED',
      detail: 'The meeting has ended.',
    });
  });

  it('returns 404 NOT_FOUND problem+json for an unknown route', async () => {
    const response = await app.inject({ method: 'DELETE', url: '/v1/nothing-here?token=abc' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.json()).toEqual({
      type: 'https://meetly.app/problems/not-found',
      title: 'Not Found',
      status: 404,
      code: 'NOT_FOUND',
      detail: 'The requested resource does not exist.',
      requestId: response.headers['x-request-id'],
    });
  });
});
