# Meetly — Roadmap and Implementation Sequence

| | |
|---|---|
| Document status | Phases 0 and 1 approved 2026-12-04; Phase 2 in progress; Phase 6 (laptops) added on the owner's request |
| Last updated | 2026-12-04 |
| Related | [PRD](PRD.md) · [SRS](SRS.md) · [Test Plan](TEST_PLAN.md) · [Progress](PROGRESS.md) |

## 1. Rules for every phase

- A phase starts only after the owner approves the previous one.
- Each task is **done** when: the code is written; its tests pass locally and in CI; its acceptance criteria are verified (on real devices and the real backend where media or network is involved), with evidence; [Progress](PROGRESS.md) is updated; affected docs are updated; and the work is committed.
- Mock UI is allowed only while a feature's backend does not exist yet. It is marked **Mock UI** in Progress and labelled in the app (debug builds) until it is connected.
- Paid services, account creation on third-party services, and installs on the owner's machine are asked for first.

## 2. Sequence at a glance

```mermaid
flowchart LR
    P0[Phase 0<br/>Planning] --> P1[Phase 1<br/>Foundations]
    P1 --> P2[Phase 2<br/>Accounts]
    P1 --> P3[Phase 3<br/>Meetings API + LiveKit]
    P2 --> P3
    P3 --> P6[Phase 6<br/>Web app for laptops<br/>+ join by link]
    P6 --> P4[Phase 4<br/>Real-time calls on Android]
    P4 --> P5[Phase 5<br/>Host controls · waiting room · chat]
    P5 --> P7[Phase 7<br/>Schedule · history · settings · polish]
    P7 --> P8[Phase 8<br/>Hardening · 10-person test · pilot]
    P8 --> L[Later phases]
```

Why this order: the backend decides who may join, so meetings and tokens (Phase 3) must exist before the Android call screens (Phase 4) can be tested for real. Phase 4 starts with a spike because LiveKit's Android SDK and our newer toolchain are the biggest technical unknown (risk R3).

**Order changed by the owner (2026-12-04):** the owner opens Meetly on the Mac first and joins from the phone through a shared link. So the web app (Phase 6, keeping its number) comes right after the meetings API, and the first meetings are Mac browser ↔ phone (browser or app through the link). The Android call screens (Phase 4) follow.

## 3. Estimated duration

Rough estimates for one developer working with AI assistance, about 20 hours per week. They are planning aids, not promises; they are updated at the end of each phase.

| Phase | Estimate |
|---|---|
| 1 Foundations | 1–1.5 weeks |
| 2 Accounts | 1 week |
| 3 Meetings API + LiveKit | 1.5–2 weeks |
| 4 Real-time calls on Android | 2–3 weeks |
| 5 Host controls, waiting room, chat | 2 weeks |
| 6 Web app for laptops | 2–3 weeks |
| 7 Schedule, history, settings, polish | 1–1.5 weeks |
| 8 Hardening and pilot | 1.5–2 weeks |
| **MVP total** | **about 12–16 weeks** |

## 4. Phases

