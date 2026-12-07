import { LANGUAGES, type Language, pickLanguage } from '../../lib/language.js';
import type { CheckStatus } from '../health/health.service.js';

export const HOME_LANGUAGES = LANGUAGES;
export type HomeLanguage = Language;
export { pickLanguage };

export const SOURCE_URL = 'https://github.com/ezraanugrah/MEETLY';

interface Strings {
  title: string;
  online: string;
  intro: string;
  status: string;
  api: string;
  running: string;
  database: string;
  connected: string;
  unreachable: string;
  video: string;
  notSetUp: string;
  apps: string;
  android: string;
  androidState: string;
  laptops: string;
  laptopsState: string;
  developers: string;
  healthz: string;
  readyz: string;
  source: string;
  footer: string;
  /** Accessible name of the language button (it shows only the current language code). */
  switchLabel: string;
}

const STRINGS: Record<HomeLanguage, Strings> = {
  en: {
    title: 'Meetly — Meet Without Limits',
    online: 'Server online',
    intro: 'This is the Meetly server. It runs accounts and meetings for the Meetly app.',
    status: 'Status',
    api: 'API',
    running: 'Running',
    database: 'Database',
    connected: 'Connected',
    unreachable: 'Not reachable',
    video: 'Video server (LiveKit)',
    notSetUp: 'Not set up yet',
    apps: 'The app',
    android: 'Android',
    androidState:
      'In development: accounts work; video meetings are built and being tested on phones',
    laptops: 'Laptops (Windows, macOS)',
    laptopsState: 'Web app in development: video calls work on a test Mac, not online yet',
    developers: 'For developers',
    healthz: 'Health check',
    readyz: 'Readiness check',
    source: 'Source code on GitHub',
    footer:
      'Phases 4 and 6 — video calls are being tested. Calls work only while the video server above is connected.',
    switchLabel: 'Language: English. Switch to Bahasa Indonesia',
  },
  id: {
    title: 'Meetly — Meet Without Limits',
    online: 'Server aktif',
    intro: 'Ini server Meetly. Server ini menjalankan akun dan meeting untuk aplikasi Meetly.',
    status: 'Status',
    api: 'API',
    running: 'Berjalan',
    database: 'Database',
    connected: 'Terhubung',
    unreachable: 'Tidak terjangkau',
    video: 'Server video (LiveKit)',
    notSetUp: 'Belum disiapkan',
    apps: 'Aplikasi',
    android: 'Android',
    androidState:
      'Sedang dikembangkan: akun sudah jalan, video meeting sudah dibuat dan sedang diuji di HP',
    laptops: 'Laptop (Windows, macOS)',
    laptopsState: 'Versi web sedang dikembangkan: video call jalan di Mac uji, belum online',
    developers: 'Untuk pengembang',
    healthz: 'Cek kesehatan',
    readyz: 'Cek kesiapan',
    source: 'Kode sumber di GitHub',
    footer:
      'Phase 4 dan 6 — video call sedang diuji. Panggilan hanya jalan kalau server video di atas terhubung.',
    switchLabel: 'Bahasa: Indonesia. Ganti ke English',
  },
};

// Material Symbols Rounded "translate" (Apache License 2.0), as in the app's language button.
const TRANSLATE_PATH =
  'm603-202-34 97q-4 11-14 18t-22 7q-20 0-32.5-16.5T496-133l152-402q5-11 15-18t22-7h30q12 0 22 7t15 18l152 403q8 19-4 35.5T868-80q-13 0-22.5-7T831-106l-34-96H603ZM362-401 188-228q-11 11-27.5 11.5T132-228q-11-11-11-28t11-28l174-174q-35-35-63.5-80T190-640h84q20 39 40 68t48 58q33-33 68.5-92.5T484-720H80q-17 0-28.5-11.5T40-760q0-17 11.5-28.5T80-800h240v-40q0-17 11.5-28.5T360-880q17 0 28.5 11.5T400-840v40h240q17 0 28.5 11.5T680-760q0 17-11.5 28.5T640-720h-76q-21 72-63 148t-83 116l96 98-30 82-122-125Zm266 129h144l-72-204-72 204Z';

// Material Symbols Rounded "videocam" (filled), the app icon glyph (Apache License 2.0).
const LOGO_PATH =
  'M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h480q33 0 56.5 23.5T720-720v180l126-126q10-10 22-5t12 19v344q0 14-12 19t-22-5L720-420v180q0 33-23.5 56.5T640-160H160Z';

