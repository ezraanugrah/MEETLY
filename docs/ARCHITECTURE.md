# Meetly — Architecture

| | |
|---|---|
| Document status | Phase 0 draft, waiting for owner approval |
| Last updated | 2026-12-04 (versions and prices checked on this date) |
| Related | [SRS](SRS.md) · [API](API_SPECIFICATION.md) · [Database](DATABASE.md) · [Security](SECURITY.md) · [Roadmap](ROADMAP.md) |

## 1. Goals that shape the architecture

1. **Real calls, not demos.** Media runs on a production-grade SFU (LiveKit). Fakes exist only in tests and previews.
2. **The server decides who gets in.** Nobody receives media until the backend issues a LiveKit token, so the waiting room, password, lock and removal cannot be bypassed from the client.
3. **Light on the network and the phone.** Simulcast, adaptive stream, dynacast, speech-tuned audio, and only visible tiles subscribe to video.
4. **Small, testable pieces.** Clean Architecture layers on Android, a layered backend, and an interface in front of LiveKit on both sides.
5. **Cheap to run until there are users.** $0 for development; the paid options are chosen by the owner (see §8).

## 2. System context

```mermaid
flowchart LR
    subgraph Device["Android device"]
        App["Meetly app<br/>Kotlin · Compose"]
    end
    subgraph Backend["Meetly backend"]
        API["Meetly API<br/>Node.js · TypeScript · Fastify"]
        DB[("PostgreSQL 18")]
    end
    subgraph Media["Media"]
        LK["LiveKit server (SFU)<br/>+ embedded TURN"]
    end
    Google["Google Identity"]

    App -- "HTTPS REST /v1<br/>auth, meetings, host controls" --> API
    App -- "WSS signalling + WebRTC media<br/>UDP → TCP 7881 → TURN/TLS 443" --> LK
    App -- "Credential Manager" --> Google
    API -- "SQL" --> DB
    API -- "Server API (HTTPS, API key + secret)<br/>create/delete room, mute, remove, send data" --> LK
    LK -- "Signed webhooks<br/>room & participant events" --> API
    API -- "Verify Google ID token" --> Google
```

| Part | Responsibility | Does **not** do |
|---|---|---|
| Android app | UI, device media (camera, mic, audio routing), LiveKit client connection, chat over LiveKit, local settings | Decide permissions; hold any server secret |
| Meetly API | Accounts and sessions, meetings and IDs, membership and roles, waiting room, passwords, LiveKit token issuing, host controls, webhooks, cleanup jobs | Carry audio, video or chat |
| PostgreSQL | Durable state ([Database](DATABASE.md)) | Store media or chat |
| LiveKit | Forward audio/video/data between participants, TURN relay, enforce token grants and room size | Know about accounts or meeting rules |

## 3. Repository layout (monorepo)

```
MEETLY/
├─ android/                 Gradle project (Phase 1)
├─ backend/                 Node.js + TypeScript project (Phase 1)
├─ infra/                   LiveKit configs, deployment notes (no secrets)
├─ docs/                    Planning and design documents
├─ .github/workflows/       CI for android and backend
├─ README.md
└─ CLAUDE.md
```

## 4. Android app architecture

### 4.1 Layers (Clean Architecture + MVVM)

```mermaid
flowchart TB
    UI["Presentation<br/>Compose screens · ViewModels (StateFlow&lt;UiState&gt;)"]
    Domain["Domain (pure Kotlin)<br/>use cases · models · repository interfaces"]
    Data["Data<br/>repositories · Retrofit API · DataStore · MeetingSession (LiveKit)"]
    UI --> Domain
    Data --> Domain
```

- **Presentation:** each screen has a `ViewModel` exposing one immutable `UiState` as `StateFlow`, and receiving user intents as functions. One-off effects (navigate, show snackbar) go through a `Channel`. Composables are stateless where possible and previewable in light/dark and both languages.
- **Domain:** use cases such as `CreateMeetingUseCase`, `JoinMeetingUseCase`, `AdmitParticipantUseCase`, `ToggleMicrophoneUseCase`. No Android or library types. Errors are a sealed `DomainError` mapped from API problem `code`s.
- **Data:** repositories implement domain interfaces. Network through Retrofit; tokens and preferences in DataStore; real-time through `MeetingSession`.
- Coroutines everywhere; dispatchers injected so tests control time.

### 4.2 Modules

| Module | Contents |
|---|---|
| `:app` | `Application`, single `MainActivity`, navigation graph, Hilt setup, build variants |
| `:build-logic` | Gradle convention plugins (Android library, Compose, Hilt, feature) so every module is configured the same way |
| `:core:model` | Plain Kotlin models (User, Meeting, Member, ParticipantState, ChatMessage) |
| `:core:domain` | Use cases and repository interfaces; the `MeetingSession` interface and its call state (plain Kotlin, [ADR 033](adr/033-android-calls-livekit.md)) |
| `:core:data` | Repository implementations |
| `:core:network` | Retrofit service, DTOs, auth interceptor, token-refresh authenticator, problem-details parsing |
| `:core:datastore` | Encrypted session store (Tink + Android Keystore), user preferences (language, theme, defaults) |
| `:core:rtc` | `LiveKitMeetingSession` (the only LiveKit code), `ParticipantVideo` renderer, ongoing-call foreground service, audio routing |
| `:core:designsystem` | Theme, tokens, components from [Design System](DESIGN_SYSTEM.md), debug Design Catalog |
| `:core:ui` | Shared screen pieces (error views, permission rationale, formatters) |
| `:core:testing` | Fakes (including `FakeMeetingSession`), test rules, fixtures |
| `:feature:onboarding` | Splash and onboarding |
| `:feature:auth` | Login, register, Google, guest entry |
| `:feature:home` | Dashboard |
| `:feature:meeting` | New meeting, join, pre-join, waiting room, meeting room, participants, chat |
| `:feature:schedule` | Schedule meeting, Meetings tab (upcoming and history) |
| `:feature:settings` | Profile and settings, account deletion |

