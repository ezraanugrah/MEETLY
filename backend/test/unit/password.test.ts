import { describe, expect, it } from 'vitest';
import {
  checkPasswordRules,
  DEFAULT_ARGON2_PARAMS,
  dummyPasswordHash,
  hashPassword,
  verifyPassword,
} from '../../src/lib/password.js';

describe('hashPassword / verifyPassword', () => {
  it('produces an argon2id PHC string with OWASP minimum parameters and a random salt', async () => {
    const first = await hashPassword('correct horse battery');
    const second = await hashPassword('correct horse battery');
    expect(first).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(first).not.toBe(second);
    expect(DEFAULT_ARGON2_PARAMS).toEqual({ memory: 19456, passes: 2, parallelism: 1 });
  });

  it('accepts the right password and refuses a wrong one', async () => {
    const hash = await hashPassword('kopi susu gula aren');
    expect(await verifyPassword('kopi susu gula aren', hash)).toBe(true);
    expect(await verifyPassword('kopi susu gula aren ', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('keeps working with hashes made with other parameters (they are stored in the hash)', async () => {
    const hash = await hashPassword('tuned later', { memory: 8192, passes: 3, parallelism: 1 });
    expect(hash).toContain('$m=8192,t=3,p=1$');
    expect(await verifyPassword('tuned later', hash)).toBe(true);
  });

  it('returns false instead of throwing for malformed hashes', async () => {
    for (const bad of [
      '',
      'plain',
      '$argon2i$v=19$m=1,t=1,p=1$abc$def',
      '$argon2id$v=19$m=0,t=0,p=0$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAA',
    ]) {
      expect(await verifyPassword('anything', bad)).toBe(false);
    }
  });

  it('handles non-ASCII passwords', async () => {
    const hash = await hashPassword('sandi rahasia 🔑 ñ');
    expect(await verifyPassword('sandi rahasia 🔑 ñ', hash)).toBe(true);
  });

  it('has a dummy hash that never matches a typical password', async () => {
    const hash = await dummyPasswordHash();
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await dummyPasswordHash()).toBe(hash);
    expect(await verifyPassword('password123', hash)).toBe(false);
  });
});

describe('checkPasswordRules', () => {
  it('requires 8 to 128 characters, counted as Unicode code points', () => {
    expect(checkPasswordRules('Short7!')).toBe('too_short');
    expect(checkPasswordRules('🔑🔑🔑🔑🔑🔑🔑')).toBe('too_short'); // 7 emoji = 14 UTF-16 units
    expect(checkPasswordRules('🔑🔑🔑🔑🔑🔑🔑🔑')).toBeUndefined();
    expect(checkPasswordRules('a'.repeat(128))).toBeUndefined();
    expect(checkPasswordRules('a'.repeat(129))).toBe('too_long');
  });

  it('refuses common passwords in any letter case', () => {
    expect(checkPasswordRules('password')).toBe('too_common');
    expect(checkPasswordRules('PassWord123')).toBe('too_common');
    expect(checkPasswordRules('12345678')).toBe('too_common');
    expect(checkPasswordRules('Bismillah')).toBe('too_common');
  });

  it('accepts any other characters, including spaces', () => {
    expect(checkPasswordRules('nasi goreng pedas')).toBeUndefined();
  });
});
