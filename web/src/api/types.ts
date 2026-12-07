// Shapes of the API responses the web app reads, from backend/openapi.yaml. Fixtures in
// test/fixtures.ts are checked against that file, so a change there breaks a test here.

export interface Tokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  /** Never sent to the web app: it is in the HttpOnly cookie. */
  refreshToken?: string;
  refreshTokenExpiresAt: string;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  hasPassword: boolean;
  providers: string[];
  createdAt: string;
}

export interface UserSession {
  user: User;
  tokens: Tokens;
}

export interface GuestSession {
  guest: { id: string; displayName: string; expiresAt: string };
  tokens: Tokens;
}

export type MemberRole = 'host' | 'cohost' | 'participant';

export interface Meeting {
  id: string;
  code: string;
  title: string;
  kind: 'instant' | 'scheduled';
  status: 'upcoming' | 'live' | 'ended' | 'cancelled';
  options: {
    waitingRoomEnabled: boolean;
    passwordSet: boolean;
    muteOnEntry: boolean;
    allowScreenShare: boolean;
    locked: boolean;
    maxParticipants: number;
  };
  host: { displayName: string } | null;
  myRole: MemberRole | null;
}

/** What a member needs to connect to the meeting's LiveKit room. */
export interface Admission {
  meeting: {
    id: string;
    code: string;
    title: string;
    options: { muteOnEntry: boolean; allowScreenShare: boolean };
  };
  member: { id: string; role: MemberRole; livekitIdentity: string };
  livekit: { url: string; token: string; expiresAt: string };
}

export type JoinRequestStatus = 'pending' | 'admitted' | 'denied' | 'cancelled' | 'expired';

export interface JoinRequest {
  id: string;
  status: JoinRequestStatus;
  displayName: string;
  isGuest: boolean;
  createdAt: string;
  expiresAt: string;
}

export type JoinResponse =
  | ({ status: 'admitted' } & Admission)
  | {
      status: 'waiting';
      meeting: { id: string; title: string };
      joinRequest: JoinRequest;
      pollAfterMs: number;
    };

/** `GET /join-requests/{id}`: the connection details come with an admitted request. */
export type JoinRequestPoll = { joinRequest: JoinRequest; pollAfterMs?: number } & Partial<
  Omit<Admission, 'meeting'> & { meeting: Admission['meeting'] }
>;

/** RFC 9457 problem details with Meetly's `code` (docs/API_SPECIFICATION.md §1). */
export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  requestId?: string;
  errors?: { in: string; field: string; message: string }[];
  retryAfterSeconds?: number;
  [extension: string]: unknown;
}