Features depend on `core` modules, never on each other; navigation between features goes through routes defined in `:app`.

### 4.3 Real-time layer: `MeetingSession`

All LiveKit code lives behind one interface. Since [ADR 033](adr/033-android-calls-livekit.md) the interface is plain Kotlin in `:core:domain` and the LiveKit implementation is in `:core:rtc`. The sketch below is the plan; the implemented interface (Phase 4) has no chat or control events yet, which come with Phase 5:

```kotlin
interface MeetingSession {
    val connection: StateFlow<ConnectionState>        // Connecting, Connected, Reconnecting, Disconnected(reason)
    val participants: StateFlow<List<ParticipantState>> // name, role, mic/camera, speaking, quality, video track handle
    val activeSpeaker: StateFlow<ParticipantId?>
    val chat: StateFlow<List<ChatMessage>>
    val controlEvents: Flow<ControlEvent>             // lobby requests, ask-to-unmute
    suspend fun connect(credentials: LiveKitCredentials, options: JoinOptions)
    suspend fun setMicrophoneEnabled(enabled: Boolean)
    suspend fun setCameraEnabled(enabled: Boolean)
    suspend fun switchCamera()
    suspend fun selectAudioOutput(device: AudioDevice)
    suspend fun sendChat(text: String, toParticipant: ParticipantId? = null)
    suspend fun leave()
}
```

- `LiveKitMeetingSession` is the only implementation shipped in release builds.
- `FakeMeetingSession` lives in `:core:testing`, used by unit tests and Compose previews only. It never appears in a release build and is never counted as a working feature.
- Room options set explicitly (the Android SDK defaults `adaptiveStream` and `dynacast` to **off**): `adaptiveStream = true`, `dynacast = true`, simulcast on with the default 720p capture and two lower layers, microphone with a speech-tuned Opus preset, DTX on.
- An ongoing-call **foreground service** (types camera + microphone) owns the session while a meeting is active, so the call survives leaving the app. The LiveKit SDK does not provide this service; Meetly does.

### 4.4 Other Android decisions

| Topic | Decision |
|---|---|
| DI | Hilt |
| Navigation | Navigation Compose 2.x with type-safe routes (Navigation 3 re-evaluated after the MVP) |
| Networking | Retrofit 3 + OkHttp 4.12 (the OkHttp line LiveKit and Retrofit declare) + kotlinx.serialization |
| Images | Coil 3 (avatars) |
| Local storage | DataStore only; no Room database in the MVP (nothing needs offline caching yet) |
| Google sign-in | Credential Manager + Google ID library |
| Build variants | `debug` (local backend at `10.0.2.2`, cleartext allowed for it only), `staging`, `release` (R8, no logs). Base URLs come from Gradle properties, not secrets |
| Localization | `values/` (English) and `values-in/` (Indonesian), per-app language |
| Splash | `core-splashscreen` |

## 5. Technology stack and versions

Checked on 2026-12-04 against official sources (Google Maven and developer.android.com, Maven Central, GitHub releases, nodejs.org, postgresql.org, the npm registry, docs.livekit.io). The rule is **the newest versions that are officially tested together**, not simply the newest of each. Exact versions are pinned in Phase 1 (Gradle version catalog, `package-lock.json`) after a clean build and test run, and recorded in [Progress](PROGRESS.md).

### 5.1 Android

