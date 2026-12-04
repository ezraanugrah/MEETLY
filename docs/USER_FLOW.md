# Meetly — User Flows

| | |
|---|---|
| Document status | Phase 0 draft, waiting for owner approval |
| Last updated | 2026-12-04 |
| Related | [PRD](PRD.md) · [Design System](DESIGN_SYSTEM.md) · [API Specification](API_SPECIFICATION.md) |

Screens follow the reference design (Splash, Login/Register, Home, Join Meeting, Create Meeting, Meeting Room gallery and speaker view, Participants, Chat, Schedule Meeting, Settings/Profile). Diagrams use Mermaid and render on GitHub.

## 1. Screen map

```mermaid
flowchart TD
    Splash[Splash / Onboarding] --> Auth{Signed in?}
    Auth -- No --> Login[Login / Register]
    Auth -- Yes --> Home
    Login -->|Email or Google| Home[Home / Dashboard]
    Login -->|Join as guest| GuestJoin[Join Meeting - guest]
    Home --> NewMeeting[New Meeting]
    Home --> JoinMeeting[Join Meeting]
    Home --> Schedule[Schedule Meeting]
    Home --> Meetings[Meetings tab: upcoming + history]
    Home --> Profile[Profile / Settings]
    NewMeeting --> PreJoin[Pre-join: camera preview]
    JoinMeeting --> PreJoin
    GuestJoin --> PreJoin
    Meetings --> PreJoin
    PreJoin --> Waiting[Waiting room]
    PreJoin --> Room[Meeting room]
    Waiting --> Room
    Room --> Participants[Participants sheet]
    Room --> Chat[Chat sheet]
    Room --> Left[Left / Ended screen]
    Left --> Home
```

Bottom navigation (MVP): **Home · Meetings · Profile**. The reference's Chat tab stays hidden until chat outside meetings exists.

## 2. First launch and sign-in

```mermaid
flowchart TD
    A[Open app] --> B{First launch?}
    B -- Yes --> C[Onboarding page<br/>Get Started]
    B -- No --> D{Valid session?}
    C --> E[Login / Register]
    D -- Yes --> H[Home]
    D -- No --> E
    E --> F1[Continue with Google]
    E --> F2[Continue with Email]
    E --> F3[Create New Account]
    E --> F4[Join as guest]
    F1 --> G{Google account picked<br/>and verified by backend?}
    G -- Yes --> H
    G -- No --> E2[Show error, stay on Login]
    F2 --> I[Email + password] --> J{Correct?}
    J -- Yes --> H
    J -- No --> E3[Inline error; rate limit after repeated failures]
    F3 --> K[Name, email, password] --> L{Valid and email free?} -- Yes --> H
    L -- No --> E4[Inline field errors]
    F4 --> M[Join Meeting - guest]
```

Rules:
- Session tokens are stored encrypted; the app opens on Home while the refresh token is valid. The splash screen stays until the stored session has been read.
- Whenever the session ends (sign out, sign out of all devices, account deleted, refresh token refused), the app returns to the Login/Welcome screen and Back cannot return to signed-in screens.
- Until Google sign-in is configured (task 2.4) and meetings exist (Phase 3), the Google and guest buttons show a message saying when they arrive.
- "Continue with Apple" from the reference is hidden in the MVP.

## 3. Create an instant meeting (host)

```mermaid
sequenceDiagram
    actor Host
    participant App
    participant API as Meetly API
    participant LK as LiveKit
    Host->>App: Home → New Meeting → Start Instant Meeting
    App->>App: Meeting options (waiting room on, password, mute on entry, allow screen share)
    App->>API: POST /v1/meetings {type: instant, options}
    API-->>App: 201 {meeting, code "123 456 7890"}
    App->>App: Pre-join screen (camera preview, mic/cam toggles, share code)
    Host->>App: Join Now
    App->>API: POST /v1/meetings/{code}/join
    API-->>App: 200 {status: admitted, livekit: {url, token}}
    App->>LK: connect(url, token), publish mic/camera
    LK-->>App: connected
    App->>Host: Meeting room (gallery view)
```

## 4. Join a meeting (participant or guest)

```mermaid
flowchart TD
    A[Join Meeting: enter meeting ID or paste link] --> B[Your name prefilled from profile or typed by guest]
    B --> C[Pre-join: camera preview, mic/cam toggles]
    C --> D[Join Now → POST /v1/meetings/:code/join]
    D --> E{Response}
    E -- 404 not found / 410 ended --> X1[Message: meeting not found or ended]
    E -- 423 locked --> X2[Message: meeting is locked by the host]
    E -- 409 full --> X3[Message: meeting is full, max 10]
    E -- 401 password required/invalid --> P[Password field] --> D
    E -- 202 waiting --> W[Waiting room screen]
    E -- 200 admitted --> R[Connect to LiveKit → Meeting room]
    W --> W1{Host decision, polled every 2 s}
    W1 -- admitted --> R
    W1 -- denied --> X4[Message: host did not admit you]
    W1 -- expired after 10 min / cancelled --> X5[Back to Join Meeting]
```

Waiting room screen: shows the meeting title, the user's camera preview, "Waiting for the host to let you in", and a Cancel button. Guests and signed-in users follow the same path.

