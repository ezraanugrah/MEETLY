# Meetly — Software Requirements Specification (SRS)

| | |
|---|---|
| Document status | Phase 0 draft, waiting for owner approval |
| Last updated | 2026-12-04 |
| Scope | MVP (release 1.0) of the Meetly Android app and its backend |
| Related | [PRD](PRD.md) · [Architecture](ARCHITECTURE.md) · [API](API_SPECIFICATION.md) · [Database](DATABASE.md) · [Test Plan](TEST_PLAN.md) |

## 1. Introduction

### 1.1 Purpose
This document states what the Meetly MVP must do (functional requirements) and how well (non-functional requirements), in a form that can be tested. Each requirement has an ID that the [Test Plan](TEST_PLAN.md) and [Progress](PROGRESS.md) refer to.

### 1.2 Definitions

| Term | Meaning |
|---|---|
| Meeting | A video conference with a unique 10-digit **meeting ID** (code) |
| Host | The member who created the meeting (or received host transfer); exactly one per meeting |
| Co-host | A member promoted by the host; shares most host controls |
| Participant | Any member who is not host or co-host |
| Guest | A person using Meetly without an account (name only) |
| Member | A person's membership in one meeting (user or guest) |
| Waiting room | Holding state before the host admits someone |
| LiveKit | Open-source WebRTC SFU (selective forwarding unit) that carries audio, video and data |
| SFU | Server that receives each participant's media once and forwards it to the others |
| Simulcast | Publishing several qualities of the same video so each receiver gets the best one it can handle |
| **Verified** | A requirement whose acceptance test passed on real devices and real backend, with evidence recorded in [Progress](PROGRESS.md) |

## 2. Overall description

### 2.1 Product perspective
Three parts: the **Android app** (Kotlin, Jetpack Compose), the **Meetly API** (Node.js, TypeScript, PostgreSQL) for accounts, meetings and authorization, and **LiveKit** for real-time media and in-meeting data. See [Architecture](ARCHITECTURE.md).

