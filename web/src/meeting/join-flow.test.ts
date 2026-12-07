import { DisconnectReason } from 'livekit-client';
import { describe, expect, it } from 'vitest';
import {
  joinAdmitted,
  joinRequest,
  joinWaiting,
  pollAdmitted,
  pollPending,
  problem,
} from '../../test/fixtures';
import { ApiError } from '../api/client';
import { galleryPage } from './gallery-layout';
import { leaveReasonOf, problemOfJoin, stageOfJoin, stageOfPoll } from './join-flow';

describe('join flow', () => {
  it('goes to the room when admitted, else to the waiting room', () => {
    expect(stageOfJoin(joinAdmitted)).toMatchObject({
      kind: 'room',
      admission: { livekit: { token: 'lk-token' }, member: { role: 'participant' } },
    });
    expect(stageOfJoin(joinWaiting)).toEqual({
      kind: 'waiting',
      requestId: joinRequest.id,
      meetingTitle: "Ana Putri's meeting",
      pollAfterMs: 2000,
    });
  });

  it('keeps waiting while pending; follows the host decision', () => {
    expect(stageOfPoll(pollPending)).toBeNull();
    expect(stageOfPoll(pollAdmitted)).toMatchObject({ kind: 'room' });
    const status = (s: typeof joinRequest.status) => ({
      joinRequest: { ...joinRequest, status: s },
    });
    expect(stageOfPoll(status('denied'))).toEqual({ kind: 'denied' });
    expect(stageOfPoll(status('expired'))).toEqual({ kind: 'expired' });
    expect(stageOfPoll(status('cancelled'))).toEqual({ kind: 'prejoin' });
    // Admitted without connection details is not expected: poll again rather than break.
    expect(stageOfPoll(status('admitted'))).toBeNull();
  });

  it('asks for the password when the meeting needs one, and explains other failures', () => {
    const error = (status: number, code: string) => new ApiError(status, problem(status, code));
    expect(problemOfJoin(error(401, 'PASSWORD_REQUIRED'))).toEqual({
      kind: 'password',
      error: null,
    });
    expect(problemOfJoin(error(401, 'PASSWORD_INVALID'))).toEqual({
      kind: 'password',
      error: 'errorPasswordInvalid',
    });
    expect(problemOfJoin(error(410, 'MEETING_ENDED'))).toEqual({
      kind: 'form',
      error: 'errorMeetingEnded',
    });
    expect(problemOfJoin(error(404, 'NOT_FOUND'))).toEqual({
      kind: 'form',
      error: 'errorMeetingNotFound',
    });
    expect(problemOfJoin(new Error('boom'))).toEqual({ kind: 'form', error: 'errorUnexpected' });
  });

  it('explains why the room closed', () => {
    expect(leaveReasonOf(DisconnectReason.CLIENT_INITIATED)).toBe('left');
    expect(leaveReasonOf(DisconnectReason.ROOM_DELETED)).toBe('ended');
    expect(leaveReasonOf(DisconnectReason.PARTICIPANT_REMOVED)).toBe('removed');
    expect(leaveReasonOf(DisconnectReason.SIGNAL_CLOSE)).toBe('disconnected');
    expect(leaveReasonOf(undefined)).toBe('disconnected');
  });
});

describe('galleryPage (Design System §6)', () => {
  it.each([
    [1, 1, 1],
    [2, 2, 1],
    [3, 2, 2],
    [4, 2, 2],
    [5, 3, 2],
    [6, 3, 2],
  ])('%i people → %i × %i', (count, columns, rows) => {
    expect(galleryPage(count)).toMatchObject({ columns, rows, pages: 1, start: 0, end: count });
  });

  it('pages 6 at a time and clamps the page when people leave', () => {
    expect(galleryPage(13, 2)).toMatchObject({ pages: 3, page: 2, start: 12, end: 13, columns: 1 });
    expect(galleryPage(7, 5)).toMatchObject({ pages: 2, page: 1, start: 6, end: 7 });
    expect(galleryPage(0)).toMatchObject({ pages: 1, page: 0, start: 0, end: 0 });
  });
});
