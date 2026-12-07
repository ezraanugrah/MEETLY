# CLAUDE.md — working on Meetly

Guidance for Claude Code (and any AI assistant) working in this repository. Read this file and `docs/PROGRESS.md` before starting any task.

## Project in one paragraph

Meetly (*Meet Without Limits*) is an Android-first video conferencing app (Windows and Mac laptops follow through a web app, Roadmap Phase 6): Kotlin + Jetpack Compose (MVVM, Clean Architecture, Hilt) on the client, Node.js 26 LTS + TypeScript + Fastify + Prisma + PostgreSQL 18 on the server, and LiveKit (WebRTC SFU) for audio, video and in-meeting data. The backend decides who may join and issues LiveKit tokens; media never passes through the API. UI follows the owner's reference design (purple, white, rounded, minimal), recreated with reusable Compose components. Indonesian and English, light and dark themes, no ads.

## Current state

- **Phases 0 and 1 approved (2026-12-04). Phase 2 (accounts and sessions) is in progress; Phase 3 (meetings API) is implemented; Phase 6 (web app, `web/`) is in progress: video calls work in the Mac's browser through the local LiveKit server (2026-12-07). Phones need LiveKit Cloud and a hosted web app (decision 10). Phase 4 (Android calls) is in progress: `:core:rtc` (LiveKit Android SDK, ADR 033) and `:feature:meeting` are implemented and unit-tested; a call from a device is still to be checked (the Mac's emulator does not boot; a phone on the Mac's Wi-Fi can use `apk/Meetly-<version>-debug-local.apk`, see `backend/README.md`).** The owner asked to continue phase by phase until the app is finished ("lanjut sampai app nya selesai"): no approval wait between phases, but every task still needs its criteria, tests, docs and a push. Stop and ask for anything that needs the owner: accounts, paid services, devices, the Google OAuth client.
- Every screen and string is bilingual (English and Indonesian) with the language button (`LanguageToggle`) in the header — the owner's request.
- The plan, versions and decisions are in `docs/`. The roadmap with acceptance criteria per phase is `docs/ROADMAP.md`; status is in `docs/PROGRESS.md`.
- Built APKs go to `apk/` at the repository root (gitignored) via `./gradlew :app:exportDebugApk` — the owner installs them from there.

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
- System default JDK is **13** (`JAVA_HOME`) — too old for AGP. Run Gradle with `export JAVA_HOME=$(/usr/libexec/java_home -v 21)` (Temurin 21 is installed). Do not change `JAVA_HOME` globally without asking.
- Android SDK: `~/Library/Android/sdk` (platforms 34, 36, 37.2). AVD `Pixel_8` (API 37, x86_64, 16 KB pages) does not finish booting on this Mac (stuck at `offline` after 10 minutes, checked 2026-12-04 and 2026-12-07); the `android-35` image folder is empty and the API 33 AVDs have no image. A working emulator needs a new x86_64 image (a download: ask the owner first).
- Homebrew is Tier 3 here (builds from source): use official vendor builds. Node 26.14.0 + npm 11.21 in `~/.local/bin` (first on `PATH`). PostgreSQL 18.7 via Postgres.app (start it after a reboot); databases `meetly_dev` and `meetly_test`. `lk` CLI and `livekit-server` 1.13.11 (built from source; no macOS release binary) in `~/.local/bin`: run `livekit-server --dev --bind 127.0.0.1 --config livekit-dev.yaml` from `backend/` (webhooks to the local API) and put LiveKit's dev key in `backend/.env` (see `backend/README.md`). No Docker; CI uses a PostgreSQL service.
- The emulator reaches the local API at `http://10.0.2.2:3000`; phones on the same Wi-Fi use the Mac's LAN IP (calls too: `backend/README.md`, "Calls from phones on the same Wi-Fi").

## Architecture rules

- Android layers: presentation (Compose + ViewModel with a single immutable `UiState` `StateFlow`) → domain (pure Kotlin use cases and interfaces) ← data (repositories, Retrofit, DataStore, `MeetingSession`). Features never depend on other features.
- All LiveKit code stays behind `MeetingSession` in `:core:rtc`. Set `adaptiveStream = true` and `dynacast = true` explicitly (SDK defaults are off), simulcast on, speech audio preset.
- All user-facing text in string resources, English (`values/`) and Indonesian (`values-in/`). No hard-coded strings.
- Backend: route → service → repository; only repositories touch Prisma; only `LiveKitGateway` touches the LiveKit SDK. Every host-control endpoint checks the caller's role in the database and has authorization tests.
- LiveKit tokens: explicit grants, never `roomAdmin` for clients, 10-minute TTL, identity `m_<memberId>`.
- Pin exact dependency versions (Gradle version catalog, `package-lock.json`). Prisma: pin 7.x exactly — npm's `latest` for the CLI is an 8.0 RC.

## Commands

Android (from `android/`, with `export JAVA_HOME=$(/usr/libexec/java_home -v 21)`):

| Command | What it does |
|---|---|
| `./gradlew assembleDebug lint testDebugUnitTest :core:model:test :core:domain:test` | Full local check (same as CI) |
| `./gradlew :app:exportDebugApk` | Builds the debug APK and copies it to `apk/Meetly-<version>-debug.apk` |
| `./gradlew :app:installDebug` | Installs on a connected phone or emulator |
| `./gradlew :core:data:testDebugUnitTest --tests '*LiveApiSmokeTest' -Pmeetly.liveApiUrl=http://localhost:3000/v1/` | Account flows through the app's network stack against a running backend (creates and deletes a test account) |
| `python3 scripts/import_material_symbols.py` | Re-imports the Material Symbols listed in the script |

Web app (from `web/`): `npm ci`, `npm run dev` (http://localhost:5173, forwards `/v1` to the API on :3000), `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; `node scripts/headless-guest.mjs` for real call checks — see `web/README.md`. All web text in `web/src/i18n/en.ts` and `id.ts`; all LiveKit code in `web/src/meeting/`.

Backend (from `backend/`): `npm ci`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run db:migrate`, `npm run openapi` (rewrite `openapi.yaml` after any route change; a test fails otherwise) — see `backend/README.md`.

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
