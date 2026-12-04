# ADR 029 — Host controls

- **Status:** accepted, implemented in Phase 3 task 3.4 (2026-12-04).
- **Context:** [API §7](../API_SPECIFICATION.md#7-host-controls) lists the host controls: members list, mute, mute all, ask to unmute, remove, change role, transfer host and end, plus locking through `PATCH /meetings/{id}`. FR-HOST-01…09 add rules: nobody can unmute someone else; co-hosts cannot end, change roles or transfer; only authorised roles may call; removed people cannot rejoin. The spec left some details open: who may act on whom, what each call answers, the order of database and LiveKit steps, and what happens when LiveKit fails or is not configured.

## Decision

**Who may act on whom**
- Ranks: host above co-host above participant. Mute, ask to unmute and remove work only on someone ranked below the caller. So nobody can do these to the host or to themselves, co-hosts cannot do them to co-hosts, and the host can do them to co-hosts. One rule covers FR-HOST-01, 03 and 04.
- Host only: change role, transfer host and end (FR-HOST-05). Co-hosts get `403` for these.
- Guests (members without an account) can never be co-host or host: `403 FORBIDDEN`. The app hides those actions for guests anyway.
- Every call checks the caller's role in the database and is rate-limited per member. This shared guard (`staff.ts`) also protects the waiting-room endpoints.
- Errors:
  - Participants and guests get `403`. Guests are refused because host routes accept user tokens only.
  - People who cannot see the meeting get `404`.
  - A target who is not in this meeting is `404`: another meeting's member, someone still waiting, or someone removed.
  - Any action on an ended or cancelled meeting is `410`.

**Responses**
- Members list:
  - Answers `{ items: Member[] }`.
  - Lists the people in the meeting: admitted and not removed. The host counts even before joining.
  - Order: host, then co-hosts, then participants by arrival time.
  - Live mic and camera state is not included; it comes from LiveKit on the device.
- Mute answers `{ tracksMuted }`. It is 0 when there is nothing to mute (the person publishes nothing of that source, or is not connected).
- Mute all answers `{ participantsMuted }`. It covers microphones only, mutes participants (guests included), and leaves the host and co-hosts alone.
- Ask to unmute sends `{ "type": "ask_unmute", "source" }` on `meetly.control` to that one person and answers `204`.
- Remove and end answer `204`.
- Change role answers the member.
- Transfer host answers `{ host, previousHost }`.

**Order of steps and failures**
- **Database first**, then LiveKit:
  - A removed member, or a member of an ended meeting, can never get a new token, even if LiveKit fails a moment later.
  - Remove and end answer `503 LIVEKIT_UNAVAILABLE` when LiveKit fails, and are safe to repeat. Repeating disconnects again or deletes the room again, without writing a second audit row.
  - Ending an already ended meeting deletes the room again and answers `204`. A cancelled meeting answers `410`.
- **Role changes and host transfer** are committed in the database; the LiveKit attribute update (the badge on every device) is best effort. A failure is logged and the call still succeeds:
  - Repeating a transfer cannot fix it, because the caller is no longer host.
  - Every new token carries the role anyway.
- **Host-only changes check the host role again inside their transaction.** Someone who just lost the host role cannot change roles, transfer or end.
- **Transfer is one transaction:** the old host is demoted first (a partial unique index allows one host per meeting), then the target is promoted. If the target cannot be promoted, the whole transaction rolls back.

**Audit events**
- `participant.muted` (with `source` and `tracks`), `participants.muted_all` (with counts), `participant.asked_to_unmute`, `participant.removed`.
- `member.role_changed` (with `from` and `to`), `meeting.host_transferred`, `meeting.ended`.
- `meeting.locked` and `meeting.unlocked`.
- A row is written only when the action takes effect. Setting a role a member already has, locking a locked meeting, or repeating a remove or end writes nothing new.

**Without LiveKit settings** (Vercel today; this changes the unconfigured gateway from [ADR 028](028-livekit-gateway-and-tokens.md))
- Creating rooms and tokens still answers `503`, so no call can start.
- Calls about people in a room see an empty room, which is the truth: without LiveKit nobody can be in one. Removing someone, changing roles and ending a meeting therefore work. Mute answers 0. Admit-all now counts free places correctly where it used to answer `503`.

## The token gap after removal

LiveKit's protocol definition (`RoomParticipantIdentity.revoke_token_ts` in `@livekit/protocol`) says that removing a participant revokes the tokens issued to them until about a minute later. **Checked on the local LiveKit 1.13.11, this does not happen:**
- After removal the old token connected again: the participant was listed in the room.
- The same happened with an explicit `revokeTokenTs`.

What protects the meeting today:
- The API refuses removed members any new token (`403 REMOVED_FROM_MEETING`).
- Tokens live 10 minutes.

Task 3.5 closed the gap for full connections ([ADR 030](030-livekit-webhooks.md)). When the `participant_joined` webhook reports a member who was removed (or is not admitted), the API removes them again at once. `npm run smoke:livekit` checks it against the real server (removed again within 3 s). A connection that opens only the signalling socket gets no `participant_joined`; ADR 030 describes what it can still see.

## How it was checked

- **28 integration tests** cover every rule above with the fake gateway. That includes FR-HOST-09 on all 13 host endpoints (participant, guest, outsider and no token; co-host on host-only ones), followed by a check that nothing changed.
- **Unit tests** check each new LiveKit call against a stand-in for LiveKit's API.
- **`npm run smoke:livekit`** runs against the real API and LiveKit 1.13.11:
  - The role change shows up as a LiveKit attribute.
  - Making a guest co-host is refused.
  - A real camera track (published by the `lk` CLI as that member's identity) is muted, and LiveKit reports it muted.
  - The ask-unmute prompt reaches LiveKit for one identity only.
  - A removed guest is dropped from the room, and rejoining through the API is refused.
  - Ending deletes the room, and joining then answers `410`.

## Alternatives considered

- **A fixed permission table instead of ranks:** more rows and no other outcome.
- **LiveKit first, then the database:** a LiveKit failure would leave no block, and a removed member could get a new token.
- **`503` when the badge update fails after a role change:** the change was made, and a transfer cannot be repeated by the same caller.
- **Removing the gap with shorter tokens (for example 2 minutes):** leaves less time for slow starts (permission prompts) and still leaves a window. The webhook closes it properly.
