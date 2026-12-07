import type { MessageKey } from '../i18n/en';

// Checks before a form is sent, the same rules as the API (docs/SRS.md, FR-AUTH).

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type FieldErrors<F extends string> = Partial<Record<F, MessageKey>>;

export function checkEmail(email: string): MessageKey | undefined {
  if (email.trim() === '') return 'fieldRequired';
  return EMAIL.test(email.trim()) ? undefined : 'fieldInvalidEmail';
}

export function checkNewPassword(password: string): MessageKey | undefined {
  if (password === '') return 'fieldRequired';
  const length = [...password].length;
  if (length < 8) return 'fieldPasswordTooShort';
  if (length > 128) return 'fieldPasswordTooLong';
  return undefined;
}

export function checkDisplayName(name: string): MessageKey | undefined {
  if (name.trim() === '') return 'fieldRequired';
  return [...name.trim()].length > 60 ? 'fieldNameTooLong' : undefined;
}

export const hasErrors = (errors: Record<string, unknown>) =>
  Object.values(errors).some((value) => value !== undefined);
