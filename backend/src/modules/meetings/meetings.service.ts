import { validationFailed } from '../../lib/errors.js';
import type { Language } from '../../lib/language.js';
import { hashPassword as defaultHashPassword } from '../../lib/password.js';
import type { AccessClaims } from '../../lib/tokens.js';
import { isUuid } from '../../lib/uuid.js';
import { unauthenticated } from '../auth/auth.service.js';
import type { UsersRepository } from '../auth/users.repository.js';
import type { JoinRequestsRepository } from './join-requests.repository.js';
import { type RandomInt, withUniqueCode } from './meeting-code.js';
import { forbidden, meetingEnded, meetingNotFound, notFound } from './meeting-errors.js';
import type {
  ListCursor,
  MeetingChanges,
  MeetingKind,
  MeetingListItem,
  MeetingRecord,
  MeetingScope,
  MeetingStatus,
  MeetingsRepository,
  MemberRecord,
  MemberRole,
} from './meetings.repository.js';
import type { MembersRepository } from './members.repository.js';

export type MeetingsService = ReturnType<typeof createMeetingsService>;

/** A meeting with the caller's role in it, which is what the API returns. */
export interface MeetingView {
  meeting: MeetingRecord;
  myRole: MemberRole | null;
}

export interface CreateMeetingInput {
  kind: MeetingKind;
  title?: string | undefined;
  scheduledStartAt?: Date | undefined;
  durationMinutes?: number | undefined;
  options: {
    waitingRoomEnabled: boolean;
    password?: string | undefined;
    muteOnEntry: boolean;
    allowScreenShare: boolean;
  };
}

export interface UpdateMeetingInput {
  title?: string | undefined;
  scheduledStartAt?: Date | undefined;
  durationMinutes?: number | undefined;
  options?:
    | {
        waitingRoomEnabled?: boolean | undefined;
        password?: string | null | undefined;
        muteOnEntry?: boolean | undefined;
        allowScreenShare?: boolean | undefined;
        locked?: boolean | undefined;
      }
    | undefined;
}

/** Default length of a scheduled meeting when the request gives none. */
export const DEFAULT_SCHEDULED_MINUTES = 60;
/** A start time this far in the past is still accepted (clock differences between devices). */
const START_TIME_GRACE_MS = 60_000;
/** Meetings can be scheduled up to a year ahead. */
const MAX_SCHEDULE_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

/** "Rapat {name}" / "{name}'s meeting", cut to the 100-character title limit. */
export function defaultMeetingTitle(displayName: string, language: Language): string {
  const title = language === 'id' ? `Rapat ${displayName}` : `${displayName}'s meeting`;
  return title.slice(0, 100);
}

export const isClosed = (meeting: MeetingRecord) =>
  meeting.status === 'ended' || meeting.status === 'cancelled';

/** Visible to a user: they created it, or they are an admitted member (or the host) and not removed. */
export function canSee(
  meeting: MeetingRecord,
  member: MemberRecord | null,
  userId: string,
): boolean {
  if (
    member &&
    member.removedAt === null &&
    (member.admittedAt !== null || member.role === 'host')
  ) {
    return true;
  }
  return meeting.hostUserId === userId;
}

