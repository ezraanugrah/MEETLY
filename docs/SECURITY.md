# Meetly — Security and Privacy

| | |
|---|---|
| Document status | Phase 0 draft, waiting for owner approval |
| Last updated | 2026-12-04 |
| Baselines | OWASP MASVS (mobile), OWASP ASVS level 2 (API), OWASP Password Storage Cheat Sheet, Indonesia's Personal Data Protection Law (UU PDP, UU No. 27/2022) |
| Related | [Architecture](ARCHITECTURE.md) · [API Specification](API_SPECIFICATION.md) · [Database](DATABASE.md) · [Test Plan](TEST_PLAN.md) |

## 1. What we protect and from whom

| Asset | Why it matters |
|---|---|
| Live audio, video and chat | Private conversations |
| Who can enter a meeting | Uninvited people ("meeting bombing") |
| Accounts and sessions | Account takeover, impersonation of a host |
| Personal data (email, name, attendance history) | Privacy and legal duty under UU PDP |
| Server secrets (LiveKit API secret, JWT signing key, database credentials) | Full control of meetings and data |

| Threat | Main controls |
|---|---|
| Guessing or sharing meeting IDs to get in | Waiting room on by default, optional password, lock, rate limits on lookup/join, 9 × 10⁹ ID space |
| Removed participant comes back | `removed_at` blocks rejoin; LiveKit tokens live only 10 minutes and are not re-issued |
| Participant calls host controls | Every host endpoint checks the caller's role in the database; clients never get `roomAdmin` |
| Stolen access token | 15-minute lifetime, TLS only, never logged |
| Stolen refresh token | Rotation with reuse detection revokes the whole session family; stored encrypted on the device and hashed on the server |
| Password database leak | argon2id hashes; no plaintext anywhere |
| Leaked secret in the public GitHub repo | No secrets in code, `.env` ignored, GitHub secret scanning and push protection on |
| Malicious or vulnerable dependency | Lockfiles, pinned versions, Dependabot, CI audit |
| Eavesdropping on the network | TLS for API and signalling, DTLS-SRTP for media, TURN over TLS |

## 2. Secrets management

- **Never hardcode** API keys, secrets, passwords or signing keys in source code, Gradle files, resources or tests.
- Backend reads configuration from environment variables validated at start-up (the process refuses to start when a required variable is missing). `backend/.env` is in `.gitignore`; `backend/.env.example` lists every variable with a dummy value and a comment.
- The Android app holds **no server secret**. It knows only public values: the API base URL, and the Google OAuth web client id (public by design). LiveKit tokens always come from the API.
- Android release signing keys stay outside the repository (local `keystore.properties` ignored by Git, or Play App Signing). CI uses GitHub Actions encrypted secrets.
- The repository is **public**: GitHub secret scanning and push protection must stay enabled (free for public repositories). A leaked secret is rotated immediately, not just deleted from history.
- Separate secrets for development, staging and production. Development values never work against production.

## 3. Authentication and sessions

