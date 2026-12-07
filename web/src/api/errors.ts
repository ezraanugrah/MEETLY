import type { MessageKey } from '../i18n/en';
import { ApiError } from './client';

/** The text to show for a failed request (codes: docs/API_SPECIFICATION.md §1). */
export function errorMessageKey(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'errorUnexpected';
  switch (error.code) {
    case 'NETWORK':
      return 'errorNetwork';
    case 'INVALID_CREDENTIALS':
      return 'errorInvalidCredentials';
    case 'EMAIL_TAKEN':
      return 'errorEmailTaken';
    case 'RATE_LIMITED':
      return 'errorRateLimited';
    case 'VALIDATION_FAILED':
    case 'BAD_REQUEST':
      return 'errorValidation';
    case 'UNAUTHENTICATED':
      return 'errorUnauthenticated';
    case 'FORBIDDEN':
      return 'errorForbidden';
    case 'NOT_CONFIGURED':
      return 'errorNotConfigured';
    case 'MEETING_NOT_FOUND':
      return 'errorMeetingNotFound';
    case 'MEETING_ENDED':
      return 'errorMeetingEnded';
    case 'MEETING_LOCKED':
      return 'errorMeetingLocked';
    case 'MEETING_FULL':
      return 'errorMeetingFull';
    case 'PASSWORD_INVALID':
      return 'errorPasswordInvalid';
    case 'REMOVED_FROM_MEETING':
      return 'errorRemoved';
    case 'JOIN_DENIED':
      return 'errorJoinDenied';
    case 'LIVEKIT_UNAVAILABLE':
      return 'errorLiveKitUnavailable';
    default:
      return 'errorUnexpected';
  }
}

/** A field message from the API (`must be at least 8 characters`) as one of ours. */
export function fieldMessageKey(field: string, message: string): MessageKey {
  if (field === 'email') return 'fieldInvalidEmail';
  if (field === 'password' || field === 'newPassword') {
    if (message.includes('too common')) return 'fieldPasswordTooCommon';
    if (message.includes('at least')) return 'fieldPasswordTooShort';
    if (message.includes('at most')) return 'fieldPasswordTooLong';
  }
  if (field === 'displayName' && message.includes('60')) return 'fieldNameTooLong';
  return 'fieldCheck';
}
