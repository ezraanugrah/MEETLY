# Meetly — Database Design

| | |
|---|---|
| Document status | Phase 0 draft, waiting for owner approval |
| Last updated | 2026-12-04 |
| Database | PostgreSQL (version pinned in [Architecture §5](ARCHITECTURE.md#5-technology-stack-and-versions)) |
| Related | [API Specification](API_SPECIFICATION.md) · [Security](SECURITY.md) · [Architecture](ARCHITECTURE.md) |

## 1. Principles

- PostgreSQL stores **accounts, meetings, membership, waiting-room requests, attendance and audit events**. It never stores audio, video or chat messages (chat travels over LiveKit and is not kept after the meeting).
- Collect the minimum personal data (email, display name, optional avatar URL). No phone numbers, contacts, location or device IDs.
- All timestamps are `timestamptz` in UTC. All primary keys are UUIDv7 (time-ordered) except append-only logs.
- Every schema change is a versioned migration committed to Git; production is never edited by hand.
- Secrets (passwords, refresh tokens, meeting passwords, reset tokens) are stored only as hashes.

## 2. Entity-relationship diagram

```mermaid
erDiagram
    users ||--o{ auth_identities : "signs in with"
    users ||--o{ refresh_tokens : "has sessions"
    guest_sessions ||--o{ refresh_tokens : "has sessions"
    users ||--o{ meetings : "hosts"
    meetings ||--o{ meeting_members : "has"
    users ||--o{ meeting_members : "is"
    guest_sessions ||--o{ meeting_members : "is"
    meeting_members ||--o{ join_requests : "knocks"
    meeting_members ||--o{ participant_sessions : "connects"
    meetings ||--o{ audit_events : "logs"
    users ||--o{ password_reset_tokens : "requests"

    users {
        uuid id PK
        citext email UK
        text password_hash "null for Google-only accounts"
        varchar display_name
        text avatar_url
        timestamptz email_verified_at
    }
    auth_identities {
        uuid id PK
        uuid user_id FK
        text provider "google"
        text provider_subject
    }
    guest_sessions {
        uuid id PK
        varchar display_name
        timestamptz expires_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid guest_session_id FK
        uuid family_id
        bytea token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    meetings {
        uuid id PK
        char code UK "10 digits"
        uuid host_user_id FK
        varchar title
        meeting_status status
        boolean waiting_room_enabled
        text password_hash
        boolean locked
        smallint max_participants
        text livekit_room_name UK
    }
    meeting_members {
        uuid id PK
        uuid meeting_id FK
        uuid user_id FK
        uuid guest_session_id FK
        member_role role
        text livekit_identity
        timestamptz admitted_at
        timestamptz removed_at
    }
    join_requests {
        uuid id PK
        uuid meeting_id FK
        uuid member_id FK
        join_request_status status
        timestamptz expires_at
    }
    participant_sessions {
        uuid id PK
        uuid member_id FK
        text livekit_participant_sid UK
        timestamptz joined_at
        timestamptz left_at
    }
    audit_events {
        bigint id PK
        uuid meeting_id FK
        text action
        jsonb data
    }
    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        bytea token_hash UK
        timestamptz expires_at
    }
```

`livekit_webhook_events` (idempotency log) has no relations and is omitted from the diagram.

## 3. Schema (DDL)

This SQL is the reference. The ORM migration files generated in Phase 2–3 must produce the same structure.

```sql
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE meeting_status       AS ENUM ('upcoming', 'live', 'ended', 'cancelled');
CREATE TYPE meeting_kind         AS ENUM ('instant', 'scheduled');
CREATE TYPE member_role          AS ENUM ('host', 'cohost', 'participant');
CREATE TYPE join_request_status  AS ENUM ('pending', 'admitted', 'denied', 'cancelled', 'expired');

-- Accounts --------------------------------------------------------------

CREATE TABLE users (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  email              citext NOT NULL UNIQUE,
  email_verified_at  timestamptz,
  password_hash      text,                       -- argon2id; NULL when the account only uses Google
  display_name       varchar(60) NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 60),
  avatar_url         text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_identities (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider           text NOT NULL CHECK (provider IN ('google')),   -- 'apple' later
  provider_subject   text NOT NULL,              -- the provider's stable user id ("sub")
  email              citext,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_subject)
);
CREATE INDEX ON auth_identities (user_id);

CREATE TABLE guest_sessions (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  display_name       varchar(60) NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 60),
  created_at         timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz NOT NULL,          -- 24 h after creation
  CHECK (expires_at > created_at)
);

CREATE TABLE refresh_tokens (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id            uuid REFERENCES users(id) ON DELETE CASCADE,
  guest_session_id   uuid REFERENCES guest_sessions(id) ON DELETE CASCADE,
  family_id          uuid NOT NULL,              -- all rotations of one login share a family
  token_hash         bytea NOT NULL UNIQUE,      -- SHA-256 of the opaque token
  device_label       varchar(80),                -- e.g. "Pixel 8", shown in "signed-in devices"
  authenticated_at   timestamptz NOT NULL,       -- last password/Google sign-in in this family (auth_time)
  created_at         timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz NOT NULL,
  revoked_at         timestamptz,
  replaced_by_id     uuid UNIQUE REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  CHECK ((user_id IS NULL) <> (guest_session_id IS NULL)),
  CHECK (octet_length(token_hash) = 32)
);
CREATE INDEX ON refresh_tokens (user_id);
CREATE INDEX ON refresh_tokens (family_id);

-- Fixed-window rate-limit counters (serverless instances share no memory). The key is
-- "<rule>:<hash of IP, email or user id>", never the raw value.
CREATE TABLE rate_limit_counters (
  key                text NOT NULL,
  window_start       timestamptz NOT NULL,
  count              integer NOT NULL CHECK (count > 0),
  PRIMARY KEY (key, window_start)
);

CREATE TABLE password_reset_tokens (           -- Should-have (F-22)
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash         bytea NOT NULL UNIQUE,
  created_at         timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz NOT NULL,      -- 30 min
  used_at            timestamptz
);

-- Meetings --------------------------------------------------------------

CREATE TABLE meetings (
  id                          uuid PRIMARY KEY DEFAULT uuidv7(),
  code                        char(10) NOT NULL UNIQUE CHECK (code ~ '^[1-9][0-9]{9}$'),
  host_user_id                uuid REFERENCES users(id) ON DELETE SET NULL,
  title                       varchar(100) NOT NULL,
  kind                        meeting_kind NOT NULL,
  status                      meeting_status NOT NULL DEFAULT 'upcoming',
  scheduled_start_at          timestamptz,
  scheduled_duration_minutes  smallint CHECK (scheduled_duration_minutes BETWEEN 5 AND 1440),
  started_at                  timestamptz,
  ended_at                    timestamptz,
  waiting_room_enabled        boolean NOT NULL DEFAULT true,
  password_hash               text,                 -- argon2id; NULL = no password
  mute_on_entry               boolean NOT NULL DEFAULT false,
  allow_screen_share          boolean NOT NULL DEFAULT true,
  locked                      boolean NOT NULL DEFAULT false,
  max_participants            smallint NOT NULL DEFAULT 10 CHECK (max_participants BETWEEN 2 AND 10),
  livekit_room_name           text NOT NULL UNIQUE,  -- "mtg_" || id; never the human code
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'instant' OR scheduled_start_at IS NOT NULL)
);
CREATE INDEX ON meetings (host_user_id, scheduled_start_at);
CREATE INDEX ON meetings (status) WHERE status IN ('upcoming', 'live');

CREATE TABLE meeting_members (
  id                    uuid PRIMARY KEY DEFAULT uuidv7(),
  meeting_id            uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  user_id               uuid REFERENCES users(id) ON DELETE SET NULL,
  guest_session_id      uuid REFERENCES guest_sessions(id) ON DELETE SET NULL,
  display_name          varchar(60) NOT NULL,
  role                  member_role NOT NULL DEFAULT 'participant',
  livekit_identity      text NOT NULL,             -- "m_" || id; opaque, never the user id
  admitted_at           timestamptz,               -- NULL until let in (or auto-admitted)
  removed_at            timestamptz,               -- set when removed by host; blocks rejoin
  removed_by_member_id  uuid REFERENCES meeting_members(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (meeting_id, livekit_identity)
);
CREATE UNIQUE INDEX ON meeting_members (meeting_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX ON meeting_members (meeting_id, guest_session_id) WHERE guest_session_id IS NOT NULL;
CREATE UNIQUE INDEX one_host_per_meeting ON meeting_members (meeting_id) WHERE role = 'host';
CREATE INDEX ON meeting_members (user_id);

CREATE TABLE join_requests (
  id                    uuid PRIMARY KEY DEFAULT uuidv7(),
  meeting_id            uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id             uuid NOT NULL REFERENCES meeting_members(id) ON DELETE CASCADE,
  status                join_request_status NOT NULL DEFAULT 'pending',
  created_at            timestamptz NOT NULL DEFAULT now(),
  expires_at            timestamptz NOT NULL,      -- created_at + 10 min
  decided_at            timestamptz,
  decided_by_member_id  uuid REFERENCES meeting_members(id)
);
CREATE UNIQUE INDEX one_pending_request_per_member ON join_requests (member_id) WHERE status = 'pending';
CREATE INDEX ON join_requests (meeting_id, status);

CREATE TABLE participant_sessions (            -- filled from LiveKit webhooks
  id                       uuid PRIMARY KEY DEFAULT uuidv7(),
  meeting_id               uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  member_id                uuid NOT NULL REFERENCES meeting_members(id) ON DELETE CASCADE,
  livekit_participant_sid  text NOT NULL UNIQUE,
  joined_at                timestamptz NOT NULL,
  left_at                  timestamptz
);
CREATE INDEX ON participant_sessions (meeting_id);
CREATE INDEX ON participant_sessions (member_id);

-- Operations ------------------------------------------------------------

CREATE TABLE audit_events (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  meeting_id       uuid REFERENCES meetings(id) ON DELETE CASCADE,
  actor_member_id  uuid REFERENCES meeting_members(id) ON DELETE SET NULL,
  action           text NOT NULL,      -- e.g. 'participant.muted', 'participant.removed', 'meeting.ended'
  target_member_id uuid REFERENCES meeting_members(id) ON DELETE SET NULL,
  data             jsonb NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_events (meeting_id, created_at);

CREATE TABLE livekit_webhook_events (           -- makes webhook handling idempotent
  id           text PRIMARY KEY,                 -- LiveKit event id
  event        text NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now()
);
```

`uuidv7()` is built into PostgreSQL 18. On an older server the application generates UUIDv7 values instead.

Notes from the implementation (task 3.1, [ADR 026](adr/026-meetings-data-model.md)):
- The API generates the ids of `meetings` and `meeting_members` itself (UUIDv7). The reason: `livekit_room_name` and `livekit_identity` contain the id and are written in the same insert.
- `meetings.host_user_id` is the account that **created** the meeting. The host **now** is the member with role `host`; a host transfer changes roles, not this column.
- Cancelling a meeting sets `ended_at`, as ending does, so every past meeting has an end time.

## 4. Key rules enforced by the schema

| Rule | Enforced by |
|---|---|
| Meeting IDs are unique forever (an old ID never points to a new meeting) | `meetings.code UNIQUE` |
| Meeting ID is 10 digits and never starts with 0 | `CHECK (code ~ '^[1-9][0-9]{9}$')` |
| Exactly one host per meeting | `one_host_per_meeting` partial unique index |
| A person is a member of a meeting at most once | Partial unique indexes on `(meeting_id, user_id)` and `(meeting_id, guest_session_id)` |
| At most one pending waiting-room request per member | `one_pending_request_per_member` |
| A refresh token belongs to a user **or** a guest | `CHECK` on `refresh_tokens` |
| MVP cap of 10 participants | `max_participants CHECK (… BETWEEN 2 AND 10)`, also set on the LiveKit room |

Rules that need application logic (checked in services, covered by tests): the participant count limit at join time, lock state, password verification, rejoin blocking after removal, host transfer when the host leaves.

## 5. State machines

### Meeting status

```mermaid
stateDiagram-v2
    [*] --> upcoming: created (instant or scheduled)
    upcoming --> live: LiveKit room_started webhook (first person connected)
    upcoming --> cancelled: host cancels a scheduled meeting
    live --> ended: host ends for all, or room_finished webhook (room empty)
    upcoming --> ended: instant meeting never joined, expired after 24 h by cleanup job
    ended --> [*]
    cancelled --> [*]
```

### Join request

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> admitted: host / co-host admits
    pending --> denied: host / co-host denies
    pending --> cancelled: participant cancels
    pending --> expired: 10 min passed, or meeting ended
```

## 6. Code generation for meeting IDs

1. Generate a random number in `[1_000_000_000, 9_999_999_999]` with a cryptographically secure generator.
2. Insert; on a unique-violation, retry (at most 5 times, then fail with 503).
3. The API accepts the ID with or without spaces or dashes and normalises it to 10 digits.

With 9 × 10⁹ possible IDs, guessing a live meeting is impractical when combined with per-IP and per-account rate limits on join attempts and the waiting room being on by default (see [Security](SECURITY.md)).

## 7. Personal data inventory and retention

| Data | Where | Purpose | Retention |
|---|---|---|---|
| Email, display name, avatar URL | `users` | Account | Until the account is deleted |
| Google subject id | `auth_identities` | Sign-in | Until the account is deleted |
| Password hash | `users` | Sign-in | Until changed or account deleted |
| Guest display name | `guest_sessions`, `meeting_members` | Show the name in a meeting | Guest session deleted 7 days after expiry; member names follow the meeting |
| Meeting title, times, options | `meetings` | Meeting management, history | Deleted 12 months after the meeting ends or is cancelled |
| Membership and attendance | `meeting_members`, `participant_sessions` | Host controls, history | Same as the meeting |
| Host actions | `audit_events` | Abuse investigation | 90 days |
| Webhook ids | `livekit_webhook_events` | Idempotency | 7 days |
| Refresh tokens (hashed) | `refresh_tokens` | Sessions | Deleted 7 days after expiry or revocation |
| Rate-limit counters (hashed IP, email or user id) | `rate_limit_counters` | Brute-force protection | Deleted after 1 day |
| Chat messages, audio, video | **Not stored** | — | — |

The cleanup job ([ADR 031](adr/031-cleanup-and-openapi.md)) deletes what is past these periods: every hour on a long-running server, once a day on Vercel.

**Account deletion** (F-18): deletes the `users` row (cascades to identities, sessions, reset tokens), cancels the user's upcoming meetings, sets `host_user_id` to NULL on past meetings, and replaces the user's `display_name` in `meeting_members` with "Deleted user". This supports Indonesia's Personal Data Protection Law (UU No. 27/2022) and Google Play's account-deletion requirement.

## 8. Migrations, seeding and backups

- Migrations are generated with Prisma Migrate into `backend/prisma/migrations`, reviewed as SQL, and run in CI against a fresh PostgreSQL before merge.
- `backend/scripts/seed.ts` creates **development-only** demo users and meetings; it refuses to run when `NODE_ENV=production`.
- Development: local PostgreSQL. Staging/production: a managed PostgreSQL with daily backups and point-in-time recovery (provider chosen with the owner; see [Architecture §9](ARCHITECTURE.md#9-environments-and-hosting)).
- Restore is tested once before the pilot.