/** Colors from docs/DESIGN_SYSTEM.md (light and dark); success and danger text are one shade darker in light mode so they reach 4.5:1 on the card background. */
const STYLE = `
:root{color-scheme:light dark;--bg:#FFFFFF;--surface:#F7F6FC;--outline:#E5E2F0;--text:#1D1B2C;--muted:#6B6880;--primary:#6C4CE6;--on-primary:#FFFFFF;--container:#EEEAFE;--on-container:#24137A;--ok:#177A4E;--bad:#C8353B}
@media (prefers-color-scheme:dark){:root{--bg:#121117;--surface:#24232D;--outline:#3A3846;--text:#ECEAF4;--muted:#A9A6B8;--primary:#A894FF;--on-primary:#22106E;--container:#3A2A8C;--on-container:#E7E1FF;--ok:#4FD195;--bad:#FF6B70}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;display:flex;justify-content:center}
main{width:100%;max-width:560px;padding:40px 20px 32px}
header{display:flex;align-items:center;gap:16px}
.brand{flex:1;min-width:0}
.lang{display:inline-flex;align-items:center;gap:6px;padding:8px 14px 8px 10px;border-radius:999px;background:var(--surface);border:1px solid var(--outline);color:var(--muted);font-size:15px;font-weight:700;letter-spacing:.02em;flex:none}
.lang svg{width:22px;height:22px;fill:currentColor}
.lang:hover,.lang:focus-visible{text-decoration:none;border-color:var(--primary);color:var(--primary)}
.logo{width:56px;height:56px;border-radius:16px;background:var(--primary);display:grid;place-items:center;flex:none}
.logo svg{width:32px;height:32px;fill:var(--on-primary)}
h1{margin:0;font-size:28px;line-height:1.2;letter-spacing:-.01em}
.tagline{margin:2px 0 0;color:var(--muted);font-size:15px}
.badge{display:inline-flex;align-items:center;gap:8px;margin:28px 0 12px;padding:6px 12px;border-radius:999px;background:var(--container);color:var(--on-container);font-size:14px;font-weight:600}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok)}
.intro{margin:0 0 24px;color:var(--muted)}
section{background:var(--surface);border:1px solid var(--outline);border-radius:16px;padding:16px 20px;margin:0 0 16px}
h2{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
dl{margin:0;display:grid;grid-template-columns:1fr auto;gap:8px 16px}
dt{font-weight:600}
dd{margin:0;text-align:right;color:var(--muted)}
dd.ok{color:var(--ok);font-weight:600}
dd.bad{color:var(--bad);font-weight:600}
ul{margin:0;padding:0;list-style:none}
li+li{margin-top:6px}
a{color:var(--primary);font-weight:600;text-decoration:none}
a:hover,a:focus-visible{text-decoration:underline}
code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);margin-left:6px}
footer{margin-top:24px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;color:var(--muted);font-size:14px}
`;

/** LiveKit is optional: a server without it still runs accounts and meetings. */
export type VideoStatus = CheckStatus | 'not_configured';

export interface HomePageInput {
  lang: HomeLanguage;
  database: CheckStatus;
  livekit: VideoStatus;
}

/** Renders the landing page. Every value in it is fixed text: nothing comes from the request. */
export function renderHomePage({ lang, database, livekit }: HomePageInput): string {
  const t = STRINGS[lang];
  const other: HomeLanguage = lang === 'en' ? 'id' : 'en';
  const databaseOk = database === 'ok';
  const video =
    livekit === 'ok'
      ? `<dd class="ok">${t.connected}</dd>`
      : livekit === 'error'
        ? `<dd class="bad">${t.unreachable}</dd>`
        : `<dd>${t.notSetUp}</dd>`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${t.title}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>
<div class="logo" aria-hidden="true"><svg viewBox="0 -960 960 960"><path d="${LOGO_PATH}"/></svg></div>
<div class="brand"><h1>Meetly</h1><p class="tagline">Meet Without Limits</p></div>
<a class="lang" href="/?lang=${other}" hreflang="${other}" aria-label="${t.switchLabel}"><svg viewBox="0 -960 960 960" aria-hidden="true"><path d="${TRANSLATE_PATH}"/></svg>${lang.toUpperCase()}</a>
</header>
<p class="badge"><span class="dot" aria-hidden="true"></span>${t.online}</p>
<p class="intro">${t.intro}</p>
<section aria-labelledby="status">
<h2 id="status">${t.status}</h2>
<dl>
<dt>${t.api}</dt><dd class="ok">${t.running}</dd>
<dt>${t.database}</dt><dd class="${databaseOk ? 'ok' : 'bad'}">${databaseOk ? t.connected : t.unreachable}</dd>
<dt>${t.video}</dt>${video}
</dl>
</section>
<section aria-labelledby="apps">
<h2 id="apps">${t.apps}</h2>
<dl>
<dt>${t.android}</dt><dd>${t.androidState}</dd>
<dt>${t.laptops}</dt><dd>${t.laptopsState}</dd>
</dl>
</section>
<section aria-labelledby="developers">
<h2 id="developers">${t.developers}</h2>
<ul>
<li><a href="/healthz">${t.healthz}</a><code>/healthz</code></li>
<li><a href="/readyz">${t.readyz}</a><code>/readyz</code></li>
<li><a href="${SOURCE_URL}" rel="noopener">${t.source}</a></li>
</ul>
</section>
<footer><span>${t.footer}</span></footer>
</main>
</body>
</html>
`;
}
