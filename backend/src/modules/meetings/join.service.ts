import { AppError } from '../../lib/errors.js';
import { verifyPassword } from '../../lib/password.js';
import type { AccessClaims } from '../../lib/tokens.js';
import { isUuid } from '../../lib/uuid.js';
import { unauthenticated } from '../auth/auth.service.js';
import type { SessionsRepository } from '../auth/sessions.repository.js';
import type { UsersRepository } from '../auth/users.repository.js';
import {
  type LiveKitCredentials,
  type LiveKitGateway,
  liveKitUnavailable,
} from '../livekit/livekit.gateway.js';
import { RATE_LIMITS, type RateLimiter } from '../rate-limit/rate-limit.service.js';
import type { JoinRequestRecord, JoinRequestsRepository } from './join-requests.repository.js';
import type { LobbyNotifier } from './lobby-notifier.js';
import {
  forbidden,
  joinDenied,
  meetingEnded,
  meetingFull,
  meetingLocked,
  meetingNotFound,
  notFound,
  passwordInvalid,
  passwordRequired,
  removedFromMeeting,
} from './meeting-errors.js';
import type {
  MeetingRecord,
  MeetingsRepository,
  MemberRecord,
  NewMember,
} from './meetings.repository.js';
import { isClosed } from './meetings.service.js';

export type JoinService = ReturnType<typeof createJoinService>;

/** A waiting-room request lasts this long (FR-WAIT-03). */
export const JOIN_REQUEST_LIFETIME_MS = 10 * 60 * 1000;
/** How often the waiting screen asks again. */
export const POLL_AFTER_MS = 2000;
/** After a denial, the same person can ask again this much later (JOIN_DENIED until then). */
export const DENIED_RETRY_AFTER_MS = 5 * 60 * 1000;
/** LiveKit room limits: an unused room closes after 5 minutes; an emptied one after 2 minutes. */
export const ROOM_EMPTY_TIMEOUT_SECONDS = 300;
export const ROOM_DEPARTURE_TIMEOUT_SECONDS = 120;

/** Everything a member needs to connect to the meeting's room. */
export interface Admission {
  meeting: MeetingRecord;
  member: MemberRecord;
  credentials: LiveKitCredentials;
}

export type JoinResult =
  | { status: 'admitted'; admission: Admission }
  | { status: 'waiting'; meeting: MeetingRecord; request: JoinRequestRecord };

export interface PollResult {
  request: JoinRequestRecord;
  /** Present once the request is admitted. */
  admission?: Admission;
}

