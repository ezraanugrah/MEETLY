# Meetly backend

Fastify + TypeScript + Prisma 7 + PostgreSQL 18 API for Meetly. Architecture: [`docs/ARCHITECTURE.md` §6](../docs/ARCHITECTURE.md#6-backend-architecture); API conventions: [`docs/API_SPECIFICATION.md`](../docs/API_SPECIFICATION.md).

## Requirements

- Node.js **26.14.x** (`node -v`; `package.json` `engines` allows `>=26.14 <27`) and npm 11.
- PostgreSQL **18** on `localhost:5432` with two databases: `meetly_dev` and `meetly_test`
  (`createdb meetly_dev && createdb meetly_test`).

## Setup

```sh
cd backend
npm ci                    # exact versions from package-lock.json
cp .env.example .env      # then set DATABASE_URL / TEST_DATABASE_URL for your machine
npm run -s keys:jwt >> .env   # adds a JWT_PRIVATE_KEY line (remove the empty one first)
npm run db:deploy         # apply migrations to the development database
npm run dev               # http://localhost:3000/healthz
```

`.env` is loaded with Node's built-in `--env-file-if-exists=.env` (no dotenv). Variables already set in the shell win over `.env`. The server validates the environment at start-up and exits with a list of invalid variables; every variable is documented in [`.env.example`](.env.example).

### LiveKit on the Mac (audio and video)

Without LiveKit settings the API still runs accounts and meetings; joining answers `503 LIVEKIT_UNAVAILABLE`. For calls, run a local LiveKit server (1.13.11, built from LiveKit's source because there is no macOS release binary; [ADR 028](../docs/adr/028-livekit-gateway-and-tokens.md)):

```sh
livekit-server --dev --bind 127.0.0.1 --config livekit-dev.yaml   # from backend/: ws://localhost:7880, key devkey / secret secret
```

[`livekit-dev.yaml`](livekit-dev.yaml) makes LiveKit post its webhooks to `http://localhost:3000/webhooks/livekit`. Those webhooks turn a meeting live, record attendance, send out removed members who reconnect with an old token, and hand the host role to a co-host when the host leaves ([ADR 030](../docs/adr/030-livekit-webhooks.md)). Without `--config`, calls still work, but none of that happens.

Then add to `.env` (LiveKit's public development key, never for production):

```sh
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
```

Restart `npm run dev`; `GET /readyz` now lists `"livekit":"ok"`. `npm run smoke:livekit` checks the whole join path, the host controls and the webhooks against the running API and LiveKit.

`HOST=0.0.0.0` (default) makes the API reachable from the Android emulator (`http://10.0.2.2:3000`) and from phones on the same Wi-Fi (`http://<Mac LAN IP>:3000`).

### Calls from phones on the same Wi-Fi

Until LiveKit Cloud exists (decision 10), a phone can join calls through the Mac when both are on the same Wi-Fi. Find the Mac's address with `ipconfig getifaddr en0` (below: `192.168.1.73`), then:

```sh
livekit-server --dev --bind 127.0.0.1 --bind 192.168.1.73 --config livekit-dev.yaml   # signalling on the LAN too
LIVEKIT_URL=ws://192.168.1.73:7880 npm run dev                                         # the shell wins over .env
```

and build the app against the Mac (from `android/`): `./gradlew :app:exportDebugApk -Pmeetly.apiBaseUrl=http://192.168.1.73:3000/v1/` → `apk/Meetly-<version>-debug-local.apk`. Debug builds allow plain HTTP only to the emulator's address, localhost and the host of a plain-HTTP `meetly.apiBaseUrl` (the generated `network_security_config.xml`). LiveKit's media already uses the Mac's LAN addresses (UDP 7882, TCP 7881).

- The API and LiveKit's development key (`devkey` / `secret`, public) are then reachable by everyone on that Wi-Fi: use it on a home network only while testing, and restart LiveKit with `--bind 127.0.0.1` alone afterwards.
- Browsers on phones cannot use it: they open the camera only on HTTPS pages, so the web app on a phone waits for hosting (decision 10).
- The Mac's firewall must let `livekit-server` and `node` accept connections, and some routers keep Wi-Fi clients apart ("AP isolation").

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Generate the Prisma client, then run `src/server.ts` with `tsx watch` (restarts on change) |
| `npm run build` | Generate the Prisma client, then compile to `dist/` with `tsc -p tsconfig.build.json` |
| `npm start` | Run the compiled server (`dist/server.js`) |
| `npm run typecheck` | Generate the Prisma client, then `tsc --noEmit` (strict) |
| `npm run lint` | Biome: lint + formatting + import order check (fails on any issue) |
| `npm run format` | Biome: apply formatting and safe fixes |
| `npm test` | Generate the Prisma client, apply migrations to `TEST_DATABASE_URL`, run Vitest (unit + integration) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run db:generate` | `prisma generate` → `src/generated/prisma` (gitignored, never committed) |
| `npm run db:migrate` | `prisma migrate dev` against `DATABASE_URL` (development only) |
| `npm run db:deploy` | `prisma migrate deploy` (applies committed migrations; CI/production) |
| `npm run keys:jwt` | Print a new Ed25519 `JWT_PRIVATE_KEY=…` line (one per environment; never commit it) |
| `npm run openapi` | Write [`openapi.yaml`](openapi.yaml) (OpenAPI 3.1) from the route schemas. Run it after changing a route and commit the file: a test fails while it is out of date |
| `npm run smoke:livekit` | End-to-end check against a running API (`MEETLY_API_URL`, default `http://localhost:3000/v1`) and the LiveKit server in `.env`: throwaway accounts, host and guest tokens connect to LiveKit, rights read back from LiveKit, tampered token refused, then host controls (role badge, mute of a real track published by the `lk` CLI if installed, ask to unmute, remove, end) and webhooks with `lk` (meeting turns live, a removed member who reconnects is sent out, the co-host becomes host when the host leaves), accounts deleted |

## Endpoints

Phase 2 adds accounts and sessions under `/v1` ([API §3–4](../docs/API_SPECIFICATION.md#3-auth-endpoints)):

| Route | Auth | What it does |
|---|---|---|
| `POST /v1/auth/register` | — | Create an account (email, password, display name) and sign in → `201 { user, tokens }` |
| `POST /v1/auth/login` | — | Sign in with email and password |
| `POST /v1/auth/google` | — | Sign in or sign up with a Google ID token (`503 NOT_CONFIGURED` until `GOOGLE_CLIENT_IDS` is set) |
| `POST /v1/auth/guest` | — | Guest session with a display name (24 hours) → `201 { guest, tokens }` |
| `POST /v1/auth/refresh` | — | Rotate the refresh token → `{ tokens }`; a reused token ends the whole session |
| `POST /v1/auth/logout` | user/guest | End the session of the given refresh token |
| `POST /v1/auth/logout-all` | user | End every session of the account |
| `POST /v1/auth/password/change` | user | Change the password; ends the other sessions |
| `GET` / `PATCH` / `DELETE /v1/me` | user | Read, edit (display name, avatar URL) or delete the account |

The web app sends `X-Meetly-Client: web`. Then the refresh token is set as an `HttpOnly`, `SameSite=Strict` cookie (`meetly_rt`, path `/v1/auth`, `Secure` in production) instead of being returned, and refresh and logout read it from there, only with that header ([ADR 032](../docs/adr/032-web-app-and-session-cookie.md), `src/modules/auth/web-session.ts`). Without the header nothing changes.

Phase 3 adds meetings, joining, LiveKit tokens, host controls and LiveKit webhooks ([API §5–8](../docs/API_SPECIFICATION.md#5-meeting-endpoints)):

| Route | Auth | What it does |
|---|---|---|
| `POST /v1/meetings` | user | Create an instant or scheduled meeting; the caller becomes host → `201` meeting with a 10-digit `code` |
| `GET /v1/meetings?scope=upcoming\|past&limit&cursor` | user | Meetings the user created or joined, paged |
| `GET /v1/meetings/{id}` | user (member) | One meeting with the caller's role |
| `PATCH /v1/meetings/{id}` | host (co-host: `options.locked` only) | Title, schedule, options, password (`null` removes it) |
| `POST /v1/meetings/{id}/cancel` | host | Cancel an upcoming meeting |
| `POST /v1/meetings/lookup` | user/guest | `{ code }` (spaces and dashes allowed) → `{ code, status, requiresPassword }` |
| `POST /v1/meetings/join` | user/guest | `{ code, password?, displayName? }` → `200` with LiveKit credentials, or `202` waiting room |
| `GET` / `DELETE /v1/join-requests/{id}` | user/guest (own request) | Poll the waiting room (credentials once admitted) / leave it |
| `POST /v1/meetings/{id}/rejoin` | user/guest (admitted) | New LiveKit credentials |
| `GET /v1/meetings/{id}/join-requests` | host, co-host | People waiting |
| `POST /v1/meetings/{id}/join-requests/{requestId}/admit` · `/deny` · `…/admit-all` | host, co-host | Waiting-room decisions (audited) |
| `GET /v1/meetings/{id}/members` | host, co-host | People in the meeting with roles |
| `POST /v1/meetings/{id}/members/{memberId}/mute` | host, co-host | `{ source: "microphone" \| "camera" }` → `{ tracksMuted }`; server mute, nobody can unmute someone else |
| `POST /v1/meetings/{id}/mute-all` | host, co-host | `{ source: "microphone" }` → `{ participantsMuted }` (not the host or co-hosts) |
| `POST /v1/meetings/{id}/members/{memberId}/ask-unmute` | host, co-host | Prompt on `meetly.control` → `204` |
| `POST /v1/meetings/{id}/members/{memberId}/remove` | host, co-host | Disconnect and block rejoining → `204` |
| `PATCH /v1/meetings/{id}/members/{memberId}` | host | `{ role: "cohost" \| "participant" }` (guests cannot be co-host) |
| `POST /v1/meetings/{id}/transfer-host` | host | `{ memberId }` → caller becomes co-host |
| `POST /v1/meetings/{id}/end` | host | End for everyone: status `ended`, LiveKit room deleted → `204` |
| `POST /webhooks/livekit` | LiveKit's signature | Room and participant events (`application/webhook+json`, signed with the API key) → `200 { outcome }`; `401` unsigned, `503` without LiveKit settings |

Host controls act only on people ranked below the caller (host > co-host > participant) and write audit events ([ADR 029](../docs/adr/029-host-controls.md)). LiveKit credentials (task 3.3): a token for identity `m_<memberId>` with explicit grants and a 10-minute lifetime ([API §8](../docs/API_SPECIFICATION.md#8-livekit-integration-contract)). On a server without LiveKit settings (Vercel today), everything that would hand out credentials answers `503 LIVEKIT_UNAVAILABLE`; the waiting room works without it.

Rate limits (API §10) answer `429 RATE_LIMITED` with `Retry-After`. Health and the landing page:

| Route | Response |
|---|---|
| `GET /healthz` | `200 {"status":"ok"}` — process is alive |
| `GET /readyz` | `200 {"status":"ready","checks":{"database":"ok","livekit":"ok"}}` (`livekit` only when LiveKit is configured), or `503` problem+json with `code: "NOT_READY"` and `checks` |
| `GET /` | Landing page for browsers (English/Indonesian, live database and LiveKit status, links); JSON for other clients. Self-contained HTML (no scripts or external files) with a strict `Content-Security-Policy` |

Internal (not in `openapi.yaml`): `GET /internal/cleanup` runs the cleanup job once for Vercel Cron. It needs `Authorization: Bearer $CRON_SECRET`; without `CRON_SECRET` it answers `503 NOT_CONFIGURED`, to anyone else `401` ([API §11](../docs/API_SPECIFICATION.md#11-internal)).

The whole contract is in [`openapi.yaml`](openapi.yaml), generated from the same zod schemas the routes validate with ([ADR 031](../docs/adr/031-cleanup-and-openapi.md)).

Every response carries `X-Request-Id` (a well-formed incoming value is reused, otherwise a UUID is generated). Errors are RFC 9457 `application/problem+json` with `type`, `title`, `status`, `code`, `detail`, `requestId` (and `errors[]` for `VALIDATION_FAILED`). Unexpected errors return a generic `500 INTERNAL`; details only go to the logs.

## Layout

```
index.ts                  Vercel entrypoint (see "Vercel" below); not used locally
src/
├─ server.ts              start-up, graceful shutdown (SIGINT/SIGTERM)
├─ vercel.ts              request handler for Vercel Functions
├─ app.ts                 buildApp(config, deps): Fastify instance (tests inject their own deps)
├─ config/env.ts          zod-validated environment
├─ plugins/               request id, problem-details error + 404 handlers, access-token check (requireAuth),
│                         OpenAPI document (@fastify/swagger + zod schemas)
├─ jobs/                  cleanup job (ADR 031): repository · job · GET /internal/cleanup
├─ lib/                   errors, logger (pino redaction), Prisma client factory, timeouts,
│                         password hashing (argon2id), access/refresh tokens, UUIDv7, language
├─ modules/health/        routes · schemas · service · repository
├─ modules/home/          GET / landing page (EN/ID) and its route
├─ modules/auth/          /v1/auth/*: routes · schemas · service · users and sessions repositories · Google verifier
├─ modules/me/            /v1/me: routes · service
├─ modules/meetings/      /v1/meetings: meetings, joining, the waiting room and host controls (routes ·
│                         schemas · services · repositories · staff guard · meeting-code ID generator ·
│                         lobby notices); /webhooks/livekit and the room events it applies
├─ modules/livekit/       LiveKitGateway interface and its SDK implementation (the only code that
│                         imports livekit-server-sdk: rooms, participants, tokens, data, ping,
│                         webhook signatures)
├─ modules/rate-limit/    PostgreSQL fixed-window limiter (service · repository)
└─ generated/prisma/      Prisma client (generated, gitignored)
scripts/generate-jwt-key.mjs  prints a new JWT_PRIVATE_KEY
scripts/livekit-smoke.ts      end-to-end check against a real LiveKit server (npm run smoke:livekit)
scripts/generate-openapi.ts   writes openapi.yaml (npm run openapi)
openapi.yaml                  OpenAPI 3.1 contract, generated; checked by test/contract
livekit-dev.yaml              local LiveKit config: webhooks to the local API (development key only)
prisma/
├─ schema.prisma          models (camelCase fields mapped to snake_case columns)
└─ migrations/            SQL migrations (committed, reviewed)
test/
├─ global-setup.ts        applies migrations to the test database
├─ app.ts                 buildApp for tests: the real app plus a check of every response against openapi.yaml
├─ contract/              response checker, per-test setup (fails a test on a response the file does not
│                         describe), and tests that the file, the routes and the API spec agree
├─ unit/                  env, errors, request id, logger redaction, landing page, passwords, tokens,
│                         rate limiter, Google verifier, meeting codes and UUIDv7, LiveKit tokens
│                         and server calls (against a local stand-in for LiveKit's API)
└─ integration/           health, landing page, users table, Vercel handler, every auth/account
                          flow (FR-AUTH-01…06, FR-ACC-01, guests, Google), every meetings, join and
                          host-control rule (FR-HOST-09 on every host endpoint), every cleanup rule
                          at its boundary, against PostgreSQL;
                          `test/fakes/livekit.ts` stands in for LiveKit
```

## Vercel (owner's trial, 2026-12-04)

The owner connected this repository to a Vercel project, so every push to `main` deploys the API as a Vercel Function. The same code runs locally; only the entrypoint differs.

| Vercel project setting | Value |
|---|---|
| Root Directory | `backend` |
| Framework Preset | Fastify |
| Node.js Version | 26.x |
| Build Command | default (`npm run build`) |
| Function region | `sin1` (Singapore), set in [`vercel.json`](vercel.json) next to the database |

- **Entrypoint:** Vercel serves the first of `app`, `index`, `server`, `src/app`, `src/index`, `src/server` (`.ts`/`.js`) that imports `fastify`. `index.ts` is first, so it must stay at the top level with its `import 'fastify'`. Without it Vercel would pick `src/app.ts`, which builds the app but never serves it.
- **TypeScript:** Vercel compiles with its own temporary `tsconfig.json` in `/tmp` that extends ours. `tsconfig.json` therefore sets `typeRoots` explicitly; otherwise `types: ["node"]` is looked up in `/tmp` and the build fails with `TS2688`.
- **Database:** Neon Postgres, Free plan, region Singapore (`aws-ap-southeast-1`), resource `meetly-db`, added through the Vercel Marketplace on 2026-12-04 (owner approved). The integration manages the environment variables in the Vercel project (production, preview and development): the app uses `DATABASE_URL` (pooled); `DATABASE_URL_UNPOOLED` is the direct connection for migrations. A free Neon database sleeps when idle, so the first request after a pause is slower.
- **Migrations** (after adding one under `prisma/migrations/`): pull the variables into a file outside the repository (`vercel env pull <file> --environment=production`), then run `DATABASE_URL=<value of DATABASE_URL_UNPOOLED> npm run db:deploy`, and delete the file.
- **Secrets:** `JWT_PRIVATE_KEY` is set in the Vercel project for Production and Preview (`npm run -s keys:jwt`, then `vercel env add JWT_PRIVATE_KEY production` with the PEM on stdin; never in the repository). `GOOGLE_CLIENT_IDS` is added once the owner has created the Google OAuth client (task 2.4). `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are added once the owner has created a LiveKit Cloud project; until then joins on Vercel answer `503 LIVEKIT_UNAVAILABLE` and `/readyz` leaves LiveKit out. The Vercel entrypoint trusts `X-Forwarded-For` for client IPs, because Vercel overwrites that header.
- **Cleanup (task 3.6):** [`vercel.json`](vercel.json) adds a Vercel Cron job: every day at 19:00 UTC (02:00 WIB) Vercel calls `GET /internal/cleanup` with `Authorization: Bearer $CRON_SECRET`. `CRON_SECRET` (64 random hex characters, sensitive) was set for Production on 2026-12-07 with `vercel env add CRON_SECRET production --sensitive`, never in the repository; changing it needs a redeploy. Without it the endpoint answers `503` and nothing is cleaned on Vercel. The Hobby plan runs cron jobs once a day at most; a long-running server (`npm start`) runs the job every hour itself.
- **Invalid environment:** if `DATABASE_URL` or `JWT_PRIVATE_KEY` is missing or invalid, every request returns `503` problem+json with `code: "NOT_CONFIGURED"`, and the function log names the variable. Vercel sets `NODE_ENV=production`. Changes to environment variables need a new deployment.
- **Log warning:** `pg` prints a "SECURITY WARNING" about `sslmode=require` at start-up. It means `require` is treated as the stricter `verify-full` (certificate checked), which is what we want; nothing to fix.
- **Check a build locally** with the same CLI version Vercel uses (shown at the top of its build log), from a copy of the repository so `.vercel/` and `.env.local` stay out of this checkout: `vercel link`, `vercel pull --environment=production`, `vercel build --prod`.
- **Limits:** Vercel runs the HTTP API only. LiveKit (audio and video) cannot run on Vercel. The Hobby plan is for non-commercial use.

## Database and migrations

- Prisma **7.10.1**, pinned exactly. Do not follow the CLI's "update available" banner: npm's `latest` tag for `prisma` points to an 8.0 release candidate.
- Prisma 7 reads its settings from [`prisma.config.ts`](prisma.config.ts) and connects through the `@prisma/adapter-pg` driver adapter.
- Prisma cannot express PostgreSQL extensions or `CHECK` constraints. For such changes, create the migration with
  `npm run db:migrate -- --create-only --name <name>`, edit the SQL, then run `npm run db:migrate` to apply it.
- Check that migrations, schema and database agree (all should print "No difference detected"):

  ```sh
  node --env-file-if-exists=.env node_modules/prisma/build/index.js migrate diff \
    --from-config-datasource --to-schema prisma/schema.prisma --exit-code
  ```

  `--from-migrations` / `--to-migrations` diffs also need a shadow database (`SHADOW_DATABASE_URL`). Use a dedicated database for it, not `meetly_test`: Prisma resets the shadow database.

## Tests

`npm test` runs unit, integration and contract tests (every response the tests receive is checked against `openapi.yaml`, see [ADR 031](../docs/adr/031-cleanup-and-openapi.md); a fresh `JWT_PRIVATE_KEY` is generated for every run in `vitest.config.ts`; each test uses its own emails and client IPs so rate-limit counters never collide) that use `app.inject()` against the real PostgreSQL database in `TEST_DATABASE_URL`. The global setup refuses to run unless the database name ends in `_test`. Locally the tests use your Homebrew/Postgres.app PostgreSQL; CI uses a PostgreSQL service (Testcontainers needs Docker and is CI-only).

## Dependency notes

- Exact versions only (no `^`/`~`); `package-lock.json` is committed.
- `livekit-server-sdk` 2.20.1: only `src/modules/livekit/livekit.sdk-gateway.ts` imports it. For `*.livekit.cloud` hosts the SDK retries other regions (at most 3 attempts of 5 s each).
- `overrides.effect = 3.22.6`: `@prisma/config` 7.10.1 pins `effect@3.20.0`, which has a high-severity advisory (GHSA-7589-6fvf-x4pw, fixed after 3.22.0). Remove the override when a Prisma 7.x release ships a fixed version.
- `allowScripts` (npm 11 blocks dependency install scripts by default): only `@prisma/engines@7.10.1` may run its postinstall (downloads the Prisma schema engine used by `migrate`). `prisma` (Node version check), `esbuild` and `fsevents` (prebuilt binaries already installed) are denied. Re-review with `npm install-scripts ls` after upgrades.
