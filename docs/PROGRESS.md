# Meetly — Progress

Updated after every completed task. Newest entries first in the log.

| | |
|---|---|
| Current phase | **Phase 0 — Planning: complete, waiting for owner approval** |
| Next phase | Phase 1 — Foundations (starts only after approval) |
| App code | None yet |
| Last updated | 2026-12-04 |

## Status legend

| Status | Meaning |
|---|---|
| ⬜ Not started | |
| 🟡 In progress | |
| 🎭 Mock UI | Screen exists but uses fake data/behaviour; labelled in the app |
| 🔧 Implemented | Connected to the real backend/LiveKit; automated tests pass |
| ✅ Verified | Acceptance criteria checked on real devices with the real backend and LiveKit; evidence recorded below |

## Phase 0 — Planning

| Task | Status | Date | Notes |
|---|---|---|---|
| Inspect local folder and GitHub repository | ✅ Done | 2026-12-04 | Local `Meetly/` was empty; `ezraanugrah/MEETLY` was empty (public, description "Meet Without Limits") — nothing overwritten |
| Check local development environment | ✅ Done | 2026-12-04 | Results in [Architecture §12](ARCHITECTURE.md#12-local-development-environment-checked-2026-12-04). Blocking for Phase 1: JDK 13 default, Android Studio not installed, API 37 platform missing |
| Verify dependency versions from official sources | ✅ Done | 2026-12-04 | [Architecture §5](ARCHITECTURE.md#5-technology-stack-and-versions); exact pins happen in Phase 1 |
| Evaluate LiveKit Cloud vs self-hosted, costs | ✅ Done | 2026-12-04 | [Architecture §8](ARCHITECTURE.md#8-media-infrastructure-livekit-cloud-vs-self-hosted) |
| Analyse the UI reference image | ✅ Done | 2026-12-04 | [Design System §1](DESIGN_SYSTEM.md#1-analysis-of-the-reference) |
| Write PRD, SRS, Architecture, Database, API, Design System, User Flow, Security, Test Plan, Roadmap, Progress, README, CLAUDE.md | ✅ Done | 2026-12-04 | All 13 files in the repository |
| Owner review and approval of Phase 0 | ⬜ Not started | | Includes the open questions in [PRD §10](PRD.md#10-open-questions-for-the-owner) |

## MVP feature status

Nothing below has been built yet. Columns fill in as phases progress.

| Feature (PRD) | Requirements | UI | Backend | Status |
|---|---|---|---|---|
| F-01/02 Email + Google sign-in | FR-AUTH-01…06 | ⬜ | ⬜ | ⬜ Not started |
| F-03 Guest access | FR-GUEST-01…02 | ⬜ | ⬜ | ⬜ Not started |
| F-04/05/16 Create and join meetings, options | FR-MEET-01…06, FR-CTRL-05 | ⬜ | ⬜ | ⬜ Not started |
| F-06/07/08 Real-time audio/video, controls, layouts | FR-MEDIA, FR-CTRL, FR-VIEW | ⬜ | ⬜ | ⬜ Not started |
| F-09/10 Participants and host controls | FR-PART-01, FR-HOST-01…09 | ⬜ | ⬜ | ⬜ Not started |
| F-11/12 Waiting room and password | FR-WAIT-01…04, FR-PASS-01…02 | ⬜ | ⬜ | ⬜ Not started |
| F-13 Chat | FR-CHAT-01…05 | ⬜ | ⬜ | ⬜ Not started |
| F-14 Automatic reconnection | FR-CONN-01…04 | ⬜ | ⬜ | ⬜ Not started |
| F-15 Leave / end meeting | FR-END-01…03 | ⬜ | ⬜ | ⬜ Not started |
| F-17 Language and theme | FR-SET-01…02 | ⬜ | — | ⬜ Not started |
| F-18 Account deletion | FR-ACC-01…02 | ⬜ | ⬜ | ⬜ Not started |
| F-19/20 Schedule, upcoming, history *(Should)* | FR-MEET-07…09 | ⬜ | ⬜ | ⬜ Not started |
| F-21 Profile and settings *(Should)* | FR-SET-03…04 | ⬜ | ⬜ | ⬜ Not started |
| F-22 Password reset *(Should)* | FR-AUTH-07 | ⬜ | ⬜ | ⬜ Not started |
| 10-participant test | NFR-SCALE-01, TEST_PLAN §6.1 | — | — | ⬜ Not started |

## Decisions waiting for the owner

| # | Decision | Proposed |
|---|---|---|
| 1 | Approve Phase 0 | — |
| 2 | Meeting ID format | 10 digits (`123 456 7890`) |
| 3 | Android application ID | `io.github.ezraanugrah.meetly` |
| 4 | Default language | Follow phone; Indonesian otherwise |
| 5 | Test phones available | Needed by Phase 4 |
| 6 | Installs on the Mac in Phase 1 (JDK 21, Android Studio, API 37 platform, Node update, PostgreSQL 18, LiveKit server + CLI) | Yes, all free |
| 7 | LiveKit for development | Local dev server, then LiveKit Cloud Build (free) |
| 8 | Repository licence | Owner's choice (none yet = all rights reserved) |

## Pinned versions

Filled in during Phase 1 task 1.2 after the first clean build.

## Evidence log

Verification evidence (date, devices, app build, backend commit, result, screenshot or recording) is added here from Phase 1 onward.

## Change log

- **2026-12-04** — Phase 0 planning documents created and pushed to GitHub.
