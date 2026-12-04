# ADR 027 — Join flow details

- **Status:** accepted, implemented in Phase 3 task 3.2 (2026-12-04).
- **Context:** [API §6](../API_SPECIFICATION.md#6-joining) lists the join steps in order. Building them left some questions open:
  - Should an admitted member who calls join again face the lock and the password?
  - How can wrong passwords be limited without counting correct ones?
  - What does `JOIN_DENIED` mean in practice?
  - What happens before LiveKit is set up?

## Decision

**Admitted members go straight in.** The host, and members admitted earlier, skip three checks when they join again: the lock, the password and the waiting room ([User Flow §7](../USER_FLOW.md#7-reconnection)). The same holds for `POST /meetings/{id}/rejoin`. Removed members are always refused.

**Order of checks for everyone else.**
1. The meeting exists and is open.
2. The person was not removed.
3. The meeting is not locked.
4. The password is right.
5. The waiting room, if it is on.
6. Room capacity.
7. Credentials.

The membership row is created only after the lock and password checks pass, so failed guesses leave no rows behind.

**Password limit: failures only.**
- The rule is 5 wrong passwords per meeting and caller in 15 minutes.
- Before checking a password, the API asks the rate limiter whether that caller has already used up the 5. This check does not count as an attempt (`RateLimiter.check`).
- Only a wrong password adds to the count.
- After 5 wrong tries, even the right password gets `429` until the window ends. Otherwise a guesser would learn when they hit it.
- A missing password is not counted: it reveals nothing.

**`JOIN_DENIED`.** After a host denies someone, that person can ask again only 5 minutes later. Before that, join answers `403 JOIN_DENIED` with `retryAfterSeconds`. This stops someone from knocking over and over while still allowing a host's mistake to be corrected.

**One membership, one pending request.**
- Parallel joins by the same person end up on the same member row and the same pending request.
- The partial unique indexes decide. The losing insert reads the winner's row.

**Capacity.**
- The API asks LiveKit which identities are connected now.
- The caller's own identity is left out of the count, because LiveKit replaces an older connection of the same identity.
- 10 others connected means `409 MEETING_FULL`.
- The room is created with the same limit, so LiveKit enforces it too.
- Admit-all admits only as many people as there are free places.

**Room timeouts.** An unused room closes after 5 minutes, and an emptied room after 2 minutes. The 2 minutes give people time to reconnect.

**Waiting-room notices are best effort.**
- Hosts and co-hosts get a `meetly.lobby` data message.
- If sending fails, the API logs it and the join still succeeds. Hosts also see the list through `GET /meetings/{id}/join-requests`.
- The notice is sent before the response, because Vercel stops work that continues after a response.

**Before LiveKit is configured.**
- The server uses a gateway that answers `503 LIVEKIT_UNAVAILABLE` ("Video calls are not set up on this server yet.") on every call.
- Joining a room is therefore refused honestly. The waiting room still works, because it does not need LiveKit.
- Task 3.3 adds the real gateway.

## Consequences

- An admitted guest keeps access for as long as their guest session lasts (24 hours), even if a password is added or the meeting is locked later. A host who wants someone out removes them; that is task 3.4.
- The host's waiting-room actions write `join_request.admitted`, `join_request.denied` and `join_request.admitted_all` audit events.
- Turning the waiting room off admits everyone waiting (FR-WAIT-04) and writes one `join_request.admitted_all` event with `reason: waiting_room_off`.

## Alternatives considered

- **Lock and password apply to every join:** an admitted person who briefly lost the app would be locked out of their own meeting.
- **Count every password attempt:** repeated correct joins would use up the limit.
- **Never let a denied person ask again:** a host's mistake could not be undone.
- **Send waiting-room notices after the response:** Vercel stops background work once the response is sent.
