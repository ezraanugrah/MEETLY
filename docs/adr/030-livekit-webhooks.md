# ADR 030 — LiveKit webhooks

- **Status:** accepted, implemented in Phase 3 task 3.5 (2026-12-04).
- **Context:** [API §8](../API_SPECIFICATION.md#webhook--post-webhookslivekit-public-signed) lists the webhook events the API handles. Room and participant events should drive meeting status and attendance. [ADR 029](029-host-controls.md) found that LiveKit 1.13.11 lets a removed member reconnect with a token they still hold, so webhooks must close that gap. The spec left these details open: when a meeting counts as live, which events can end it, what late or repeated events may change, and what counts as attendance. Checks against the real LiveKit server added more facts (below).

## Decision

**Receiving**
- **Route:** `POST /webhooks/livekit`, outside `/v1`. It is public, but only LiveKit can sign a body with our API secret.
- **Signature:**
  - The route reads the body as raw text (`application/webhook+json`, also `application/json`), because the signature covers the exact bytes.
  - `Authorization` must be a JWT signed with our secret, issued for our API key, with an expiry. Its `sha256` claim must be the hash of the body.
  - The check runs in the gateway file, the only file that imports the LiveKit SDK.
  - A missing or wrong signature gets `401 UNAUTHENTICATED` and nothing is recorded.
- **Body limit:** 256 KiB; every other route keeps 64 KiB.
- **Without LiveKit settings** (Vercel today): `503 LIVEKIT_UNAVAILABLE`. Nothing can check the signature, so nothing is accepted.
- **Answer:** `200 { "outcome": "handled" | "duplicate" }`.

**Applying each event once (NFR-REL-03)**
- **Claim first:** the event id is inserted into `livekit_webhook_events` before anything else. If it is already there, the answer is `duplicate` and nothing changes.
- **On failure:** if applying the event fails (database, or LiveKit while sending someone out), the claim is deleted and the error answered (`503` or `500`). The next delivery of the same event is then applied.
- **Decisions read the database as it is now,** never the order of events. A late or repeated event cannot undo a newer state.

**What each event does**

| Event | Action |
|---|---|
| `room_started` | Nothing for an open meeting. The room is deleted again if its meeting ended, was cancelled or does not exist |
| `participant_joined` | Who joined decides the action (next table) |
| `participant_left` | Closes the connection (`left_at`), then may hand over the host role (see below) |
| `participant_connection_aborted` | Closes the connection if it was recorded. Never creates attendance: the connection never got into the call |
| `room_finished` | Closes connections still open. A **live** meeting becomes `ended` (`ended_at`, pending waiting-room requests expire, audit `meeting.ended` with reason `room_finished`) |
| Everything else (tracks, egress, ingress) | Recorded only |

Who joined, on `participant_joined`:

| Who | What the API does |
|---|---|
| An admitted member (the host counts before admission) | Attendance row in `participant_sessions`, once per LiveKit participant id. An upcoming meeting becomes `live`, with `started_at` = this join |
| Someone not in the meeting: removed, still waiting, another meeting's member, or an identity the API never issues | LiveKit is told to remove them at once. Audit `participant.rejected` with reason `removed`, `not_admitted` or `not_a_member` (actor: the system) |
| Anyone, in a meeting that ended or was cancelled | The room is deleted |

- **Ignored completely:**
  - rooms that are not meeting rooms (`mtg_<uuid>`), since a LiveKit Cloud project may hold other rooms;
  - participants that are not people (agents, recorders, ingress, phone).

**Live starts with the first person, not with the room**
- The API creates the room when someone calls `/meetings/join`, before their app connects, so `room_started` does not mean anyone is in the call. The spec said `room_started` → live. This ADR changes that to the first admitted `participant_joined`.
- So `room_finished` ends only a meeting that was live. Before this, an app that took longer than 5 minutes to connect would have found its meeting ended.

**Late events of an older room**
- After a meeting ends nobody can join it, so it goes live only once. Rooms keep their name.
- A `room_finished` dated before the meeting went live comes from an earlier, empty room. It does not end the meeting.

**Times**
- LiveKit dates events in whole seconds; join times have milliseconds.
- A leave or end time is never stored before its join or start time. Whatever began within the event's second counts as before it.

**The host leaves without ending ([User Flow §6](../USER_FLOW.md#leaving-as-host))**

All of these must hold:
- The event is `participant_left` with reason `CLIENT_INITIATED`, meaning the app's Leave.
- The meeting is open, and the person who left is still its host.
- The host is not connected any more, for example on another device.
- A co-host is in the call: the first co-host by admission time among those LiveKit lists.

Then that co-host becomes host and the old host becomes co-host, in the same transaction as a host transfer ([ADR 029](029-host-controls.md)). Two more effects:
- Audit `meeting.host_transferred`, with reason `host_left` and `from`.
- The new badge goes to LiveKit, best effort.

Otherwise nothing changes. In particular, a dropped connection, a second device, an aborted connection, or no co-host in the call leaves the host role where it is, and the host has it again on rejoining.

## Findings from the real server (LiveKit 1.13.11)

- **Signature format:** webhooks arrive with `Authorization: <JWT>` (no `Bearer`), content type `application/webhook+json`, protobuf JSON (64-bit numbers as strings, enums by name). LiveKit logs each delivery with its status.
- **`participant_joined` comes only for a full connection,** that is, once media is up. A client that only opens the signalling socket never sends it, and produces `participant_connection_aborted` when it goes. The `lk` CLI, which connects fully, produced `participant_joined`, `participant_left` and track events.
- **Clean leave:** `lk` exits on SIGINT with a leave request of reason `CLIENT_INITIATED`, the same as an app's Leave.

## Remaining gap

A removed member who opens only the signalling socket with a token they still hold is not sent out, because LiveKit sends no `participant_joined` for that connection. Without media they receive no audio, video or data messages. They can still see the participant list (names and roles) until the token expires: at most 10 minutes after it was issued, and the API refuses them a new one. A full connection is sent out within milliseconds.

## How it was checked

- **44 integration tests** (`test/integration/livekit-webhooks.test.ts`), signed like LiveKit (HS256 JWT with the body hash):
  - every refused signature: none, wrong secret, wrong key, expired, wrong hash, no hash, changed body;
  - content types, and `503` without LiveKit settings;
  - replays, including a replayed rejection and a failed attempt applied on its next delivery;
  - each event rule above, out-of-order join and leave, whole-second times;
  - every host hand-over case.
- **9 unit tests:** turning LiveKit's JSON into plain values (reasons, participant kinds, missing fields).
- **`npm run smoke:livekit`:** 22 of 22 checks against the real API and LiveKit 1.13.11, which posts its webhooks to the API (`backend/livekit-dev.yaml`):
  - the meeting turns live once `lk` is connected;
  - `lk`, using the removed guest's identity with a token signed by the same key, is let in by LiveKit and removed by the API within 3 seconds, and stays out;
  - after the host's `lk` client leaves cleanly, the co-host is host, the old host co-host, and LiveKit shows the new role.

  The database then held `participant.rejected` (reason `removed`) and `meeting.host_transferred` (reason `host_left`) from the system. Attendance had only the two people who were really in the call, with no leave before its join.

## Alternatives considered

- **Live on `room_started` (the spec):** the room exists before anyone is in it, so an empty room timing out would end the meeting.
- **Recording the event id after applying it:** two deliveries at the same time would both apply it.
- **Keeping the claim when applying fails:** the event would be lost; with the claim released, a later delivery applies it.
- **Promoting a co-host on any disconnect:** a host whose Wi-Fi drops for a moment would lose the role.
- **A column for the current room id** to tell rooms apart: it needs a migration of the production database. Comparing the event time with `started_at` gives the same answer.
