# ADR 024 — argon2id from Node's built-in crypto

- **Status:** accepted, implemented in Phase 2 (2026-12-04).
- **Context:** Security §3 requires argon2id (19 MiB, 2 passes, 1 lane at least). The `argon2` npm package is a native addon: it needs a compiler or prebuilt binaries and an install script, which npm 11 blocks by default (`allowScripts`).

## Decision

- Use `crypto.argon2('argon2id', …)` from Node 26 (built in since Node 24.7). Hashes are stored as standard PHC strings: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>` (16-byte salt, 32-byte tag, base64 without padding), so they stay compatible with other argon2 libraries.
- Parameters are read back from each hash, so raising them later does not break old hashes.
- Comparison with `timingSafeEqual`; malformed hashes count as a wrong password.
- A sign-in for an unknown email still checks one (dummy) hash, so response time does not reveal whether an account exists.
- Password rules: 8–128 Unicode code points, any characters, not on the common-password list in `src/lib/common-passwords.ts`.

## Consequences

- About 40–100 ms per hash on the owner's Mac and on Vercel; fine for sign-in and registration.
- The common-password list is small; a k-anonymity breached-password check can replace it later without changing callers.
