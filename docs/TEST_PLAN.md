# Meetly — Test Plan

| | |
|---|---|
| Document status | Phase 0 draft, waiting for owner approval |
| Last updated | 2026-12-04 |
| Related | [SRS](SRS.md) (requirement IDs) · [Roadmap](ROADMAP.md) (phase acceptance) · [Security](SECURITY.md) · [Progress](PROGRESS.md) (evidence) |

## 1. Objectives

1. Prove every SRS requirement with a repeatable test before it is called done.
2. Prove real-time features with **real** devices, the **real** API and a **real** LiveKit server — never with simulated or recorded calls.
3. Catch regressions automatically in CI.
4. Show that a 10-person meeting works on ordinary Android phones and Indonesian networks.

## 2. Real versus mock — the rule

| Status in Progress | Meaning | Allowed evidence |
|---|---|---|
| **Mock UI** | Screen exists, data or behaviour is fake | Screenshot, clearly labelled |
| **Implemented** | Code connected to the real backend/LiveKit, automated tests pass | CI run |
| **Verified** | Acceptance criteria checked on real devices with the real backend and LiveKit | Date, devices, app build, backend commit, result, and a screenshot or screen recording |

`FakeMeetingSession` and other fakes are used only in unit tests, Compose UI tests and previews. A test that uses a fake can never be the evidence for **Verified**.

## 3. Test levels and tools

| Level | Scope | Tools | Runs |
|---|---|---|---|
| Backend unit | Services: rules for join, waiting room, roles, codes, tokens, password policy | Vitest with fake repositories, fake `LiveKitGateway`, fake clock | Every commit (CI) |
| Backend integration | HTTP → service → PostgreSQL; webhook handling | Vitest + supertest; PostgreSQL via Testcontainers in CI, local PostgreSQL 18 (Postgres.app) on the Mac | Every commit (CI) |
| LiveKit integration | Tokens actually connect; mute/remove/data/delete room work; webhooks arrive signed and drive status, attendance, re-removal and host hand-over | Local `livekit-server --dev --config livekit-dev.yaml` + `npm run smoke:livekit` (connects with the API's own tokens and reads LiveKit's participant list) + `lk` CLI participants (full connections: LiveKit sends `participant_joined` only once media is up) | Phase 3 onward, before merging LiveKit changes |
| Contract | Implementation matches `openapi.yaml`; Android DTOs match the API | Backend (task 3.6): `openapi.yaml` must equal what `npm run openapi` writes; every response in the backend tests is validated against it (status, content type, body, Ajv); routes, file and API spec list the same endpoints. Android DTOs: shared example payloads, later | Every commit |
| Web unit and component | API client (web header, one refresh at a time, Web Lock, session end), meeting ID parsing, gallery layout, join-flow mapping, both languages (same keys and placeholders), forms and the join flow with guest name and meeting password | Vitest + Testing Library + jsdom in `web/`; API fixtures validated against `backend/openapi.yaml` (Ajv) | Every commit (CI) |
| Web real call | Two or more people in one meeting through a real LiveKit server: waiting room, video and audio both ways, simulcast and dynacast, end for everyone | `web/scripts/headless-guest.mjs`: headless Chrome with Chrome's fake camera and microphone joins as a guest and prints WebRTC statistics (bytes, frames, audio energy) every 4 s; a host in a browser admits them. On the owner's Mac the in-app browser pane cannot open a camera, so the fake devices stand in for cameras; real cameras are checked by the owner | Before marking a web meeting task done |
| Android unit | Use cases, ViewModels (state transitions), mappers, error mapping | JUnit 4, kotlinx-coroutines-test, Turbine, MockK, OkHttp MockWebServer | Every commit |
| Android UI | Screens and components render each state; buttons call the right intents; both themes and languages | Compose UI test with fakes | Every commit (Robolectric or emulator in CI where practical) |
| Android ↔ API end-to-end | The app's real network stack (repositories, token refresh, error mapping) against a running API: register, refresh, rename, change password, sign out/in, delete | `LiveApiSmokeTest` in `:core:data`, opt-in with `-Pmeetly.liveApiUrl=…` (local backend or a test deployment); creates and deletes a throwaway account | Before marking an account task done; not in CI |
| Device end-to-end | Real calls and flows across phones | Manual test scripts (§7), screen recordings | Each phase from 4 on, and before release |
| Performance | Start-up, jank, CPU, memory, battery, data usage | Macrobenchmark, Android Studio Profiler, battery and data usage screens, LiveKit stats | Phases 4, 7, 8 |
| Load | Many participants and rooms on the LiveKit setup | `lk perf load-test` | Phase 8 |
| Network | Drops, switches, poor bandwidth, blocked UDP | adb (`svc wifi`, `svc data`), emulator network controls, real carriers | Phases 4, 6, 8 |
| Security | Authorization, sessions, secrets, dependencies | Automated tests, `npm audit`, Android lint, APK inspection, OWASP checklists | Every commit + before pilot |
| Accessibility & localization | Contrast, TalkBack, font scaling, translations | Accessibility Scanner, TalkBack, lint `MissingTranslation` as error | Phase 7, before release |