## 5. Waiting room — host side

```mermaid
sequenceDiagram
    actor Guest
    participant GApp as Guest app
    participant API as Meetly API
    participant LK as LiveKit
    participant HApp as Host app
    actor Host
    Guest->>GApp: Join Now
    GApp->>API: POST /v1/meetings/{code}/join
    API-->>GApp: 202 {status: waiting, joinRequestId}
    API->>LK: sendData(topic "meetly.lobby", to host + co-hosts)
    LK-->>HApp: lobby event
    HApp->>Host: Banner "Guest wants to join" [Admit] [Deny]
    loop every 2 s (backoff on errors)
        GApp->>API: GET /v1/join-requests/{id}
    end
    Host->>HApp: Admit
    HApp->>API: POST /v1/meetings/{id}/join-requests/{rid}/admit
    API-->>HApp: 200
    GApp->>API: GET /v1/join-requests/{id}
    API-->>GApp: 200 {status: admitted, livekit: {url, token}}
    GApp->>LK: connect + publish
```

If no host or co-host is in the room, waiting requests stay pending and the waiting screen says so. Requests expire after 10 minutes.

## 6. In the meeting

| Action | Who | Result |
|---|---|---|
| Mic on/off, camera on/off | Everyone | Track muted/unmuted locally; icon updates for all |
| Switch front/back camera, choose audio output (speaker, earpiece, Bluetooth, wired) | Everyone | Local only |
| Gallery ↔ speaker view | Everyone | Local only |
| Open Participants | Everyone | List with search, Host/Co-host badges, mic/camera icons |
| Open Chat (Everyone / Private) | Everyone | Text messages over LiveKit; not stored after the meeting |
| Mute participant / Mute all | Host, co-host | Server mutes their mic; they can unmute themselves |
| Ask to unmute | Host, co-host | Participant gets a prompt; nothing changes until they accept |
| Remove participant | Host, co-host | Participant disconnected and cannot rejoin this meeting |
| Make co-host / remove co-host | Host | Role badge changes for everyone |
| Transfer host | Host | New host gets host controls |
| Lock / unlock meeting | Host, co-host | New joins are refused while locked |
| Admit / deny / admit all | Host, co-host | See §5 |
| Leave | Everyone | Leaves; meeting continues |
| End meeting for all | Host | Everyone is disconnected; meeting status becomes ended |

### Leaving as host

```mermaid
flowchart TD
    A[Host taps Leave] --> B[Sheet: End meeting for all / Leave meeting / Cancel]
    B -- End for all --> C[POST /v1/meetings/:id/end → everyone sees 'The host ended the meeting']
    B -- Leave --> D{Co-host present?}
    D -- Yes --> E[Co-host becomes host automatically]
    D -- No --> F[Pick a new host from the list, or leave without a host]
    F --> G[Meeting continues; host role returns if the host rejoins]
```

*Implementation (task 3.5, [ADR 030](adr/030-livekit-webhooks.md)):* "co-host present" means a co-host in the call. The hand-over happens only when the host leaves with Leave. A dropped connection, or joining on a second device, keeps the host role.

## 7. Reconnection

```mermaid
stateDiagram-v2
    [*] --> Connected
    Connected --> Reconnecting: network lost / signal timeout
    Reconnecting --> Connected: resume or full reconnect succeeded
    Reconnecting --> Disconnected: gave up (SDK limit reached) or removed
    Disconnected --> Rejoining: user taps "Rejoin"
    Rejoining --> Connected: POST /v1/meetings/:id/rejoin → new token
    Rejoining --> Disconnected: meeting ended / removed / not admitted
    Disconnected --> [*]
```

- While reconnecting, a banner "Reconnecting… / Menyambungkan ulang…" shows over the video; controls that need the network are disabled.
- Admitted members do not go through the waiting room again when they rejoin within the same meeting, unless they were removed.

## 8. Schedule a meeting (Should)

Home → Schedule → title, date, time, duration → **Create Schedule** → the meeting appears under Upcoming with its meeting ID and a Share action. At the scheduled time anyone with the ID can join through the normal join flow. Repeat and invitations are hidden in the MVP.

## 9. Settings and account

Profile → Meeting Settings (default mic/camera state on join) · Video & Audio · Appearance (Light / Dark / System) · Language (Indonesia / English / System) · Privacy & Security (change password, sign out of all devices, **delete account**) · Help & Feedback · About Meetly (version, licences, privacy policy).

Account deletion asks for confirmation, signs the user out, deletes their personal data, and ends meetings they host that have not started.

## 10. Error and empty states

| State | Message idea (EN / ID) |
|---|---|
| No internet before joining | "You're offline. Check your connection." / "Kamu sedang offline. Periksa koneksi." |
| Camera or mic permission denied | Explain why, button to open system settings; joining with camera/mic off is still allowed |
| Meeting not found | "Meeting ID not found. Check the number." / "ID rapat tidak ditemukan." |
| Meeting ended | "This meeting has ended." / "Rapat ini sudah berakhir." |
| Removed by host | "The host removed you from this meeting." / "Host mengeluarkan kamu dari rapat." |
| No upcoming meetings | Empty state with "Schedule" button |
