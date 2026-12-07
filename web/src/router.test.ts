import { describe, expect, it } from 'vitest';
import { safeNext } from './router';

describe('safeNext', () => {
  it('keeps paths of this site', () => {
    expect(safeNext('/j/1234567890')).toBe('/j/1234567890');
    expect(safeNext('/join?x=1')).toBe('/join?x=1');
  });

  it('refuses other sites and odd forms (no open redirect)', () => {
    for (const next of [
      '//evil.example',
      'https://evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '',
      null,
    ]) {
      expect(safeNext(next)).toBe('/');
    }
  });
});