## 4. Coverage targets

- Backend services ≥ 80 % line coverage; every host-control endpoint has an authorization test for participant, guest and non-member callers.
- Android domain and data layers ≥ 70 %; every ViewModel state transition tested.
- Coverage is a guide, not a goal: a requirement without a meaningful test is not done even if coverage is high.

## 5. Devices and environments

| Type | Item | Notes |
|---|---|---|
| Emulator | `Pixel_8` AVD, API 37, x86_64 (exists on the Mac, but its 16 KB-page image does not boot on this Intel Mac; an x86_64 image without 16 KB pages needs a download) | UI and flows; camera can use the Mac webcam; not used for performance numbers |
| Physical phone A | Owner's main phone (to be confirmed) | Host role in most tests |
| Physical phone B | Second phone, ideally a mid-range device from a common brand in Indonesia (Xiaomi, OPPO, vivo, Samsung) | Battery-saver behaviour (risk R6) |
| Physical phone C (optional) | Older phone, Android 8–10 | minSdk 26 check, low-end performance |
| Laptops | A Windows laptop (Chrome/Edge) and a Mac (Safari, Chrome) running the Meetly web app (Phase 6) | Laptop users in the same meeting as phones; also extra real participants for multi-person tests |
| Browser participants | LiveKit's web example connected with tokens issued for the test room | Extra participants before the Meetly web app exists |
| Simulated participants | `lk perf load-test` publishers | Fill the room to 10 |
| Backend | Local API + PostgreSQL; local LiveKit dev server (Phases 3–4), LiveKit Cloud Build (multi-network tests), staging (Phase 8) | |
| Networks | Home Wi-Fi, mobile data on at least two of Telkomsel / XL / Indosat, a public or campus Wi-Fi, a network with UDP blocked (simulated) | |

## 6. Multi-participant and load testing

### 6.1 10-participant meeting (release gate)

Setup: host on phone A; phones B (and C) as participants; one emulator; one or two browsers; remaining seats filled with `lk perf load-test` video publishers so the room has 10 participants.

| Step | Check | Pass criteria |
|---|---|---|
| Join all 10 | Everyone appears in the participant list and gallery | All 10 visible on every phone (paginated) within 10 s |
| 30 minutes with speakers rotating | Audio continuity, active-speaker switching, video on visible tiles | No audio gap > 2 s on phones; speaker view follows the speaker within 1 s |
| Host actions during the call | Mute one, mute all, remove one, admit a new person after removal frees a seat | Each action visible to all within 2 s |
| Phone metrics | CPU, memory, temperature, battery drop, data received | App stays responsive; no thermal shutdown; data within NFR-PERF-04 |
| Network drop on phone B | Wi-Fi off 10 s, then on | Phone B recovers automatically |
| End for all | Host ends the meeting | Everyone disconnected within 3 s |

