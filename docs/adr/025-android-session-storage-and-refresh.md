# ADR 025 — Android session storage and token refresh

- **Status:** accepted, implemented in Phase 2 task 2.2 (2026-12-04).
- **Context:** The app keeps the session from [ADR 022](022-sessions-and-tokens.md) (15-minute access token, rotating refresh token) between launches (FR-AUTH-04). The refresh token is a bearer secret: if two requests use the same one, the server treats it as theft and ends the whole session. `EncryptedSharedPreferences` (Jetpack Security) is deprecated.

## Decision

**Storage (`:core:datastore`)**
- One DataStore file, `session.enc`, holds the whole session (tokens, expiry times, the signed-in user) as JSON, sealed with Tink AES-256-GCM. The associated data is `meetly-session-v1`.
- Tink's keyset is itself encrypted by an Android Keystore master key (`AndroidKeysetManager`, key `meetly_session_master_key`).
- If the file cannot be decrypted (key lost after a restore, or a damaged file), it reads as *signed out*. The app does not crash. Backups are off (`allowBackup=false`, data-extraction rules exclude everything), so the file never reaches a device without its key.

**Network (`:core:network`)**
- An OkHttp interceptor adds `Authorization: Bearer …` to every call except those marked `@Public` (register, login, guest, refresh). It reads the Retrofit `Invocation` tag to find the mark.
- An OkHttp `Authenticator` handles `401`:
  - It refreshes only when the response carries `WWW-Authenticate: Bearer`, which the server sends only for a missing, invalid or expired access token ([API §1](../API_SPECIFICATION.md)). Other `401`s, such as a wrong current password, go back to the caller unchanged.
  - Refreshes are serialised behind one lock. A request that waited and finds a newer access token in the store retries with it, so parallel `401`s share one refresh.
  - The refresh is a blocking `Call.execute()` on a separate client with no authenticator. It does not use a suspend call. A suspend call goes through the shared dispatcher (5 requests per host). With 5 requests waiting inside the authenticator, the refresh could never start, and the app hung (reproduced in a test with 8 parallel requests).
  - If the server refuses the refresh token (`401`), the stored session is cleared and the app returns to sign-in. Network errors keep the session.
- Each request is retried at most once after a refresh.

**Data (`:core:data`)**
- Repositories turn problem details into a typed `AppError` (by `code`, never by English text). The UI turns `AppError` into English or Indonesian strings (`:core:ui`).
- Sign out is best effort: the local session is always cleared, even offline. *Sign out of all devices* and *delete account* clear it only after the server confirms.

## Consequences

- Tests run real Tink with an in-memory key (the Keystore exists only on devices) and OkHttp's `MockWebServer`.
- The access token is also kept in the encrypted file, so the first call after launch needs no refresh.
- A refresh blocks one OkHttp thread for up to the client timeouts (15–20 s). That is fine for the few calls this app makes.

## Alternatives considered

- `EncryptedSharedPreferences`: deprecated.
- A suspend refresh inside the authenticator: risks the dispatcher deadlock described above.
- Refresh on every `401`: wastes a token rotation on wrong-password answers.
- Refresh before expiry on a timer: more moving parts; the `401` path is still needed.
