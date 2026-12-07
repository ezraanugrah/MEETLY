# Meetly web app

Meetly in the browser: laptops (Windows, macOS) and, once it is hosted over HTTPS, phones that open an invite link. React 19, TypeScript 7, Vite 8 and LiveKit's JS SDK; the same API and LiveKit rooms as the Android app. Decisions: [ADR 032](../docs/adr/032-web-app-and-session-cookie.md).

## Run it locally

Needs Node.js 26.14 or later, PostgreSQL with the `meetly_dev` database, and the LiveKit server binary (see [backend/README.md](../backend/README.md)).

1. LiveKit, from `backend/`: `livekit-server --dev --bind 127.0.0.1 --config livekit-dev.yaml`. `backend/.env` needs LiveKit's development key (`backend/README.md`).
2. The API, from `backend/`: `npm run dev` (http://localhost:3000).
3. The web app, from `web/`: `npm ci`, then `npm run dev` → http://localhost:5173.

Vite forwards `/v1` to the API, so the page and the API share one origin, as they will in production. Set `MEETLY_API_ORIGIN` to use another API.

Browsers only open the camera and microphone on HTTPS or `localhost`. Another computer on the Wi-Fi reaching `http://<Mac's IP>:5173` cannot use them. That needs a hosted HTTPS page and LiveKit over `wss://` (decision 10 in [Progress](../docs/PROGRESS.md)).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on :5173 |
| `npm run lint` | Biome (format and lint) |
| `npm run typecheck` | TypeScript, no output |
| `npm test` | Vitest: unit and component tests (jsdom); fixtures checked against `backend/openapi.yaml` |
| `npm run build` | Type-check and build to `dist/` |
| `python3 scripts/import-icons.py` | Regenerates `src/components/icons.ts` from the Android app's Material Symbols drawables |
| `node scripts/headless-guest.mjs <port> <profileDir> <inviteLink> <name> [seconds]` | A real guest for call checks: headless Chrome with Chrome's fake camera and microphone joins, waits to be admitted, prints tiles and WebRTC statistics |

## Layout

```
src/
  main.tsx, App.tsx       entry, pages by path (/, /signin, /register, /join, /j/<meeting ID>)
  router.tsx              History API router; safe ?next= redirects
  api/                    API client (X-Meetly-Client: web, refresh once, Web Lock), endpoints, types, error texts
  session/                who is signed in (user, guest, signed out); restored from the cookie on load
  i18n/                   en.ts and id.ts (same keys, checked by a test), provider
  components/             Button, TextField, Icon, LanguageToggle, Page
  screens/                welcome, sign in, register, home, join by ID, not found
  meeting/                everything LiveKit: pre-join, waiting room, room, gallery, controls, host's waiting-room panel
  styles/                 design tokens (CSS variables, light and dark), app and room styles
test/                     setup, fixtures (validated against openapi.yaml), render helpers
scripts/                  icon import, headless call checker
```

## Rules

- All text in `src/i18n/en.ts` and `id.ts`; components never hard-code strings.
- All LiveKit code stays in `src/meeting/`. Room options: adaptive stream, dynacast and simulcast on, speech audio.
- The refresh token is never visible to the page (HttpOnly cookie); the access token stays in memory.
- Exact dependency versions (`package-lock.json`).
