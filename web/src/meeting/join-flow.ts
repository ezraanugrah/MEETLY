import { DisconnectReason } from 'livekit-client';
import { ApiError } from '../api/client';
import { errorMessageKey } from '../api/errors';
import type { Admission, JoinRequestPoll, JoinResponse } from '../api/types';
import type { MessageKey } from '../i18n/en';

// The steps of joining a meeting (docs/USER_FLOW.md): pre-join → (waiting room) → room → after.

export type LeaveReason = 'left' | 'ended' | 'removed' | 'disconnected';

export type JoinStage =
  | { kind: 'prejoin' }
  | { kind: 'waiting'; requestId: string; meetingTitle: string; pollAfterMs: number }
  | { kind: 'room'; admission: Admission }
  | { kind: 'denied' }
  | { kind: 'expired' }
  | { kind: 'after'; reason: LeaveReason };

/** The stage after `POST /meetings/join` answered. */
export function stageOfJoin(response: JoinResponse): JoinStage {
  if (response.status === 'admitted') {
    const { meeting, member, livekit } = response;
    return { kind: 'room', admission: { meeting, member, livekit } };
  }
  return {
    kind: 'waiting',
    requestId: response.joinRequest.id,
    meetingTitle: response.meeting.title,
    pollAfterMs: response.pollAfterMs,
  };
}

/** The stage after a waiting-room poll; `null` while still waiting. */
export function stageOfPoll(poll: JoinRequestPoll): JoinStage | null {
  switch (poll.joinRequest.status) {
    case 'pending':
      return null;
    case 'admitted': {
      const { meeting, member, livekit } = poll;
      if (!meeting || !member || !livekit) return null; // not expected: poll again
      return { kind: 'room', admission: { meeting, member, livekit } };
    }
    case 'denied':
      return { kind: 'denied' };
    case 'expired':
      return { kind: 'expired' };
    case 'cancelled':
      return { kind: 'prejoin' };
  }
}

/** What the pre-join page shows for a failed join. */
export type JoinProblem =
  | { kind: 'password'; error: MessageKey | null }
  | { kind: 'form'; error: MessageKey };

export function problemOfJoin(error: unknown): JoinProblem {
  if (error instanceof ApiError) {
    if (error.code === 'PASSWORD_REQUIRED') return { kind: 'password', error: null };
    if (error.code === 'PASSWORD_INVALID') {
      return { kind: 'password', error: 'errorPasswordInvalid' };
    }
    if (error.code === 'NOT_FOUND') return { kind: 'form', error: 'errorMeetingNotFound' };
  }
  return { kind: 'form', error: errorMessageKey(error) };
}

/** Why LiveKit closed the connection, as a reason we explain. */
export function leaveReasonOf(reason: DisconnectReason | undefined): LeaveReason {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
      return 'left';
    case DisconnectReason.PARTICIPANT_REMOVED:
      return 'removed';
    // The host ended the meeting: the API deletes the room.
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return 'ended';
    default:
      return 'disconnected';
  }
}
