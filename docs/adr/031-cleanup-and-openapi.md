# ADR 031 — Cleanup job, OpenAPI file and contract tests

- **Status:** accepted, implemented in Phase 3 task 3.6 (2026-12-07).
- **Context:**
  - [Database §7](../DATABASE.md#7-personal-data-inventory-and-retention) sets how long data is kept, but nothing deleted it yet. The rate limiter deleted old counters on about 1 % of calls ([ADR 023](023-rate-limits-in-postgresql.md)) as a stopgap.
  - Waiting-room requests expire after 10 minutes, but stay `pending` in the table until someone polls them.
  - Meetings nobody joined stay `upcoming` for ever.
  - A lost `room_finished` webhook leaves a meeting `live` ([ADR 030](030-livekit-webhooks.md)).
  - [Architecture §6](../ARCHITECTURE.md#6-backend-architecture) planned hourly in-process jobs with a PostgreSQL advisory lock. Today the API also runs as Vercel Functions, where no process lives between requests.
  - The [API specification](../API_SPECIFICATION.md) promised `backend/openapi.yaml` and contract tests that keep the document, the file and the code in sync.

## Decision

**Cleanup job** (`backend/src/jobs/`). One run does four steps, in this order:

1. **Meetings that never started → `ended`.**
   - Instant meetings 24 h after they were created.
   - Scheduled meetings 24 h after their planned end (start + duration, 60 minutes when none was given).
   - One SQL statement ends the meeting, expires its pending waiting-room requests and writes audit `meeting.ended` with reason `not_started`.
2. **Live meetings whose room is gone → `ended`,** like `room_finished` but with reason `room_gone`.
   - **Candidates:** live, started over 15 minutes ago, and no join or leave in the last 15 minutes. That is well past LiveKit's own timeouts (departure 120 s, empty room 300 s).
   - **LiveKit decides.** A meeting ends only when LiveKit answers that nobody is in the room, or that the room does not exist. If LiveKit does not answer, that meeting and the rest of this run's candidates are skipped, so an unreachable LiveKit costs one timeout. At most 50 rooms are checked per run.
   - **`ended_at`** is the last join or leave the API knows of (or the start), not the time of the run. The daily run on Vercel must not make a meeting look a day longer. Connections still open are closed at that time, and the room is deleted (best effort).
   - **Skipped entirely** when the server has no LiveKit settings: no meeting can be live there.
3. **Waiting-room requests → `expired`:** pending ones past their expiry, or of an ended or cancelled meeting.
4. **Retention deletes** ([Database §7](../DATABASE.md#7-personal-data-inventory-and-retention)):

   | What | Deleted |
   |---|---|
   | Ended and cancelled meetings | 12 months after `ended_at`, with members, requests, attendance and audit rows (cascade) |
   | Audit events | After 90 days |
   | Webhook event ids | After 7 days |
   | Refresh tokens | 7 days after expiry or revocation |
   | Guest sessions | 7 days after expiry, with their refresh tokens. Their names stay in `meeting_members` until the meeting is deleted |
   | Rate-limit counters | After 1 day; the rate limiter no longer cleans up itself |

**No lock.** Each step is one statement, or one transaction per meeting, that changes only rows still matching its condition. Two runs at once (cron and timer, or two instances) do nothing twice. This replaces the advisory lock planned in Architecture §6.

**When it runs**
- **Long-running server** (`npm start`): a minute after start, then every hour. The timers never keep the process alive, and a run in progress finishes before the database connection closes at shutdown.
- **Vercel:** Vercel Cron calls `GET /internal/cleanup` once a day at 19:00 UTC (02:00 WIB), set in `backend/vercel.json`. The Hobby plan runs cron jobs at most once a day.
  - Vercel sends `Authorization: Bearer $CRON_SECRET`; the API compares SHA-256 hashes in constant time.
  - Without `CRON_SECRET` the endpoint answers `503 NOT_CONFIGURED`; any other caller gets `401 UNAUTHENTICATED`.
  - In production the secret is at least 32 characters.
  - The endpoint answers the run's report (counts only) and logs it. It is not in `openapi.yaml`: it is not part of the app's API.

**OpenAPI file**
- `@fastify/swagger` collects the routes in `buildApp`. The zod schemas the routes validate and serialize with are converted by `fastify-type-provider-zod`.
- A transform adds what the route schemas do not say:
  - `security: accessToken` and `x-token-types` (user, guest) on routes whose preHandler comes from `requireAuth`. `requireAuth` marks the function it returns.
  - `4XX` and `5XX` responses as `application/problem+json` with a `ProblemDetails` schema.
  - A tag per area.
- Routes with `hide: true` are left out (the cleanup endpoint).
- `npm run openapi` writes `backend/openapi.yaml` (OpenAPI 3.1), which is committed. The app is built with a throwaway key and is never connected to a database, so the file does not depend on the environment.

**Contract tests** (`backend/test/contract/`)
- **The file matches the code:** a test fails when `openapi.yaml` differs from what `npm run openapi` would write, so CI catches a route change without the file.
- **Every response is checked.** Tests build the app through `test/app.ts`, which checks every response of a documented route:
  - its status is documented, exactly or as `4XX`/`5XX`;
  - its content type is documented for that status;
  - its body matches the schema (Ajv, JSON Schema 2020-12).
  A setup file fails the test that received a response the file does not describe.
- **Routes, file and spec agree:** every route is in `openapi.yaml` (except hidden ones) and in the [API specification](../API_SPECIFICATION.md), and the reverse. Endpoints marked *(Should)* may still be missing from the code.

## Consequences

- On Vercel, data past its retention period is gone within a day; on a long-running server within an hour.
- On Vercel, a meeting whose `room_finished` was lost stays `live` for up to a day. Its end time in the history is still right.
- Response schemas in the file say `additionalProperties: false`, because that is what the server sends today. Clients must still ignore unknown fields ([API §1](../API_SPECIFICATION.md#other-conventions)): new fields can be added without a new version.
- A route change now also needs `npm run openapi`; the test names the command.
- **Still open:**
  - Checking the Android DTOs against the file ([Test plan §3](../TEST_PLAN.md#3-test-levels-and-tools)) is left for when the app's meeting screens use these endpoints.
  - Responses of the Vercel entrypoint's own `503 NOT_CONFIGURED` are not checked against the file; they never reach Fastify.
- **Narrow race:** someone could connect with a token issued before a meeting was found empty and ended. That needs a token younger than 10 minutes and no join or leave for 15 minutes. They stay in the LiveKit room until they leave; joins then answer `410 MEETING_ENDED`.

## Alternatives considered

- **PostgreSQL advisory lock:** not needed with steps that are safe to overlap, and nothing holds it between Vercel requests.
- **Database-side schedulers (pg_cron, Neon jobs):** tie the job to one host and do not exist in Postgres.app; they also cannot ask LiveKit.
- **Cleaning only when rows are read** (today's waiting-room expiry): never deletes data past its retention period.
- **Hourly Vercel Cron:** not available on the Hobby plan.
- **A hand-written `openapi.yaml`:** a second copy of the schemas that drifts; it would need the same contract tests.
