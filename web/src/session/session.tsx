import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { ApiClient } from '../api/client';
import { createMeetlyApi, type MeetlyApi } from '../api/meetly-api';
import type { User } from '../api/types';

/**
 * Who is using the app. The access token stays inside the API client (memory only); the
 * refresh token is an HttpOnly cookie the page cannot read (ADR 032). Reloading the page asks
 * the API for a new access token from that cookie.
 */
export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'user'; user: User }
  /** `name` is known in the tab that started the guest session; after a reload it is not. */
  | { status: 'guest'; name: string | null };

interface Session {
  state: SessionState;
  api: MeetlyApi;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  startGuest: (displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** One client for the page, so every caller shares the same refresh (see ApiClient). */
let sharedApi: MeetlyApi | undefined;
function defaultApi(): MeetlyApi {
  sharedApi ??= createMeetlyApi(new ApiClient());
  return sharedApi;
}

export function SessionProvider({
  children,
  api = defaultApi(),
  initialState,
}: {
  children: ReactNode;
  api?: MeetlyApi;
  /** Tests start from a known state instead of asking the API. */
  initialState?: SessionState;
}) {
  const [state, setState] = useState<SessionState>(initialState ?? { status: 'loading' });

  useEffect(() => {
    api.client.onSessionEnded = () => setState({ status: 'signedOut' });
    return () => {
      api.client.onSessionEnded = undefined;
    };
  }, [api]);

  useEffect(() => {
    if (initialState) return;
    let active = true;
    restore(api).then((restored) => {
      if (active) setState(restored);
    });
    return () => {
      active = false;
    };
  }, [api, initialState]);

  const session = useMemo<Session>(
    () => ({
      state,
      api,
      async signIn(email, password) {
        const user = await api.login(email, password);
        setState({ status: 'user', user });
      },
      async register(email, password, displayName) {
        const user = await api.register(email, password, displayName);
        setState({ status: 'user', user });
      },
      async startGuest(displayName) {
        const guest = await api.startGuest(displayName);
        setState({ status: 'guest', name: guest.displayName });
      },
      async signOut() {
        try {
          await api.logout();
        } finally {
          setState({ status: 'signedOut' });
        }
      },
    }),
    [state, api],
  );

  return <SessionContext value={session}>{children}</SessionContext>;
}

async function restore(api: MeetlyApi): Promise<SessionState> {
  try {
    if (!(await api.client.refresh())) return { status: 'signedOut' };
    if (api.client.subjectType === 'guest') return { status: 'guest', name: null };
    return { status: 'user', user: await api.me() };
  } catch {
    // API unreachable: start signed out; signing in again works once it is back.
    return { status: 'signedOut' };
  }
}

export function useSession(): Session {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession outside SessionProvider');
  return context;
}
