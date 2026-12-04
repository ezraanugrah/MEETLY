# ADR 028 — LiveKit gateway, tokens and configuration

- **Status:** accepted, implemented in Phase 3 task 3.3 (2026-12-04).
- **Context:** Joining (task 3.2, [ADR 027](027-join-flow-details.md)) decides who may enter a meeting, but it answered `503 LIVEKIT_UNAVAILABLE` because nothing talked to LiveKit yet. LiveKit gives every right that a token leaves out ([API §8](../API_SPECIFICATION.md#8-livekit-integration-contract)). The same code must work with the local `livekit-server --dev` on the owner's Mac, with LiveKit Cloud later, and on Vercel, where LiveKit is not set up yet.

## Decision

**One door to LiveKit**
- `src/modules/livekit/livekit.sdk-gateway.ts` is the only file that imports `livekit-server-sdk` (2.20.1, pinned). It implements the `LiveKitGateway` interface from task 3.2. Services, routes and tests know only the interface.
- The gateway methods:
  - `ensureRoom` creates the room with the meeting's participant limit, `emptyTimeout` 300 s and `departureTimeout` 120 s. LiveKit returns an existing room unchanged, so repeating the call is safe.
  - `listParticipants` returns identities. A room that does not exist yet counts as empty.
  - `createToken` signs the participant token.
  - `sendData` sends a reliable message to the given identities.
  - `ping` is the readiness check.
- **Empty recipient list:** LiveKit sends a data message with no recipients to the whole room. `sendData` therefore sends nothing when the list is empty. The lobby notifier already skips that case; the gateway enforces it too, so waiting-room names can never reach participants by mistake.

**Tokens**
- Identity `m_<memberId>`, the member's display name, attributes `{role, memberId, guest}`, TTL 10 minutes.
- Every grant is written out:
  - `true`: `roomJoin`, `canSubscribe`, `canPublish`, `canPublishData`. `room` is the meeting's room.
  - `canPublishSources` is camera and microphone, plus screen share only when the meeting allows it.
  - `false`: `canUpdateOwnMetadata`, `canSubscribeMetrics`, `roomAdmin`, `roomCreate`, `roomList`, `roomRecord`, `ingressAdmin`, `hidden`, `recorder`, `agent`.
- `expiresAt` in the API response is read from the signed token's `exp` claim. It is not computed separately, so the two can never differ.
- The role attribute is a label for clients. It gives no rights in LiveKit: host actions go through the Meetly API (task 3.4).

**Configuration**
- `LIVEKIT_URL` (`ws://` or `wss://`, handed to clients), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and an optional `LIVEKIT_API_URL` (`http(s)://`) for server calls. The API URL defaults to the client URL with `ws` changed to `http`.
- All or nothing: setting some of these but not all stops the server at start-up and names the missing ones. In production the secret must be at least 32 characters. LiveKit's development secret `secret` is accepted only outside production.
- **Not configured** (Vercel today): joins answer `503 LIVEKIT_UNAVAILABLE` "Video calls are not set up on this server yet." `/readyz` leaves LiveKit out, because accounts and meetings still work. The landing page shows "Video server (LiveKit): Not set up yet".
- **Configured:** `/readyz` adds a `livekit` check (one authenticated `ListRooms` call) and answers `503 NOT_READY` when LiveKit does not answer. The landing page shows connected or not reachable.

**Timeouts**
- Each LiveKit API attempt gives up after 5 s.
- For `*.livekit.cloud` hosts the SDK tries up to two other regions on network errors and `5xx` answers. A join can then wait up to about 18 s before it answers `503`. Self-hosted servers get one attempt.
- The readiness check has its own 3 s limit.

## How it was checked

- **Unit tests** decode and verify each token:
  - signature, issuer, the exact set of claims, the exact grants, and attributes;
  - `exp − nbf = 600`, with `expiresAt` equal to `exp`;
  - screen share only when allowed, and failure with another secret or key.
- **Stand-in Twirp server:** a local HTTP server records each call the gateway makes:
  - the request body and the grant of the server token;
  - `not_found` handling, other errors passed on, the empty-recipient guard and the timeout.
- **Real server:** `npm run smoke:livekit` runs against the real API and a real LiveKit server:
  - The script registers a throwaway host and starts a meeting with the waiting room on and screen share off.
  - The host joins; a guest waits, is admitted and polls.
  - Both connect to LiveKit's signalling endpoint with the tokens the API issued.
  - LiveKit's own participant list is read back: identity, name, attributes, rights and room limits.
  - A tampered token must be refused.
- The `lk` CLI cannot connect with a token it did not create, so the script plays the client's part for the signalling handshake. Media and data channels are checked in Phases 4 and 6 with the real apps.

## Consequences

- Vercel keeps answering `503 LIVEKIT_UNAVAILABLE` until the owner creates a LiveKit Cloud project and sets the three variables there. That needs the owner's account, so it is not done without asking.
- The local server is LiveKit 1.13.11 built from source (no macOS release binary), started with `livekit-server --dev --bind 127.0.0.1`. Phones on the Wi-Fi need `--bind 0.0.0.0` and the Mac's LAN address in `LIVEKIT_URL`. That comes with the phone tests.

## Alternatives considered

- **Tokens with only the grants we want true:** LiveKit would then allow everything left out (for example `canUpdateOwnMetadata`).
- **Computing `expiresAt` from our own clock:** it can drift from the `exp` the SDK signs.
- **Reporting `livekit: error` in `/readyz` when LiveKit is not configured:** this would mark the whole API not ready, although accounts and meetings work.
- **Turning off the SDK's region failover for a shorter worst case:** this loses LiveKit Cloud's protection against one region failing.