/** Meetings: create, list, read, change, cancel, look up (docs/API_SPECIFICATION.md §5). */
export function createMeetingsService(deps: {
  meetings: MeetingsRepository;
  joinRequests: JoinRequestsRepository;
  /** Audit rows for locking and unlocking (a host control, API §7). */
  members: MembersRepository;
  users: UsersRepository;
  now?: () => Date;
  random?: RandomInt;
  hashPassword?: (password: string) => Promise<string>;
}) {
  const { meetings, joinRequests, members, users } = deps;
  const now = deps.now ?? (() => new Date());
  const hashPassword = deps.hashPassword ?? defaultHashPassword;

  function checkStartTime(start: Date, at: Date): void {
    if (start.getTime() < at.getTime() - START_TIME_GRACE_MS) {
      throw validationFailed([
        { in: 'body', field: 'scheduledStartAt', message: 'must not be in the past' },
      ]);
    }
    if (start.getTime() > at.getTime() + MAX_SCHEDULE_AHEAD_MS) {
      throw validationFailed([
        { in: 'body', field: 'scheduledStartAt', message: 'must be within one year' },
      ]);
    }
  }

  /** The meeting and the caller's membership, or 404 when the caller may not see it. */
  async function visibleMeeting(
    auth: AccessClaims,
    meetingId: string,
  ): Promise<{ meeting: MeetingRecord; member: MemberRecord | null }> {
    if (!isUuid(meetingId)) throw notFound('Meeting not found.');
    const meeting = await meetings.findById(meetingId);
    if (!meeting) throw notFound('Meeting not found.');
    const member = await meetings.findMemberForUser(meeting.id, auth.sub);
    if (!canSee(meeting, member, auth.sub)) throw notFound('Meeting not found.');
    return { meeting, member: member?.removedAt === null ? member : null };
  }

  return {
    /** Creates a meeting; the caller becomes its host (FR-MEET-01, FR-MEET-07). */
    async create(
      auth: AccessClaims,
      input: CreateMeetingInput,
      language: Language,
    ): Promise<MeetingView> {
      const at = now();
      const user = await users.findById(auth.sub);
      if (!user) throw unauthenticated('This account no longer exists.');

      let scheduledStartAt: Date | null = null;
      let durationMinutes: number | null = input.durationMinutes ?? null;
      if (input.kind === 'scheduled') {
        if (!input.scheduledStartAt) {
          throw validationFailed([
            {
              in: 'body',
              field: 'scheduledStartAt',
              message: 'is required for a scheduled meeting',
            },
          ]);
        }
        checkStartTime(input.scheduledStartAt, at);
        scheduledStartAt = input.scheduledStartAt;
        durationMinutes ??= DEFAULT_SCHEDULED_MINUTES;
      } else if (input.scheduledStartAt) {
        throw validationFailed([
          { in: 'body', field: 'scheduledStartAt', message: 'is only for scheduled meetings' },
        ]);
      }

      const passwordHash =
        input.options.password === undefined ? null : await hashPassword(input.options.password);
      const { meeting } = await withUniqueCode(
        (code) =>
          meetings.createWithHost(code, {
            title: input.title ?? defaultMeetingTitle(user.displayName, language),
            kind: input.kind,
            scheduledStartAt,
            durationMinutes,
            waitingRoomEnabled: input.options.waitingRoomEnabled,
            passwordHash,
            muteOnEntry: input.options.muteOnEntry,
            allowScreenShare: input.options.allowScreenShare,
            host: { userId: user.id, displayName: user.displayName },
            now: at,
          }),
        deps.random,
      );
      return { meeting, myRole: 'host' };
    },

    /** Meetings the user created or joined (FR-MEET-09). */
    list(
      auth: AccessClaims,
      scope: MeetingScope,
      limit: number,
      after: ListCursor | null,
    ): Promise<{ items: MeetingListItem[]; nextCursor: ListCursor | null }> {
      return meetings.listForUser(auth.sub, scope, limit, after);
    },

    async get(auth: AccessClaims, meetingId: string): Promise<MeetingView> {
      const { meeting, member } = await visibleMeeting(auth, meetingId);
      return { meeting, myRole: member?.role ?? null };
    },

    /** Host: every field. Co-host: `options.locked` only (FR-HOST-05, FR-HOST-07). */
    async update(
      auth: AccessClaims,
      meetingId: string,
      input: UpdateMeetingInput,
    ): Promise<MeetingView> {
      const { meeting, member } = await visibleMeeting(auth, meetingId);
      const role = member?.role;
      if (role !== 'host' && role !== 'cohost') {
        throw forbidden('Only the host can change this meeting.');
      }
      const options = input.options ?? {};
      if (role === 'cohost') {
        const onlyLock =
          input.title === undefined &&
          input.scheduledStartAt === undefined &&
          input.durationMinutes === undefined &&
          Object.entries(options).every(([key, value]) => key === 'locked' || value === undefined);
        if (!onlyLock) throw forbidden('A co-host can only lock or unlock the meeting.');
      }
      if (isClosed(meeting)) throw meetingEnded();

      if (input.scheduledStartAt !== undefined) {
        if (meeting.kind !== 'scheduled' || meeting.status !== 'upcoming') {
          throw validationFailed([
            {
              in: 'body',
              field: 'scheduledStartAt',
              message: 'only an upcoming scheduled meeting can be moved',
            },
          ]);
        }
        checkStartTime(input.scheduledStartAt, now());
      }

      const changes: MeetingChanges = {
        title: input.title,
        scheduledStartAt: input.scheduledStartAt,
        durationMinutes: input.durationMinutes,
        waitingRoomEnabled: options.waitingRoomEnabled,
        muteOnEntry: options.muteOnEntry,
        allowScreenShare: options.allowScreenShare,
        locked: options.locked,
      };
      if (options.password === null) changes.passwordHash = null;
      else if (options.password !== undefined) {
        changes.passwordHash = await hashPassword(options.password);
      }
      const updated = await meetings.updateOpen(meeting.id, changes);
      if (!updated) throw meetingEnded();
      if (member && updated.locked !== meeting.locked) {
        await members.audit(
          meeting.id,
          {
            actorMemberId: member.id,
            action: updated.locked ? 'meeting.locked' : 'meeting.unlocked',
          },
          null,
        );
      }
      // FR-WAIT-04: turning the waiting room off lets everyone who is waiting in.
      if (meeting.waitingRoomEnabled && updated.waitingRoomEnabled === false && member) {
        await joinRequests.admitAll(meeting.id, now(), null, {
          actorMemberId: member.id,
          action: 'join_request.admitted_all',
          data: { reason: 'waiting_room_off' },
        });
      }
      return { meeting: updated, myRole: role };
    },

    /** Host only, while the meeting has not started (FR-MEET-08). */
    async cancel(auth: AccessClaims, meetingId: string): Promise<MeetingView> {
      const { meeting, member } = await visibleMeeting(auth, meetingId);
      if (member?.role !== 'host') throw forbidden('Only the host can cancel this meeting.');
      if (meeting.status !== 'upcoming') throw meetingEnded();
      const cancelled = await meetings.cancelUpcoming(meeting.id, now());
      if (!cancelled) throw meetingEnded();
      return { meeting: cancelled, myRole: 'host' };
    },

    /** What a joiner needs to know before joining (FR-MEET-04). */
    async lookup(
      code: string,
    ): Promise<{ code: string; status: MeetingStatus; requiresPassword: boolean }> {
      const meeting = await meetings.findByCode(code);
      if (!meeting) throw meetingNotFound();
      return {
        code: meeting.code,
        status: meeting.status,
        requiresPassword: meeting.passwordHash !== null,
      };
    },
  };
}
