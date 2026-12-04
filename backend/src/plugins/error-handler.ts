import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import {
  AppError,
  type FieldError,
  PROBLEM_CONTENT_TYPE,
  type ProblemDetails,
  problemType,
  statusTitle,
} from '../lib/errors.js';

/** Problem codes for client errors raised by Fastify itself or by plugins. */
const CLIENT_ERROR_CODES: Readonly<Record<number, string>> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
};

interface ValidationIssue {
  instancePath?: string;
  keyword?: string;
  message?: string;
  params?: Record<string, unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function clientErrorStatus(error: unknown): number | undefined {
  if (!isRecord(error)) return undefined;
  const status = error.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

/** `/participants/0/name` → `participants.0.name`; adds the missing key of `required` errors. */
function fieldPath(issue: ValidationIssue): string {
  const segments = (issue.instancePath ?? '').split('/').filter((segment) => segment !== '');
  const missing = issue.params?.missingProperty;
  if (issue.keyword === 'required' && typeof missing === 'string') segments.push(missing);
  return segments.join('.');
}

function toFieldErrors(validation: unknown[], location: string): FieldError[] {
  return validation.filter(isRecord).map((issue: ValidationIssue) => ({
    in: location,
    field: fieldPath(issue),
    message: issue.message ?? 'is invalid',
  }));
}

/**
 * Maps any thrown value to problem details (docs/API_SPECIFICATION.md §1).
 * Only `AppError`s and client (4xx) errors expose their message; anything else
 * becomes a generic 500 so stack traces, SQL and internals never reach the client.
 */
export function toProblem(error: unknown, requestId: string): ProblemDetails {
  if (error instanceof AppError) {
    return {
      ...error.extensions,
      type: problemType(error.code),
      title: error.title,
      status: error.status,
      code: error.code,
      ...(error.detail === undefined ? {} : { detail: error.detail }),
      requestId,
    };
  }

  if (isRecord(error) && Array.isArray(error.validation)) {
    const location = typeof error.validationContext === 'string' ? error.validationContext : 'body';
    return {
      type: problemType('VALIDATION_FAILED'),
      title: 'Validation failed',
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: `The request ${location} is invalid.`,
      requestId,
      errors: toFieldErrors(error.validation, location),
    };
  }

  const clientStatus = clientErrorStatus(error);
  if (clientStatus !== undefined) {
    const code = CLIENT_ERROR_CODES[clientStatus] ?? 'BAD_REQUEST';
    const message = isRecord(error) && typeof error.message === 'string' ? error.message : '';
    return {
      type: problemType(code),
      title: statusTitle(clientStatus),
      status: clientStatus,
      code,
      ...(message === '' ? {} : { detail: message }),
      requestId,
      ...(code === 'VALIDATION_FAILED' ? { errors: [] } : {}),
    };
  }

  return {
    type: problemType('INTERNAL'),
    title: statusTitle(500),
    status: 500,
    code: 'INTERNAL',
    detail: 'An unexpected error occurred.',
    requestId,
  };
}

async function errorHandler(app: FastifyInstance): Promise<void> {
  app.setErrorHandler((error, request, reply) => {
    const problem = toProblem(error, request.id);
    if (problem.status >= 500) {
      request.log.error({ err: error, code: problem.code }, 'request failed');
    } else {
      request.log.info({ code: problem.code, status: problem.status }, 'request rejected');
    }
    if (error instanceof AppError) reply.headers(error.headers);
    return reply.status(problem.status).type(PROBLEM_CONTENT_TYPE).send(problem);
  });

  app.setNotFoundHandler((request, reply) => {
    const problem = toProblem(
      new AppError({
        status: 404,
        code: 'NOT_FOUND',
        detail: 'The requested resource does not exist.',
      }),
      request.id,
    );
    return reply.status(404).type(PROBLEM_CONTENT_TYPE).send(problem);
  });
}

/** Problem-details error and not-found handlers for the whole app. */
export const errorHandlerPlugin = fp(errorHandler, { name: 'meetly-error-handler' });
