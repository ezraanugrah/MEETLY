import { AppError } from '../../lib/errors.js';

// Problem details used by the meeting services (docs/API_SPECIFICATION.md §1).

export const notFound = (detail = 'Not found.') =>
  new AppError({ status: 404, code: 'NOT_FOUND', detail });

export const meetingNotFound = () =>
  new AppError({
    status: 404,
    code: 'MEETING_NOT_FOUND',
    title: 'Meeting not found',
    detail: 'No meeting has this ID.',
  });

export const forbidden = (detail: string) =>
  new AppError({ status: 403, code: 'FORBIDDEN', detail });

export const meetingEnded = () =>
  new AppError({
    status: 410,
    code: 'MEETING_ENDED',
    title: 'Meeting has ended',
    detail: 'This meeting has ended or was cancelled.',
  });

export const removedFromMeeting = () =>
  new AppError({
    status: 403,
    code: 'REMOVED_FROM_MEETING',
    title: 'Removed from the meeting',
    detail: 'The host removed you from this meeting.',
  });

export const meetingLocked = () =>
  new AppError({
    status: 423,
    code: 'MEETING_LOCKED',
    title: 'Meeting is locked',
    detail: 'The host locked this meeting.',
  });

/** No `WWW-Authenticate` header: the access token is fine, the meeting password is not. */
export const passwordRequired = () =>
  new AppError({
    status: 401,
    code: 'PASSWORD_REQUIRED',
    title: 'Meeting password required',
    detail: 'This meeting needs a password.',
  });

export const passwordInvalid = () =>
  new AppError({
    status: 401,
    code: 'PASSWORD_INVALID',
    title: 'Wrong meeting password',
    detail: 'The meeting password is not correct.',
  });

export const meetingFull = (maxParticipants: number) =>
  new AppError({
    status: 409,
    code: 'MEETING_FULL',
    title: 'Meeting is full',
    detail: `This meeting already has ${maxParticipants} participants.`,
    extensions: { maxParticipants },
  });

export const joinDenied = (retryAfterSeconds: number) =>
  new AppError({
    status: 403,
    code: 'JOIN_DENIED',
    title: 'Not admitted',
    detail: 'The host did not let you in.',
    extensions: { retryAfterSeconds },
  });
