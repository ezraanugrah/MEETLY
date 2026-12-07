# Meetly — API Specification (v1)

| | |
|---|---|
| Document status | Approved with Phase 0; auth and account endpoints (§3–4) implemented in Phase 2 |
| Last updated | 2026-12-04 |
| Base URL | `https://<api-domain>/v1` (development: `http://10.0.2.2:3000/v1` from the Android emulator) |
| Format | JSON over HTTPS, UTF-8, `camelCase` fields, ISO-8601 UTC timestamps |
| Related | [Database](DATABASE.md) · [Security](SECURITY.md) · [User Flow](USER_FLOW.md) · [Architecture](ARCHITECTURE.md) |

The Meetly API manages accounts, meetings, membership and host controls, and issues **LiveKit access tokens**. Audio, video and chat never pass through this API: they go directly between the app and the LiveKit server. A machine-readable OpenAPI 3.1 file, [`backend/openapi.yaml`](../backend/openapi.yaml), is generated from the same schemas the server validates with (`npm run openapi`, task 3.6). Contract tests keep this document, the OpenAPI file and the code in sync: every response in the backend tests is checked against the file ([ADR 031](adr/031-cleanup-and-openapi.md)).

## 1. Conventions

### Authentication
- `Authorization: Bearer <accessToken>` on every endpoint except those marked **public**.
- Access token: JWT signed with EdDSA (Ed25519), header `typ: at+jwt` with a `kid`, lifetime **15 minutes**. Claims: `sub` (user id or guest session id), `typ` (`user` | `guest`), `sid` (session family id), `auth_time` (when the person last signed in with a password or Google in this session; kept across refreshes), `iss`, `aud`, `iat`, `exp`. A token stays valid until it expires, even after sign-out (at most 15 minutes); the refresh token stops working at once.
- A missing or invalid access token answers `401 UNAUTHENTICATED` with `WWW-Authenticate: Bearer`; a guest calling a user-only endpoint gets `403 FORBIDDEN`.
- Refresh token: opaque random 256-bit string, lifetime **30 days** for users and **24 hours** for guests, rotated on every use. Reuse of an old refresh token revokes the whole family (see [Security](SECURITY.md#3-authentication-and-sessions)).
- Guests can only use: meeting lookup, join, join-request polling, rejoin, refresh, logout.
- **Web app** ([ADR 032](adr/032-web-app-and-session-cookie.md)): requests carry `X-Meetly-Client: web`. With it, register, login, Google, guest and refresh set the refresh token as a cookie instead of returning it: `meetly_rt`, `HttpOnly`, `SameSite=Strict`, `Path=/v1/auth`, `Secure` in production, `Max-Age` until it expires. `tokens.refreshToken` is then absent. Refresh and logout take the token from the body when there is one; otherwise they read the cookie, and only with that header (CSRF protection: the API allows no cross-origin requests, so another site cannot send it). Logout clears the cookie. Without the header nothing changes (the Android flow).

### Errors — RFC 9457 problem details

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://meetly.app/problems/meeting-full",
  "title": "Meeting is full",
  "status": 409,
  "code": "MEETING_FULL",
  "detail": "This meeting already has 10 participants.",
  "requestId": "01JD9V…"
}
```

The app shows its own translated message based on `code`; `detail` is for logs and developers.

| `code` | HTTP | Meaning |
|---|---|---|
| `VALIDATION_FAILED` | 400 | Body or query is invalid; `errors[]` lists fields |
| `UNAUTHENTICATED` | 401 | Missing, expired or invalid access token |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `PASSWORD_REQUIRED` / `PASSWORD_INVALID` | 401 | Meeting password missing / wrong |
| `FORBIDDEN` | 403 | Authenticated but not allowed (e.g. guest creating a meeting, participant using host controls) |
| `REMOVED_FROM_MEETING` | 403 | The host removed this member; rejoin blocked |
| `JOIN_DENIED` | 403 | The host denied the waiting-room request |
| `NOT_FOUND` / `MEETING_NOT_FOUND` | 404 | Resource does not exist or is not visible to the caller |
| `EMAIL_TAKEN` | 409 | Registration with an existing email |
| `MEETING_FULL` | 409 | Participant limit reached |
| `MEETING_ENDED` | 410 | Meeting ended or cancelled |
| `MEETING_LOCKED` | 423 | Host locked the meeting |
| `RATE_LIMITED` | 429 | Too many requests; `Retry-After` header set, and `retryAfterSeconds` in the body |
| `LIVEKIT_UNAVAILABLE` | 503 | Media server unreachable |
| `SERVICE_UNAVAILABLE` | 503 | Temporary failure, e.g. no free meeting ID after 5 tries; retry after `Retry-After` |
| `NOT_READY` | 503 | `/readyz`: a dependency (database, or LiveKit when configured) is not reachable; `checks` lists each one |
| `NOT_CONFIGURED` | 503 | The server's environment is invalid (e.g. `DATABASE_URL` missing on Vercel); details only in server logs |
| `INTERNAL` | 500 | Unexpected error (details only in server logs) |

### Other conventions
- Every response carries `X-Request-Id`; the app logs it with errors.
- Lists use cursor pagination: `?limit=20&cursor=<opaque>` → `{ "items": [...], "nextCursor": "…" | null }`.
- Join is safe to retry: a repeated call reuses the caller's membership and pending waiting-room request instead of creating new ones. The app does not retry create-meeting automatically.
- Clients must ignore unknown fields in responses. The server refuses unknown fields in request bodies (`400 VALIDATION_FAILED`), so a typo such as `displayname` is not silently dropped. Breaking changes go to `/v2`.
- Meeting codes are accepted as `1234567890`, `123 456 7890` or `123-456-7890` and returned as `"1234567890"`; the app formats them for display.

## 2. Shared objects

```jsonc
// User
{ "id": "0193…", "email": "ezra@example.com", "displayName": "Ezra Pratama",
  "avatarUrl": null, "hasPassword": true, "providers": ["google"], "createdAt": "2026-12-04T03:00:00Z" }

// Guest
{ "id": "0193…", "displayName": "Tamu Rapat", "expiresAt": "2026-12-05T03:00:00Z" }

// Tokens
{ "accessToken": "eyJ…", "accessTokenExpiresAt": "…", "refreshToken": "rt_…", "refreshTokenExpiresAt": "…" }

// Meeting (the same for every member; `host` is null while nobody is host; `myRole` is null
// for the creator after they stopped being a member)
{ "id": "0193…", "code": "1234567890", "title": "Team Sync",
  "kind": "instant", "status": "live",
  "scheduledStartAt": null, "durationMinutes": null, "startedAt": "…", "endedAt": null,
  "options": { "waitingRoomEnabled": true, "passwordSet": true, "muteOnEntry": false,
               "allowScreenShare": true, "locked": false, "maxParticipants": 10 },
  "host": { "displayName": "Ezra Pratama" }, "myRole": "host" }

// Member (`admittedAt` is null only for a host who has not joined yet)
{ "id": "0193…", "displayName": "Alya Salsabila", "role": "cohost", "isGuest": false,
  "livekitIdentity": "m_0193…", "admittedAt": "…" }

// JoinRequest
{ "id": "0193…", "status": "pending", "displayName": "Rizky Hidayat", "isGuest": true,
  "createdAt": "…", "expiresAt": "…" }

// LiveKitCredentials
{ "url": "wss://<livekit-host>", "token": "eyJ…", "expiresAt": "…" }
```

## 3. Auth endpoints

| Method & path | Auth | Body | Success | Errors |
|---|---|---|---|---|
| `POST /auth/register` | public | `{ email, password, displayName }` | `201 { user, tokens }` | `VALIDATION_FAILED`, `EMAIL_TAKEN`, `RATE_LIMITED` |
| `POST /auth/login` | public | `{ email, password, deviceLabel? }` | `200 { user, tokens }` | `INVALID_CREDENTIALS`, `RATE_LIMITED` |
| `POST /auth/google` | public | `{ idToken, deviceLabel? }` | `200 { user, tokens, isNewUser }` | `INVALID_CREDENTIALS` (token not valid for our client id), `RATE_LIMITED` |
| `POST /auth/guest` | public | `{ displayName }` | `201 { guest, tokens }` | `VALIDATION_FAILED`, `RATE_LIMITED` |
| `POST /auth/refresh` | public | `{ refreshToken }`, or `{}` with the web app's cookie (§1) | `200 { tokens }` | `UNAUTHENTICATED` (missing, expired, revoked or reused) |
| `POST /auth/logout` | user/guest | `{ refreshToken }`, or `{}` with the web app's cookie (§1) | `204` (clears the web cookie) | — |
| `POST /auth/logout-all` | user | — | `204` — revokes every session of the user | — |
| `POST /auth/password/change` | user | `{ currentPassword, newPassword }` | `204` — revokes other sessions | `INVALID_CREDENTIALS` |
| `POST /auth/password/forgot` *(Should)* | public | `{ email }` | `202` always (no account enumeration) | `RATE_LIMITED` |
| `POST /auth/password/reset` *(Should)* | public | `{ token, newPassword }` | `204` — revokes all sessions | `UNAUTHENTICATED` (bad/expired token) |

Google sign-in: the app gets an ID token through Android Credential Manager; the server verifies signature (RS256, Google's keys), `aud` (one of our OAuth client ids, `GOOGLE_CLIENT_IDS`), `iss`, expiry and `email_verified`, then links by `sub`. An existing email/password account with the same email is linked automatically; if that account's email was never verified, its password is removed and its sessions are revoked (whoever registered the email before its owner loses access). Without `GOOGLE_CLIENT_IDS` the endpoint answers `503 NOT_CONFIGURED`.

Registration and password change check the password rules ([Security §3](SECURITY.md#3-authentication-and-sessions)); a broken rule answers `400 VALIDATION_FAILED` with `errors: [{ "in": "body", "field": "password" | "newPassword", "message": … }]`. `POST /auth/password/change` answers `403 FORBIDDEN` for an account without a password (Google only).

## 4. Account endpoints

| Method & path | Auth | Body | Success | Errors |
|---|---|---|---|---|
| `GET /me` | user | — | `200 User` | — |
| `PATCH /me` | user | `{ displayName?, avatarUrl? }` | `200 User` | `VALIDATION_FAILED` |
| `DELETE /me` | user | `{ password? }` (required if the account has a password; Google-only accounts must have signed in within 10 min) | `204` | `INVALID_CREDENTIALS`, `FORBIDDEN` with `reason: "REAUTHENTICATION_REQUIRED"` |

An access token whose account was deleted answers `401 UNAUTHENTICATED` on these endpoints. `avatarUrl` must be an `https` URL (or `null` to clear it).

## 5. Meeting endpoints

| Method & path | Auth | Body / query | Success | Errors |
|---|---|---|---|---|
| `POST /meetings` | user | `{ kind: "instant" \| "scheduled", title?, scheduledStartAt?, durationMinutes?, options: { waitingRoomEnabled, password?, muteOnEntry, allowScreenShare } }` | `201 Meeting` (caller becomes host) | `VALIDATION_FAILED`, `FORBIDDEN` (guest) |
| `GET /meetings` | user | `?scope=upcoming\|past&limit&cursor` | `200 { items: Meeting[], nextCursor }` — meetings the user hosts or joined | — |
| `GET /meetings/{meetingId}` | member | — | `200 Meeting` | `NOT_FOUND` |
| `PATCH /meetings/{meetingId}` | host (co-host: `locked` only) | `{ title?, scheduledStartAt?, durationMinutes?, options?: { waitingRoomEnabled?, password? (null removes), muteOnEntry?, allowScreenShare?, locked? } }` | `200 Meeting` | `FORBIDDEN`, `MEETING_ENDED` |
| `POST /meetings/{meetingId}/cancel` | host | — | `200 Meeting` (status `cancelled`) | `FORBIDDEN`, `MEETING_ENDED` (already live/ended) |
| `POST /meetings/lookup` | user/guest | `{ code }` | `200 { code, status, requiresPassword }` | `MEETING_NOT_FOUND`, `RATE_LIMITED` |

Title defaults: meetings without a title get "Rapat {displayName}" / "{displayName}'s meeting" in the creator's language (`Accept-Language`).

Rules (implemented in task 3.1, [ADR 026](adr/026-meetings-data-model.md)):
- **Create.** `options` and each of its fields are optional. The defaults are waiting room on, no password, mute on entry off, screen share allowed.
  - `password` is 4–64 characters, kept as typed and stored as argon2id. It never appears in a response.
  - `scheduled` needs `scheduledStartAt`: ISO 8601 with a time zone, at most 1 minute in the past, at most 366 days ahead.
  - `durationMinutes` is 5–1440. It defaults to 60 for scheduled meetings.
  - `instant` refuses `scheduledStartAt`.
- **Who sees a meeting** (`GET`, and the list): its creator, and members who were admitted or are host and were not removed. Anyone else gets `404 NOT_FOUND`, the same answer as for an id that does not exist.
- **List.** `upcoming` holds upcoming and live meetings, sorted by start time ascending (an instant meeting starts at its creation). `past` holds ended and cancelled meetings, newest end first. `limit` is 1–50 (default 20). `cursor` is opaque.
- **Change.**
  - `PATCH` with only `scheduledStartAt`/`durationMinutes` moves an upcoming scheduled meeting; other meetings get `400`.
  - A co-host may send only `options.locked`; any other field gets `403`.
  - A participant gets `403`.
  - An ended or cancelled meeting gets `410 MEETING_ENDED`.
- **Cancel.** Works only while the status is `upcoming`. It sets `endedAt`, and pending waiting-room requests become `expired`.
- **Lookup.** Answers for every status, including `ended` and `cancelled`. It is rate-limited (§10).

## 6. Joining

### `POST /meetings/join` — user or guest

```jsonc
// request
{ "code": "123 456 7890", "displayName": "Rizky", "password": "••••••" }
```

`displayName` is optional for users (defaults to their profile name) and ignored for guests (the guest session name is used).

Server steps, in order — the first failing rule decides the response:

1. Find the meeting by code → `MEETING_NOT_FOUND`; status `ended`/`cancelled` → `MEETING_ENDED`.
2. Find or create the caller's `meeting_member`; if `removed_at` is set → `REMOVED_FROM_MEETING`.
3. Host of the meeting → skip to step 7.
4. `locked` → `MEETING_LOCKED`.
5. Password set and wrong/missing → `PASSWORD_REQUIRED` / `PASSWORD_INVALID` (counted for rate limiting).
6. Waiting room on and member not yet admitted → create a pending join request, notify hosts and co-hosts over LiveKit (topic `meetly.lobby`), return **202**.
7. Room already has `maxParticipants` connected → `MEETING_FULL`.
8. Ensure the LiveKit room exists (`createRoom` with `maxParticipants`, `emptyTimeout`, `departureTimeout`), mark member admitted, return **200** with LiveKit credentials.

```jsonc
// 200 OK — connect now
{ "status": "admitted",
  "meeting": { "id": "…", "code": "1234567890", "title": "Team Sync", "options": { "muteOnEntry": false, "allowScreenShare": true } },
  "member": { "id": "…", "role": "participant", "livekitIdentity": "m_0193…" },
  "livekit": { "url": "wss://…", "token": "eyJ…", "expiresAt": "…" } }

// 202 Accepted — wait
{ "status": "waiting",
  "meeting": { "id": "…", "title": "Team Sync" },
  "joinRequest": { "id": "…", "status": "pending", "expiresAt": "…" },
  "pollAfterMs": 2000 }
```

Implemented in task 3.2 ([ADR 027](adr/027-join-flow-details.md)):
- **Already in.** The host and members admitted earlier skip steps 4–6 (lock, password, waiting room) and go straight to step 7. Removed members are always refused (step 2).
- **Membership.** It is created after steps 4–5 pass, so failed guesses leave no rows. Its display name is set then and does not change on later joins.
- **Password (step 5).** A missing password answers `PASSWORD_REQUIRED` and is not counted. Each wrong one is counted. After 5 wrong in 15 minutes, every attempt by that caller for that meeting gets `429 RATE_LIMITED`, even with the right password.
- **Denied.** After a host denies a request, the same person gets `403 JOIN_DENIED` with `retryAfterSeconds` for 5 minutes. After that, a new request is created.
- **202 response.** `joinRequest` is the full JoinRequest object (§2).
- **Same person, many calls.** Repeated or parallel joins reuse one membership and one pending request.
- **Room (step 8).** Created with `maxParticipants`, `emptyTimeout` 300 s and `departureTimeout` 120 s.
- **LiveKit unavailable.** If LiveKit cannot be reached, or the server has no LiveKit settings yet, the answer is `503 LIVEKIT_UNAVAILABLE` with `Retry-After`. The member is then not marked admitted.

### Waiting-room polling (owner of the request only)

| Method & path | Success |
|---|---|
| `GET /join-requests/{requestId}` | `200 { joinRequest, livekit? }` — `livekit` present only when `status = admitted` (and the room has space; otherwise `409 MEETING_FULL`) |
| `DELETE /join-requests/{requestId}` | `204` — cancels a pending request |

The app polls every 2 s (honouring `pollAfterMs` and `Retry-After`) and stops when the status is final. Server-sent events may replace polling later without changing the resource.

- **While pending,** the response also carries `pollAfterMs`.
- **Once admitted,** it carries `meeting`, `member` and `livekit`, exactly as in a `200` join. It answers `410 MEETING_ENDED` if the meeting ended, `403 REMOVED_FROM_MEETING` if the person was removed, and `409 MEETING_FULL` if the room has no place.
- **Expiry.** A pending request past its 10 minutes, or in a meeting that ended, is answered (and stored) as `expired`.
- **Cancel.** `DELETE` on a request that is no longer pending changes nothing and still answers `204`.
- **Privacy.** Another person's request answers `404 NOT_FOUND`.

### `POST /meetings/{meetingId}/rejoin` — admitted member

Returns new LiveKit credentials for a member who was admitted earlier in this meeting and was not removed (after a full disconnect, app restart or expired token). Same errors as join steps 1, 2, 4 (lock does **not** block an already admitted member) and 7. Someone who is not a member gets `404 MEETING_NOT_FOUND`; a member who was never admitted gets `403 FORBIDDEN`. The response is the same as a `200` join.

## 7. Host controls

All require the caller to be **host or co-host** of the meeting unless marked *host only*. Every successful call writes an `audit_events` row.

| Method & path | Body | Effect | Notes |
|---|---|---|---|
| `GET /meetings/{id}/join-requests?status=pending` | — | List waiting people | |
| `POST /meetings/{id}/join-requests/{requestId}/admit` | — | Admit one | |
| `POST /meetings/{id}/join-requests/{requestId}/deny` | — | Deny one | |
| `POST /meetings/{id}/join-requests/admit-all` | — | Admit all pending (up to free capacity) | Returns admitted and still-pending counts |
| `GET /meetings/{id}/members` | — | Members with roles | Live mic/camera state comes from LiveKit on the device |
| `POST /meetings/{id}/members/{memberId}/mute` | `{ source: "microphone" \| "camera" }` | Server mutes that published track | Cannot target the host; co-hosts cannot target co-hosts |
| `POST /meetings/{id}/mute-all` | `{ source: "microphone" }` | Mute every participant's mic except host and co-hosts | |
| `POST /meetings/{id}/members/{memberId}/ask-unmute` | `{ source }` | Sends a prompt to that participant (topic `meetly.control`) | Nobody can be unmuted by someone else |
| `POST /meetings/{id}/members/{memberId}/remove` | — | Disconnects the participant and blocks rejoin | |
| `PATCH /meetings/{id}/members/{memberId}` *(host only)* | `{ role: "cohost" \| "participant" }` | Change role; LiveKit participant attributes updated so every device shows the new badge | |
| `POST /meetings/{id}/transfer-host` *(host only)* | `{ memberId }` | Caller becomes co-host, target becomes host | |
| `POST /meetings/{id}/end` *(host only)* | — | Deletes the LiveKit room (everyone disconnected), status `ended` | |

Locking and unlocking use `PATCH /meetings/{id}` with `{ "options": { "locked": true } }`.

Host controls (implemented in task 3.4, [ADR 029](adr/029-host-controls.md)):
- **Who may act on whom.**
  - Mute, ask to unmute and remove work only on someone ranked below the caller (host > co-host > participant). Nobody can target the host or themselves; co-hosts cannot target co-hosts.
  - Guests can never become co-host or host (`403`).
  - Targets must be in the meeting: admitted and not removed. Anyone else, someone still waiting, or another meeting's member is `404`.
  - Everything on an ended or cancelled meeting answers `410`.
- **Responses.**
  - Members list: `{ items: Member[] }`. Order: host, co-hosts, then by arrival.
  - Mute: `{ tracksMuted }` (0 when nothing of that source is published or the person is not connected).
  - Mute all: `{ participantsMuted }`. Body `{ "source": "microphone" }` only; guests included, host and co-hosts excluded.
  - Ask to unmute, remove and end: `204`.
  - Role change: the `Member`.
  - Transfer host: `{ host, previousHost }`.
- **Failures.**
  - The database changes first, so removed members and ended meetings get no new tokens.
  - If LiveKit then fails, remove and end answer `503 LIVEKIT_UNAVAILABLE` and are safe to repeat.
  - Badge updates after a role change or transfer are best effort. The change stands; new tokens carry the role.
- **Audit events.**
  - `participant.muted`, `participants.muted_all`, `participant.asked_to_unmute`, `participant.removed`.
  - `member.role_changed` (`from`, `to`), `meeting.host_transferred`, `meeting.ended`.
  - `meeting.locked` / `meeting.unlocked`.
  - Written only when the action takes effect.
- **Old tokens:** LiveKit 1.13.11 does not revoke a removed participant's token. When they connect with it, the `participant_joined` webhook removes them again (task 3.5, [ADR 030](adr/030-livekit-webhooks.md)).

Waiting-room endpoints (implemented in task 3.2):
- **Responses.**
  - The list answers `{ items: JoinRequest[] }`, oldest first.
  - Admit and deny answer `{ joinRequest }`. Repeating a decision, or deciding on a request that is cancelled or expired, returns its current state and writes nothing.
  - Admit-all answers `{ admitted, pending }`.
- **Who may call.** Guests and participants get `403 FORBIDDEN`. People who cannot see the meeting get `404 NOT_FOUND`. A request of another meeting is `404`. Admit, deny and admit-all on an ended meeting get `410`.
- **Rate limit.** Host controls are limited to 60 per minute per member.
- **Audit events.** `join_request.admitted`, `join_request.denied` and `join_request.admitted_all` (with counts).
- **Waiting room turned off.** `PATCH` with `waitingRoomEnabled: false` admits everyone waiting (FR-WAIT-04).

## 8. LiveKit integration contract

### Access token issued by the API

| Field | Value |
|---|---|
| `identity` | `member.livekitIdentity` (`m_<memberId>`) — never the user id or email |
| `name` | Member display name |
| `ttl` | 10 minutes (only needed to connect; LiveKit refreshes tokens for connected participants) |
| `attributes` | `{ "role": "host" \| "cohost" \| "participant", "memberId": "…", "guest": "true" \| "false" }` |
| Grants | `roomJoin: true`, `room: meeting.livekitRoomName`, `canSubscribe: true`, `canPublish: true`, `canPublishData: true`, `canPublishSources: ["camera", "microphone"]` (+ `"screen_share"` when the meeting allows it), `canUpdateOwnMetadata: false`, `roomAdmin: false`, `hidden: false` |

All grants are set explicitly because LiveKit grants permissions that a token leaves out. Clients never receive `roomAdmin`; host actions always go through this API, which calls the LiveKit server API with the API secret.

*Implementation (task 3.3, [ADR 028](adr/028-livekit-gateway-and-tokens.md)):* the token also sets `canSubscribeMetrics`, `roomCreate`, `roomList`, `roomRecord`, `ingressAdmin`, `recorder` and `agent` to `false`. `livekit.expiresAt` in join responses is the token's own `exp`. A server without LiveKit settings answers `503 LIVEKIT_UNAVAILABLE` wherever credentials would be returned.

### Data topics on the LiveKit connection

| Topic | Direction | Payload |
|---|---|---|
| `lk.chat` | participant → everyone, or → one identity (private) | LiveKit text stream (chat). Compatible with LiveKit's own chat components, which helps testing with the LiveKit web example |
| `meetly.lobby` | API → host and co-hosts | `{ "type": "join_request.created" \| "join_request.updated", "joinRequest": JoinRequest }` |
| `meetly.control` | API → one participant | `{ "type": "ask_unmute", "source": "microphone" }` |

Removal and meeting end are signalled by LiveKit's own disconnect reasons (participant removed / room deleted); the app maps them to translated messages.

### Webhook — `POST /webhooks/livekit` (public, signed)

- Verified with the LiveKit SDK's `WebhookReceiver` against the raw request body (`Content-Type: application/webhook+json`) and the `Authorization` header; invalid signature → `401`.
- Idempotent through `livekit_webhook_events` (duplicate ids return `200` without side effects).
- Handled events:

| Event | Action |
|---|---|
| `room_started` | Meeting `upcoming → live`, set `started_at` |
| `room_finished` | Meeting `→ ended`, set `ended_at`, expire pending join requests |
| `participant_joined` | Insert `participant_sessions` row |
| `participant_left`, `participant_connection_aborted` | Set `left_at`; if the host left without ending, promote a co-host (see [User Flow §6](USER_FLOW.md#leaving-as-host)) |
| `track_published`, `track_unpublished` | Ignored in the MVP |

*Implementation (task 3.5, [ADR 030](adr/030-livekit-webhooks.md)):*
- **Answers:**
  - `200 { "outcome": "handled" | "duplicate" }`.
  - `401 UNAUTHENTICATED` for a missing or wrong signature.
  - `503 LIVEKIT_UNAVAILABLE` on a server without LiveKit settings.
  - Body limit 256 KiB.
  - If applying an event fails, the error is answered and the event id released, so the next delivery applies it.
- **Live:** a meeting becomes `live` (with `started_at`) on the first `participant_joined` of an admitted member, not on `room_started`, because the API creates the room before anyone connects. So `room_finished` ends only a live meeting, and only one that went live before the event.
- **`room_started`** for an ended, cancelled or unknown meeting deletes the room.
- **`participant_joined`** by anyone not admitted (removed, waiting, not a member) removes them at once; audit `participant.rejected` with the reason.
- **Attendance:** `participant_connection_aborted` closes a recorded connection but creates no attendance.
- **Host hand-over:** only on `participant_left` with reason `CLIENT_INITIATED` (the app's Leave), while the host is not connected elsewhere and a co-host is in the call. Audit `meeting.host_transferred` with reason `host_left`.
- **Ignored:** rooms other than `mtg_<uuid>`, and participants that are not people (agents, recorders).

## 9. Health

| Method & path | Auth | Response |
|---|---|---|
| `GET /healthz` | public | `200 { "status": "ok" }` — process is alive |
| `GET /readyz` | public | `200` when PostgreSQL and the LiveKit API answer; `503` otherwise. A server without LiveKit settings checks PostgreSQL only (joins answer `503 LIVEKIT_UNAVAILABLE` there) |
| `GET /` | public | Browsers (`Accept: text/html`): landing page in English or Indonesian (`Accept-Language`, or `?lang=en\|id`) with the live database status and links to the checks and the source code. Other clients: `200 { "name": "Meetly API", "status": "ok", "checks": {…}, "links": {…} }` |

## 10. Rate limits (initial values, tuned after testing)

| Scope | Limit |
|---|---|
| `POST /auth/login`, `/auth/register` | 10 / 15 min per IP and per email |
| `POST /auth/guest` | 10 / hour per IP |
| `POST /meetings/lookup`, `/meetings/join` | 30 / min per account or guest, 60 / min per IP |
| Wrong meeting password | 5 per meeting per caller per 15 min |
| `POST /auth/password/forgot` | 3 / hour per email |
| Host-control endpoints | 60 / min per member |
| Everything else | 300 / min per account |

## 11. Internal

Not part of the app's API, and not in `openapi.yaml`.

| Method & path | Auth | Response |
|---|---|---|
| `GET /internal/cleanup` | `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends it) | Runs the cleanup job once ([ADR 031](adr/031-cleanup-and-openapi.md)) → `200` with counts: `{ startedAt, durationMs, waitingRequestsExpired, meetingsNotStartedEnded, liveMeetings: { checked, ended, skipped } \| null, deleted: { … } }`. `401 UNAUTHENTICATED` for any other caller, `503 NOT_CONFIGURED` on a server without `CRON_SECRET`. Safe to call again at any time |
