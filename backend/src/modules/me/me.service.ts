import { AppError } from '../../lib/errors.js';
import { verifyPassword } from '../../lib/password.js';
import type { AccessClaims } from '../../lib/tokens.js';
import { RECENT_SIGN_IN_MS, unauthenticated } from '../auth/auth.service.js';
import type { UserRecord, UsersRepository } from '../auth/users.repository.js';

export type MeService = ReturnType<typeof createMeService>;

/** The signed-in user's own account (docs/API_SPECIFICATION.md §4). */
export function createMeService(deps: { users: UsersRepository; now?: () => Date }) {
  const { users } = deps;
  const now = deps.now ?? (() => new Date());

  /** A valid access token can outlive its account by up to 15 minutes: treat that as signed out. */
  async function currentUser(auth: AccessClaims): Promise<UserRecord> {
    const user = await users.findById(auth.sub);
    if (!user) throw unauthenticated('This account no longer exists.');
    return user;
  }

  return {
    get: currentUser,

    async update(
      auth: AccessClaims,
      changes: { displayName?: string; avatarUrl?: string | null },
    ): Promise<UserRecord> {
      if (changes.displayName === undefined && changes.avatarUrl === undefined) {
        return currentUser(auth);
      }
      const user = await users.updateProfile(auth.sub, changes);
      if (!user) throw unauthenticated('This account no longer exists.');
      return user;
    },

    /**
     * Deletes the account (FR-ACC-01) after re-authentication: the current password, or,
     * for accounts without one, a Google sign-in in the last 10 minutes.
     */
    async delete(auth: AccessClaims, input: { password?: string }): Promise<void> {
      const user = await currentUser(auth);
      if (user.passwordHash) {
        if (
          input.password === undefined ||
          !(await verifyPassword(input.password, user.passwordHash))
        ) {
          throw new AppError({
            status: 401,
            code: 'INVALID_CREDENTIALS',
            detail: 'The password is not correct.',
          });
        }
      } else if (now().getTime() - auth.authTime.getTime() > RECENT_SIGN_IN_MS) {
        throw new AppError({
          status: 403,
          code: 'FORBIDDEN',
          detail: 'Sign in with Google again, then delete the account within 10 minutes.',
          extensions: { reason: 'REAUTHENTICATION_REQUIRED' },
        });
      }
      // Phase 3 adds: cancel upcoming meetings, anonymise the name in past ones (Database §7).
      await users.delete(user.id);
    },
  };
}
