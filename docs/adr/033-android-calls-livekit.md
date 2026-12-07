# ADR 033 — Calls on Android with the LiveKit SDK

- **Status:** accepted, implemented in Phase 4 tasks 4.1–4.5 (2026-12-07). The real-device part of the spike (4.1) is open until the owner's phones join a call.
- **Context:**
  - Phase 4 starts with a spike because of risk R3 ([Architecture §11](../ARCHITECTURE.md#11-risk-register)). LiveKit builds its Android SDK with an older toolchain (AGP 8.7, Kotlin 1.9, SDK 35), while Meetly uses AGP 9.5.3, Kotlin 2.5.0 and compile SDK 37 ([ADR 014](../ARCHITECTURE.md#10-architecture-decision-records-summary)). It also needs `audioswitch` from JitPack, and LiveKit's Compose components library pins older Compose.
  - The owner asked on 2026-12-07 to keep going until video calls work, web first and then Android.

## Decision

**SDK and repositories**
- `io.livekit:livekit-android` **2.31.0** (newest on Maven Central, published 2026-11-24), only in `:core:rtc`.
- It compiles, passes lint and runs its unit tests with our toolchain. No downgrade or workaround was needed.
- JitPack is declared with Gradle's `exclusiveContent`, so it serves only the group `com.github.davidliu` (`audioswitch`), and that group comes from nowhere else.

**No LiveKit components library.** Video goes through our own `ParticipantVideo` composable: an `AndroidView` around the SDK's `TextureViewRenderer`.
- The SDK watches that view for adaptive stream: a remote track receives video only while its view is on screen, at the size drawn.
- The library would bring its own older Compose and look, and the owner's design needs our own tiles anyway (`VideoTile`, `VideoGrid`, `SpeakerLayout` and `MeetingTopBar` in `:core:designsystem`, with a video slot).

**`MeetingSession` is plain Kotlin, in `:core:domain`.** [Architecture §4.3](../ARCHITECTURE.md#43-real-time-layer-meetingsession) placed it in `:core:rtc`.
- The interface and its state types (`CallState`, `ParticipantState`, `AudioRoute`, an opaque `VideoHandle`) moved to `:core:domain`. `FakeMeetingSession` in the JVM-only `:core:testing` and the view models can then use it without Android or LiveKit code.
- `LiveKitMeetingSession` in `:core:rtc` is the only implementation bound in the app (Hilt).
- Features reach `:core:rtc` only for `ParticipantVideo`.

**Room settings**, explicit because the SDK leaves them off ([ADR 015](../ARCHITECTURE.md#10-architecture-decision-records-summary)):
- adaptive stream, dynacast, simulcast;
- speech bitrate (24 kbps) with DTX;
- echo cancellation, noise suppression and auto gain;
- 720p front camera.

**Calls**
- A fresh `Room` for each call (and for the camera preview), released afterwards.
- The participant list is rebuilt from the room on every room event. That is cheap for at most 10 people. It reads track publications directly, so it never lags behind the SDK's derived flows.
- Who someone is (role, guest) comes from the attributes the API writes into the token (`role`, `memberId`, `guest`).
- **Why a call ended** comes from LiveKit's disconnect reason:
  - room deleted or closed: the host ended it;
  - participant removed: removed;
  - join failure: failed;
  - anything else: connection lost, with Rejoin offered (FR-CONN-03).
- **Audio output** uses the SDK's `AudioSwitchHandler`. The preference order is Bluetooth, wired headset, loudspeaker, earpiece: loudspeaker before earpiece because this is a video call. A headset that connects takes over by itself (FR-CTRL-04).

**Ongoing-call service** (`CallService`, FR-VIEW-04)
- A foreground service with an ongoing notification that opens the app.
- Its types are only those the person allowed: microphone and/or camera. Android 14 refuses the others, so without either permission it does not start.
- Removing Meetly from the recent apps leaves the call.

**Screens** (`:feature:meeting`): one view model for the whole meeting, like the web app's join flow.
1. New Meeting creates an instant meeting first.
2. Pre-join: camera preview, microphone and camera switches, the permission request, meeting ID with Share and Copy, and the password when the API asks for one.
3. Waiting room: polls at `pollAfterMs` and keeps trying when the network drops.
4. Room: gallery paged by 6, or speaker view with a draggable self view; tap a tile to pin it. Reconnecting banner, control bar, and Leave or End for everyone for the host.
5. After the meeting: the reason, with Rejoin when it makes sense.

## Consequences

- A call between the app and the web app (or two phones) works with the local LiveKit server on the same Wi-Fi. Different networks need LiveKit Cloud (decision 10).
- The camera preview is a separate track from the one published on joining. The camera restarts for a moment when the person joins; publishing the preview track instead is a later improvement.
- The phone-call interruption (FR-CONN-04) relies on Android and the SDK's audio focus handling. It is checked on a real phone in task 4.5 before it is called verified.

## Alternatives considered

- **LiveKit's Compose components (`components-android`):** its own design and older Compose (R3).
- **`MeetingSession` in `:core:rtc` with an Android `:core:testing`:** every feature test would run on the Android test stack for no gain.
- **JitPack for every group:** it could then serve any dependency, a supply-chain risk for a public repository.