### Phase 0 — Planning *(approved 2026-12-04)*
Deliverables: the 13 planning documents, environment check, verified dependency versions, LiveKit Cloud vs self-hosted evaluation.
**Exit:** owner approves the documents and answers the open questions in [PRD §10](PRD.md#10-open-questions-for-the-owner).

### Phase 1 — Foundations *(approved 2026-12-04)*

| # | Task |
|---|---|
| 1.1 | Set up the development machine (with owner's OK): JDK 21, Android Studio Rabbit 2, Android API 37 platform, Node 26 LTS update, PostgreSQL 18, LiveKit server + CLI |
| 1.2 | Android project: `build-logic` convention plugins, version catalog with pinned versions, module skeleton ([Architecture §4.2](ARCHITECTURE.md#42-modules)), Hilt, Navigation, splash, build variants |
| 1.3 | Design system: color/typography/shape tokens, Plus Jakarta Sans, core components, debug Design Catalog screen, light/dark, EN/ID strings |
| 1.4 | Static Splash, Login and Home screens built from design-system components (**Mock UI**, labelled) |
| 1.5 | Backend skeleton: Fastify, zod-validated config, problem-details errors, request ids, `/healthz` and `/readyz`, Prisma with the first migration, Vitest |
| 1.6 | CI on GitHub Actions: Android (build, lint, unit tests) and backend (type-check, lint, tests against PostgreSQL) |
| 1.7 | Repository hygiene: `.gitignore`, `.env.example`, Dependabot, secret-scanning check, branch protection on `main` (owner enables it on GitHub), licence decision (owner) |

**Acceptance criteria**
- `./gradlew assembleDebug lint testDebugUnitTest` passes locally on the Intel Mac and in CI.
- The debug app installs on the emulator and a physical phone; the Design Catalog shows every component in light and dark, English and Indonesian.
- `npm run typecheck && npm test` passes; `GET /healthz` returns 200; migrations apply to a fresh local database.
- The exact versions used are recorded in Progress; no secret is present in the repository.

### Phase 2 — Accounts and sessions *(in progress)*

| # | Task |
|---|---|
| 2.1 | Auth API: register, login, Google, guest, refresh with rotation and reuse detection, logout, logout-all, change password, `GET/PATCH/DELETE /me`, rate limits |
| 2.2 | Android: encrypted session store, auth interceptor and token-refresh authenticator, repositories and use cases |
| 2.3 | Android screens wired to the API: Login, Register, Continue with Google, Join as guest entry, sign out |
| 2.4 | Google OAuth client set-up (owner creates it in Google Cloud Console, free) |

**Acceptance criteria:** FR-AUTH-01…06 and FR-ACC-01 (API) pass their tests; Google sign-in works on a physical phone; a reused refresh token revokes the session family (automated test); no token appears in logs.

### Phase 3 — Meetings API and LiveKit integration

| # | Task |
|---|---|
| 3.1 | Meetings: create (instant/scheduled), list, get, update, cancel, lookup; 10-digit code generator |
| 3.2 | Join flow with all rules from [API §6](API_SPECIFICATION.md#6-joining), waiting-room requests and polling, rejoin |
| 3.3 | `LiveKitGateway`: room creation with limits, token issuing with explicit grants, data messages (`meetly.lobby`, `meetly.control`) |
| 3.4 | Host-control endpoints with audit events |
| 3.5 | LiveKit webhooks (verified, idempotent) updating meeting status and attendance |
| 3.6 | Cleanup jobs; OpenAPI file; contract tests |

**Acceptance criteria:** every endpoint in the API specification is implemented and tested; FR-HOST-09 authorization tests cover every host endpoint; a token from the API connects to the **real** local LiveKit server (checked with the `lk` CLI as a participant); webhook replays change nothing; 10,000 generated codes contain no duplicate.

### Phase 4 — Real-time calls on Android

| # | Task |
|---|---|
| 4.1 | **Spike:** LiveKit Android SDK with our toolchain; two physical phones exchange video through the local LiveKit server; decide on the components library (see risk R3) |
| 4.2 | `LiveKitMeetingSession` + ongoing-call foreground service + audio routing |
| 4.3 | New Meeting, Join Meeting, pre-join screen (camera preview, toggles, permissions) |
| 4.4 | Meeting room: gallery and speaker views, top bar, control bar (Share disabled with "Coming soon") |
| 4.5 | Reconnection banner, manual rejoin, phone-call interruption, leave |
| 4.6 | LiveKit Cloud Build project for tests across networks (owner creates the free account) |

**Acceptance criteria:** FR-MEET-01…06, FR-MEDIA-01…02, FR-CTRL-01…05, FR-VIEW-01…04, FR-CONN-01…04, FR-END-01 pass on at least two physical phones plus the emulator, with real audio and video; data usage measured against NFR-PERF-04.

### Phase 5 — Participants, host controls, waiting room, chat

| # | Task |
|---|---|
| 5.1 | Participants sheet with search, badges, live mic/camera state |
| 5.2 | Host actions: mute, mute all, ask to unmute, remove, co-host, transfer host, lock, end for all, host-leaves flow |
| 5.3 | Waiting room: waiting screen, host banner and list, admit/deny/admit all, toggle waiting room |
| 5.4 | Meeting password entry and management |
| 5.5 | Chat sheet: everyone and private, unread badge, limits |
| 5.6 | Guest experience end to end |

**Acceptance criteria:** FR-PART-01, FR-HOST-01…08, FR-WAIT-01…04, FR-PASS-01…02, FR-CHAT-01…05, FR-END-02…03, FR-GUEST-01…02 pass on real devices.

### Phase 6 — Web app for laptops (Windows and macOS) *(confirmed by the owner 2026-12-04; comes right after Phase 3)*

The owner wants Meetly on Windows and Mac laptops as well as Android phones. Laptops use a **web app in the browser** (Chrome, Edge, Safari, Firefox) built on LiveKit's JavaScript SDK and the same Meetly API, so laptop and phone users meet in the same rooms. Details and alternatives: [Architecture §13](ARCHITECTURE.md#13-laptop-client-windows-and-macos).

| # | Task |
|---|---|
| 6.1 | `web/` project (React + TypeScript + Vite), design tokens from [Design System](DESIGN_SYSTEM.md) as CSS variables, EN/ID, light/dark |
| 6.2 | Web sign-in (email, Google, guest) with refresh token in an `HttpOnly` cookie; API: CORS allowlist and CSRF protection for cookie requests |
| 6.3 | Join by ID or **invite link** (`/j/<meeting ID>`, shared from the meeting; opens the join page in any browser, including a phone's), pre-join (camera/mic preview, device pickers), meeting room (gallery/speaker, controls), reconnection banner |
| 6.4 | Participants, host controls, waiting room, password and chat — same rules as Android, enforced by the API |
| 6.5 | Laptop keyboard and window behaviour: shortcuts for mic/camera, resizable layout, tab-hidden handling |
| 6.6 | Optional: installable app (PWA) — free; a signed desktop app (Tauri/Electron) only if the owner wants it (code-signing costs need approval) |

**Acceptance criteria:** the Phase 4 and 5 requirements pass with a Windows laptop (Chrome or Edge) and a Mac (Safari and Chrome) in the same meeting as two Android phones, on real networks; Lighthouse accessibility ≥ 90; no token or secret reachable from page scripts beyond the short-lived LiveKit token.

### Phase 7 — Schedule, history, settings, polish

| # | Task |
|---|---|
| 7.1 | Schedule meeting, Upcoming on Home, Meetings tab (upcoming and history) |
| 7.2 | Profile and settings: language, theme, default mic/camera, display name, privacy & security, delete account, About and legal pages |
| 7.3 | Empty and error states, translations reviewed by a native speaker, dark theme pass |
| 7.4 | Accessibility pass (TalkBack, 200 % font, contrast); Baseline Profile for start-up |

**Acceptance criteria:** FR-MEET-07…09, FR-SET-01…04, FR-ACC-01…02 pass; NFR-A11Y-01 and NFR-L10N-01 checks pass; cold start meets NFR-PERF-01.

### Phase 8 — Hardening, 10-participant test, pilot

| # | Task |
|---|---|
| 8.1 | 10-participant tests and load tests ([Test Plan §6](TEST_PLAN.md#6-multi-participant-and-load-testing)) |
| 8.2 | Network resilience tests on Indonesian carriers |
| 8.3 | Security checklist, release-APK inspection, privacy policy and terms |
| 8.4 | Staging environment (**owner approves costs**): LiveKit VM or Cloud plan, API host, managed PostgreSQL, domain |
| 8.5 | Google Play internal testing track (**owner approves** the developer registration fee) |
| 8.6 | Release candidate and pilot with a small group |

**Acceptance criteria:** Test Plan exit criteria and PRD release criteria are met; owner approves the release.

## 5. After the MVP (proposed order)

| Phase | Feature | Main dependency or cost |
|---|---|---|
| 9 | Screen sharing (MediaProjection) + raise hand + reactions | LiveKit SDK support exists; option already stored per meeting |
| 10 | Push notifications (Firebase Cloud Messaging), meeting reminders, email invitations | Firebase project (free tier), email provider |
| 11 | Recording | LiveKit Egress, Redis, object storage — storage and processing costs |
| 12 | AI summaries and transcription | LiveKit Agents, speech-to-text and LLM providers — per-minute costs and privacy review |
| 13 | Breakout rooms | Extra rooms per meeting and moving participants |
| 14 | End-to-end encryption | LiveKit E2EE; disables server-side recording |
| Later | Picture-in-picture, virtual backgrounds and noise cancellation, persistent chat and file sharing, Sign in with Apple, iOS client, meetings above 10 people after load tests | — |
