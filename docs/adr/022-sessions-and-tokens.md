# ADR 022 — Sessions and tokens

- **Status:** accepted, implemented in Phase 2 (2026-12-04). Implements ADR 006.
- **Context:** the Android app (and later the laptop web app) must stay signed in for 30 days, guests for 24 hours, and a stolen refresh token must not give lasting access. The API runs on serverless functions with a remote PostgreSQL, so every database round trip costs latency.

## Decision

- **Access token:** JWT signed with Ed25519 (`EdDSA`) through `jose`, 15 minutes, header `typ: at+jwt` and `kid` (JWK thumbprint, ready for key rotation). Claims `sub`, `typ` (`user`/`guest`), `sid` (session family), `auth_time`, `iss`, `aud`, `iat`, `exp`. Verification pins the algorithm, issuer, audience and type. Not checked against the database.
- **Refresh token:** `rt_` + 256 random bits. Only its SHA-256 is stored (`refresh_tokens.token_hash`). Each use rotates it in one transaction: the old row is claimed with a conditional update (`revoked_at IS NULL AND replaced_by_id IS NULL`) and linked to the new row.
- **Reuse detection:** presenting a token that was already rotated (or losing the race to a parallel refresh with the same token) revokes the whole family and logs a `refresh_token_reuse` event with ids only. The app serialises its refreshes, so a legitimate client never races itself.
- **Lifetimes:** users 30 days, sliding with each rotation; guests end with their guest session (24 hours), never extended.
- **`auth_time`** is copied through rotations (`refresh_tokens.authenticated_at`), so "signed in with Google in the last 10 minutes" (delete account) is checked from the token itself.
- **Key:** `JWT_PRIVATE_KEY` (PKCS#8 PEM) from the environment, one per environment, generated with `npm run keys:jwt`. Tests generate a fresh key per run.

## Consequences

- Sign-out stops the refresh token at once, but an access token stays usable until it expires (≤ 15 min). Endpoints that read the account (`/me`) treat a deleted account as `401`.
- Rotating the signing key signs everyone out within 15 minutes unless both keys are accepted for a while (`kid` makes that possible later).
