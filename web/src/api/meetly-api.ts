import type { ApiClient } from './client';
import type {
  GuestSession,
  JoinRequest,
  JoinRequestPoll,
  JoinResponse,
  Meeting,
  User,
  UserSession,
} from './types';

const DEVICE_LABEL = 'Web browser';

/** The endpoints the web app uses (docs/API_SPECIFICATION.md), on top of the client. */
export function createMeetlyApi(client: ApiClient) {
  const path = encodeURIComponent;
  return {
    client,

    async login(email: string, password: string): Promise<User> {
      const session = await client.request<UserSession>('POST', '/auth/login', {
        auth: false,
        body: { email, password, deviceLabel: DEVICE_LABEL },
      });
      client.setTokens(session.tokens);
      return session.user;
    },

    async register(email: string, password: string, displayName: string): Promise<User> {
      const session = await client.request<UserSession>('POST', '/auth/register', {
        auth: false,
        body: { email, password, displayName, deviceLabel: DEVICE_LABEL },
      });
      client.setTokens(session.tokens);
      return session.user;
    },

    async startGuest(displayName: string): Promise<GuestSession['guest']> {
      const session = await client.request<GuestSession>('POST', '/auth/guest', {
        auth: false,
        body: { displayName },
      });
      client.setTokens(session.tokens);
      return session.guest;
    },

    /** Ends this browser's session on the server and clears the cookie; local state always. */
    async logout(): Promise<void> {
      try {
        if (client.hasSession) await client.request<void>('POST', '/auth/logout', { body: {} });
      } finally {
        client.clearTokens();
      }
    },

    me: () => client.request<User>('GET', '/me'),

    createInstantMeeting: () =>
      client.request<Meeting>('POST', '/meetings', { body: { kind: 'instant' } }),

    join: (code: string, extra: { displayName?: string; password?: string } = {}) =>
      client.request<JoinResponse>('POST', '/meetings/join', { body: { code, ...extra } }),

    pollJoinRequest: (requestId: string, signal?: AbortSignal) =>
      client.request<JoinRequestPoll>('GET', `/join-requests/${path(requestId)}`, {
        ...(signal ? { signal } : {}),
      }),

    cancelJoinRequest: (requestId: string) =>
      client.request<void>('DELETE', `/join-requests/${path(requestId)}`),

    listJoinRequests: (meetingId: string) =>
      client.request<{ items: JoinRequest[] }>('GET', `/meetings/${path(meetingId)}/join-requests`),

    admit: (meetingId: string, requestId: string) =>
      client.request<unknown>(
        'POST',
        `/meetings/${path(meetingId)}/join-requests/${path(requestId)}/admit`,
      ),

    deny: (meetingId: string, requestId: string) =>
      client.request<unknown>(
        'POST',
        `/meetings/${path(meetingId)}/join-requests/${path(requestId)}/deny`,
      ),

    endMeeting: (meetingId: string) =>
      client.request<void>('POST', `/meetings/${path(meetingId)}/end`),
  };
}

export type MeetlyApi = ReturnType<typeof createMeetlyApi>;
