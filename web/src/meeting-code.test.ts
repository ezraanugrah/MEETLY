import { describe, expect, it } from 'vitest';
import { formatMeetingCode, inviteLink, parseMeetingInput } from './meeting-code';

describe('parseMeetingInput', () => {
  it.each([
    ['1234567890', '1234567890'],
    ['123 456 7890', '1234567890'],
    [' 123-456-7890 ', '1234567890'],
    ['https://meetly.example/j/1234567890', '1234567890'],
    ['http://localhost:5173/j/123 456 7890', '1234567890'],
    ['meetly.example/j/1234567890/?ref=chat#x', '1234567890'],
    ['/j/1234567890', '1234567890'],
  ])('%s → %s', (input, code) => {
    expect(parseMeetingInput(input)).toBe(code);
  });

  it.each([
    '',
    '123456789',
    '12345678901',
    '0123456789',
    'abc',
    'https://x/j/12',
    'https://x/m/1234567890',
  ])('rejects %j', (input) => {
    expect(parseMeetingInput(input)).toBeNull();
  });
});

describe('formatMeetingCode and inviteLink', () => {
  it('groups the digits 3 3 4 and builds the /j/ link', () => {
    expect(formatMeetingCode('1234567890')).toBe('123 456 7890');
    expect(formatMeetingCode('oops')).toBe('oops');
    expect(inviteLink('1234567890', 'https://meetly.example')).toBe(
      'https://meetly.example/j/1234567890',
    );
  });
});
