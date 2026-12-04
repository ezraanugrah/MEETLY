# Meetly — Design System

| | |
|---|---|
| Document status | Implemented in Phase 1 (`:core:designsystem`); colors checked by `ColorContrastTest` |
| Last updated | 2026-12-04 |
| Source | Owner's UI/UX reference image (12 screens), analysed below |
| Implementation | Jetpack Compose + Material 3, module `:core:designsystem` |

The reference image is the primary visual reference. The app **recreates** it with reusable native Compose components; the image itself is never shown as the interface. All values below are design tokens that the code defines once and every screen reuses.

## 1. Analysis of the reference

| Screen | What it shows | Key components |
|---|---|---|
| Splash | Purple app icon, "Meetly", tagline, illustration of people in video tiles, pager dots, "Get Started" pill button | AppLogo, Illustration, PagerIndicator, PrimaryButton (pill) |
| Login / Register | "Welcome Back", outlined social buttons (Google, Apple, Email), divider "or", "Create New Account", legal text with links | SocialButton, TextDivider, PrimaryButton, LegalText |
| Home / Dashboard | Greeting with first name and avatar, 2×2 action tiles (New Meeting purple, Join Meeting green, Schedule blue, History purple), "Upcoming Meetings" with a meeting card and Join button, bottom navigation | Greeting, ActionTile, SectionHeader, MeetingCard, BottomBar |
| Join Meeting | Meeting ID field, Your Name field, camera preview card with Camera/Mic dropdown pills, "Join Now" | MeetlyTextField, CameraPreview, DeviceToggleChip, PrimaryButton |
| Create Meeting | Two option cards (Start Instant Meeting highlighted, Schedule for Later), "Meeting Options" toggles with subtitles, password field with eye icon | OptionCard, ToggleRow, PasswordField |
| Meeting Room — Gallery | Dark background, top bar (title, timer · participant count, audio route, more), 2×3 video grid, name labels, mic-off badges, green border on active speaker, bottom control bar (Mic, Camera, Share, Participants, More, red Leave) | MeetingTopBar, VideoTile, VideoGrid, ControlBar, ControlButton, LeaveButton |
| Meeting Room — Speaker | One large tile, floating self-view thumbnail, same controls | SpeakerLayout, SelfViewThumbnail |
| Participants | Close, "Participants (8)", invite icon, search, "In the Meeting" list with avatar, name, Host/Co-host chips, mic and camera icons (red when off), "Mute All", "More Actions" | SearchField, ParticipantRow, RoleBadge, MediaStateIcon, SecondaryButton |
| Chat | Segmented tabs Everyone / Private, incoming bubbles with sender + time, outgoing purple bubble with time and read ticks, file card, input with "+" and purple send button | SegmentedTabs, ChatBubble, MessageInput |
| Schedule Meeting | Title, date picker field, time dropdown, duration dropdown, repeat dropdown, add participants field, "Create Schedule" | DateField, DropdownField, PrimaryButton |
| Settings / Profile | Large avatar, name, email, rows with leading icons, trailing value + chevron | ProfileHeader, SettingsRow |

Visual traits to preserve: purple primary, clean white backgrounds, a lot of white space, rounded cards and fields with thin light borders and very soft shadows, small grey subtitles under every title, simple outline icons, a dark immersive meeting room with minimal controls.

