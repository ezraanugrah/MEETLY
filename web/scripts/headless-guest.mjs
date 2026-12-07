// A real participant for checking calls (docs/TEST_PLAN.md): drives a headless Chrome with
// Chrome's own fake camera and microphone through the web app. It joins a meeting as a guest,
// waits until the host admits it, then every 4 s prints the tiles it shows and its WebRTC
// statistics (audio and video sent and received). Leaves after <seconds>, or when the meeting ends.
//
// Usage (web app, API and LiveKit running; see web/README.md):
//   node scripts/headless-guest.mjs <debugPort> <emptyProfileDir> <inviteLink> <name> [seconds]
// CHROME_PATH overrides the Chrome binary (default: Google Chrome on macOS).
import { spawn } from 'node:child_process';

const [port, profile, url, name, seconds = '120'] = process.argv.slice(2);
if (!port || !profile || !url || !name) {
  console.error(
    'usage: node scripts/headless-guest.mjs <port> <profileDir> <inviteLink> <name> [seconds]',
  );
  process.exit(2);
}
const chrome = spawn(
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,800',
    url,
  ],
  { stdio: 'ignore' },
);
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), name, ...args);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageSocket() {
  for (let i = 0; i < 50; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Chrome is not listening yet.
    }
    await sleep(300);
  }
  throw new Error('Chrome did not start');
}

const ws = new WebSocket(await pageSocket());
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});
async function evaluate(expression) {
  const id = nextId++;
  ws.send(
    JSON.stringify({
      id,
      method: 'Runtime.evaluate',
      params: { expression, awaitPromise: true, returnByValue: true },
    }),
  );
  const reply = await new Promise((resolve) => pending.set(id, resolve));
  if (reply.result?.exceptionDetails)
    throw new Error(JSON.stringify(reply.result.exceptionDetails).slice(0, 300));
  return reply.result?.result?.value;
}
async function waitFor(expression, what, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await sleep(500);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}

try {
  // Keep every RTCPeerConnection, to read its WebRTC statistics later.
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const Original = window.RTCPeerConnection;
      window.__pcs = [];
      window.RTCPeerConnection = function (...args) { const pc = new Original(...args); window.__pcs.push(pc); return pc; };
      window.RTCPeerConnection.prototype = Original.prototype;
      Object.setPrototypeOf(window.RTCPeerConnection, Original);
    })()`,
  });
  await send('Page.reload');
  await sleep(1500);
  await waitFor(`!!document.querySelector('input[autocomplete=name]')`, 'the name field');
  await waitFor(`!!document.querySelector('.preview video')`, 'the camera preview', 15_000);
  log('pre-join: camera preview on');
  await evaluate(`(() => {
    const input = document.querySelector('input[autocomplete=name]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(name)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('form button[type=submit]').click();
  })()`);
  await waitFor(
    `document.body.innerText.includes('Waiting for the host') || !!document.querySelector('.room')`,
    'waiting room or room',
  );
  if (await evaluate(`!document.querySelector('.room')`)) log('waiting room: asking the host');
  await waitFor(`!!document.querySelector('.room .tile')`, 'the meeting room', 120_000);
  log('in the meeting room');

  // Measures each remote audio element's level with Web Audio, and each tile's video.
  await evaluate(`window.__levels = new Map(); true`);
  const report = `(() => {
    const ctx = window.__ctx ??= new AudioContext();
    const audio = [...document.querySelectorAll('audio')].map((el, i) => {
      const stream = el.srcObject;
      if (!stream) return { i, stream: false };
      let entry = window.__levels.get(el);
      if (!entry) {
        const analyser = ctx.createAnalyser();
        ctx.createMediaStreamSource(stream).connect(analyser);
        entry = { analyser, peak: 0 };
        window.__levels.set(el, entry);
      }
      const data = new Uint8Array(entry.analyser.fftSize);
      entry.analyser.getByteTimeDomainData(data);
      const peak = Math.max(...data.map((v) => Math.abs(v - 128)));
      entry.peak = Math.max(entry.peak, peak);
      return { i, track: stream.getAudioTracks()[0]?.readyState, paused: el.paused, peakSoFar: entry.peak };
    });
    const tiles = [...document.querySelectorAll('.tile')].map((tile) => {
      const video = tile.querySelector('video');
      return {
        label: tile.querySelector('.tile__label')?.innerText.replace(/\\s+/g, ' ').trim(),
        video: video ? video.videoWidth + 'x' + video.videoHeight + ' t=' + video.currentTime.toFixed(1) : 'none',
        speaking: tile.classList.contains('tile--speaking'),
      };
    });
    return { count: document.querySelector('.room__meta')?.innerText.replace(/\\s+/g, ' '), tiles, audio };
  })()`;
  const stats = `(async () => {
    const out = { audioIn: [], audioOut: [], videoIn: [], videoOut: [] };
    for (const pc of window.__pcs ?? []) {
      if (pc.connectionState === 'closed') continue;
      const report = await pc.getStats();
      report.forEach((s) => {
        if (s.type === 'inbound-rtp' && s.kind === 'audio') out.audioIn.push({ bytes: s.bytesReceived, packets: s.packetsReceived, energy: +(s.totalAudioEnergy ?? 0).toFixed(4), level: s.audioLevel });
        if (s.type === 'outbound-rtp' && s.kind === 'audio') out.audioOut.push({ bytes: s.bytesSent, packets: s.packetsSent });
        if (s.type === 'inbound-rtp' && s.kind === 'video') out.videoIn.push({ bytes: s.bytesReceived, frames: s.framesDecoded, size: s.frameWidth + 'x' + s.frameHeight });
        if (s.type === 'outbound-rtp' && s.kind === 'video' && s.bytesSent > 0) out.videoOut.push({ rid: s.rid, bytes: s.bytesSent, size: s.frameWidth + 'x' + s.frameHeight });
      });
    }
    return out;
  })()`;
  const end = Date.now() + Number(seconds) * 1000;
  while (Date.now() < end) {
    await sleep(4000);
    if (await evaluate(`!document.querySelector('.room')`)) {
      log('left the room:', await evaluate(`document.querySelector('h1')?.innerText`));
      break;
    }
    const page = await evaluate(report);
    log(JSON.stringify({ ...page, webrtc: await evaluate(stats) }));
  }
} catch (error) {
  log(
    'ERROR',
    error.message,
    await evaluate(`document.body.innerText.slice(0, 400)`).catch(() => ''),
  );
} finally {
  ws.close();
  chrome.kill();
  log('done');
}