### 6.2 Load on the LiveKit setup (before choosing pilot hosting)

- `lk perf load-test` with several rooms of 6–10 video publishers and subscribers on the candidate server (LiveKit Cloud Build or the self-hosted VM).
- Record server CPU, egress Mbps and packet loss. Pass: 5 concurrent 10-person rooms (NFR-SCALE-01) with CPU below 70 % and no sustained packet loss.

## 7. Device test scripts (summary)

Each script lists preconditions, steps, expected result and the SRS IDs it covers. Full scripts are written in Phase 4 under `docs/test-scripts/`.

| Script | Covers |
|---|---|
| DT-01 Register, sign out, sign in, Google sign-in | FR-AUTH-01…05 |
| DT-02 Guest joins with name and ID | FR-GUEST-01…02 |
| DT-03 Create instant meeting, share ID, second phone joins | FR-MEET-01…05, FR-MEDIA-01 |
| DT-04 Mic, camera, camera switch, audio output (speaker, earpiece, wired, Bluetooth) | FR-CTRL-01…05 |
| DT-05 Gallery ↔ speaker, pin, pagination with 7+ people, background and return | FR-VIEW-01…04 |
| DT-06 Waiting room with and without host present, admit/deny/admit all | FR-WAIT-01…04 |
| DT-07 Password: wrong, right, rate limit, change | FR-PASS-01…02 |
| DT-08 Host controls end to end | FR-PART-01, FR-HOST-01…08 |
| DT-09 Chat everyone and private, unread badge, late joiner | FR-CHAT-01…05 |
| DT-10 Network drop 5/15/30 s, Wi-Fi ↔ 4G switch, airplane mode, phone call | FR-CONN-01…04 |
| DT-11 Leave, end for all, meeting ends when empty | FR-END-01…03 |
| DT-12 Language and theme switching on every screen | FR-SET-01…02 |
| DT-13 Delete account | FR-ACC-01 |
| DT-14 11th participant refused; locked meeting refused | FR-MEET-06, FR-HOST-07 |

## 8. Measuring the PRD success metrics without tracking SDKs

| Metric | How |
|---|---|
| Join success rate | Server side: admitted joins (API) matched with `participant_joined` webhooks within 30 s |
| Time to first remote video | Debug and pilot builds log timestamps locally (join tapped → first remote frame); collected from test devices |
| Reconnection success | Device test DT-10 trials; `participant_connection_aborted` vs rejoin in webhooks |
| Crash-free sessions | Google Play Console vitals (pilot) |
| Data usage | Android per-app data usage and LiveKit stats during §6.1 |

## 9. Entry and exit criteria

| Phase | Entry | Exit |
|---|---|---|
| Each phase | Previous phase approved; tasks have acceptance criteria | All its acceptance criteria verified; no open critical/high defects in its scope; Progress updated with evidence |
| Release (Phase 8) | All Must requirements Verified | §6.1 passed; security checklist done; owner approval |

## 10. Defects

| Severity | Example | Rule |
|---|---|---|
| Critical | No audio/video, crash on join, someone can bypass the waiting room, secret leak | Fix before any other work |
| High | Host control fails, reconnection fails often, wrong mute indicator | Fix within the phase |
| Medium | Layout glitch, slow screen, wrong translation | Fix before release |
| Low | Cosmetic | Backlog |

Defects are tracked as GitHub Issues with steps to reproduce, device, build and logs (with the API request id).

## 11. Continuous integration

- **Android workflow:** assemble debug, lint (warnings for missing translations are errors), unit tests, Compose UI tests where they run headless.
- **Backend workflow:** install with `npm ci`, type-check, lint, unit and integration tests with a PostgreSQL service container, `npm audit --audit-level=high`.
- **Web workflow** (`web.yml`, from Phase 6): `npm ci`, lint, type-check, tests (fixtures against `backend/openapi.yaml`, so it also runs when that file changes), build, `npm audit --audit-level=high`.
- Pull requests to `main` must pass every workflow.
