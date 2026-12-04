# ADR 026 — Meetings data model details

- **Status:** accepted, implemented in Phase 3 task 3.1 (2026-12-04).
- **Context:** [Database §3](../DATABASE.md#3-schema-ddl) gives the tables for meetings and members. Building the API raised questions the schema leaves open: how the LiveKit names that contain a row's id get written, who "the host" is after a host transfer, how meeting IDs stay unique, and how the meeting lists page.

## Decision

**Ids and LiveKit names**
- The API generates meeting and member ids itself as UUIDv7 (`src/lib/uuid.ts`). These are the same kind of value as PostgreSQL 18's `uuidv7()`.
- The reason: `livekit_room_name = "mtg_" + id` and `livekit_identity = "m_" + id` must be written in the same `INSERT`. A generated column would also work, but Prisma cannot write a row that has one. Asking the database for an id first costs an extra round trip.

**Creator and host**
- `meetings.host_user_id` is the account that **created** the meeting. It is used for "my meetings" and for account deletion.
- The host **now** is the member whose role is `host`. The partial unique index `one_host_per_meeting` allows only one.
- A host transfer changes roles, not `host_user_id`.
- The meeting JSON's `host.displayName` is the current host's name. `host` is `null` while nobody is host (FR-HOST-08: the host may leave without a successor).

**Meeting IDs**
- Each ID is drawn with `crypto.randomInt` from 1 000 000 000–9 999 999 999. The database's unique index decides whether it is free.
- On a clash the API draws again, at most 5 times. After that it answers `503 SERVICE_UNAVAILABLE` with `Retry-After: 1`.
- Plain random draws do repeat: in 10 000 draws a duplicate appears about 0.6 % of the time. So the FR-MEET-02 test runs 10 000 allocations through the retry path, not 10 000 bare draws.

**Lists (`GET /meetings`)**
- What a user sees:
  - meetings they created;
  - meetings where they are admitted, or are the host, and were not removed.
- `upcoming` holds upcoming and live meetings, sorted by start time ascending. An instant meeting counts its creation time as its start.
- `past` holds ended and cancelled meetings, sorted by end time descending. Cancelling sets `ended_at`, so every past meeting has an end time.
- Pages use keyset pagination on (sort key, id). The cursor is an opaque base64url string.
- The sort key is compared in whole microseconds because PostgreSQL keeps microseconds and JavaScript dates only keep milliseconds. A millisecond cursor would return a row twice.

**Rules kept in the migration**
- The CHECK constraints, the partial unique indexes and the identity column of `audit_events` are written by hand in the migration SQL.
- Prisma ignores them when it compares the schema with the database: `prisma migrate diff` against the migrated database prints an empty migration (checked 2026-12-04). So later migrations will not try to drop them.

**Small rules**
- A meeting password is 4–64 characters, kept as typed, and stored as argon2id.
- A scheduled start may be at most 1 minute in the past, which allows for clock differences, and at most 366 days ahead. The default length is 60 minutes.
- Every member sees `options.passwordSet`. It is not a secret: lookup already tells anyone who has the code whether a password is needed.

## Consequences

- Account deletion ([Database §7](../DATABASE.md#7-personal-data-inventory-and-retention)) works on the creator column. In one transaction it cancels the account's upcoming meetings, expires their waiting-room requests, and writes "Deleted user" as the name in every membership.
- UUIDv7 values made by the API sort by time, the same as ones made by the database.

## Alternatives considered

- **Generated columns for the LiveKit names:** Prisma cannot write a row that has them.
- **`host_user_id` follows host transfers:** "my meetings" and account deletion would lose track of the creator.
- **Offset pagination:** pages shift when meetings are added or cancelled while someone scrolls.
- **Sorting in Prisma:** Prisma cannot order by `COALESCE(scheduled_start_at, created_at)`, so the page query is raw SQL inside the repository.
