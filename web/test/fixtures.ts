import type {
  GuestSession,
  JoinRequest,
  JoinRequestPoll,
  JoinResponse,
  Meeting,
  User,
  UserSession,
} from '../src/api/types';

// Responses as the API sends them. fixtures.test.ts checks each against backend/openapi.yaml,
// so the web app's types and tests cannot drift from the API without a failing test.

/** A JWT-shaped token whose payload says `typ` (the signature is not checked by the page). */
export function accessToken(typ: 'user' | 'guest'): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'EdDSA', typ: 'at+jwt' })}.${encode({ sub: 'u1', typ, sid: 's1' })}.c2ln`;
}

const inAMinute = () => new Date(Date.now() + 60_000).toISOString();
const inAMonth = () => new Date(Date.now() + 30 * 86_400_000).toISOString();

export const webTokens = (typ: 'user' | 'guest' = 'user') => ({
  accessToken: accessToken(typ),
  accessTokenExpiresAt: inAMinute(),
  refreshTokenExpiresAt: inAMonth(),
});

export const user: User = {
  id: '0193a5b2-7c1d-7e3f-8a9b-0c1d2e3f4a5b',
  email: 'ana@example.com',
  displayName: 'Ana Putri',
  avatarUrl: null,
  hasPassword: true,
  providers: ['password'],
  createdAt: '2026-12-01T08:00:00.000Z',
};

export const userSession = (): UserSession => ({ user, tokens: webTokens('user') });

export const guestSession = (): GuestSession => ({
  guest: {
    id: '0193a5b2-0000-7e3f-8a9b-0c1d2e3f4a5b',
    displayName: 'Tamu Budi',
    expiresAt: inAMonth(),
  },
  tokens: webTokens('guest'),
});

export const meeting: Meeting = {
  id: '0193a5b2-1111-7e3f-8a9b-0c1d2e3f4a5b',
  code: '1234567890',
  title: "Ana Putri's meeting",
  kind: 'instant',
  status: 'upcoming',
  options: {
    waitingRoomEnabled: true,
    passwordSet: false,
    muteOnEntry: false,
    allowScreenShare: true,
    locked: false,
    maxParticipants: 100,
  },
  host: { displayName: 'Ana Putri' },
  myRole: 'host',
};

/** `Meeting` has more fields in the API than the web app reads; these complete it. */
export const meetingResponse = {
  ...meeting,
  scheduledStartAt: null,
  durationMinutes: null,
  startedAt: null,
  endedAt: null,
};

export const joinRequest: JoinRequest = {
  id: '0193a5b2-2222-7e3f-8a9b-0c1d2e3f4a5b',
  status: 'pending',
  displayName: 'Tamu Budi',
  isGuest: true,
  createdAt: '2026-12-07T08:00:00.000Z',
  expiresAt: '2026-12-07T08:10:00.000Z',
};

const admission = {
  meeting: {
    id: meeting.id,
    code: meeting.code,
    title: meeting.title,
    options: { muteOnEntry: false, allowScreenShare: true },
  },
  member: {
    id: '0193a5b2-3333-7e3f-8a9b-0c1d2e3f4a5b',
    role: 'participant' as const,
    livekitIdentity: 'm_0193a5b2-3333-7e3f-8a9b-0c1d2e3f4a5b',
  },
  livekit: { url: 'ws://127.0.0.1:7880', token: 'lk-token', expiresAt: '2026-12-07T08:10:00.000Z' },
};

export const joinAdmitted: JoinResponse = { status: 'admitted', ...admission };

export const joinWaiting: JoinResponse = {
  status: 'waiting',
  meeting: { id: meeting.id, title: meeting.title },
  joinRequest,
  pollAfterMs: 2000,
};

export const pollPending: JoinRequestPoll = { joinRequest, pollAfterMs: 2000 };

export const pollAdmitted: JoinRequestPoll = {
  joinRequest: { ...joinRequest, status: 'admitted' },
  ...admission,
};

export const problem = (status: number, code: string, extra: object = {}) => ({
  type: `https://meetly.app/problems/${code.toLowerCase().replaceAll('_', '-')}`,
  title: 'Error',
  status,
  code,
  requestId: 'req-1',
  ...extra,
});
