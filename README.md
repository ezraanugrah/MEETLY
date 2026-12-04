# Meetly

**Meet Without Limits.** A video meeting app for Android phones — and, through a web app, for Windows and Mac laptops — that combines the simplicity of Google Meet with the meeting controls of Zoom, built to be light on data and battery, private by default, and free of advertisements.

> **Status: Phase 2 — accounts and sessions (in progress).** Create an account, sign in with email, stay signed in, edit your profile, change your password and delete your account — in the Android app, against the live API on Vercel. Google sign-in waits for its OAuth client. **Meetings and video calls are not built yet** (Phase 3–4). Live status: [docs/PROGRESS.md](docs/PROGRESS.md).

## What the first release (MVP) will do

- Sign in with email or Google, or join as a guest with only a name
- Create a meeting with a unique 10-digit meeting ID, or join one by ID
- Real-time video and audio for up to 10 people, with gallery and speaker views
- Camera, microphone, camera-switch and audio-output controls
- Participant list and host controls: mute, mute all, remove, co-host, transfer host, lock, end for everyone
- Waiting room (on by default) and optional meeting password
- In-meeting chat, to everyone or privately
- Automatic reconnection when the network drops
- Indonesian and English, light and dark themes

Recording, AI summaries, breakout rooms and screen sharing come in later phases — see the [Roadmap](docs/ROADMAP.md).

## Technology

| Part | Stack |
|---|---|
| Android app | Kotlin, Jetpack Compose (Material 3), MVVM + Clean Architecture, Hilt, LiveKit Android SDK (WebRTC) |
| Laptop app (Phase 6, proposed) | Web app in the browser (Windows, macOS): React, TypeScript, LiveKit JS SDK |
| Backend | Node.js 26 LTS, TypeScript, Fastify, Prisma, PostgreSQL 18 |
| Real-time media | LiveKit SFU (local dev server and LiveKit Cloud's free plan for development; self-hosted or Cloud for the pilot) |
| Version control & CI | GitHub, GitHub Actions |

Exact versions and the reasons for them: [Architecture §5](docs/ARCHITECTURE.md#5-technology-stack-and-versions).

## Repository layout

```
android/    Android app
backend/    Meetly API
web/        Laptop web app (from Phase 6)
apk/        Built APKs, local only (gitignored)
infra/      LiveKit and deployment configuration, no secrets (from Phase 3)
docs/       Planning and design documents
```

## Documentation

| Document | What it covers |
|---|---|
| [PRD](docs/PRD.md) | Problem, users, MVP scope and priorities, success metrics, open questions |
| [SRS](docs/SRS.md) | Testable functional and non-functional requirements |
| [Architecture](docs/ARCHITECTURE.md) | System design, versions, LiveKit Cloud vs self-hosted, costs, decisions, risks, dev environment |
| [Database](docs/DATABASE.md) | PostgreSQL schema, rules, data retention |
| [API Specification](docs/API_SPECIFICATION.md) | REST endpoints, errors, LiveKit token contract, webhooks |
| [Design System](docs/DESIGN_SYSTEM.md) | Analysis of the UI reference, tokens, components, layout rules |
| [User Flow](docs/USER_FLOW.md) | Screen map and flows for sign-in, create, join, waiting room, meeting, reconnection |
| [Security](docs/SECURITY.md) | Threats, authentication, authorization, privacy and UU PDP |
| [Test Plan](docs/TEST_PLAN.md) | Test levels, devices, 10-participant test, evidence rules |
| [Roadmap](docs/ROADMAP.md) | Phases, acceptance criteria, estimates, later features |
| [Progress](docs/PROGRESS.md) | What is done, verified, mocked or pending |

## Getting started

Requirements: JDK 21, Android Studio with the Android API 37 platform, Node.js 26 LTS, PostgreSQL 18 — see [Architecture §12](docs/ARCHITECTURE.md#12-local-development-environment-checked-2026-12-04-set-up-in-phase-1).

**Android app**

```sh
cd android
./gradlew assembleDebug lint testDebugUnitTest :core:model:test :core:domain:test   # build and check (JDK 21)
./gradlew :app:exportDebugApk                                      # APK → ../apk/Meetly-<version>-debug.apk
```

Install the APK on a phone (allow "install unknown apps" for your file manager) or open `android/` in Android Studio and press Run. The app talks to the live API (`https://meetly-tawny-one.vercel.app/v1/`). To use a local backend from the emulator instead, build with `-Pmeetly.apiBaseUrl=http://10.0.2.2:3000/v1/` (debug builds allow plain HTTP to that address only). Debug builds also show the Design Catalog under Profile.

**Backend**

```sh
cd backend
npm ci && cp .env.example .env    # then set DATABASE_URL and TEST_DATABASE_URL
npm run db:deploy && npm run dev  # http://localhost:3000/healthz
```

Details: [backend/README.md](backend/README.md).

## Principles

- No advertisements, no tracking SDKs.
- No secrets in this repository — configuration comes from environment variables.
- Nothing is called "working" until it has been tested on real devices; unfinished screens are labelled.

## Security

Please report vulnerabilities privately through GitHub's "Report a vulnerability" button on this repository rather than in a public issue.

## License

Not chosen yet. Until a licence is added, all rights are reserved by the owner.
