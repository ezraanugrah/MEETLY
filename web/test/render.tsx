import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { ApiClient } from '../src/api/client';
import { createMeetlyApi } from '../src/api/meetly-api';
import { I18nProvider, type Language } from '../src/i18n/i18n';
import { SessionProvider, type SessionState } from '../src/session/session';

type Handler = (body: unknown) => { status: number; body?: unknown };

/** An API whose endpoints answer from `routes` (`'POST /meetings/join'`); records the calls. */
export function fakeApi(routes: Record<string, Handler | Handler[]>) {
  const calls: { route: string; body: unknown; headers: Record<string, string> }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${String(input).replace(/^\/v1/, '')}`;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ route, body, headers: init.headers as Record<string, string> });
    const entry = routes[route];
    const handler = Array.isArray(entry) ? entry.shift() : entry;
    if (!handler) throw new Error(`no fake for ${route}`);
    const answer = handler(body);
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  const api = createMeetlyApi(
    new ApiClient({ fetch: fetch as unknown as typeof globalThis.fetch, locks: undefined }),
  );
  return { api, calls };
}

export function renderWith(
  ui: ReactNode,
  {
    api,
    state = { status: 'signedOut' },
    language = 'en',
  }: { api: ReturnType<typeof fakeApi>['api']; state?: SessionState; language?: Language },
) {
  return render(
    <I18nProvider language={language}>
      <SessionProvider api={api} initialState={state}>
        {ui}
      </SessionProvider>
    </I18nProvider>,
  );
}
