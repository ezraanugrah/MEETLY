# Meetly — Progress

Updated after every completed task. Newest entries first in the log.

| | |
|---|---|
| Current phase | **Phase 3 — Meetings API and LiveKit: in progress** (Phase 2 done on my side; the phone check of 2.3 and Google sign-in 2.4 wait for the owner) |
| Next phase | Phase 6 — web app on the Mac with invite links (owner's order), then Phase 4 — Android calls |
| App code | Backend on Vercel: health, landing page, and the accounts API (register, sign-in, guests, sessions, profile, account deletion). Meetings API live on Vercel (create, list, change, cancel, look up by ID); joining and the waiting room live too (task 3.2); connecting to a video room needs task 3.3. Android app with working accounts against that API: Welcome, Sign in, Register, Home (your name), Profile, Change password, delete account; English/Indonesian everywhere. APK in `apk/`. **No joining or video function works yet** |
| Last updated | 2026-12-04 |

## Status legend

| Status | Meaning |
|---|---|
| ⬜ Not started | |
| 🟡 In progress | |
| 🎭 Mock UI | Screen exists but uses fake data/behaviour; labelled in the app |
| 🔧 Implemented | Connected to the real backend/LiveKit; automated tests pass |
| ✅ Verified | Acceptance criteria checked on real devices with the real backend and LiveKit; evidence recorded below |

## Phase 3 — Meetings API and LiveKit *(in progress; criteria written 2026-12-04)*

Acceptance criteria: [Roadmap, Phase 3](ROADMAP.md#phase-3--meetings-api-and-livekit-integration). Backend only; the Android meeting screens are Phase 4.

| Task | Status | Date | Done when |
|---|---|---|---|
| 3.1 Meetings API | 🔧 Implemented | 2026-12-04 | Create (instant and scheduled), list, get, update, cancel and lookup behave as in the [API specification](API_SPECIFICATION.md); 10-digit codes are random in 1 000 000 000–9 999 999 999 ([Database §6](DATABASE.md#6-code-generation-for-meeting-ids)) and unique (a test generates 10,000 without a duplicate); only the host may change or cancel; tests for every rule. **Result:** migration `meetings` (every meeting table, enum, CHECK constraint and partial unique index of Database §3; Prisma sees no drift); module `backend/src/modules/meetings` with the endpoints of API §5 and rate limits on lookup; account deletion now cancels the account's upcoming meetings and shows "Deleted user" as its name in meetings (Database §7). 67 new tests (201 backend tests in all): 10,000 meeting IDs allocated without a duplicate; code collision retried, 503 after 5 tries; the database refuses duplicate or bad codes, a second host and a second pending request; every permission rule (host, co-host lock only, participant 403, stranger 404, guest 403); past dates refused; list order and paging without gaps; lookup limit 429. Checked against the running local server (evidence log). Decisions in [ADR 026](adr/026-meetings-data-model.md). Live on Vercel since 2026-12-04: the owner approved migrating Neon ("Migrasikan sekarang"); the migration was applied before the code reached `main`, and the live API was checked (evidence log). This migration holds every table Phase 3 needs |
| 3.2 Join flow | 🔧 Implemented (connecting to a room needs task 3.3) | 2026-12-04 | Every rule of the join section of the API specification (ended or cancelled meeting, lock, password with its own rate limit, waiting room requests, polling, admit/deny, rejoin reusing the membership) has a test; guests can join with a name only **Result:** `POST /meetings/join` with the steps of API §6 in order, the waiting room for the person waiting (poll, cancel), rejoin, and the host side of the waiting room (list, admit, deny, admit all; audit events; 60 actions/min per member). Wrong meeting passwords: 5 per meeting and caller in 15 minutes, then even the right one gets 429. A denied person can ask again after 5 minutes. Turning the waiting room off admits everyone waiting. `LiveKitGateway` interface; until task 3.3 the server answers `503 LIVEKIT_UNAVAILABLE` wherever LiveKit credentials would be handed out, so nothing pretends a call starts. 33 new tests (234 in all, run twice): every join rule in order, guests with a name only, parallel joins sharing one membership and request, capacity of 10 with reconnects not counted twice, LiveKit down, waiting-room expiry and denial, privacy of requests, admit-all within free places, FR-HOST-09 for each waiting-room endpoint. Checked on the running local server (evidence log). Decisions in [ADR 027](adr/027-join-flow-details.md) |
| 3.3 `LiveKitGateway` | ⬜ Not started | | The only code that touches the LiveKit SDK; tokens have explicit grants (never `roomAdmin`), 10-minute TTL, identity `m_<memberId>`; room limits set on creation; unit tests verify the token claims; **a token from the API connects to a real LiveKit server** (local server on the Mac, checked with the `lk` CLI) |
| 3.4 Host controls | ⬜ Not started | | Mute, mute all, remove, co-host, transfer host, lock, end for everyone; each checks the caller's role in the database and writes an audit event; authorization tests for participant, guest and non-member callers on every endpoint (FR-HOST-09) |
| 3.5 LiveKit webhooks | ⬜ Not started | | Signature verified; replaying an event changes nothing (test); meeting status and attendance follow room and participant events |
| 3.6 Cleanup, OpenAPI, contract tests | ⬜ Not started | | Stale waiting-room requests and empty meetings are cleaned up; `openapi.yaml` generated from the schemas and checked in CI; contract tests compare responses with it |

LiveKit server while building: the local server on the Mac, built from LiveKit's official source (decision 7; Go 1.27 was already installed). Tests use a fake gateway; the real-server check uses the `lk` CLI.

## Phase 2 — Accounts and sessions

Acceptance criteria: [Roadmap, Phase 2](ROADMAP.md#phase-2--accounts-and-sessions). Each task below is done only when its own criteria are met.

| Task | Status | Date | Done when |
|---|---|---|---|
| 2.1 Auth API | ✅ Done | 2026-12-04 | `/v1/auth/*` (register, login, google, guest, refresh, logout, logout-all, password change) and `GET/PATCH/DELETE /v1/me` behave as in [API §3–4](API_SPECIFICATION.md#3-auth-endpoints); tests cover FR-AUTH-01…06 (API side) and FR-ACC-01; a reused refresh token revokes its whole family (test); the limits in [API §10](API_SPECIFICATION.md#10-rate-limits-initial-values-tuned-after-testing) answer `429 RATE_LIMITED` with `Retry-After` (test); no password or token appears in logs (test); the migration applies to a fresh database and to Neon; the live Vercel API answers register/login/refresh/me. **Result:** all endpoints built (`backend/src/modules/auth`, `me`, `rate-limit`), migration `auth_sessions` (identities, guest sessions, refresh tokens, rate-limit counters) applied locally and to Neon, `JWT_PRIVATE_KEY` set in Vercel (Production, Preview; sensitive). 133 backend tests pass (57 new: passwords, tokens, rate limiter, Google verifier, every auth/account flow). Google sign-in is built and tested with a stand-in Google key; it goes live with task 2.4. ADRs 022–024. Checked live on Vercel and in CI (evidence log) |
| 2.2 Android session and data layer | 🔧 Implemented | 2026-12-04 | Tokens stored encrypted (Tink AEAD in DataStore); an interceptor adds the access token; a `401` triggers one shared refresh and a retry; a failed refresh signs the user out; problem-details `code`s map to typed errors; unit tests against a mock web server. **Result:** new modules `:core:domain` (repository interfaces, credential rules), `:core:network` (Retrofit API, interceptor, authenticator), `:core:datastore` (encrypted session file, preferences), `:core:data` (repositories, error mapping). 25 new unit tests (credential rules 3, authenticator 7 including 8 parallel requests sharing one refresh and a wrong password not causing a refresh, encrypted store 5 including tamper and lost-key cases, repositories 8 against `MockWebServer`). Found and fixed a hang: a suspend refresh inside the authenticator deadlocked OkHttp's dispatcher ([ADR 025](adr/025-android-session-storage-and-refresh.md)). Backend: request bodies now refuse unknown fields (134 tests). Checked against the live API through the screens in 2.3 |
| 2.3 Android screens wired to the API | 🔧 Implemented (phone check waiting for the owner) | 2026-12-04 | Register, Login (email) and Home with the signed-in user's name work against the live API; reopening the app stays signed in (FR-AUTH-04); Profile with sign out, sign out of all devices, change password and delete account; every text in English and Indonesian with the language button; the 🎭 labels are removed from screens that become real; Robolectric tests; APK copied to `apk/`. **Result:** new screens Welcome, Sign in, Register (`:feature:auth`), Profile and Change password (`:feature:settings`); Home shows the account's name and an empty meetings list (no sample meetings); the app follows the stored session (splash waits for it, sign-in opens Home, any end of the session returns to Welcome). New modules `:core:ui` (translated error messages) and `:core:testing` (fakes). Google and guest buttons say when they arrive instead of pretending. The Phase 1 preview list and every 🎭 label in the app are gone. 86 Android tests (29 new: ViewModels, screens, app state, 6 more screenshots). The account flows were run through the app's real network stack against the real backend (local, same code as Vercel) with `LiveApiSmokeTest`: register, token refresh, rename, change password, sign out/in, delete (evidence log). APK `apk/Meetly-0.2.0-debug.apk`. **Still open:** installing the APK on a phone and walking through the screens (the API 37 emulator does not boot on this Intel Mac) |
| 2.4 Google sign-in | ⬜ Waiting for the owner | | The owner creates a free OAuth client in Google Cloud Console (Android + Web client ids); `GOOGLE_CLIENT_IDS` set on Vercel; Credential Manager wired in the app; tested on a physical phone. Until then the API answers `503 NOT_CONFIGURED` and the app's Google button says "coming soon" |

Moved or deferred, with reasons:
- **Guest entry in the app** moves to Phase 3: a guest only exists to join a meeting, which needs the meetings API. The guest API (`POST /v1/auth/guest`) is built now in 2.1.
- **Password reset** (FR-AUTH-07, *Should*) needs an email provider; the owner will be asked before one is chosen.
- **Progressive delay after 5 failed logins** ([Security §3](SECURITY.md#3-authentication-and-sessions)) moves to Phase 8 hardening; the per-email and per-IP limits apply from 2.1.

## Phase 1 — Foundations *(approved 2026-12-04)*

Acceptance criteria: [Roadmap, Phase 1](ROADMAP.md#phase-1--foundations). The owner approved Phase 1 on 2026-12-04 ("lanjut sampai app nya selesai") and asked to continue phase by phase. Still open from its criteria: installing the APK on a physical phone (owner) and on an emulator (needs a 4 KB-page image, owner's OK).

| Task | Status | Date | Notes |
|---|---|---|---|
| 1.1 Development machine | ✅ Done | 2026-12-04 | Owner approved the installs. Official vendor builds (Homebrew on this Intel Mac builds from source): Temurin JDK 21.0.13 (user-level), Android Studio + SDK platform API 37.2, Node 26.14.0 LTS (`~/.local`), PostgreSQL 18.7 (Postgres.app), `lk` CLI 2.20.2. The LiveKit **server** has no macOS release binary: it is set up in Phase 3 (built from source or LiveKit Cloud Build, free) |
| 1.2 Android project skeleton | ✅ Done | 2026-12-04 | `build-logic` convention plugins (application, library, compose, hilt, feature, jvm), version catalog with exact pins, Gradle 9.8.1 wrapper (checksum-verified), Hilt, type-safe Navigation Compose, AndroidX splash screen, `debug` (`.debug` suffix) and minified `release` variants, per-app language (`generateLocaleConfig`). Modules now: `:app`, `:core:model`, `:core:designsystem`, `:feature:onboarding`, `:feature:auth`, `:feature:home`. The other modules in [Architecture §4.2](ARCHITECTURE.md#42-modules) are added in the phase that first needs them, so there are no empty modules. `:core:model` has `MeetingCode` (10 digits, `123 456 7890`; 6 tests). `./gradlew :app:exportDebugApk` copies the debug APK to `apk/` (gitignored) |
| 1.3 Design system | ✅ Done | 2026-12-04 | `:core:designsystem`: color, type, shape and spacing tokens ([Design System](DESIGN_SYSTEM.md)); Plus Jakarta Sans (variable font, OFL); 47 Material Symbols Rounded + Google logo; components (buttons, text fields incl. password and meeting-ID fields, cards, avatar, role badge, nav bar, pager dots, tabs, chat bubbles and input, meeting controls, status banner, Coming-soon badge, Mock-UI banner, empty state, dialog); debug **Design Catalog** with theme and language switches. 12 tests: WCAG contrast of the main text pairs (≥ 4.5:1) and icon pairs (≥ 3:1) in both themes, meeting-ID input, component behaviour (Robolectric) |
| 1.4 Static Splash, Onboarding, Login, Home | 🎭 Mock UI | 2026-12-04 | Splash (system splash screen) and Onboarding (3 pages, Skip / Next / Get started) work. **Login and Home are 🎭 Mock UI**: a "Mock UI — Sample data only. Nothing is sent or saved yet." banner is on screen, every button only shows "Not available yet. This screen is a preview.", Home uses sample data (name "Rina", two sample meetings). Debug builds open a *Phase 1 preview* menu that lists each screen and says which ones are mock. 7 UI/ViewModel tests |
| 1.5 Backend skeleton | 🔧 Implemented | 2026-12-04 | Fastify 5 + zod-validated config, problem-details errors, request ids, `/healthz` + `/readyz`, Prisma 7 with the first migration (`users`), Vitest. Checked locally: `npm ci`, `typecheck`, `lint`, `npm test` (62 tests, real PostgreSQL 18), `npm audit` (0 vulnerabilities). See [backend/README.md](../backend/README.md) |
| 1.6 CI (GitHub Actions) | ✅ Done | 2026-12-04 | `android.yml` (JDK 21, `assembleDebug lint testDebugUnitTest :core:model:test`, reports uploaded) and `backend.yml` (Node 26, PostgreSQL 18 service, `npm ci`, lint, typecheck, test with migrations, build, `npm audit`). Actions pinned to commit SHAs, read-only token. First run on commit `761feb7`: both green (evidence log) |
| 1.7 Repository hygiene | 🟡 In progress | 2026-12-04 | `.gitignore` (also ignores `apk/`, `.env`, keystores, `local.properties`), `.env.example`, Dependabot version updates (Gradle, npm, Actions; weekly). GitHub secret scanning and push protection are on (checked 2026-12-04, free for public repositories). Owner tasks in the GitHub settings: branch protection on `main` (not set yet), Dependabot security updates (off, free), licence (decision 8) |
| Extra: Vercel trial (owner's request) | ✅ Done | 2026-12-04 | The owner connected the repo to Vercel (Root Directory `backend`, preset Fastify). First deployment failed with `TS2688`; fixed with `typeRoots` and a Vercel entrypoint `backend/index.ts`. Database: Neon Postgres Free plan in Singapore via the Vercel Marketplace (owner approved), migrations applied; function region `sin1`. Live: `https://meetly-tawny-one.vercel.app/healthz`. Details in [backend/README.md](../backend/README.md). Only the health endpoints exist until Phase 2 |

## Phase 0 — Planning

| Task | Status | Date | Notes |
|---|---|---|---|
| Inspect local folder and GitHub repository | ✅ Done | 2026-12-04 | Local `Meetly/` was empty; `ezraanugrah/MEETLY` was empty (public, description "Meet Without Limits") — nothing overwritten |
| Check local development environment | ✅ Done | 2026-12-04 | Results in [Architecture §12](ARCHITECTURE.md#12-local-development-environment-checked-2026-12-04). Blocking for Phase 1: JDK 13 default, Android Studio not installed, API 37 platform missing |
| Verify dependency versions from official sources | ✅ Done | 2026-12-04 | [Architecture §5](ARCHITECTURE.md#5-technology-stack-and-versions); exact pins happen in Phase 1 |
| Evaluate LiveKit Cloud vs self-hosted, costs | ✅ Done | 2026-12-04 | [Architecture §8](ARCHITECTURE.md#8-media-infrastructure-livekit-cloud-vs-self-hosted) |
| Analyse the UI reference image | ✅ Done | 2026-12-04 | [Design System §1](DESIGN_SYSTEM.md#1-analysis-of-the-reference) |
| Write PRD, SRS, Architecture, Database, API, Design System, User Flow, Security, Test Plan, Roadmap, Progress, README, CLAUDE.md | ✅ Done | 2026-12-04 | All 13 files in the repository |
| Owner review and approval of Phase 0 | ✅ Done | 2026-12-04 | Approved with the proposed defaults (10-digit ID, `io.github.ezraanugrah.meetly`, language follows the phone, Phase 1 installs) |

## MVP feature status

Columns fill in as phases progress.

| Feature (PRD) | Requirements | UI | Backend | Status |
|---|---|---|---|---|
| F-01/02 Email + Google sign-in | FR-AUTH-01…06 | 🔧 email (Google: waits for 2.4) | 🔧 (Google: waits for 2.4) | 🟡 In progress |
| F-03 Guest access | FR-GUEST-01…02 | ⬜ | 🔧 guest sessions, joining and waiting with a name only | 🟡 In progress |
| F-04/05/16 Create and join meetings, options | FR-MEET-01…06, FR-CTRL-05 | ⬜ | 🔧 create, look up, options, join rules, limit of 10 (room credentials: 3.3) | 🟡 In progress |
| F-06/07/08 Real-time audio/video, controls, layouts | FR-MEDIA, FR-CTRL, FR-VIEW | ⬜ | ⬜ | ⬜ Not started |
| F-09/10 Participants and host controls | FR-PART-01, FR-HOST-01…09 | ⬜ | ⬜ | ⬜ Not started |
| F-11/12 Waiting room and password | FR-WAIT-01…04, FR-PASS-01…02 | ⬜ | 🔧 waiting room (wait, admit, deny, admit all, expiry, turn off), password with its limit | 🟡 In progress |
| F-13 Chat | FR-CHAT-01…05 | ⬜ | ⬜ | ⬜ Not started |
| F-14 Automatic reconnection | FR-CONN-01…04 | ⬜ | ⬜ | ⬜ Not started |
| F-15 Leave / end meeting | FR-END-01…03 | ⬜ | ⬜ | ⬜ Not started |
| F-17 Language and theme | FR-SET-01…02 | ⬜ | — | ⬜ Not started |
| F-18 Account deletion | FR-ACC-01…02 | 🔧 FR-ACC-01 | 🔧 FR-ACC-01 | 🟡 In progress |
| F-19/20 Schedule, upcoming, history *(Should)* | FR-MEET-07…09 | ⬜ | 🔧 schedule, cancel, upcoming and past lists | 🟡 In progress |
| F-21 Profile and settings *(Should)* | FR-SET-03…04 | 🔧 profile (name, password, sign out); settings in Phase 7 | 🔧 `/v1/me` | 🟡 In progress |
| F-22 Password reset *(Should)* | FR-AUTH-07 | ⬜ | ⬜ | ⬜ Not started |
| 10-participant test | NFR-SCALE-01, TEST_PLAN §6.1 | — | — | ⬜ Not started |

## Decisions waiting for the owner

| # | Decision | Proposed |
|---|---|---|
| 10 | LiveKit server for meetings between the Mac and a phone that is **not** on the same Wi-Fi, or that opens the invite link in its browser (needs HTTPS video) | **LiveKit Cloud Build plan** — free, no card, hard cap (fails instead of billing); the owner creates the account and puts the key and secret in Vercel and `backend/.env` (never in chat or the repository). Until then: the local LiveKit server on the Mac (decision 7) |
| 11 | Install `apk/Meetly-0.2.0-debug.apk` on an Android phone and try register, sign in, profile | Closes the open check of task 2.3 |
| 5 | Test phones available | Needed by Phase 4 |
| 8 | Repository licence | Owner's choice (none yet = all rights reserved) |

Answered: 9 laptops use a web app; the owner opens Meetly on the Mac first and joins from the phone through a shared link, so the web app comes right after Phase 3 (2026-12-04) · 1 Phase 0 approved · 2 meeting ID 10 digits · 3 `io.github.ezraanugrah.meetly` · 4 language follows the phone · 6 Phase 1 installs approved · 7 local LiveKit first, then Cloud Build (free).

## Pinned versions

Exact versions are pinned in `android/gradle/libs.versions.toml` and `backend/package-lock.json`; this table lists the main ones.

| Area | Versions |
|---|---|
| Toolchain | JDK 21.0.13 (Temurin), Node 26.14.0, npm 11.21.3, PostgreSQL 18.7, Gradle 9.8.1 |
| Backend | fastify 5.12.8, jose 6.2.19, zod 4.6.7, fastify-type-provider-zod 7.0.0, Prisma 7.10.1 (+ `@prisma/adapter-pg`), TypeScript 7.0.2, Vitest 5.1.2, Biome 2.6.10, tsx 4.23.15. npm override `effect` 3.22.6 (fixes GHSA-7589-6fvf-x4pw in Prisma's config package) |
| Android build | AGP 9.4.1 (built-in Kotlin), Kotlin 2.5.0, KSP 2.3.15, compileSdk 37.2, targetSdk 36, minSdk 26, Java/JVM target 17 |
| Android libraries | Compose BOM 2026.12.00 (UI 1.13.1, Material 3 1.5.0), Activity Compose 1.13.0, AppCompat 1.8.0, Core KTX 1.19.1, Core Splashscreen 1.2.0, Lifecycle 2.11.1, Navigation Compose 2.10.2, Hilt 2.61 (+ `kotlin-metadata-jvm` 2.5.0 on the KSP path, [ADR-020](ARCHITECTURE.md#10-architecture-decision-records-summary)), AndroidX Hilt 1.4.0, kotlinx-serialization 1.13.0, kotlinx-coroutines 1.11.0, Retrofit 3.0.0, OkHttp 4.12.1, DataStore 1.3.0, Tink 1.24.0 |
| Android tests | JUnit 4.13.2, Robolectric 4.18.1 (Compose UI tests and screenshots on the JVM), AndroidX Test ext-junit 1.3.0, OkHttp MockWebServer 4.12.1 |

## Evidence log

Verification evidence (date, devices, app build, backend commit, result, screenshot or recording) is added here from Phase 1 onward.

| Date | What | Where | Result |
|---|---|---|---|
| 2026-12-04 | Join flow live (commit `c0880c6`, Vercel production Ready, backend CI run 47300287021 ✅): host creates a meeting with a password → guest joins with a wrong password → with the right one typed with dashes → host lists the waiting room → guest tries the host list → host admits → guest polls → delete the host account | `meetly-tawny-one.vercel.app` from the owner's Mac (status codes only; the account deleted itself) | ✅ 401 `PASSWORD_INVALID`, 202 waiting "Tamu HP", 1 person waiting, 403, `admitted`, 503 `LIVEKIT_UNAVAILABLE` (expected until task 3.3), 204 |
| 2026-12-04 | Join flow (task 3.2) on the running local server (`npm run dev`, PostgreSQL 18, no LiveKit settings yet): host creates a meeting with a password → guest joins without a password, with a wrong one, then with the right one typed with spaces → guest polls → host lists the waiting room → guest tries the host list → host admits → guest polls → host joins own meeting → delete the host account | Owner's Intel Mac, `http://localhost:3000/v1/` | ✅ 401 `PASSWORD_REQUIRED`, 401 `PASSWORD_INVALID`, 202 waiting ("Tamu HP", guest, poll 2000 ms), pending, 1 person waiting, 403, `admitted`, then 503 `LIVEKIT_UNAVAILABLE` "Video calls are not set up on this server yet." for the guest and for the host (expected until task 3.3), 204. Backend: lint, type-check, 234 tests (twice), build, `npm audit` 0 vulnerabilities |
| 2026-12-04 | Meetings API live (task 3.1): Neon migrated (`migrate deploy`: 3 of 3 applied, `migrate diff` against the schema empty), `main` fast-forwarded to `2fe9c1f`, Vercel production deployment Ready; then a throwaway account: register → create instant → create scheduled → guest lookup typed with dashes → guest create → list → cancel → delete account → login after deletion | `meetly-tawny-one.vercel.app` from the owner's Mac (status codes and titles only; the account deleted itself) | ✅ `/readyz` 200; 201; 201 "Rapat Uji Live", host, waiting room on; 201; 200 `requiresPassword: false`; 403; 2 items; `cancelled`; 204 (deletion works with the new tables); 401. Backend CI on the branch (run 47296826437) and on `main` (run 47297373633): ✅ |
| 2026-12-04 | Meetings API (task 3.1) on the running local server (`npm run dev`, PostgreSQL 18): register → create an instant meeting with a password and `Accept-Language: id` → guest looks it up typed with dashes → list → cancel → delete the test account | Owner's Intel Mac, `http://localhost:3000/v1/` | ✅ 201 with code `9188…`, title "Rapat Ezra Live", host = creator, waiting room on, `passwordSet: true` (no password in the response); lookup 200 `requiresPassword: true`; list 1 item; cancel → `cancelled` with `endedAt`; delete 204. Backend: lint, type-check, 201 tests, build, `npm audit` 0 vulnerabilities |
| 2026-12-04 | LiveKit server built from LiveKit's official source, tag `v1.13.11` (no macOS release binary exists) | Owner's Intel Mac, Go 1.27.2 → `~/.local/bin/livekit-server` (outside the repository) | ✅ `livekit-server --version` → 1.13.11. Used for task 3.3's real-server check |
| 2026-12-04 | GitHub Actions: Android and Backend on `01b6456` (task 2.2; runs 47290977875, 47290977817), Android on `f3e2926` (task 2.3; run 47293501463) | GitHub-hosted `ubuntu-latest` | ✅ All passed |
| 2026-12-04 | `LiveApiSmokeTest`: the app's repositories, interceptor and token authenticator against the real backend (`npm run dev`, local PostgreSQL 18): register → rejected access token refreshed → profile → rename → wrong current password (no refresh) → change password → sign out → old password refused → sign in → wrong password on delete → delete → sign in refused | Owner's Intel Mac, `http://localhost:3000/v1/` (the throwaway account `smoke-…@example.test` deletes itself) | ✅ 1 test, 0 failures. Live Vercel API checked without creating accounts: `/readyz` 200 `database: ok`; a request body with an unknown field answers 400 (the strict-body change is deployed); unknown login 401 `INVALID_CREDENTIALS` |
| 2026-12-04 | `./gradlew assembleDebug lint testDebugUnitTest :core:model:test :core:domain:test :app:exportDebugApk` with the Phase 2 screens | Owner's Intel Mac, JDK 21.0.13 | ✅ Build and lint pass (warnings only: OkHttp 5 available, kept on 4.12 on purpose; 2 old unused catalog strings); 86 tests, 0 failures, 1 skipped (the opt-in live test). APK `apk/Meetly-0.2.0-debug.apk` (18.7 MB). Screenshots of Welcome, Sign in (with error), Register (with field errors), Home, Profile in English/light and Indonesian/dark checked by eye |
| 2026-12-04 | `./gradlew assembleDebug lint testDebugUnitTest :core:model:test :core:domain:test` with the new data layer | Owner's Intel Mac, JDK 21.0.13 | ✅ Build and lint pass; 57 Android tests, 0 failures (network 7, data 8, datastore 5, domain 3, model 6, design system 14, app 7, onboarding 2, auth 2, home 3) |
| 2026-12-04 | Accounts API live on Vercel (commit `31fd3f5`, Neon migrated): register → `/me` → refresh → reuse of the old refresh token → login (wrong, right) → duplicate email → guest → guest on `/me` → guest logout → Google without client id → delete account → login after deletion | `meetly-tawny-one.vercel.app` from the owner's Mac (script printing status codes only; the test account was deleted at the end) | ✅ 201, 200, 401 without token, 200, 401 on reuse and 401 for the newer token of the revoked family, 401 `INVALID_CREDENTIALS`, 200, 409 `EMAIL_TAKEN`, 201, 403 `FORBIDDEN`, 204, 503 `NOT_CONFIGURED`, 204, 401. All from `sin1`; about 0.1–0.5 s per request, 1.9 s for the first (cold start) |
| 2026-12-04 | Backend CI on commit `31fd3f5` (run 47287303339) | GitHub-hosted `ubuntu-latest`, PostgreSQL 18 service | ✅ Lint, type-check, 133 tests, build, audit |
| 2026-12-04 | `./gradlew assembleDebug lint testDebugUnitTest :core:model:test :app:exportDebugApk` | Owner's Intel Mac, JDK 21.0.13 | ✅ Build and lint pass; 32 tests, 0 failures (model 6, design system 12, onboarding 2, auth 2, home 3, app screenshots 7). APK `apk/Meetly-0.1.0-debug.apk` (15 MB) |
| 2026-12-04 | Screenshots rendered on the JVM (Robolectric, native graphics): Onboarding, Login, Home, Design Catalog in English/light and Indonesian/dark | `android/app/build/screenshots/` (not committed) | ✅ Checked by eye: layout, colors, fonts, mock banners, both languages |
| 2026-12-04 | Live API on Vercel (commit `de5b2aa`) with Neon in Singapore | `meetly-tawny-one.vercel.app`, from the owner's Mac | ✅ `/healthz` 200, `/readyz` 200 `database: ok`, unknown route 404 problem+json; served from `sin1` (`x-vercel-id: sin1::sin1`); about 0.2–0.7 s per request from Indonesia |
| 2026-12-04 | Vercel build of `backend/` with the same Vercel CLI as the failed deployment (68.5.0), then the built function run locally | Owner's Intel Mac (copy of the repo) | ✅ Before: `TS2688` reproduced. After: build OK, entrypoint `index.ts`; without `DATABASE_URL` every route answers `503 NOT_CONFIGURED`; with the local database `/healthz` 200, `/readyz` 200, unknown route 404. Backend: lint, typecheck, 65 tests pass |
| 2026-12-04 | GitHub Actions on commit `761feb7`: Android (run 47271051599) and Backend (run 47271051638) | GitHub-hosted `ubuntu-latest` | ✅ Both passed: Android build + lint + 32 tests in 4 min, backend lint + type-check + tests on PostgreSQL 18 + build + audit in under 1 min |
| 2026-12-04 | `npm ci`, `typecheck`, `lint`, `npm test`, `npm audit` | Owner's Intel Mac, PostgreSQL 18.7 | ✅ 62 tests, 0 vulnerabilities |
| 2026-12-04 | Install on the emulator (AVD Pixel 8, API 37) | Owner's Intel Mac | ⚠️ Not done: the API 37 emulator did not finish booting on this Intel Mac (stayed `offline` after two cold boots of 7–8 minutes, one CPU core busy). Likely cause: the only API 37 image is `google_apis_playstore_ps16k` (16 KB memory pages), which an Intel Mac has to emulate. Fix (needs the owner's OK, about 1.5 GB download): add a standard 4 KB-page x86_64 image (API 36). Install on a physical phone is waiting for the owner |

## Change log

- **2026-12-04** — Task 2.3: Android Welcome, Sign in, Register, Profile, Change password and real Home, connected to the API; the app follows the stored session; mock labels and the Phase 1 preview list removed; opt-in end-to-end account test. App version 0.2.0. Android: 86 tests.
- **2026-12-04** — Task 2.2: Android session and data layer (encrypted session store, Retrofit API with token refresh, repositories with typed errors); ADR 025. Backend request bodies refuse unknown fields. Android: 57 tests; backend: 134 tests.
- **2026-12-04** — Task 2.1: accounts and sessions API (register, login, Google, guest, refresh with rotation and reuse detection, logout, logout-all, password change, `/v1/me`), PostgreSQL rate limits; migration applied to Neon; 133 backend tests.
- **2026-12-04** — Owner approved Phase 1 and asked to keep going until the app is finished; Phase 2 (accounts and sessions) started with the task criteria above.
- **2026-12-04** — Owner asked for both languages everywhere with a language button (translate icon + `EN`/`ID`): `LanguageToggle` added to the design system and to Onboarding, Login and Home; the same button on the web landing page. Android: 34 tests; backend: 76 tests.
- **2026-12-04** — Owner deleted the Vercel project and asked for a new one: project `meetly` recreated with the same settings (Root Directory `backend`, preset Fastify, Node 26.x), connected to the GitHub repository, Neon `meetly-db` reconnected (data kept).
- **2026-12-04** — Backend: landing page at `/` (owner asked; the repository's website link points to the Vercel address) instead of a 404: English/Indonesian, live database status, links to the checks and GitHub. 76 backend tests.
- **2026-12-04** — Vercel trial working: Neon Postgres (Free, Singapore) connected through the Vercel Marketplace, migrations applied, function moved to `sin1`.
- **2026-12-04** — Vercel trial: fixed the failed deployment (`TS2688` from Vercel's temporary tsconfig; wrong entrypoint `src/app.ts`) with `typeRoots` and `backend/index.ts`; ADR 021. A hosted database is still needed.
- **2026-12-04** — Tasks 1.2–1.4: Android project skeleton, design system with Design Catalog, Onboarding, 🎭 mock Login and Home; tasks 1.6–1.7: GitHub Actions CI and Dependabot. Laptop web app added to the roadmap as Phase 6 (decision 9, waiting for the owner).
- **2026-12-04** — Task 1.5: backend skeleton (Fastify, Prisma 7, PostgreSQL 18, health endpoints, 62 tests).
- **2026-12-04** — Owner approved Phase 0; Phase 1 started; task 1.1 (machine set-up) done. Owner asked for Windows and Mac laptop support (decision 9).
- **2026-12-04** — Phase 0 planning documents created and pushed to GitHub.