Reference items not in the MVP are hidden or labelled "Coming soon" — the list is in [PRD §5](PRD.md#reference-design-items-that-are-not-in-the-mvp).

## 2. Color tokens

Values are sampled from the reference and adjusted so text meets WCAG 2.1 AA. Final values are confirmed in Phase 1 against the reference with a contrast check.

### Brand and semantic

| Token | Light | Dark | Use |
|---|---|---|---|
| `primary` | `#6C4CE6` | `#A894FF` | Primary buttons, selected tab, links, outgoing chat bubble |
| `onPrimary` | `#FFFFFF` | `#22106E` | Text/icons on primary |
| `primaryContainer` | `#EEEAFE` | `#3A2A8C` | Highlighted option card, icon tile backgrounds |
| `onPrimaryContainer` | `#24137A` | `#E7E1FF` | Text on primary container |
| `success` | `#22A86B` | `#4FD195` | Join Meeting tile, "connected", active-speaker ring |
| `info` | `#3E7BF5` | `#7FA8FF` | Schedule tile |
| `danger` | `#D63A40` | `#FF6B70` | Leave button, mic-off / camera-off icons, destructive actions. Light value darkened from the first draft `#E5484D` so white button text reaches 4.5 : 1 |
| `warning` | `#E59A1A` | `#FFC15C` | Reconnecting banner, weak network |

`#6C4CE6` on white has a contrast ratio of about 5.5 : 1 (AA for normal text). `success` and `info` are used for icons, fills and borders only (3 : 1), not for text on white. Every text and icon pair is checked by the unit test `ColorContrastTest` in both themes.

### Neutrals

| Token | Light | Dark |
|---|---|---|
| `background` | `#FFFFFF` | `#121117` |
| `surface` | `#FFFFFF` | `#1B1A22` |
| `surfaceContainer` (cards on tinted screens) | `#F7F6FC` | `#24232D` |
| `outline` (borders, dividers) | `#E5E2F0` | `#3A3846` |
| `textPrimary` | `#1D1B2C` | `#ECEAF4` |
| `textSecondary` (subtitles) | `#6B6880` | `#A9A6B8` |
| `textDisabled` | `#B3B0C2` | `#5E5B6B` |

### Meeting room (always dark, in both themes)

| Token | Value | Use |
|---|---|---|
| `room.background` | `#0F0E13` | Screen background |
| `room.off` | `#FF6B70` | Mic-off / camera-off icons on control buttons (3 : 1 on `room.control`) |
| `room.leave` | `#D63A40` | Leave button fill (white icon 4.5 : 1) |
| `room.tile` | `#24232B` | Video tile placeholder (camera off) |
| `room.control` | `#2E2D36` | Control button background |
| `room.onControl` | `#FFFFFF` | Control icons and labels |
| `room.label` | `#000000` at 55 % | Name label behind text on a tile |
| `room.activeSpeaker` | `success` | 2 dp border on the speaking tile |

## 3. Typography

Font: **Plus Jakarta Sans** (SIL Open Font License, designed in Jakarta), bundled in the app so it works offline. Fallback: system sans-serif. Sizes in `sp` so they follow the user's font-size setting.

| Material 3 role | Size / line height | Weight | Example in the reference |
|---|---|---|---|
| `displaySmall` | 32 / 40 | Bold | "Meetly" on splash |
| `headlineSmall` | 24 / 32 | Bold | "Welcome Back" |
| `titleLarge` | 20 / 28 | SemiBold | "Good Morning, Ezra", screen titles |
| `titleMedium` | 16 / 24 | SemiBold | Tile titles, meeting card title, top bar title |
| `bodyLarge` | 16 / 24 | Regular | Field values |
| `bodyMedium` | 14 / 20 | Regular | Body text, chat messages |
| `bodySmall` | 12 / 16 | Regular | Subtitles ("Start an instant meeting") |
| `labelLarge` | 14 / 20 | SemiBold | Buttons |
| `labelMedium` | 12 / 16 | Medium | Chips, badges, field labels |
| `labelSmall` | 11 / 16 | Medium | Bottom-bar and control-bar labels |

## 4. Shape, spacing, elevation

| Token | Value | Use |
|---|---|---|
| `radius.xs` | 6 dp | Badges (Host, Co-host) |
| `radius.sm` | 12 dp | Buttons, text fields, dropdowns, control buttons |
| `radius.md` | 16 dp | Cards, action tiles, video tiles |
| `radius.lg` | 24 dp | Bottom sheets, dialogs |
| `radius.full` | 50 % | Pill buttons (Get Started), avatars, Leave button |
| Spacing scale | 4, 8, 12, 16, 20, 24, 32, 40 dp | 4 dp grid |
| Screen padding | 20 dp horizontal | |
| Touch target | ≥ 48 × 48 dp | All tappable elements, including control-bar buttons |
| Elevation | Level 0 with 1 dp `outline` border; level 1 (soft 2 dp shadow) only for floating elements (self-view, banners) | Keeps the flat, clean look |

## 5. Iconography and imagery

- Outline icons in the style of the reference, using **Material Symbols Rounded** (weight 400) imported as vector drawables — only the icons used, to keep the APK small.
- App icon: white video-camera glyph on a `primary` rounded square (adaptive icon with monochrome layer).
- Illustrations (splash, empty states): original vector illustrations in the reference's flat purple style; placeholders until final art is supplied. People photos in the reference are examples only — the app shows the user's Google photo or an initials avatar.

## 6. Component catalogue

Every component lives in `:core:designsystem`, has light/dark previews, and is shown in a debug-only **Design Catalog** screen.

| Component | Variants / states | Notes |
|---|---|---|
| `MeetlyButton` | Primary, Primary pill, Secondary (outlined), Text, Danger; enabled, disabled, loading | Loading keeps width stable |
| `SocialButton` | Google, Email (Apple later) | Outlined with leading logo |
| `MeetlyTextField` | Default, focused, error, disabled; with label and helper text | State-based (`TextFieldState`) — ADR-019 |
| `PasswordField` | Show/hide eye toggle | |
| `MeetingIdField` | Formats input as `123 456 7890`, accepts a pasted link | Numeric keyboard |
| `DropdownField`, `DateField`, `TimeField` | | Material 3 pickers |
| `ActionTile` | Icon colour (primary, success, info), title, subtitle | Home 2×2 grid |
| `OptionCard` | Selected / unselected, chevron | Create Meeting |
| `ToggleRow` | Icon, title, subtitle, switch | Meeting options |
| `SettingsRow` | Icon, title, trailing value, chevron | Profile |
| `MeetingCard` | Upcoming (Join button), past | Dashboard, Meetings tab |
| `Avatar` | Image, initials fallback; sizes 32/40/56/96 dp | |
| `RoleBadge` | Host, Co-host, Guest | |
| `MediaStateIcon` | Mic on/off, camera on/off | Off = `danger` |
| `SegmentedTabs` | 2–3 segments | Chat Everyone / Private |
| `LanguageToggle` | Pill: translate icon + current language code (`EN` / `ID`); tap switches to the other language | Owner's request (2026-12-04). In the header of every screen (Onboarding, Welcome, Sign in, Register, Home, Profile, Change password) and on the web landing page |
| `ChatBubble` | Incoming (name + time), outgoing (time + sent state), system message | |
| `MessageInput` | Text field + send button | Send disabled when empty |
| `MeetingTopBar` | Title, elapsed time, participant count, audio-route button, more | |
| `VideoTile` | Video, camera-off avatar, name label, mic-off badge, active-speaker border, poor-network icon, pinned | Wraps the LiveKit video renderer |
| `VideoGrid` | 1, 2, 3–4, 5–6 tiles per page; horizontal paging for 7–10 | |
| `SpeakerLayout` | Main tile + draggable self-view | |
| `ControlBar` / `ControlButton` | On, off, disabled ("Coming soon"), with label | Mic, Camera, Share, Participants, More |
| `LeaveButton` | Red circle | |
| `StatusBanner` | Reconnecting, offline, recording-later | |
| `ConfirmDialog`, `BottomSheet` | | Leave/End, host actions |
| `EmptyState` | Illustration, text, action | |
| `FormError` | Form-level error (wrong password, email taken) in a tinted box | Read out by screen readers when it appears (polite live region). Field errors stay under their fields |
| `ComingSoonBadge` | | Marks visible-but-not-ready UI |
| `MockUiBanner` | | Shown on every screen that still uses sample data (owner rule). Since Phase 2 no shipped screen uses it: Welcome, Sign in, Register, Home and Profile work against the API, and buttons for features that are not built yet say so in a message |

**Built in Phase 1:** every component above except `VideoTile`, `VideoGrid`, `SpeakerLayout`, `MeetingTopBar`, `DropdownField`/`DateField`/`TimeField` and `BottomSheet`. Those are built with the screens that need them: the video components wrap the LiveKit renderer (Phase 4), the pickers come with Schedule (Phase 7). `IconTile`, `SectionHeader`, `TextDivider`, `PagerIndicator`, `MeetlyLogo` and the placeholder `MeetingIllustration` were added as shared building blocks. The debug **Design Catalog** shows them all in light/dark and English/Indonesian.

## 7. Layout rules

- **Gallery view:** 1 tile full screen; 2 stacked; 3–4 in a 2×2 grid; 5–6 in a 2×3 grid (as in the reference); 7–10 paged 6 per page with dots. Self view is always on page 1. Only visible tiles subscribe to video (saves bandwidth and battery).
- **Speaker view:** active speaker (or pinned participant) fills the screen; self view floats in a corner and can be dragged.
- **Landscape and tablets / panels:** gallery becomes 3×2 or 4×3; controls stay at the bottom.
- **Control bar:** always visible in the MVP (auto-hide comes later); Leave is the right-most button.

## 8. Motion

- Default Material 3 motion; screen transitions ≤ 300 ms.
- Active-speaker border fades in 150 ms; no animation on video tiles reflow beyond a simple cross-fade (keeps low-end phones smooth).
- Respect the system "remove animations" setting.

## 9. Accessibility

- Text contrast ≥ 4.5 : 1; icons and borders that carry meaning ≥ 3 : 1.
- Every icon button has a content description in both languages ("Matikan mikrofon" / "Turn microphone off").
- Mic and camera state are never shown by colour alone (icon shape changes too).
- Layouts tested at 200 % font size and with TalkBack.

## 10. Localization

- All user-facing text in string resources: English in `values/`, Indonesian in `values-in/` (Android's resource code for Indonesian).
- The app follows the phone's language until the user taps `LanguageToggle` (EN ⇄ ID) in a screen header; AppCompat stores that choice (per-app language, also visible in the Android 13+ system settings). The full language setting comes with Settings (Phase 7).
- The web landing page (`GET /` of the API) picks English or Indonesian from the browser and has the same EN/ID button.
- No text inside images. Dates and times formatted with the user's locale (e.g. "Sel, 28 Jan 2025" / "Tue, Jan 28, 2025").
- Indonesian copy uses the informal "kamu", consistent across the app.