/** Joining, the waiting room seen by the person waiting, and rejoining (API §6). */
export function createJoinService(deps: {
  meetings: MeetingsRepository;
  joinRequests: JoinRequestsRepository;
  users: UsersRepository;
  sessions: SessionsRepository;
  liveKit: LiveKitGateway;
  rateLimiter: RateLimiter;
  notifyLobby: LobbyNotifier;
  now?: () => Date;
}) {
  const { meetings, joinRequests, users, sessions, liveKit, rateLimiter, notifyLobby } = deps;
  const now = deps.now ?? (() => new Date());

  /** LiveKit failures become `503 LIVEKIT_UNAVAILABLE`; nothing else is hidden. */
  async function media<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw liveKitUnavailable(undefined, error);
    }
  }

  function callerMember(meetingId: string, auth: AccessClaims) {
    return auth.typ === 'user'
      ? meetings.findMemberForUser(meetingId, auth.sub)
      : meetings.findMemberForGuest(meetingId, auth.sub);
  }

  /** Who the caller is in a new membership: the profile (or chosen) name, or the guest name. */
  async function newMemberFor(
    auth: AccessClaims,
    requestedName: string | undefined,
    at: Date,
  ): Promise<NewMember> {
    if (auth.typ === 'user') {
      const user = await users.findById(auth.sub);
      if (!user) throw unauthenticated('This account no longer exists.');
      return { userId: user.id, displayName: requestedName ?? user.displayName };
    }
    const guest = await sessions.findGuest(auth.sub);
    if (!guest || guest.expiresAt <= at) throw unauthenticated('This guest session has ended.');
    return { guestSessionId: guest.id, displayName: guest.displayName };
  }

  /** FR-PASS-01: 5 wrong passwords per meeting and caller in 15 minutes, then 429. */
  async function checkMeetingPassword(
    meeting: MeetingRecord,
    passwordHash: string,
    auth: AccessClaims,
    password: string | undefined,
  ): Promise<void> {
    const hit = [{ rule: RATE_LIMITS.meetingPasswordWrong, subject: `${meeting.id}:${auth.sub}` }];
    await rateLimiter.check(hit);
    // A missing password reveals nothing, so only wrong ones count.
    if (password === undefined) throw passwordRequired();
    if (!(await verifyPassword(password, passwordHash))) {
      await rateLimiter.consume(hit);
      throw passwordInvalid();
    }
  }

  /** Steps 7–8 of API §6: room capacity, the room itself, admission, credentials. */
  async function admit(meeting: MeetingRecord, member: MemberRecord, at: Date): Promise<Admission> {
    const room = meeting.livekitRoomName;
    const connected = await media(() => liveKit.listParticipants(room));
    // The member's own earlier connection is replaced by LiveKit, so it does not count.
    const others = connected.filter((identity) => identity !== member.livekitIdentity);
    if (others.length >= meeting.maxParticipants) throw meetingFull(meeting.maxParticipants);

    await media(() =>
      liveKit.ensureRoom(room, {
        maxParticipants: meeting.maxParticipants,
        emptyTimeoutSeconds: ROOM_EMPTY_TIMEOUT_SECONDS,
        departureTimeoutSeconds: ROOM_DEPARTURE_TIMEOUT_SECONDS,
      }),
    );
    const admitted = member.admittedAt ? member : await meetings.admitMember(member.id, at);
    const credentials = await media(() =>
      liveKit.createToken({
        roomName: room,
        identity: admitted.livekitIdentity,
        name: admitted.displayName,
        attributes: {
          role: admitted.role,
          memberId: admitted.id,
          guest: admitted.userId === null ? 'true' : 'false',
        },
        allowScreenShare: meeting.allowScreenShare,
      }),
    );
    return { meeting, member: admitted, credentials };
  }

  /** The caller's own request, or 404 (also for someone else's). */
  async function ownRequest(auth: AccessClaims, requestId: string): Promise<JoinRequestRecord> {
    if (!isUuid(requestId)) throw notFound('Join request not found.');
    const request = await joinRequests.findById(requestId);
    const mine =
      request &&
      (auth.typ === 'user'
        ? request.member.userId === auth.sub
        : request.member.guestSessionId === auth.sub);
    if (!request || !mine) throw notFound('Join request not found.');
    return request;
  }

  return {
    /**
     * `POST /meetings/join`: the steps of API §6 in order; the first failing rule decides.
     * Members already admitted (and the host) go straight to the room: no lock, password or
     * waiting room again (USER_FLOW §7).
     */
    async join(
      auth: AccessClaims,
      input: { code: string; displayName?: string | undefined; password?: string | undefined },
    ): Promise<JoinResult> {
      const at = now();
      // 1. The meeting exists and is open.
      const meeting = await meetings.findByCode(input.code);
      if (!meeting) throw meetingNotFound();
      if (isClosed(meeting)) throw meetingEnded();

      // 2. The caller's membership; removed members stay out.
      let member = await callerMember(meeting.id, auth);
      if (member?.removedAt) throw removedFromMeeting();

      // 3. Host or already admitted: straight to the room.
      const alreadyIn = member !== null && (member.role === 'host' || member.admittedAt !== null);
      if (!alreadyIn) {
        // 4. Locked.
        if (meeting.locked) throw meetingLocked();
        // 5. Password.
        if (meeting.passwordHash !== null) {
          await checkMeetingPassword(meeting, meeting.passwordHash, auth, input.password);
        }
        member ??= await meetings.createMember(
          meeting.id,
          await newMemberFor(auth, input.displayName, at),
          at,
        );
        // 6. Waiting room.
        if (meeting.waitingRoomEnabled) {
          const latest = await joinRequests.findLatestForMember(member.id);
          if (latest?.status === 'denied' && latest.decidedAt) {
            const waitMs = latest.decidedAt.getTime() + DENIED_RETRY_AFTER_MS - at.getTime();
            if (waitMs > 0) throw joinDenied(Math.ceil(waitMs / 1000));
          }
          const { request, created } = await joinRequests.openPending(
            meeting.id,
            member.id,
            at,
            JOIN_REQUEST_LIFETIME_MS,
          );
          if (created) await notifyLobby(meeting, 'join_request.created', request);
          return { status: 'waiting', meeting, request };
        }
      }
      if (!member) throw new Error('Unreachable: member resolved above');

      // 7–8. Capacity, room, credentials.
      return { status: 'admitted', admission: await admit(meeting, member, at) };
    },

    /** `GET /join-requests/{id}`: the request, plus connection details once admitted. */
    async poll(auth: AccessClaims, requestId: string): Promise<PollResult> {
      const at = now();
      const request = await ownRequest(auth, requestId);
      const meeting = await meetings.findById(request.meetingId);
      if (!meeting) throw notFound('Join request not found.');

      if (request.status === 'pending' && (request.expiresAt <= at || isClosed(meeting))) {
        // Expired, or the meeting ended while waiting (FR-WAIT-03).
        if (isClosed(meeting)) await joinRequests.expireAllPending(meeting.id, at);
        else await joinRequests.expireStale({ requestId }, at);
        return { request: { ...request, status: 'expired', decidedAt: at } };
      }
      if (request.status !== 'admitted') return { request };

      if (isClosed(meeting)) throw meetingEnded();
      const member = await meetings.findMemberById(request.memberId);
      if (!member) throw notFound('Join request not found.');
      if (member.removedAt) throw removedFromMeeting();
      return { request, admission: await admit(meeting, member, at) };
    },

    /** `DELETE /join-requests/{id}`: leave the waiting room. Already decided: nothing to do. */
    async cancel(auth: AccessClaims, requestId: string): Promise<void> {
      const request = await ownRequest(auth, requestId);
      const cancelled = await joinRequests.cancel(request.id, now());
      if (cancelled) {
        const meeting = await meetings.findById(request.meetingId);
        if (meeting) {
          await notifyLobby(meeting, 'join_request.updated', { ...request, status: 'cancelled' });
        }
      }
    },

    /** `POST /meetings/{id}/rejoin`: new credentials for an admitted member (lock does not apply). */
    async rejoin(auth: AccessClaims, meetingId: string): Promise<Admission> {
      const at = now();
      if (!isUuid(meetingId)) throw meetingNotFound();
      const meeting = await meetings.findById(meetingId);
      if (!meeting) throw meetingNotFound();
      const member = await callerMember(meeting.id, auth);
      if (!member) throw meetingNotFound();
      if (isClosed(meeting)) throw meetingEnded();
      if (member.removedAt) throw removedFromMeeting();
      if (member.role !== 'host' && member.admittedAt === null) {
        throw forbidden('Join the meeting first; you were not admitted yet.');
      }
      return admit(meeting, member, at);
    },
  };
}
