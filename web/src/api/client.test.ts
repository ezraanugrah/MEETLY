import { describe, expect, it, vi } from 'vitest';
import { problem, webTokens } from '../../test/fixtures';
import { ApiClient, ApiError, subjectTypeOf } from './client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

/** A fetch that answers from a list of handlers, one per call, and records the requests. */
function fakeFetch(...answers: ((url: string, init: RequestInit) => Response)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const answer = answers.shift();
    if (!answer) throw new Error(`unexpected request ${url}`);
    return answer(url, init);
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

const header = (init: RequestInit, name: string) => (init.headers as Record<string, string>)[name];

describe('ApiClient', () => {
  it('says it is the web app, sends cookies only to its own origin, and the access token', async () => {
    const { fetch, calls } = fakeFetch(() => json(200, { ok: true }));
    const client = new ApiClient({ fetch, locks: undefined });
    client.setTokens(webTokens());
    await client.request('GET', '/me');
    expect(calls[0]?.url).toBe('/v1/me');
    expect(header(calls[0]?.init ?? {}, 'X-Meetly-Client')).toBe('web');
    expect(header(calls[0]?.init ?? {}, 'Authorization')).toMatch(/^Bearer /);
    expect(calls[0]?.init.credentials).toBe('same-origin');
  });

  it('refreshes once on 401 and repeats the request', async () => {
    const { fetch, calls } = fakeFetch(
      () => json(401, problem(401, 'UNAUTHENTICATED')),
      () => json(200, { tokens: webTokens() }),
      () => json(200, { id: 'me' }),
    );
    const client = new ApiClient({ fetch, locks: undefined });
    client.setTokens(webTokens());
    await expect(client.request('GET', '/me')).resolves.toEqual({ id: 'me' });
    expect(calls.map((call) => call.url)).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
    // The refresh sends no token: the API reads the HttpOnly cookie.
    expect(calls[1]?.init.body).toBe('{}');
  });

  it('never runs two refreshes at once (a reused refresh token ends the session)', async () => {
    let release: (response: Response) => void = () => undefined;
    const { fetch, calls } = fakeFetch(
      () => new Promise<Response>((resolve) => (release = resolve)) as unknown as Response,
    );
    const client = new ApiClient({ fetch, locks: undefined });
    const first = client.refresh();
    const second = client.refresh();
    release(json(200, { tokens: webTokens('guest') }));
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(calls).toHaveLength(1);
    expect(client.subjectType).toBe('guest');
  });

  it('runs the refresh inside a Web Lock shared with other tabs', async () => {
    const { fetch } = fakeFetch(() => json(200, { tokens: webTokens() }));
    const names: string[] = [];
    const locks = {
      request: vi.fn(async (name: string, action: () => Promise<unknown>) => {
        names.push(name);
        return action();
      }),
    } as unknown as LockManager;
    const client = new ApiClient({ fetch, locks });
    await client.refresh();
    expect(names).toEqual(['meetly.refresh']);
  });

  it('ends the session when the refresh is refused', async () => {
    const ended = vi.fn();
    const { fetch } = fakeFetch(
      () => json(401, problem(401, 'UNAUTHENTICATED')),
      () => json(401, problem(401, 'UNAUTHENTICATED')),
    );
    const client = new ApiClient({ fetch, locks: undefined, onSessionEnded: ended });
    client.setTokens(webTokens());
    const error = await client.request('GET', '/me').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('UNAUTHENTICATED');
    expect(ended).toHaveBeenCalledOnce();
    expect(client.hasSession).toBe(false);
  });

  it('refreshes before sending when the access token is about to expire', async () => {
    const { fetch, calls } = fakeFetch(
      () => json(200, { tokens: webTokens() }),
      () => json(200, { ok: true }),
    );
    const client = new ApiClient({ fetch, locks: undefined });
    client.setTokens({
      accessToken: 'old',
      accessTokenExpiresAt: new Date(Date.now() + 5_000).toISOString(),
    });
    await client.request('GET', '/me');
    expect(calls.map((call) => call.url)).toEqual(['/v1/auth/refresh', '/v1/me']);
  });

  it('reports problem details, and network failures as NETWORK', async () => {
    const { fetch } = fakeFetch(
      () => json(409, problem(409, 'MEETING_FULL', { detail: 'full' })),
      () => {
        throw new TypeError('Failed to fetch');
      },
    );
    const client = new ApiClient({ fetch, locks: undefined });
    const full = (await client
      .request('POST', '/meetings/join', { auth: false })
      .catch((e) => e)) as ApiError;
    expect([full.status, full.code, full.message]).toEqual([409, 'MEETING_FULL', 'full']);
    const offline = (await client
      .request('GET', '/me', { auth: false })
      .catch((e) => e)) as ApiError;
    expect([offline.status, offline.code]).toEqual([0, 'NETWORK']);
  });

  it('gives field errors of VALIDATION_FAILED by field', () => {
    const error = new ApiError(
      400,
      problem(400, 'VALIDATION_FAILED', {
        errors: [
          { in: 'body', field: 'password', message: 'must be at least 8 characters' },
          { in: 'body', field: '', message: 'whole body' },
        ],
      }),
    );
    expect(error.fieldErrors).toEqual({ password: 'must be at least 8 characters' });
  });
});

describe('subjectTypeOf', () => {
  it('reads typ from the payload, and nothing from malformed tokens', () => {
    expect(subjectTypeOf(webTokens('user').accessToken)).toBe('user');
    expect(subjectTypeOf(webTokens('guest').accessToken)).toBe('guest');
    expect(subjectTypeOf('nonsense')).toBeNull();
    expect(subjectTypeOf('a.e30.c')).toBeNull(); // {} payload
  });
});