### 2.2 User classes
Host, co-host, participant with account, guest — see [PRD §3](PRD.md#3-target-users-and-personas).

### 2.3 Operating environment

| Item | Requirement |
|---|---|
| Android version | Android 8.0 (API 26) or newer; target API 36, compiled against API 37 |
| Device | Phone with front camera and microphone; 3 GB RAM or more recommended; tablets and Android panels supported in landscape |
| Network | Wi-Fi or 4G; video needs roughly ≥ 1 Mbps down / 0.5 Mbps up, audio-only works from roughly 100 kbps |
| Server side | Meetly API on Node.js 26 LTS; PostgreSQL 18; LiveKit server (Cloud or self-hosted) |

### 2.4 Constraints
- Android-first; Kotlin, Jetpack Compose, MVVM + Clean Architecture; LiveKit (WebRTC); Node.js + TypeScript; PostgreSQL; GitHub.
- No advertisements and no tracking SDKs.
- No paid service is started without the owner's approval.
- No secrets in source code.
- Development machine is an Intel (x86_64) Mac with 16 GB RAM, so builds and the emulator must stay within that machine's limits.

### 2.5 Assumptions and dependencies
- LiveKit Android SDK and LiveKit server remain available under their open-source licences.
- Google Identity (Credential Manager) is available on devices with Google Play services; devices without it can still use email or guest access.
- The owner provides at least two physical Android devices for media testing (see [Test Plan §5](TEST_PLAN.md#5-devices-and-environments)).

## 3. Functional requirements

Priority: **M** = Must (MVP), **S** = Should (MVP if time allows after all Musts). Acceptance criteria are written so that each can be checked by a test.

### 3.1 Authentication (AUTH)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-AUTH-01 | M | Register with display name, email and password | Valid data creates the account and signs in; existing email shows "email already used"; password shorter than 8 chars is refused with a field error |
| FR-AUTH-02 | M | Sign in with email and password | Correct credentials open Home; wrong credentials show one generic error; 10 failed attempts in 15 min return `RATE_LIMITED` |
| FR-AUTH-03 | M | Continue with Google | Picking a Google account signs in or creates the account; cancelling returns to Login without error; a device without Google Play services hides the button |
| FR-AUTH-04 | M | Stay signed in | Reopening the app within 30 days opens Home without signing in; an expired or revoked session returns to Login |
| FR-AUTH-05 | M | Sign out, and sign out of all devices | Sign out returns to Login and the old refresh token stops working; "all devices" revokes every session |
| FR-AUTH-06 | M | Change password | Requires the current password; other sessions are revoked |
| FR-AUTH-07 | S | Reset forgotten password by email | Reset link valid 30 min, single use; response never reveals whether the email exists |

### 3.2 Guest access (GUEST)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-GUEST-01 | M | Join a meeting as a guest with name + meeting ID | No account is created; the guest appears with a "Guest" badge; the guest session ends after 24 h |
| FR-GUEST-02 | M | Guests cannot create or schedule meetings | Create actions are not shown to guests; the API returns `FORBIDDEN` if called |

### 3.3 Meetings (MEET)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-MEET-01 | M | Create an instant meeting with options (waiting room, password, mute on entry, allow screen share) | Returns a meeting with a 10-digit ID within 2 s on Wi-Fi; waiting room is on by default; the creator is host |
| FR-MEET-02 | M | Meeting IDs are unique and never reused | 10 000 generated IDs in a test contain no duplicates; the database refuses a duplicate |
| FR-MEET-03 | M | Share the meeting ID | Share sheet sends text with the formatted ID (and link once a domain exists); copy-to-clipboard works |
| FR-MEET-04 | M | Join by meeting ID | Accepts `1234567890`, `123 456 7890`, `123-456-7890`; unknown ID → "not found"; ended meeting → "ended" |
| FR-MEET-05 | M | Pre-join screen | Shows camera preview and mic/camera toggles; joins with the chosen state; works with camera or mic permission denied |
| FR-MEET-06 | M | Participant limit of 10 | The 11th person gets "meeting is full"; API and LiveKit room both enforce it |
| FR-MEET-07 | S | Schedule a meeting (title, date, time, duration) | Meeting appears under Upcoming with its ID; past dates are refused |
| FR-MEET-08 | S | Cancel a scheduled meeting | Status becomes cancelled; joining shows "ended" |
| FR-MEET-09 | S | Upcoming meetings and history | Home lists the next 3 upcoming; Meetings tab lists upcoming and past (hosted or joined), newest first, paginated |

### 3.4 Real-time media (MEDIA, CTRL, VIEW)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-MEDIA-01 | M | Two-way audio and video between all participants | With 2–10 participants on real devices each one sees and hears every other; verified with the LiveKit room and not with recorded or fake video |
| FR-MEDIA-02 | M | Adaptive quality | Simulcast, adaptive stream and dynacast on; when bandwidth drops, video lowers quality before audio is affected |
| FR-CTRL-01 | M | Microphone on/off | State changes within 500 ms locally and is visible to others within 1 s; the mic indicator is never wrong |
| FR-CTRL-02 | M | Camera on/off | Off shows the avatar tile for everyone; the camera hardware is released when off |
| FR-CTRL-03 | M | Switch front/back camera | Switches without leaving the meeting |
| FR-CTRL-04 | M | Audio output selection | Speakerphone, earpiece, wired and Bluetooth headsets selectable; headset plugged in → audio moves to it automatically |
| FR-CTRL-05 | M | Mute on entry | When the meeting option is on, participants join with mic off (they can unmute themselves) |
| FR-VIEW-01 | M | Gallery view | Layout rules in [Design System §7](DESIGN_SYSTEM.md#7-layout-rules); 7–10 participants paginate 6 per page; only visible tiles receive video |
| FR-VIEW-02 | M | Speaker view | Active speaker fills the screen within 1 s of starting to speak; self view floats and can be dragged; pin a participant |
| FR-VIEW-03 | M | Meeting info | Top bar shows title, elapsed time and participant count |
| FR-VIEW-04 | M | Call keeps running in the background | Leaving the app keeps audio and the call alive with an ongoing notification; returning restores the room |

### 3.5 Participants and host controls (PART, HOST)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-PART-01 | M | Participant list | Shows everyone in the room with avatar, name, Host/Co-host/Guest badge, mic and camera state; updates within 1 s; search by name |
| FR-HOST-01 | M | Mute a participant (mic or camera) | Target's track is muted for everyone; target sees "The host muted you"; host cannot unmute them |
| FR-HOST-02 | M | Mute all | All participants except host/co-hosts are muted |
| FR-HOST-03 | M | Ask to unmute | Target sees a prompt; nothing changes unless they accept |
| FR-HOST-04 | M | Remove participant | Target is disconnected within 2 s with a message and cannot rejoin this meeting |
| FR-HOST-05 | M | Make / remove co-host | Badge updates on every device; co-host gains host controls except end-for-all, role changes and host transfer |
| FR-HOST-06 | M | Transfer host | Target becomes host; previous host becomes co-host |
| FR-HOST-07 | M | Lock / unlock meeting | While locked, new joins get "meeting is locked"; members already admitted can still rejoin |
| FR-HOST-08 | M | Host leaves | Host chooses end for all or leave; when leaving, a present co-host becomes host automatically, otherwise the host picks someone or leaves without a host |
| FR-HOST-09 | M | Only authorised roles can use host controls | Participant or guest calling any host endpoint receives `FORBIDDEN` (automated tests for every endpoint) |

### 3.6 Waiting room and password (WAIT, PASS)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-WAIT-01 | M | People wait until admitted when the waiting room is on | Waiting person receives no audio/video from the room and appears to hosts within 3 s |
| FR-WAIT-02 | M | Admit, deny, admit all | Admitted person enters within 3 s; denied person sees "the host did not admit you" |
| FR-WAIT-03 | M | Waiting without a host present | Request stays pending with "waiting for the host"; expires after 10 min |
| FR-WAIT-04 | M | Toggle waiting room during the meeting | Host can turn it off; pending people are then admitted |
| FR-PASS-01 | M | Meeting password | Join requires the correct password; 5 wrong attempts in 15 min → `RATE_LIMITED`; the host does not need the password |
| FR-PASS-02 | M | Change or remove password | Host can change/remove it from meeting settings |

### 3.7 Chat (CHAT)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-CHAT-01 | M | Send messages to everyone | Message appears for all connected participants within 1 s with sender name and time |
| FR-CHAT-02 | M | Private message to one participant | Only sender and recipient see it, under the Private tab |
| FR-CHAT-03 | M | Unread indicator | Chat button shows an unread count while the chat sheet is closed |
| FR-CHAT-04 | M | Chat is not stored | After the meeting ends, no message exists on the server; late joiners see messages sent after they joined only (stated in the UI) |
| FR-CHAT-05 | M | Message limits | Up to 2 000 characters; empty messages cannot be sent; links shown as plain text in the MVP |

### 3.8 Connection and leaving (CONN, END)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-CONN-01 | M | Automatic reconnection | After a network drop of ≤ 15 s (Wi-Fi off/on, Wi-Fi ↔ 4G switch) the call recovers without user action in ≥ 9 of 10 trials |
| FR-CONN-02 | M | Reconnection status | "Reconnecting…" banner within 1 s of a drop; removed when connected |
| FR-CONN-03 | M | Manual rejoin | When automatic reconnection gives up, "Rejoin" brings an admitted member back without the waiting room |
| FR-CONN-04 | M | Phone call interruption | An incoming phone call pauses the mic; Meetly audio resumes after the call |
| FR-END-01 | M | Leave meeting | Leaving stops camera, mic and the foreground service; the meeting continues for others |
| FR-END-02 | M | End meeting for all (host) | All participants are disconnected within 3 s with "The host ended the meeting"; the meeting ID shows "ended" afterwards |
| FR-END-03 | M | Meeting ends when empty | Meeting status becomes ended a few minutes after the last person leaves |

### 3.9 Settings and account (SET, ACC)

| ID | Pri | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-SET-01 | M | Language: Indonesian, English, follow system | All screens switch language without reinstalling; no hard-coded strings (lint check) |
| FR-SET-02 | M | Theme: light, dark, follow system | All non-meeting screens follow the theme; meeting room stays dark |
| FR-SET-03 | S | Default mic/camera state for joining | Pre-join uses the saved defaults |
| FR-SET-04 | S | Edit display name | New name used in future meetings |
| FR-ACC-01 | M | Delete account in the app | Requires re-authentication; data deleted as in [Database §7](DATABASE.md#7-personal-data-inventory-and-retention); signing in again is impossible |
| FR-ACC-02 | M | Legal pages | Privacy policy and terms reachable from Login and About |

## 4. Non-functional requirements

| ID | Category | Requirement | How it is measured |
|---|---|---|---|
| NFR-PERF-01 | Performance | Cold start to Home ≤ 2 s on a mid-range phone (release build) | Macrobenchmark |
| NFR-PERF-02 | Performance | "Join Now" to first remote video ≤ 3 s on Wi-Fi, ≤ 6 s on 4G (median of 10) | Instrumented timing logs |
| NFR-PERF-03 | Performance | In a 10-person meeting, the UI stays responsive (no frozen frames > 700 ms; jank < 5 %) on a mid-range phone | Android Studio profiler / JankStats |
| NFR-PERF-04 | Data usage | In a 10-person meeting a phone receives ≤ about 1.5 GB per hour in gallery or speaker view, and ≤ 100 MB per hour when every camera is off | LiveKit stats and Android data usage, see [Architecture §8.2](ARCHITECTURE.md#82-bandwidth-estimate) |
| NFR-PERF-05 | Battery and heat | A 30-minute 10-person meeting on a mid-range phone stays usable without thermal shutdown | Manual test with battery stats |
| NFR-REL-01 | Reliability | Crash-free sessions ≥ 99 % in the pilot | Play Console vitals (no third-party SDK) |
| NFR-REL-02 | Reliability | API availability ≥ 99 % during the pilot | Uptime check |
| NFR-REL-03 | Reliability | Webhook handling is idempotent; duplicate events change nothing | Integration test |
| NFR-SCALE-01 | Scalability | MVP: 10 participants per meeting, at least 5 concurrent meetings on the chosen LiveKit setup | `lk perf load-test` |
| NFR-SEC-01 | Security | All controls in [Security](SECURITY.md) implemented; no secrets in the repository or APK | CI secret scan, APK inspection |
| NFR-PRIV-01 | Privacy | No ads, analytics or tracking SDKs; chat and media never stored | Dependency review, code review |
| NFR-USE-01 | Usability | A first-time user can start a meeting in ≤ 3 taps from Home and join by ID in ≤ 4 taps | Usability walkthrough |
| NFR-A11Y-01 | Accessibility | WCAG 2.1 AA contrast; TalkBack labels on every control; usable at 200 % font size | Accessibility Scanner, manual TalkBack test |
| NFR-L10N-01 | Localization | 100 % of UI strings in English and Indonesian | Lint `MissingTranslation` as error |
| NFR-COMP-01 | Compatibility | Works on Android 8.0–17, phones and tablets, portrait and landscape | Device matrix in [Test Plan](TEST_PLAN.md) |
| NFR-MAINT-01 | Maintainability | Domain and data layers covered ≥ 70 % by unit tests; backend services ≥ 80 % | Coverage reports in CI |
| NFR-MAINT-02 | Maintainability | Reusable components only from the design system; no duplicate UI components | Code review |
| NFR-OBS-01 | Observability | Every API request has a request id in logs; errors show it in the app's debug info | Manual check |

## 5. External interfaces

| Interface | Description |
|---|---|
| User interface | Native Compose screens following [Design System](DESIGN_SYSTEM.md) |
| Meetly API | REST/JSON over HTTPS — [API Specification](API_SPECIFICATION.md) |
| LiveKit | WebSocket signalling (WSS) + WebRTC media over UDP, TCP or TURN/TLS; server API used only by the backend |
| Google Identity | Android Credential Manager → Google ID token → verified by the backend |
| Android OS | Camera, microphone, audio routing (speaker/earpiece/Bluetooth/wired), foreground service with ongoing notification, notification permission, per-app language |

## 6. Traceability

| PRD feature | Requirements |
|---|---|
| F-01, F-02 | FR-AUTH-01…06 |
| F-03 | FR-GUEST-01, 02 |
| F-04, F-05, F-16 | FR-MEET-01…06, FR-CTRL-05 |
| F-06, F-07, F-08 | FR-MEDIA-01, 02, FR-CTRL-01…04, FR-VIEW-01…04 |
| F-09, F-10 | FR-PART-01, FR-HOST-01…09 |
| F-11, F-12 | FR-WAIT-01…04, FR-PASS-01, 02 |
| F-13 | FR-CHAT-01…05 |
| F-14 | FR-CONN-01…04 |
| F-15 | FR-END-01…03 |
| F-17 | FR-SET-01, 02 |
| F-18 | FR-ACC-01, 02 |
| F-19, F-20 | FR-MEET-07…09 |
| F-21 | FR-SET-03, 04 |
| F-22 | FR-AUTH-07 |

Test cases for each requirement are listed in the [Test Plan](TEST_PLAN.md).
