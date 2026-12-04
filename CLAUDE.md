# CLAUDE.md — working on Meetly

Guidance for Claude Code (and any AI assistant) working in this repository. Read this file and `docs/PROGRESS.md` before starting any task.

## Project in one paragraph

Meetly (*Meet Without Limits*) is an Android-first video conferencing app: Kotlin + Jetpack Compose (MVVM, Clean Architecture, Hilt) on the client, Node.js 26 LTS + TypeScript + Fastify + Prisma + PostgreSQL 18 on the server, and LiveKit (WebRTC SFU) for audio, video and in-meeting data. The backend decides who may join and issues LiveKit tokens; media never passes through the API. UI follows the owner's reference design (purple, white, rounded, minimal), recreated with reusable Compose components. Indonesian and English, light and dark themes, no ads.

## Current state

- **Phase 0 (planning) is complete and waiting for the owner's approval.** Do not start Phase 1 until the owner approves it in chat.
- The plan, versions and decisions are in `docs/`. The roadmap with acceptance criteria per phase is `docs/ROADMAP.md`.

## Rules from the owner (always apply)

1. Work phase by phase. Never implement the whole app at once. Do not begin a phase before the previous one is approved.
2. Do not create accounts on, or deploy to, paid services without the owner's approval. Ask before installing software on the owner's machine.
3. Never hardcode API keys or secrets. Use environment variables; keep `.env.example` up to date. The repository is **public**.
4. Never present fake video calls as working functionality. `FakeMeetingSession` and other fakes are for tests and previews only.
5. Clearly separate mock UI from working backend functionality: mark it 🎭 Mock UI in `docs/PROGRESS.md` and label it in debug builds.
6. Do not claim a feature works without testing it. Real-time features are verified on real devices with the real backend and LiveKit (see `docs/TEST_PLAN.md`).
7. Use reusable components and maintainable architecture. UI components come from `:core:designsystem`; do not duplicate them in features.
8. Document important technical decisions (ADR table in `docs/ARCHITECTURE.md`, one file per ADR in `docs/adr/` once implemented).
9. Update `docs/PROGRESS.md` after each completed task.
10. Every phase and task needs clear acceptance criteria before work starts.
11. Keep compatibility with the owner's machine (below).
12. Inspect existing files before overwriting them.

## Definition of done (per task)

Code written → tests pass locally and in CI → acceptance criteria checked (with evidence when devices or network are involved) → `docs/PROGRESS.md` updated → related docs updated → committed with a clear message and pushed to `origin` (github.com/ezraanugrah/MEETLY). Never commit secrets, `.env`, keystores or `local.properties`.

## Development machine (checked 2026-12-04)

- macOS 26.6.2 on an **Intel** Core i5 (x86_64), 16 GB RAM. Android Studio is phasing out Intel Macs; the emulator is slow with live video — prefer physical phones for media tests.
- System default JDK is **13** (`JAVA_HOME`) — too old for AGP. Gradle must run on JDK 21 (set in Phase 1). Do not change `JAVA_HOME` globally without asking.
- Android SDK: `~/Library/Android/sdk` (platforms 34 and 36; API 37 platform still to install). AVD `Pixel_8` (API 37, x86_64).
- Node 26 via Homebrew (update to the latest 26.x LTS before backend work). No Docker, no PostgreSQL, no LiveKit binaries yet — planned via Homebrew (`postgresql@18`, `livekit`, `livekit-cli`). Docker-based tests (Testcontainers) run only in CI.
- The emulator reaches the local API at `http://10.0.2.2:3000`; phones on the same Wi-Fi use the Mac's LAN IP.

## Architecture rules

- Android layers: presentation (Compose + ViewModel with a single immutable `UiState` `StateFlow`) → domain (pure Kotlin use cases and interfaces) ← data (repositories, Retrofit, DataStore, `MeetingSession`). Features never depend on other features.
- All LiveKit code stays behind `MeetingSession` in `:core:rtc`. Set `adaptiveStream = true` and `dynacast = true` explicitly (SDK defaults are off), simulcast on, speech audio preset.
- All user-facing text in string resources, English (`values/`) and Indonesian (`values-in/`). No hard-coded strings.
- Backend: route → service → repository; only repositories touch Prisma; only `LiveKitGateway` touches the LiveKit SDK. Every host-control endpoint checks the caller's role in the database and has authorization tests.
- LiveKit tokens: explicit grants, never `roomAdmin` for clients, 10-minute TTL, identity `m_<memberId>`.
- Pin exact dependency versions (Gradle version catalog, `package-lock.json`). Prisma: pin 7.x exactly — npm's `latest` for the CLI is an 8.0 RC.

## Commands

Added in Phase 1 when the projects exist (Gradle wrapper commands for `android/`, npm scripts for `backend/`).

## Where things are

| Need | File |
|---|---|
| Scope and priorities | `docs/PRD.md` |
| Requirement IDs and acceptance criteria | `docs/SRS.md` |
| Stack, versions, LiveKit hosting, ADRs, risks | `docs/ARCHITECTURE.md` |
| Schema | `docs/DATABASE.md` |
| Endpoints and LiveKit contract | `docs/API_SPECIFICATION.md` |
| Colors, type, components, layouts | `docs/DESIGN_SYSTEM.md` |
| Flows | `docs/USER_FLOW.md` |
| Security and privacy | `docs/SECURITY.md` |
| Tests and evidence rules | `docs/TEST_PLAN.md` |
| Phases | `docs/ROADMAP.md` |
| Status | `docs/PROGRESS.md` |

## Communication

The owner writes in Indonesian; reply in Indonesian. Documents and code are in English; app strings in English and Indonesian (informal "kamu").