| Component | Proposed | Notes |
|---|---|---|
| Android Studio | Rabbit 2 \| 2026.2.2 Patch 3 | Still ships an Intel macOS build, but Google says it is "phasing out support for Mac with Intel chips" (no date) |
| JDK for Gradle | 21 (Temurin, or Android Studio's bundled runtime) | AGP needs JDK 17+; the machine's default JDK is 13 |
| Android Gradle Plugin | 9.4.1 | 9.5.3 is newer but outside Kotlin 2.5.0's tested AGP range (8.8.2–9.4.1) |
| Gradle (wrapper) | 9.8.1 | Highest Gradle in Kotlin 2.5.0's tested range |
| Kotlin + Compose compiler plugin | 2.5.0 | Released 2026-12-02; move to 2.5.x patches when available |
| KSP | 2.3.15 | Needed by Hilt (kapt does not work with AGP 9 built-in Kotlin) |
| Compose BOM | 2026.12.00 (Compose UI 1.13.1, Material 3 1.5.0) | Requires compileSdk 37 (minor ≥ 1) and AGP ≥ 9.3.1 |
| compileSdk / targetSdk / minSdk | 37 / 36 / 26 | Google Play has required target 36 for new apps and updates since 2026-08-31; libraries need min 23; 26 chosen for simpler APIs |
| LiveKit Android SDK | `io.livekit:livekit-android` 2.31.0 | Built by LiveKit with AGP 8.7 / Kotlin 1.9 / SDK 35. **Checked in the Phase 4 spike (2026-12-07):** compiles, passes lint and runs its tests with AGP 9.5.3, Kotlin 2.5.0 and compile SDK 37, with no workaround ([ADR 033](adr/033-android-calls-livekit.md)). Needs JitPack for `audioswitch`, limited with `exclusiveContent` to that one group |
| LiveKit Compose components | 2.4.2 (optional) | Pins old dependency versions; used only if the Phase 4 spike shows it works cleanly, otherwise we wrap the SDK's renderer ourselves |
| Hilt / androidx.hilt | 2.61 / 1.4.0 | Hilt Gradle plugin 2.59+ requires AGP 9 |
| Navigation Compose | 2.10.2 | |
| Lifecycle / DataStore | 2.11.1 / 1.3.0 | |
| kotlinx-coroutines / kotlinx-serialization | 1.11.0 / 1.13.0 | |
| Retrofit / OkHttp | 3.0.0 / 4.12.1 | OkHttp 5.5.1 exists; not adopted until compatibility with LiveKit is confirmed |
| Coil | 3.6.3 | |
| Credential Manager / Google ID | 1.6.0 / 1.2.1 | |
| core-splashscreen | 1.2.0 | |
| Google Tink (token encryption) | `tink-android` 1.24.0 | AES-256-GCM with an Android Keystore master key ([ADR 025](adr/025-android-session-storage-and-refresh.md)) |
| Tests | JUnit 4.13.2, kotlinx-coroutines-test, Turbine 1.2.1, MockK 1.14.13, Compose UI test (BOM), Macrobenchmark / Baseline Profile 1.5.0 | |

### 5.2 Backend

| Component | Proposed | Notes |
|---|---|---|
| Node.js | 26 LTS (26.14.0) | Active LTS since 2026-10-28, maintained until 2029-04-30. The machine has 26.0.0, a pre-LTS build missing four security releases — update first |
| TypeScript | 7.0.x for type-checking | TS 7 (native port) has no programmatic API yet; ESLint's TypeScript parser uses the `@typescript/typescript6` package. If that setup is unreliable, pin TypeScript 6 everywhere |
| HTTP framework | Fastify 5.12.x | Fastify's support page lists only Node 20/22; Node 26 is verified by CI in Phase 1 (fallback: Node 24 LTS, maintained until 2028-04-30) |
| Validation | zod 4.6.x | Schemas shared by validation and OpenAPI generation |
| ORM | Prisma 7.10.1 + `@prisma/adapter-pg` 7.10.1 | **Pin exactly**: npm's `latest` tag for the `prisma` CLI currently points to an 8.0 release candidate |
| Database | PostgreSQL 18 (18.7) | 19.0 came out 2026-11-19; managed providers usually lag, so 18 is the safer choice; 18 has built-in `uuidv7()` |
| LiveKit server SDK | `livekit-server-sdk` 2.20.1 | Tokens, room service, webhooks |
| LiveKit server | v1.13.11 | Local dev server and self-hosted option |
| LiveKit CLI | `lk` v2.20.2 | Includes `lk perf load-test` for simulated participants |
| Auth libraries | jose 6.2.x, @node-rs/argon2 2.2.x, google-auth-library 11.3.x | |
| Logging | pino (Fastify built-in) | Redaction rules in [Security §8](SECURITY.md#8-backend) |
| Tests | Vitest 5.1.x, supertest 7.3.x, @testcontainers/postgresql 12.2.x | Testcontainers needs Docker → runs in CI; locally the tests use the Homebrew PostgreSQL |

## 6. Backend architecture

```
backend/src/
├─ server.ts                start-up, graceful shutdown
├─ app.ts                   Fastify instance and plugins
├─ config/env.ts            zod-validated environment (refuses to start on missing secrets)
├─ plugins/                 auth, rate limit, request id, problem-details errors
├─ modules/
│  ├─ auth/                 routes · schemas · service · repository · tokens
│  ├─ users/
│  ├─ meetings/             create, list, update, cancel, lookup
│  ├─ join/                 join, waiting room, rejoin
│  ├─ host-controls/        admit/deny, mute, remove, roles, transfer, end
│  ├─ livekit/              LiveKitGateway interface + SDK implementation
│  └─ webhooks/             LiveKit webhook receiver
├─ jobs/                    cleanup: unstarted and abandoned meetings, waiting requests, retention
└─ lib/                     crypto, meeting-code generator, clock, errors
```

- **Route → service → repository.** Routes validate input and map errors; services hold the rules from the [SRS](SRS.md) and run in database transactions; repositories are the only code that touches Prisma.
- **`LiveKitGateway` interface** (create room, issue token, mute track, remove participant, update attributes, send data, delete room). Tests use a fake; integration tests in Phase 3 also run against a real local LiveKit dev server.
- The cleanup job runs in-process every hour on a long-running server, and once a day on Vercel (Vercel Cron → `GET /internal/cleanup` with `CRON_SECRET`). Every step is safe to run twice or at the same time, so no lock is needed ([ADR 031](adr/031-cleanup-and-openapi.md)).
- `backend/openapi.yaml` (OpenAPI 3.1) is generated from the route schemas (`npm run openapi`); contract tests check every response the tests receive against it ([ADR 031](adr/031-cleanup-and-openapi.md)).
- The API is stateless; it can run on any host and scale horizontally later.

## 7. Key sequences

The join and waiting-room sequences are in [User Flow §3–5](USER_FLOW.md). Two more:

### Host mutes a participant

```mermaid
sequenceDiagram
    participant H as Host app
    participant API as Meetly API
    participant DB as PostgreSQL
    participant LK as LiveKit
    participant P as Participant app
    H->>API: POST /v1/meetings/{id}/members/{memberId}/mute {source: microphone}
    API->>DB: check caller role (host/cohost) and target
    API->>LK: mutePublishedTrack(room, identity, trackSid, true)
    LK-->>P: track muted by server
    LK-->>H: participant mic state = off
    API->>DB: insert audit_events
    API-->>H: 200
    P->>P: banner "The host muted you" (can unmute self)
```

### Network drop and recovery

```mermaid
sequenceDiagram
    participant App
    participant LK as LiveKit
    participant API as Meetly API
    App--xLK: connection lost
    App->>App: ConnectionState = Reconnecting (banner)
    App->>LK: resume: signal reconnect + ICE restart
    alt resume works
        LK-->>App: Reconnected (tracks keep going)
    else full reconnect
        App->>LK: new connection with refreshed token
        LK-->>App: Reconnected (participants re-announced)
    else SDK gives up
        App->>App: Disconnected → show "Rejoin"
        App->>API: POST /v1/meetings/{id}/rejoin
        API-->>App: new LiveKit credentials (if still allowed)
        App->>LK: connect
    end
```

## 8. Media infrastructure: LiveKit Cloud vs self-hosted

### 8.1 Options compared

| | LiveKit Cloud | Self-hosted LiveKit (one VM) |
|---|---|---|
| Setup | Create a project, copy URL + API key/secret | VM, domain + TURN domain with real TLS certificates, open ports, install via LiveKit's config generator (Docker, Caddy, systemd) |
| Region near Indonesia | Singapore (no Jakarta region listed); region pinning only on the Scale plan | Any provider region, including Jakarta or Singapore |
| TURN | Managed | Embedded TURN in LiveKit (TURN/TLS on 443, TURN/UDP 3478) — no separate coturn needed |
| Required ports (self-hosted) | — | 80 and 443 (TLS, TURN/TLS), TCP 7881, UDP 3478, UDP 50000–60000 (or single UDP port mux) |
| Redis | Managed | Not needed for one node; required for multi-node, egress and ingress |
| Operations | None | TLS renewal (Caddy automates), upgrades (change image tag), monitoring (Prometheus metrics), backups of config, single point of failure |
| Only on Cloud | Global mesh / nearest edge, dashboard and analytics, token revocation, managed agents, noise cancellation, 99.99 % uptime target, support | — |
| Free option | **Build plan**: $0, no credit card, 5,000 participant-minutes and 50 GB downstream per month, 100 concurrent connections; at the cap new requests **fail instead of billing** | Local `livekit-server --dev` on the Mac (LAN only) — $0. Oracle Cloud Always Free (2 OCPU / 12 GB) exists but signup needs a card and capacity is unreliable |

Sources: livekit.com/pricing, docs.livekit.io (quotas and limits, billing, firewall, region pinning, self-hosting deployment, VM guide, ports and firewall, benchmark), provider pricing pages listed in §8.4.

### 8.2 Bandwidth estimate

Android SDK defaults: 720p capture at about 1.7 Mbps, simulcast layers at about 0.45 Mbps (360p) and 0.16 Mbps (180p); Opus audio at 48 kbps by default (Meetly uses a speech preset, which lowers this).

SFU egress ≈ N × (video layers each viewer receives + (N − 1) × audio bitrate). 1 Mbps sustained for an hour ≈ 0.45 GB.

| 10 people, everyone publishing camera | Per viewer | Whole room, server egress |
|---|---|---|
| Gallery, small tiles (low layers) | ~1.9 Mbps ≈ 0.8 GB/h | ~8.4 GB/h |
| Gallery, medium layers | ~4.5 Mbps ≈ 2.0 GB/h | ~20 GB/h |
| Speaker view (1 high + thumbnails) | ~3.4 Mbps ≈ 1.5 GB/h | ~15 GB/h |
| 6 people (low / medium / speaker) | | ~2.8 / 6.7 / 7.0 GB/h |
| **Without adaptive stream and dynacast** (every tile at 720p) | | **~71 GB/h** |

These are upper-bound estimates (maximum bitrate per layer, all audio counted; DTX and real encoders usually use less, packet headers add 5–10 %). On a phone, a gallery page shows at most 5 remote tiles, so a phone typically receives well under 1.5 GB/h. The last row is why adaptive stream and dynacast are switched on explicitly.

### 8.3 Cost scenarios (USD per month, estimates)

| Scenario | LiveKit Cloud | Self-hosted |
|---|---|---|
| Development: ~13 h/month, 4 people | **$0** on Build (near the 50 GB cap in speaker view) | $0 with the local dev server |
| Development: ~13 h/month, 10 people | Above the Build cap → Ship ≈ $50 | $0 local, or ≈ $24 for a cloud VM |
| Pilot: 20 meetings/day × 45 min × 6 people (≈ 162,000 participant-minutes, 1.3–3.1 TB egress) | Ship: $50 + ~$6 minutes + ~$122–346 data ≈ **$180–400** | One 2 vCPU / 4 GB VM in Singapore ≈ **$24** (e.g. DigitalOcean SGP1 with 4,000 GiB pooled transfer, $0.01/GiB above) |

### 8.4 Hosting prices near Indonesia (2 vCPU / 4 GB class)

| Provider, region | Price / month | Included outbound | Above allowance |
|---|---|---|---|
| DigitalOcean Basic, Singapore | $24 | 4,000 GiB (pooled) | $0.01/GiB |
| Akamai Linode 4 GB shared | $24 | 4 TB | about $0.005/GB (standard regions; Jakarta/Singapore rate not confirmed) |
| AWS Lightsail, Singapore / Jakarta | $24 | 4 TB / 2 TB (inbound also counts) | $0.12 / $0.132 per GB |
| Hetzner Singapore CCX13 (2 dedicated vCPU / 8 GB) | €54.49 | plan-dependent | $8.49/TB |
| Biznet Gio NEO Lite (Jakarta provider) | ≈ Rp209.000 | "free bandwidth" (quota unclear) | not stated |

Rest of the stack, free tiers first: **Neon** PostgreSQL (free: 100 compute-hours, 1 GB, Singapore region; scales to zero), **Supabase** (free: 500 MB, paused after a week idle), **Render** (free web service sleeps after 15 min; free Postgres expires after 30 days; paid web $7, Postgres $6), **Railway** ($5/month credit, Singapore), **Fly.io**, **Google Cloud Run** (free request tier, Jakarta and Singapore regions). One-time: Google Play developer registration (currently US$25 — confirm at signup).

### 8.5 Recommendation

| Stage | Media | API + database | Monthly cost |
|---|---|---|---|
| Phases 1–3 (building) | Local LiveKit dev server (built from source; no macOS release binary) or LiveKit Cloud Build | Local Node + PostgreSQL 18 (Postgres.app) | **$0** |
| Phases 4–7 (devices on different networks) | LiveKit Cloud **Build** (free, hard cap, no card) — the owner creates the account | Still local, or Render/Railway free + Neon free if a phone must reach the API from outside the home network | **$0** |
| Phase 8 pilot | **Self-hosted LiveKit on one Singapore or Jakarta VM** (≈ $24), domain + TURN subdomain, Caddy TLS. LiveKit Cloud Ship stays the fallback if operations become a burden | Small paid API host (≈ $5–7) + Neon free/paid | **≈ $30–40** + domain |

Nothing paid is created without the owner's approval. Hosting outside Indonesia (Singapore) means personal data leaves Indonesia; the privacy policy must say so ([Security §9](SECURITY.md#9-privacy-and-legal-uu-pdp)). A Jakarta VM avoids that for media.

## 9. Environments and hosting

| Environment | API | Database | LiveKit | Who uses it |
|---|---|---|---|---|
| Local | `npm run dev` on the Mac (port 3000) | PostgreSQL 18 (Postgres.app) | `livekit-server --dev` (ports 7880/7881, UDP range) or LiveKit Cloud Build | Developer, emulator (`10.0.2.2`), phones on the same Wi-Fi |
| Vercel trial (owner, 2026-12-04) | Vercel Function on the Hobby plan (`backend/index.ts`), region Singapore (`sin1`), deployed on every push to `main` | Neon Postgres Free plan, Singapore, via the Vercel Marketplace (owner approved) | Not possible on Vercel | Owner |
| Staging (Phase 8, approval needed) | Small container host | Managed PostgreSQL | Self-hosted VM or Cloud | Owner and testers |
| Production (after pilot) | Decided with real usage data | Managed PostgreSQL with backups and point-in-time recovery | Decided from pilot costs | Users |

Configuration for every environment comes from environment variables; `.env.example` documents them. CI (GitHub Actions) builds and tests both projects on every pull request; deployment is manual until the owner approves automated deploys. Exception: the owner connected the repository to Vercel on 2026-12-04 as a trial, so Vercel builds and deploys the API from `main` (see `backend/README.md`, section Vercel).

## 10. Architecture decision records (summary)

| ADR | Decision | Main reason | Alternatives considered |
|---|---|---|---|
| 001 | Monorepo (`android/`, `backend/`, `docs/`, `infra/`) | One place for code, docs and API contract | Separate repositories |
| 002 | LiveKit as SFU | Open source, mature Android SDK, simulcast, Cloud **or** self-host with the same code | Peer-to-peer mesh (fails beyond ~4 people on phones), mediasoup or Janus (no ready Android SDK), Jitsi (heavier, less control) |
| 003 | Local dev server → Cloud Build (free) → self-hosted VM for the pilot | $0 while building, ~10× cheaper than Cloud at pilot traffic | Cloud only (expensive at pilot volume), self-host only (ops work before it is needed) |
| 004 | Chat over LiveKit text streams on topic `lk.chat`, not stored | No extra server, works with LiveKit's tools, privacy | Separate WebSocket chat service with storage |
| 005 | Waiting room enforced by the API: no LiveKit token until admitted; waiting clients poll every 2 s | Cannot be bypassed; simple and robust on mobile networks | Lobby LiveKit room; server-sent events (possible later) |
| 006 | Own authentication (EdDSA JWT + rotating refresh tokens) with vetted libraries | Works with the required Node/PostgreSQL stack, no vendor lock-in, guest sessions fit naturally | Firebase Auth or Supabase Auth (extra vendor, data outside our database) |
| 007 | Fastify + Prisma + PostgreSQL 18 | Fast, schema-first, typed queries and migrations | NestJS (more boilerplate), Express 5, Drizzle or Kysely |
| 008 | 10-digit numeric meeting IDs | Matches the reference design, easy to read aloud and type on a phone | Letter codes (`abc-defg-hij`) |
| 009 | Multi-module Android app with convention plugins | Enforces layers, faster incremental builds on the Intel Mac | Single module |
| 010 | `MeetingSession` interface over the LiveKit SDK | Testable, isolates SDK upgrades, fakes stay out of release builds | Using the SDK directly in ViewModels |
| 011 | Navigation Compose 2.x | Mature, documented, works with Hilt | Navigation 3 (stable, but less tooling and fewer examples) |
| 012 | Retrofit 3 + OkHttp 4.12 | Same OkHttp line LiveKit uses, avoids two HTTP stacks | Ktor client; OkHttp 5 |
| 013 | Newest versions that are tested together | Avoids debugging toolchain mismatches | Always latest |
| 014 | compileSdk 37, targetSdk 36, minSdk 26 | Meets Google Play's requirement; 37 only where Compose needs it; 26 keeps older phones common in Indonesia | targetSdk 37 now (LiveKit not yet built against it) |
| 015 | Network efficiency defaults: adaptive stream, dynacast, simulcast, speech audio, subscribe only visible tiles, max 10 people | Data cost for users and servers | SDK defaults |
| 016 | No Docker needed for local development (official PostgreSQL and LiveKit builds); database tests run against a PostgreSQL service in CI | Docker is not installed and is heavy on this Intel Mac; Homebrew builds from source on this Mac (Tier 3) | Docker Desktop, Colima, Homebrew |
| 017 | Laptops (Windows, macOS) use a **web app** on LiveKit's JS SDK and the same API — *confirmed by the owner 2026-12-04; built in Phase 6 ([ADR 032](adr/032-web-app-and-session-cookie.md))* | One codebase for every laptop OS, no installer, LiveKit's most mature SDK, the Android app stays native as required | Compose Multiplatform desktop (no LiveKit desktop SDK for Kotlin/JVM), Flutter for everything (drops the required Kotlin/Compose app), Electron/Tauri from day one (signing costs, more to maintain) — see §13 |
| 018 | Backend on TypeScript 7 with Biome for lint and format | TS 7 works with every tool we use (Prisma's generated client, Vitest, tsx); Biome is one fast tool instead of ESLint + Prettier | TypeScript 6, ESLint + Prettier |
| 019 | Compose text fields use the state-based API (`TextFieldState`, input/output transformations, `SecureTextField`) | The value-based fields are deprecated in Compose 1.13; output transformations keep the cursor right when formatting meeting IDs | Value-based `TextField` + `VisualTransformation` |
| 020 | Dagger 2.61 runs with `kotlin-metadata-jvm` raised to the Kotlin version (2.5.0) on the KSP path | Dagger's own 2.3.21 cannot read Kotlin 2.5 metadata (build fails); remove when Dagger ships a newer one | Downgrade Kotlin (loses AGP 9.4 built-in Kotlin alignment) |
| 021 | The API can also run as a Vercel Function through `backend/index.ts` (owner's trial, 2026-12-04) | Owner's choice; same code as the local server, free for non-commercial use | Container host only (ADR 003 plan) |
| 022 | Sessions: stateless EdDSA access tokens (15 min, `jose`) + opaque refresh tokens stored as SHA-256, rotated in a transaction, reuse revokes the family ([adr/022](adr/022-sessions-and-tokens.md)) | No database read per request; theft of a refresh token is detected; implements ADR 006 | Database check on every request; long-lived JWTs; server sessions with cookies |
| 023 | Rate limits as fixed-window counters in PostgreSQL ([adr/023](adr/023-rate-limits-in-postgresql.md)) | Serverless instances share no memory; no extra service (Redis) to run or pay for | In-memory limiter (useless on Vercel), Redis/Upstash, Vercel Firewall rules |
| 024 | Password hashing with Node's built-in `crypto.argon2` (argon2id, PHC strings) ([adr/024](adr/024-argon2-from-node-crypto.md)) | No native addon to compile or allow in npm's install-script list; same algorithm and format as the `argon2` package | `argon2` npm package (native build), bcrypt, scrypt |
| 025 | Android session in one Tink-encrypted DataStore file; OkHttp authenticator refreshes once (serialised, blocking call) and only on a `WWW-Authenticate: Bearer` challenge ([adr/025](adr/025-android-session-storage-and-refresh.md)) | Refresh-token reuse ends the session, so refreshes must never overlap; a suspend refresh deadlocked OkHttp's dispatcher | `EncryptedSharedPreferences` (deprecated), suspend refresh, refresh on every `401`, timer-based refresh |
| 026 | Meetings: API-generated UUIDv7 ids (LiveKit names contain them), `host_user_id` = creator while the `host` role marks the current host, random meeting IDs retried against the unique index, keyset-paged lists ([adr/026](adr/026-meetings-data-model.md)) | Room and identity names are written in the same insert; host transfer must not lose the creator; pages stay stable while meetings change | Generated columns, `host_user_id` following transfers, offset pagination |
| 027 | Join flow: admitted members skip lock, password and waiting room; wrong meeting passwords counted (check first, count on failure); 5-minute `JOIN_DENIED` after a denial; best-effort waiting-room notices; `503 LIVEKIT_UNAVAILABLE` until LiveKit is configured ([adr/027](adr/027-join-flow-details.md)) | Reconnecting members are never locked out; a guesser cannot learn the password after the limit; no call pretends to start | Lock and password on every join, counting every attempt, permanent denial |
| 028 | LiveKit: one gateway file imports the SDK; tokens write out every grant (camera and microphone, screen share only when allowed, nothing admin), `expiresAt` read from the signed `exp`; `sendData` never broadcasts on an empty list; LiveKit optional (all-or-nothing settings, `/readyz` checks it only when configured) ([adr/028](adr/028-livekit-gateway-and-tokens.md)) | LiveKit allows whatever a token leaves out; the API must run before LiveKit Cloud exists | Grant only the true rights; our own clock for `expiresAt`; readiness failing without LiveKit |
| 029 | Host controls: act only on lower ranks (host > co-host > participant), guests never co-host or host, host-only role change/transfer/end re-checked in the transaction; database first then LiveKit (remove and end retry-safe, badge updates best effort); audit only when an action takes effect; without LiveKit settings rooms count as empty ([adr/029](adr/029-host-controls.md)) | Removed members must never get a new token even if LiveKit fails; one rule instead of a permission table | LiveKit first, `503` on badge failures, fixed permission table |
| 030 | LiveKit webhooks: signature checked on the raw body in the gateway file; event id claimed first and released on failure (each event applied once); decisions read the database as it is now; live from the first admitted `participant_joined` (not `room_started`), `room_finished` ends only a live meeting that went live before it; anyone not admitted is removed again on `participant_joined`; aborted connections are not attendance; a co-host in the call becomes host only when the host leaves with Leave ([adr/030](adr/030-livekit-webhooks.md)) | NFR-REL-03; closes ADR 029's token gap for full connections; the room exists before anyone is in it | Live on `room_started`, recording ids after applying, promoting on any disconnect, a room-id column |
| 031 | Cleanup job: unstarted meetings end after 24 h, live meetings end only when LiveKit reports the room empty or gone after 15 quiet minutes (`ended_at` = last known activity), waiting requests expire, retention deletes per Database §7; every step idempotent so no lock; hourly in the server, daily on Vercel Cron with `CRON_SECRET`. `openapi.yaml` generated from the zod route schemas and checked by tests, which also validate every response ([adr/031](adr/031-cleanup-and-openapi.md)) | Retention must actually happen; a lost webhook must not leave a meeting live; Vercel has no long-running process; one source of truth for the API contract | Advisory lock, database-side schedulers, cleaning only on read, hand-written OpenAPI |
| 032 | Web app (`web/`, React 19 + TypeScript 7 + Vite 8, all LiveKit code in `web/src/meeting/`, same room settings as Android) and its session: with `X-Meetly-Client: web` the API sets the refresh token as an `HttpOnly`, `SameSite=Strict` cookie on `/v1/auth` (`Secure` in production) instead of returning it, and refresh and logout read it only with that header (CSRF: no CORS, so other sites cannot send it); access token in memory; refreshes serialised in the tab and across tabs (Web Locks) because reuse ends the session; page and `/v1` on one origin ([adr/032](adr/032-web-app-and-session-cookie.md)) | Laptops and invite links without an installer; page scripts must never read the refresh token; Android flow unchanged | Token in `localStorage`, double-submit CSRF token, `SameSite=Lax`, LiveKit's prebuilt `VideoConference`, `openapi-typescript` (needs TS 5) |
| 033 | Android calls: LiveKit Android SDK 2.31.0 in `:core:rtc` only, JitPack limited to `audioswitch` with `exclusiveContent`; no LiveKit components library, our own `ParticipantVideo` around `TextureViewRenderer` (adaptive stream watches the view); `MeetingSession` plain Kotlin in `:core:domain` so the JVM fake and view models need no LiveKit; explicit room settings as ADR 015; ongoing-call service typed by the granted permissions; one view model per meeting from pre-join to after it | R3 resolved without downgrades; tests stay plain JVM; design system keeps the owner's look | LiveKit components; interface in `:core:rtc` with an Android test module; open JitPack |

Each ADR gets its own short file under `docs/adr/` when it is first implemented or changed.

## 11. Risk register

| # | Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|---|
| R1 | Android Studio is phasing out Intel Macs; the emulator is slow with live video; 16 GB RAM is tight with Studio + emulator + backend | High | Medium | Use physical phones for media tests; keep the emulator for UI; Gradle memory tuned; plan for an Apple Silicon machine in the medium term |
| R2 | Default JDK 13 breaks Gradle builds | High | Certain until fixed | Install JDK 21, set the Gradle JVM explicitly (Phase 1, task 1) |
| R3 | LiveKit Android SDK built against older AGP/Kotlin/SDK; components library pins old versions; JitPack dependency | High | Medium | Phase 4 starts with a spike on a real device before building screens; JitPack restricted to one group; fallback to our own renderer wrapper. **2026-12-07:** the build part is resolved (SDK 2.31.0 builds and passes lint with our toolchain); the components library is not used, our own renderer wrapper is (ADR 033); the real-device check is open |
| R4 | Data usage too high on mobile plans | High | Medium if defaults are kept | ADR-015 settings; measure in tests (NFR-PERF-04) |
| R5 | Not enough devices to test 10 participants | Medium | High | `lk perf load-test` for simulated publishers, LiveKit's web example in browsers, 2–3 physical phones, friends for one live session |
| R6 | Phone makers' battery savers (common in Indonesia: Xiaomi, OPPO, vivo, Samsung) kill background calls | Medium | Medium | Foreground service with proper types; test on at least one such phone; in-app help for battery settings |
| R7 | Restrictive Wi-Fi or carrier NAT blocks UDP | Medium | Medium | TCP 7881 fallback and TURN/TLS on 443; test on Telkomsel, XL and Indosat |
| R8 | Bugs in self-built authentication | High | Low–Medium | Vetted libraries, authorization tests for every endpoint, security checklist before the pilot |
| R9 | Self-hosted server becomes a single point of failure and an ops burden | Medium | Medium | Automated TLS, documented runbook, monitoring; LiveKit Cloud as fallback |
| R10 | Toolchain friction: Node 26 + Fastify 5 not officially listed; TypeScript 7 lacks an API for linters; Prisma CLI `latest` is an RC | Low–Medium | Medium | Pin exact versions; CI on Node 26; fallbacks listed in §5.2 |
| R11 | Scope creep from the full reference design | Medium | High | MoSCoW in the PRD; extras hidden or labelled "Coming soon" |
| R12 | Legal/privacy gaps (UU PDP, data in Singapore, Play policies) | Medium | Medium | Privacy policy, account deletion, data inventory, legal review before public launch |
| R13 | Secret leaked in the public repository | High | Low | Secret scanning + push protection, `.env` ignored, rotation procedure |
| R14 | Google sign-in setup errors (OAuth client ids, SHA-1 of debug/release/Play signing keys) | Low | Medium | Documented setup steps; email and guest login work without Google |
| R15 | One developer, limited time | Medium | High | Small phases with acceptance criteria; Should-items only after all Musts |

## 12. Local development environment (checked 2026-12-04, set up in Phase 1)

Homebrew is Tier 3 on Intel Macs with macOS 26 (it builds formulae from source), so official vendor builds are used. Nothing changes `JAVA_HOME` globally.

| Item | Before Phase 1 | Now (Phase 1 task 1.1) |
|---|---|---|
| OS / CPU / RAM | macOS 26.6.2, Intel Core i5-1038NG7 (x86_64, 4 cores), 16 GB RAM | Same; see R1 |
| Java | Only Azul Zulu 13 (`JAVA_HOME`) | **Temurin JDK 21.0.13** in `~/Library/Java/JavaVirtualMachines`. Gradle runs with `JAVA_HOME=$(/usr/libexec/java_home -v 21)`; the system default stays 13 |
| Android Studio | Not installed | Installed in `/Applications` (bundled JBR 25) |
| Android SDK | Platforms 34, 36 | Platforms 34, 36, **37.2**; platform-tools 37.0.3; emulator 37.3.10 |
| Emulator / AVDs | `Pixel_8` (API 37 x86_64, 16 KB pages) and three broken API 33 AVDs | Same; the API 37 image does not finish booting on this Intel Mac (still `offline` after 10 minutes, 2026-12-07), and the `android-35` image folder is empty — physical phones are used for testing, an x86_64 image without 16 KB pages would need a download |
| Gradle | Wrapper cache 9.1.0 | Wrapper **9.8.1**, distribution checksum pinned in `gradle-wrapper.properties` |
| Node.js / npm | 26.0.0 / 11.12.1 (Homebrew) | **26.14.0 / 11.21.3** from nodejs.org in `~/.local` (first on `PATH`; Homebrew's copy is shadowed) |
| PostgreSQL | Not installed | **18.7** via Postgres.app; databases `meetly_dev`, `meetly_test`. Start it from Postgres.app after a reboot |
| Docker | Not installed | Not needed (ADR-016) |
| LiveKit CLI | Not installed | `lk` **2.20.2** in `~/.local/bin` |
| LiveKit server | Not installed | No macOS release binary; set up in Phase 3 (build from source with Go, or LiveKit Cloud Build — free) |
| Git / GitHub CLI | 2.54.0 / 2.102.0 | Same |

## 13. Laptop client (Windows and macOS)

*Added 2026-12-04 at the owner's request; confirmed by the owner 2026-12-04 (ADR-017, Roadmap Phase 6). Built 2026-12-07 in `web/` ([ADR 032](adr/032-web-app-and-session-cookie.md)).*

**Approach:** a web app that runs in the laptop's browser — Chrome or Edge on Windows, Safari or Chrome on macOS, Firefox — and talks to the same Meetly API and the same LiveKit rooms as the Android app. A laptop user and a phone user join the same meeting with the same 10-digit ID or link.

```mermaid
flowchart LR
    Phone[Android app<br/>Kotlin + Compose] --> API[Meetly API]
    Laptop[Web app in the browser<br/>Windows · macOS] --> API
    Phone <-->|WebRTC| LK[LiveKit SFU]
    Laptop <-->|WebRTC| LK
    API -->|tokens, room control| LK
```

| Topic | Plan |
|---|---|
| Stack | React 19.3.1 + TypeScript 7.0.2 + Vite 8.4.1, `livekit-client` 2.26.2 and `@livekit/components-react` 2.9.26 (hooks only; tiles and controls are Meetly's own), Vitest 5.1.2, Biome 2.6.10 |
| Hosting | Static files on the same origin as the API (no extra server; the session cookie and the CORS-free design need it); free tiers first. Not deployed yet: phones need HTTPS and LiveKit over `wss://` (decision 10) |
| Sign-in on the web | Access token in memory only; refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie set when the request says `X-Meetly-Client: web`; that header is the CSRF protection on refresh and logout ([ADR 032](adr/032-web-app-and-session-cookie.md)); Google sign-in with Google Identity Services verified by the same backend (later) |
| API impact (from Phase 2) | CORS allowlist from configuration; auth endpoints accept both the Android token flow and the web cookie flow — designed in Phase 2 so Phase 6 adds no breaking change |
| Look and feel | Same tokens as [Design System](DESIGN_SYSTEM.md) (CSS variables), same EN/ID copy, light/dark; layouts for wide screens |
| Installable later | Progressive Web App install (free). A signed desktop app (Tauri or Electron) only if the owner wants it: needs an Apple Developer membership and a Windows code-signing certificate (yearly costs, owner approval) |

**Why not other options:** Compose Multiplatform could share Kotlin UI code, but LiveKit has no desktop SDK for Kotlin/JVM, so calls would not work. Flutter could cover phones and laptops with one codebase, but it replaces the native Kotlin/Compose Android app the owner asked for. Electron or Tauri from day one adds installers and signing costs before they are needed.
