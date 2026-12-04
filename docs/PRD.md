# Meetly — Product Requirements Document (PRD)

| | |
|---|---|
| Product | Meetly — *Meet Without Limits* |
| Platform | Android phones first, then Windows and Mac laptops through a web app (owner request, 2026-12-04); tablets and Android-based panels later |
| Document status | Approved 2026-12-04; laptop support added the same day (waiting for confirmation of the approach) |
| Last updated | 2026-12-04 |
| Related | [SRS](SRS.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Design System](DESIGN_SYSTEM.md) |

## 1. Problem

People in Indonesia meet online every day: classes, church and community groups, small teams, families. The tools they use today force a trade-off:

- **Google Meet** is simple, but host controls are thin (no real waiting room on free accounts, limited moderation).
- **Zoom** has strong controls, but the interface is busy, the free tier cuts meetings short, and the app is heavy on low-end phones and slow mobile networks.
- Many free alternatives show ads or collect more data than needed.

## 2. Vision

Meetly combines the simplicity of Google Meet with the meeting controls of Zoom, on an Android app that stays light on battery, data and low-end hardware, respects privacy, and never shows advertisements.

## 3. Target users and personas

| Persona | Context | What they need most |
|---|---|---|
| **Host — teacher / team lead / community leader** (e.g. a student organiser or community volunteer) | Runs 3–10 person meetings from a mid-range Android phone or a school's Android panel | Start a meeting in two taps, keep strangers out (waiting room, password), mute or remove someone quickly |
| **Participant with an account** | Joins regularly, often on 4G | Join by code or link, clear mic/camera state, chat, stable call when the network drops |
| **Guest** | Received a code from someone else, does not want to register | Join with only a name and the code |

## 4. Goals and non-goals

### Goals (MVP)
1. A user can create a meeting and share a unique meeting ID in under 10 seconds.
2. A guest can join a meeting without creating an account.
3. Real two-way video and audio for up to **10 participants**, tested, not simulated.
4. Hosts can control who enters (waiting room, password, lock) and what happens inside (mute, remove, promote co-host, end for all).
5. In-meeting text chat (everyone and private).
6. Calls survive short network drops through automatic reconnection.
7. Indonesian and English, light and dark themes, no advertisements.

### Non-goals for the MVP
- Recording, AI summaries, transcription, breakout rooms, whiteboard, polls, reactions, virtual backgrounds.
- Screen sharing (first feature after the MVP — see [Roadmap](ROADMAP.md)).
- Push notifications, calendar sync, email invitations, recurring meetings.
- iOS clients (the backend and LiveKit allow them later). Laptops are covered by the web app (F-24).
- Persistent chat outside meetings, file sharing in chat.
- End-to-end encryption (media is encrypted in transit; E2EE is a later phase).
- Meetings above 10 participants (limit is raised only after load tests).

## 5. MVP scope

Priority uses MoSCoW: **M**ust, **S**hould, **C**ould. *Should* items are built only after every *Must* item passes its acceptance criteria.