| Control | Decision |
|---|---|
| Password hashing | argon2id, starting at OWASP's minimum (19 MiB memory, 2 iterations, parallelism 1), tuned on the production server to ~200–300 ms per hash |
| Password rules | 8–128 characters, any characters allowed, checked against a list of common/breached passwords; no forced periodic change (NIST SP 800-63B) |
| Access token | JWT, EdDSA (Ed25519), 15 minutes, `iss`/`aud` checked, algorithm fixed on verification (no `alg: none`, no algorithm switching) |
| Refresh token | 256-bit random, stored as SHA-256 hash, rotated on each use; reuse of an old token revokes the whole family and is logged as a security event |
| Lifetimes | Users 30 days (sliding with rotation); guests 24 hours, not renewable beyond that |
| Web app session | The refresh token is an `HttpOnly`, `SameSite=Strict` cookie on `/v1/auth` (`Secure` in production), set only for requests with `X-Meetly-Client: web`; page scripts never see it, and the access token lives in memory only. Refresh and logout read the cookie only with that header: the API sends no CORS headers, so a page on another site cannot add it (CSRF). The web app never runs two refreshes at once, in a tab or across tabs (Web Locks), so reuse detection does not end a legitimate session ([ADR 032](adr/032-web-app-and-session-cookie.md)) |
| Google sign-in | ID token verified server-side: signature, `aud` = our client id, `iss`, `exp`, `email_verified` |
| Account enumeration | Login and password-reset responses do not reveal whether an email exists; registration does (unavoidable) but is rate-limited |
| Logout | Revokes the refresh token family; "Sign out of all devices" revokes every family. Access tokens are not checked against the database, so one stays valid until it expires (at most 15 minutes) |
| Account linking | Google sign-in links to an existing account with the same email. If that account's email was never verified, its password is removed and its sessions revoked first, so someone who registered the email before its owner cannot keep access (account pre-hijacking) |
| Rate-limit storage | Counters in PostgreSQL keyed by a SHA-256 hash of the IP, email or user id (no raw personal data); behind Vercel the client IP comes from `X-Forwarded-For`, which Vercel overwrites |
| Sensitive actions | Change password and delete account require the current password, or a Google sign-in within the last 10 minutes |
| Brute force | Rate limits in [API §10](API_SPECIFICATION.md#10-rate-limits-initial-values-tuned-after-testing); progressive delay after 5 failed logins per account |

## 4. Authorization

- Authorization lives in backend services, never only in the UI. Each handler loads the caller's `meeting_member` and checks role and state.
- Resource access by id always checks membership (no IDOR): a meeting id that the caller is not a member of returns `404`, not `403`.
- Guests are limited to meeting lookup, join, waiting-room polling, rejoin, refresh and logout.
- LiveKit tokens follow least privilege (see [API §8](API_SPECIFICATION.md#8-livekit-integration-contract)): explicit grants, sources limited to camera and microphone (screen share only when allowed), no admin rights, opaque identities.
- Self-hosted LiveKit does not invalidate an existing token when someone is removed, so tokens live only 10 minutes and the API refuses to issue new ones to removed members. Checked on LiveKit 1.13.11 (2026-12-04): a removed participant's token connected again, with or without `revokeTokenTs` ([ADR 029](adr/029-host-controls.md)). Since task 3.5 the API removes such a participant again as soon as LiveKit's `participant_joined` webhook arrives (checked against LiveKit 1.13.11: within 3 s, [ADR 030](adr/030-livekit-webhooks.md)). LiveKit sends that webhook only for a full connection. A removed member who opens only the signalling socket gets no audio, video or data, but sees the participant list until the token expires (at most 10 minutes).

## 5. Meeting security

| Control | Default |
|---|---|
| Waiting room | **On** for every new meeting |
| Meeting password | Optional; stored as argon2id hash; 5 wrong attempts per caller per 15 min |
| Lock meeting | Host/co-host can block all new joins |
| Remove participant | Immediate disconnect + permanent block for that meeting |
| Mute | Host/co-host can mute others; **nobody can unmute someone else** — they can only ask |
| Participant limit | 10 in the MVP, enforced by the API and by LiveKit's `maxParticipants` |
| Identifiers | Meeting code (10 digits) is separate from the internal UUID and from the LiveKit room name |
| End meeting | Deletes the LiveKit room, so nobody can stay connected after the host ends it |

## 6. Transport and media encryption

- API and LiveKit signalling over HTTPS / WSS only (TLS 1.2+; HSTS on the API domain).
- Media: WebRTC DTLS-SRTP between each device and the LiveKit server. TURN over TLS on port 443 for restrictive networks.
- Honest wording in the app and privacy policy: calls are **encrypted in transit**. They are **not** end-to-end encrypted in the MVP: the media server can technically access media. LiveKit supports end-to-end encryption; it is planned for a later phase (it disables some server features such as recording).
- Android `network_security_config`: cleartext traffic is blocked; only the **debug** build allows cleartext to `10.0.2.2` and `localhost` for the local backend.

## 7. Android app

- Tokens stored in Jetpack DataStore, encrypted with an AES-GCM key held in the Android Keystore (Google Tink). Jetpack Security Crypto is deprecated and not used.
- No tokens, emails or meeting passwords in logs; release builds strip debug logging.
- R8 shrinking and obfuscation in release builds.
- Backups: auth data excluded from cloud backup and device transfer (`dataExtractionRules`).
- Only the launcher activity is exported; deep links are validated and never trigger an action without user confirmation.
- Permissions requested when needed, with an explanation first: camera, microphone, notifications (Android 13+), Bluetooth connect (audio devices). The app works with camera or microphone denied (join muted / video off).
- An ongoing meeting runs in a foreground service with a visible notification (camera/microphone service types), so the user always knows the mic or camera is active.
- No advertising, analytics or tracking SDKs. Crash reporting, if added later, must be approved by the owner and must not send personal data.
- Play Integrity API (device and app attestation) is considered before the public launch.

## 8. Backend

- Every request body, query and path parameter validated with schemas; unknown fields rejected.
- Request body size limit: 64 KB (256 KB for the LiveKit webhook).
- Parameterised queries only, through the ORM; no string-built SQL.
- Security headers (HSTS, `X-Content-Type-Options`, no `X-Powered-By`); CORS closed (the Android app does not need it) until a web client exists.
- Error responses never include stack traces or SQL; details go to logs with the request id.
- Structured logs with redaction of `authorization`, `password`, `token`, `refreshToken`, `idToken`, cookies; IP addresses kept 14 days at most.
- Database: the app connects with a least-privilege role (no DDL); migrations run with a separate role.
- LiveKit webhooks verified by signature over the raw body (JWT from our API key and secret, `sha256` of the body); each event applied once; `401` without a valid signature, `503` on a server without LiveKit settings ([ADR 030](adr/030-livekit-webhooks.md)).
- Scheduled cleanup removes expired guest sessions, refresh tokens and old audit/webhook rows (see [Database §7](DATABASE.md#7-personal-data-inventory-and-retention)). On Vercel it runs through `GET /internal/cleanup`, which needs `Authorization: Bearer $CRON_SECRET` (at least 32 characters in production, compared in constant time; `503` without a secret, `401` otherwise) ([ADR 031](adr/031-cleanup-and-openapi.md)).

## 9. Privacy and legal (UU PDP)

- **Data minimisation:** email, display name, optional avatar URL, meeting metadata and attendance. No phone number, contacts, location, advertising id or device fingerprint.
- **Not stored:** audio, video, chat messages.
- **Transparency:** a privacy policy (Indonesian and English) reachable from the login screen and About; consent captured at registration.
- **User rights:** view and correct profile data, delete account in the app (also required by Google Play), export of personal data on request (manual process in the MVP).
- **Cross-border transfer:** if LiveKit Cloud, the database or the API is hosted outside Indonesia (e.g. Singapore), the privacy policy must say so and the transfer must meet UU PDP requirements. Recorded in [Architecture §8–9](ARCHITECTURE.md#8-media-infrastructure-livekit-cloud-vs-self-hosted).
- **Breach notification:** UU PDP requires notifying affected users and the authority within 3 × 24 hours of discovering a breach; the incident procedure (§12) includes this.
- **Children:** Meetly is not designed for children; the minimum age and any parental-consent requirement are reviewed before the public launch.
- A legal review of the privacy policy and terms is recommended before the public launch; the MVP pilot uses a clearly marked test version.

## 10. Supply chain and repository

- Lockfiles committed (`package-lock.json`, Gradle version catalog with exact versions).
- Dependabot for npm, Gradle and GitHub Actions; CI runs `npm audit --audit-level=high` and fails on high/critical findings.
- GitHub Actions pinned to commit SHAs; workflows get the minimum `permissions`.
- `main` protected: changes through pull requests with passing CI.
- GitHub private vulnerability reporting enabled; `SECURITY` contact in the README.

## 11. Security testing

| When | What |
|---|---|
| Every PR | Unit and integration tests for authorization rules (participant calling host endpoints, guest creating meetings, removed member rejoining, wrong meeting password, expired/reused refresh tokens) |
| Every PR | Dependency audit, secret scanning, Android lint security checks |
| Before the pilot | Manual checklist against OWASP MASVS-L1 and ASVS L2 items in scope; inspection of the release APK for secrets (`apktool`/`jadx`); TLS configuration check of the API and LiveKit domains |
| Before the public launch | Independent review or penetration test (owner's decision; may cost money) |

## 12. Incident response (minimum)

1. Contain: revoke affected secrets/tokens, disable affected endpoints or the LiveKit API key.
2. Assess: what data, which users, since when (logs with request ids, audit events).
3. Notify: affected users and the authority within 3 × 24 hours when personal data is involved (UU PDP).
4. Fix and review: root cause, test that reproduces it, update this document.
