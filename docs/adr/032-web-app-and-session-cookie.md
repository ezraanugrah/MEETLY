# ADR 032 — Web app and its session cookie

- **Status:** accepted, implemented in Phase 6 tasks 6.1–6.3 (2026-12-07).
- **Context:**
  - The owner wants laptops (Windows, macOS) in meetings, and phones joining through an invite link ([ADR 017](../ARCHITECTURE.md#13-laptop-client-windows-and-macos), Roadmap Phase 6). On 2026-12-07 the owner asked to keep going until a video call works.
  - The Android app keeps its refresh token in encrypted storage and sends it in the request body. A page cannot do that safely: any script on the page (an injected one included) could read a token kept in `localStorage`.
  - The API has no CORS configuration, so browsers only reach it from its own origin.

## Decision

**Web app** (`web/`)
- React 19, TypeScript 7 and Vite 8, exact versions. `livekit-client` with LiveKit's React components, all of it under `web/src/meeting/`; the rest of the app does not import LiveKit.
- The meeting chunk (~640 kB, mostly the SDK) is loaded only when a meeting page opens.
- Design tokens of the [Design System](../DESIGN_SYSTEM.md) are CSS variables. Light or dark follows the system, and the meeting room is always dark. Plus Jakarta Sans is bundled (`@fontsource`), no font CDN.
- Every text is in `web/src/i18n/en.ts` and `id.ts`, which TypeScript and a test keep in step (same keys, same `{placeholders}`). The `LanguageToggle` in the header stores the choice in `localStorage`; before that, Indonesian when the browser prefers it.
- A small router on the History API: `/`, `/signin`, `/register`, `/join`, `/j/<meeting ID>`. The invite link is `/j/<meeting ID>`. After signing in, `?next=` only accepts paths of the same site (no open redirect).
- **Room settings**, as on Android (ADR 015 in [Architecture](../ARCHITECTURE.md)):
  - adaptive stream and dynacast explicitly on, simulcast on;
  - speech audio preset, echo cancellation, noise suppression and auto gain on;
  - 720p camera.
- **Joining** (`/j/<ID>`):
  1. **Pre-join:** camera preview, microphone and camera on or off, device choice, a name for people without an account, and the meeting password when the API answers `PASSWORD_REQUIRED`.
  2. **Guest session:** someone without an account gets one (`POST /auth/guest`) when they press Join.
  3. **Waiting room:** the page polls `GET /join-requests/{id}` at `pollAfterMs` and can cancel.
  4. **Room:** gallery or presentation layout; top bar; control bar (mic, camera, screen share when the meeting allows it, leave; the host also has End for everyone).
  5. **After the meeting:** a page that explains why it ended. LiveKit's disconnect reason says it: left, ended by the host (room deleted), removed, or disconnected.
- **Waiting room for hosts and co-hosts:** a panel listing who waits, with admit and deny. It is re-read when the API's `meetly.lobby` notice arrives and every 5 s.
- **Not in this version:** muting or removing others, co-hosts, lock, transfer and chat from the web app. The API has them (Phase 3); the screens follow in later phases.

**Session cookie** (backend `src/modules/auth/web-session.ts`)
- **The header:** a request with `X-Meetly-Client: web` is the web app.
- **Signing in** (register, login, Google, guest) and **refresh** set the refresh token as a cookie and leave it out of the response body:
  - name `meetly_rt`, `HttpOnly`, `SameSite=Strict`, `Path=/v1/auth`;
  - `Secure` in production;
  - `Max-Age` until the token expires.
- **Refresh and logout** take the token from the body if there is one. Otherwise, and only with that header, they read the cookie. Logout clears the cookie.
- **Without the header nothing changes:** the Android flow (token in the body) is untouched.
- **CSRF:** a page on another site cannot send `X-Meetly-Client` without a CORS preflight, which the API does not allow, and `SameSite=Strict` keeps the cookie off cross-site requests anyway. So a cross-site page can neither refresh nor sign out someone's session.
- **The access token** stays in the page's memory only. A reload asks for a new one from the cookie.
- **One refresh at a time.** A reused refresh token ends the whole session ([ADR 022](022-sessions-and-tokens.md)), so refreshes never overlap:
  - in a tab, every caller shares one refresh;
  - across tabs, the refresh runs inside a Web Lock (`navigator.locks`, name `meetly.refresh`), so the second tab sends the cookie the first one just received.
  A 401 refreshes once and repeats the request; a token that expires within 30 s is refreshed before the request.
- **Same origin:** the API and the web app are served from one origin. In development Vite forwards `/v1` to `localhost:3000`, and no CORS is added.

**Tests**
- **Backend:** 9 integration tests for the cookie flow:
  - cookie attributes, and `Secure` in production;
  - login, register and guest;
  - rotation, reuse revoking the family;
  - the cookie ignored without the header, and 401 without a cookie;
  - logout clearing it;
  - the Android flow unchanged.
- **Web:** 63 unit and component tests (Vitest, Testing Library, jsdom):
  - API client: header, refresh once, Web Lock, session end, network errors;
  - meeting ID parsing, gallery layout, join-flow mapping;
  - both languages, forms, the join flow with guest and password;
  - every API fixture validated against `backend/openapi.yaml`, so the web app's types cannot drift from the API unnoticed.
- **Real call:** `web/scripts/headless-guest.mjs` drives Chrome with Chrome's own fake camera and microphone and reads WebRTC statistics. This is how a real call is checked on a machine whose browser pane cannot open a camera (evidence in [Progress](../PROGRESS.md)).

## Consequences

- A laptop joins with a link and no installer. Phones can use the same link once LiveKit is reachable over `wss://` and the page is served over HTTPS. Browsers allow cameras only in secure contexts, and `localhost` counts as one. That needs the LiveKit Cloud project of decision 10 and a hosted web app.
- **Hosting must keep one origin for the page and `/v1`:** the API serves the built files, or the host rewrites `/v1` to the API. Otherwise the `SameSite=Strict` cookie and the CORS-free design stop working. To be decided when the web app is deployed.
- **Two tabs signed in as different people share one cookie.** The newest sign-in wins, and the other tab follows it at its next refresh. That is acceptable for now.
- A guest's name is not in the access token. After a reload the pre-join page says "You're joining as a guest" without the name.

## Alternatives considered

- **Refresh token in `localStorage` or in the page's memory:** readable by any script on the page, or lost on reload.
- **A CSRF token (double-submit):** more moving parts than a custom header for an API with no CORS.
- **`SameSite=Lax`:** sends the cookie on top-level navigations from other sites. Strict costs nothing here, because the cookie only travels to `/v1/auth` through `fetch`.
- **LiveKit's prebuilt `VideoConference` component:** its own look and its own English strings; the owner's design and EN/ID copy need custom tiles and controls.
- **`openapi-typescript` for the client types:** needs TypeScript 5. The hand-written types are checked through fixtures instead.