| ID | Feature | Priority | Notes |
|---|---|---|---|
| F-01 | Email + password registration and login | M | Password rules in [Security](SECURITY.md) |
| F-02 | Continue with Google | M | Android Credential Manager + backend ID-token verification |
| F-03 | Guest access (name + meeting ID, no account) | M | Guests can join, cannot create meetings |
| F-04 | Create instant meeting | M | Returns a unique 10-digit meeting ID |
| F-05 | Join meeting by ID (or shared link text) | M | Pre-join screen with camera preview and mic/camera toggles |
| F-06 | Real-time video and audio (LiveKit SFU) | M | Simulcast, adaptive stream, dynacast |
| F-07 | Camera and microphone controls, front/back camera switch, audio output selection | M | |
| F-08 | Gallery view and speaker view | M | Gallery pages of up to 6 tiles; speaker view with self-view thumbnail |
| F-09 | Participant list with search, role badges, mic/camera state | M | |
| F-10 | Host controls: mute one, mute all, remove, make co-host, transfer host, lock meeting, end for all | M | Hosts can mute but never unmute someone else (privacy) |
| F-11 | Waiting room: knock, admit, deny, admit all | M | Default **on** for new meetings |
| F-12 | Meeting password | M | Optional, stored hashed |
| F-13 | In-meeting chat (everyone + private) | M | Text only, not stored after the meeting |
| F-14 | Automatic reconnection with visible status | M | |
| F-15 | Leave meeting; end meeting for all (host) | M | |
| F-16 | Meeting options at creation: waiting room, password, mute on entry, allow screen sharing (stored for later) | M | Screen-share option is saved now and enforced when screen share ships |
| F-17 | Language (Indonesian / English / follow system) and theme (light / dark / system) | M | |
| F-18 | Account deletion inside the app | M | Required by Google Play for apps with accounts |
| F-19 | Schedule meeting for later (title, date, time, duration) | S | No repeat, no invitations in MVP |
| F-20 | Upcoming meetings on the dashboard; meeting history (meetings I hosted or joined) | S | |
| F-21 | Profile and settings (display name, default mic/camera state) | S | |
| F-22 | Password reset by email | S | Needs an email provider — free tier only, owner approval first |
| F-23 | Network quality indicator per participant | C | |
| F-24 | Meetly on Windows and Mac laptops: web app in the browser with the same features as the Android MVP | M | Owner request 2026-12-04; approach proposed in [Architecture §13](ARCHITECTURE.md#13-laptop-client-windows-and-macos) |

### Reference design items that are **not** in the MVP

The reference image shows several things that the MVP does not include. They are either hidden or shown with a visible "Segera hadir / Coming soon" label — never as fake working features.

| Element in the reference | MVP treatment |
|---|---|
| Continue with Apple | Hidden (Sign in with Apple on Android needs a web flow and an Apple Developer account) |
| Share (screen share) button | Shown disabled with "Coming soon" |
| Chat tab in the bottom navigation (chat outside meetings) | Hidden; bottom navigation is Home · Meetings · Profile |
| "Past meetings & recordings" | History without recordings |
| File attachment in chat (e.g. a PDF) | Hidden |
| Repeat and "Add participants" in Schedule Meeting | Hidden |
| Notifications settings | Hidden until push notifications exist |

## 6. User stories (MVP)

- As a **host**, I want to start a meeting instantly so that I can begin without filling a form.
- As a **host**, I want new people to wait until I admit them so that strangers cannot enter.
- As a **host**, I want to mute a noisy participant or remove someone so that the meeting stays on track.
- As a **host**, I want to end the meeting for everyone so that no one stays in the room afterwards.
- As a **participant**, I want to see my camera before joining so that I know how I look.
- As a **participant**, I want to see clearly when my mic is off so that I do not talk while muted.
- As a **guest**, I want to join with just my name and the meeting ID.
- As **anyone**, I want the call to come back by itself when my connection drops for a few seconds.
- As **anyone**, I want to send a message to everyone or privately to one person.
- As **anyone**, I want the app in Indonesian or English and in light or dark mode.

Detailed acceptance criteria live in the [SRS](SRS.md) and per phase in the [Roadmap](ROADMAP.md).

## 7. Success metrics (measured from the pilot onward)

| Metric | Target |
|---|---|
| Join success rate (join tapped → media connected) | ≥ 95 % |
| Time from "Join Now" to first remote video, on Wi-Fi / 4G | ≤ 3 s / ≤ 6 s (median) |
| Reconnection success after a drop of ≤ 15 s | ≥ 90 % |
| Crash-free sessions | ≥ 99 % |
| 10-participant meeting, 30 minutes, mid-range phone | No crash, no audio drop > 2 s, device stays usable |

How each metric is measured (without third-party tracking SDKs) is in the [Test Plan](TEST_PLAN.md).

## 8. Product principles

1. **Simple first.** The common path (start, join, mute, leave) is always one tap away; advanced controls live in menus.
2. **The host stays in control** without blocking participants who just want to join.
3. **Privacy by default.** Waiting room on, no ads, no tracking SDKs, chat not stored, minimum personal data.
4. **Light on the network.** Adaptive video quality; audio is protected first when bandwidth drops.
5. **Honest UI.** Anything that is not working yet is hidden or clearly labelled.

## 9. Release criteria for the MVP

- Every *Must* feature passes its acceptance criteria on at least two physical Android devices.
- A 10-participant, 30-minute test passes (see [Test Plan](TEST_PLAN.md)).
- No known critical or high security issue open.
- Privacy policy and in-app account deletion are available.
- The owner has approved the release and any paid service it needs.

## 10. Open questions for the owner

| # | Question | Proposed default |
|---|---|---|
| Q1 | Meeting ID format: 10 digits shown as `123 456 7890` (as in the reference) | Yes, 10 digits |
| Q2 | Android application ID (permanent once published) | `io.github.ezraanugrah.meetly` (a namespace you control without buying a domain) |
| Q3 | Default language on first launch | Follow the phone language; Indonesian if the phone is in neither language |
| Q4 | Which physical Android devices are available for testing? | Needed for Phase 4 |
| Q5 | LiveKit for development: LiveKit Cloud free plan or local LiveKit server | Local dev server first (free, no account), Cloud free plan for multi-device tests — see [Architecture §8](ARCHITECTURE.md#8-media-infrastructure-livekit-cloud-vs-self-hosted) |
| Q6 | Production domain (needed for shareable links, App Links and TLS) | Decide before the pilot |
| Q7 | Sign in with Apple | After the MVP |
| Q8 | Laptops: web app in the browser, or an installable desktop app? | Web app first (free, no installer); installable PWA later; signed desktop app only on request |
