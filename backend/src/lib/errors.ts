import { STATUS_CODES } from 'node:http';

/** Base URI of problem `type`s (docs/API_SPECIFICATION.md §1). */
export const PROBLEM_TYPE_BASE = 'https://meetly.app/problems/';

/** Content type of every error response (RFC 9457). */
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** One invalid input field in a `VALIDATION_FAILED` problem. */
export interface FieldError {
  /** Where the field is: body, querystring, params or headers. */
  in: string;
  /** Dot-separated path to the field, e.g. `email` or `participants.0.name`; empty for the whole input. */
  field: string;
  message: string;
}

/** RFC 9457 problem details, extended with Meetly's `code` and `requestId`. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  requestId: string;
  errors?: FieldError[];
  [extension: string]: unknown;
}

/** `MEETING_FULL` → `https://meetly.app/problems/meeting-full`. */
export function problemType(code: string): string {
  return `${PROBLEM_TYPE_BASE}${code.toLowerCase().replaceAll('_', '-')}`;
}

/** Standard reason phrase for an HTTP status, e.g. 404 → "Not Found". */
export function statusTitle(status: number): string {
  return STATUS_CODES[status] ?? 'Error';
}

export interface AppErrorOptions {
  status: number;
  code: string;
  /** Short, human-readable summary; defaults to the HTTP reason phrase. */
  title?: string;
  /** Safe to show to clients (it is sent in the response). */
  detail?: string;
  /** Extra problem members (RFC 9457 extensions), e.g. `checks` on `NOT_READY`. */
  extensions?: Record<string, unknown>;
  /** Response headers to send with the problem, e.g. `Retry-After` or `WWW-Authenticate`. */
  headers?: Record<string, string>;
  cause?: unknown;
}

/**
 * An expected error that maps to a problem-details response.
 * Everything in it is sent to the client, so never put secrets, SQL or stack traces in it.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly extensions: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;

  constructor(options: AppErrorOptions) {
    super(options.detail ?? options.code, { cause: options.cause });
    this.name = 'AppError';
    this.status = options.status;
    this.code = options.code;
    this.title = options.title ?? statusTitle(options.status);
    this.detail = options.detail;
    this.extensions = options.extensions ?? {};
    this.headers = options.headers ?? {};
  }
}

/** `400 VALIDATION_FAILED` for input that passed the schema but breaks a rule, e.g. a past date. */
export function validationFailed(errors: FieldError[], location = 'body'): AppError {
  return new AppError({
    status: 400,
    code: 'VALIDATION_FAILED',
    title: 'Validation failed',
    detail: `The request ${location} is invalid.`,
    extensions: { errors },
  });
}
