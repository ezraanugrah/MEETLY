import type { Problem, Tokens } from './types';

/**
 * The web app's API client (ADR 032).
 * - Same origin: `/v1` is served by the API (proxied by Vite in development).
 * - Every request says `X-Meetly-Client: web`, so the API keeps the refresh token in an
 *   HttpOnly cookie and the page only ever holds the short-lived access token, in memory.
 * - A 401 refreshes once and retries. Refreshes never run twice at a time, in this tab or across
 *   tabs (Web Locks): the API treats a refresh token used twice as stolen and ends the session.
 */

export const WEB_CLIENT_HEADER = { 'X-Meetly-Client': 'web' } as const;

/** A failed request: `status` 0 and code `NETWORK` when the API could not be reached. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: Problem;

  constructor(status: number, problem: Problem) {
    super(problem.detail ?? problem.title ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = problem.code ?? (status === 0 ? 'NETWORK' : 'UNEXPECTED');
    this.problem = problem;
  }

  /** Field → message, for forms (`VALIDATION_FAILED`). */
  get fieldErrors(): Record<string, string> {
    return Object.fromEntries(
      (this.problem.errors ?? [])
        .filter((error) => error.field !== '')
        .map((error) => [error.field, error.message]),
    );
  }
}

export type SubjectType = 'user' | 'guest';

interface RequestOptions {
  body?: unknown;
  /** Send the access token (default). Sign-in calls pass false. */
  auth?: boolean;
  signal?: AbortSignal;
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Called when the session ended (refresh refused): the app shows the signed-out state. */
  onSessionEnded?: () => void;
  locks?: Pick<LockManager, 'request'> | undefined;
  now?: () => number;
}

/** Refresh this long before the access token expires, so a request never races its expiry. */
const EXPIRY_MARGIN_MS = 30_000;

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly locks: Pick<LockManager, 'request'> | undefined;
  private readonly now: () => number;
  onSessionEnded: (() => void) | undefined;

  private accessToken: string | null = null;
  private accessExpiresAt = 0;
  private refreshing: Promise<boolean> | null = null;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? '/v1';
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.locks = 'locks' in options ? options.locks : globalThis.navigator?.locks;
    this.now = options.now ?? Date.now;
    this.onSessionEnded = options.onSessionEnded;
  }

  /** Who the access token is for, read from its payload (the API checks it; this is display only). */
  get subjectType(): SubjectType | null {
    return this.accessToken ? subjectTypeOf(this.accessToken) : null;
  }

  get hasSession(): boolean {
    return this.accessToken !== null;
  }

  /** Keeps the access token of a sign-in or refresh response. */
  setTokens(tokens: Pick<Tokens, 'accessToken' | 'accessTokenExpiresAt'>): void {
    this.accessToken = tokens.accessToken;
    this.accessExpiresAt = Date.parse(tokens.accessTokenExpiresAt);
  }

  clearTokens(): void {
    this.accessToken = null;
    this.accessExpiresAt = 0;
  }

  /**
   * Gets a fresh access token from the refresh cookie. Resolves false when there is no session
   * (no cookie, expired or revoked); throws ApiError on network or server errors.
   */
  refresh(): Promise<boolean> {
    this.refreshing ??= this.withRefreshLock(() => this.doRefresh()).finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const auth = options.auth ?? true;
    if (auth && this.accessToken !== null && this.now() > this.accessExpiresAt - EXPIRY_MARGIN_MS) {
      await this.refreshOrEnd();
    }
    const response = await this.send(method, path, options, auth);
    if (response.status === 401 && auth && this.accessToken !== null) {
      // Expired or revoked access token: one refresh, then the same request again.
      if (!(await this.refreshOrEnd())) throw await errorOf(response);
      return parse<T>(await this.send(method, path, options, auth));
    }
    return parse<T>(response);
  }

  private async refreshOrEnd(): Promise<boolean> {
    const ok = await this.refresh();
    if (!ok) this.onSessionEnded?.();
    return ok;
  }

  private async doRefresh(): Promise<boolean> {
    const response = await this.send('POST', '/auth/refresh', { body: {} }, false);
    if (response.status === 401) {
      this.clearTokens();
      return false;
    }
    const { tokens } = await parse<{ tokens: Tokens }>(response);
    this.setTokens(tokens);
    return true;
  }

  private withRefreshLock(action: () => Promise<boolean>): Promise<boolean> {
    if (!this.locks) return action();
    return this.locks.request('meetly.refresh', action) as Promise<boolean>;
  }

  private async send(
    method: string,
    path: string,
    options: RequestOptions,
    auth: boolean,
  ): Promise<Response> {
    const headers: Record<string, string> = { ...WEB_CLIENT_HEADER, Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
    try {
      return await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: options.body === undefined ? null : JSON.stringify(options.body),
        credentials: 'same-origin',
        signal: options.signal ?? null,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError(0, { code: 'NETWORK', detail: String(error) });
    }
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await errorOf(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function errorOf(response: Response): Promise<ApiError> {
  let problem: Problem = {};
  try {
    problem = (await response.json()) as Problem;
  } catch {
    // A proxy's HTML error page, or no body: the status still tells what happened.
  }
  return new ApiError(response.status, problem);
}

/** `typ` of a Meetly access token's payload: `user` or `guest`. */
export function subjectTypeOf(accessToken: string): SubjectType | null {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const typ = (JSON.parse(json) as { typ?: unknown }).typ;
    return typ === 'user' || typ === 'guest' ? typ : null;
  } catch {
    return null;
  }
}
