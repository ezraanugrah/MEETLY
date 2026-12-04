/**
 * End-to-end check of joining against a running Meetly API and a real LiveKit server
 * (docs/TEST_PLAN.md: real-time features are checked with the real server, not the fake).
 *
 *     npm run smoke:livekit                      # API at http://localhost:3000/v1
 *     MEETLY_API_URL=https://…/v1 npm run smoke:livekit
 *
 * Needs LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET (from .env) for the same LiveKit
 * server the API uses: it reads the room from LiveKit's side to see what the token granted.
 *
 * What it does: registers a throwaway account (`smoke-<random>@example.test`), starts a meeting
 * with the waiting room on and screen sharing off, joins as host, lets a guest wait and admits
 * them, and connects both to LiveKit with the tokens the API issued. Then it deletes the account.
 * It connects the signalling WebSocket only: no camera, microphone or media.
 */
import { randomBytes } from 'node:crypto';
import { RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { liveKitApiUrlFrom } from '../src/config/env.js';

const API = (process.env.MEETLY_API_URL ?? 'http://localhost:3000/v1').replace(/\/$/, '');
const LIVEKIT_URL = required('LIVEKIT_URL');
const rooms = new RoomServiceClient(
  liveKitApiUrlFrom(LIVEKIT_URL),
  required('LIVEKIT_API_KEY'),
  required('LIVEKIT_API_SECRET'),
);

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (see backend/.env.example).`);
  return value;
}

let passed = 0;
async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  const result = await run();
  passed += 1;
  console.log(`  ✓ ${name}`);
  return result;
}

function check(condition: unknown, message: string, detail?: unknown): asserts condition {
  if (!condition) {
    throw new Error(detail === undefined ? message : `${message}: ${JSON.stringify(detail)}`);
  }
}

/** Same keys and values, in any order. */
function sameRecord(actual: Record<string, string>, expected: Record<string, string>): boolean {
  const sorted = (record: Record<string, string>) => JSON.stringify(Object.entries(record).sort());
  return sorted(actual) === sorted(expected);
}

function sameSet(actual: readonly unknown[], expected: readonly unknown[]): boolean {
  return actual.length === expected.length && expected.every((item) => actual.includes(item));
}

// biome-ignore lint/suspicious/noExplicitAny: response bodies are checked field by field below
type Json = any;

async function api(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Json }> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

function expectStatus(response: { status: number; body: Json }, status: number, what: string) {
  check(
    response.status === status,
    `${what}: expected ${status}, got ${response.status}`,
    response.body,
  );
  return response.body;
}

/**
 * Opens LiveKit's signalling WebSocket with a token. LiveKit checks the token during the
 * handshake: a valid one is answered with a join response, an invalid one is refused.
 */
function connect(url: string, token: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(
      `${url}/rtc?access_token=${encodeURIComponent(token)}&protocol=16&sdk=js&auto_subscribe=1`,
    );
    socket.binaryType = 'arraybuffer';
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('LiveKit did not answer within 10 s'));
    }, 10_000);
    socket.addEventListener('message', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.addEventListener('close', (event) => {
      clearTimeout(timer);
      reject(new Error(`LiveKit closed the connection (code ${event.code})`));
    });
    socket.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('LiveKit refused the connection'));
    });
  });
}

async function participant(roomName: string, identity: string) {
  const participants = await rooms.listParticipants(roomName);
  return participants.find((candidate) => candidate.identity === identity);
}

async function main(): Promise<void> {
  console.log(`Meetly API ${API}, LiveKit ${LIVEKIT_URL}`);
  const email = `smoke-${randomBytes(4).toString('hex')}@example.test`;
  const password = `smoke ${randomBytes(12).toString('hex')}`;
  const sockets: WebSocket[] = [];
  let hostToken: string | undefined;

  try {
    hostToken = await step('register a throwaway host account', async () => {
      const body = expectStatus(
        await api('POST', '/auth/register', {
          body: { email, password, displayName: 'Smoke Host', deviceLabel: 'LiveKit smoke test' },
        }),
        201,
        'register',
      );
      return body.tokens.accessToken as string;
    });

    const meeting = await step('start a meeting (waiting room on, screen sharing off)', async () =>
      expectStatus(
        await api('POST', '/meetings', {
          token: hostToken,
          body: {
            kind: 'instant',
            title: 'LiveKit smoke test',
            options: { waitingRoomEnabled: true, allowScreenShare: false },
          },
        }),
        201,
        'create meeting',
      ),
    );
    const roomName = `mtg_${meeting.id}`;

    const host = await step('host joins and gets LiveKit credentials', async () => {
      const body = expectStatus(
        await api('POST', '/meetings/join', { token: hostToken, body: { code: meeting.code } }),
        200,
        'host join',
      );
      check(body.status === 'admitted', 'host is admitted', body.status);
      check(body.member.role === 'host', 'role is host', body.member);
      check(body.livekit.url === LIVEKIT_URL, 'token is for this LiveKit server', body.livekit.url);
      const lifetime = Date.parse(body.livekit.expiresAt) - Date.now();
      check(
        lifetime > 9 * 60_000 && lifetime <= 10 * 60_000 + 1_000,
        'token lasts 10 minutes',
        lifetime,
      );
      return body;
    });

    await step('LiveKit created the room with the meeting limits', async () => {
      const [room] = await rooms.listRooms([roomName]);
      check(room, 'room exists', roomName);
      check(
        room.maxParticipants === meeting.options.maxParticipants,
        'max participants',
        room.maxParticipants,
      );
      check(room.emptyTimeout === 300, 'empty timeout 300 s', room.emptyTimeout);
      check(room.departureTimeout === 120, 'departure timeout 120 s', room.departureTimeout);
    });

    await step('host connects to LiveKit with the issued token', async () => {
      sockets.push(await connect(host.livekit.url, host.livekit.token));
    });

    await step(
      'LiveKit sees the host with the right identity, name, attributes and grants',
      async () => {
        const info = await participant(roomName, host.member.livekitIdentity);
        check(info, 'host is in the room', host.member.livekitIdentity);
        check(info.identity === `m_${host.member.id}`, 'identity is m_<memberId>', info.identity);
        check(info.name === 'Smoke Host', 'name', info.name);
        check(
          sameRecord(info.attributes, { role: 'host', memberId: host.member.id, guest: 'false' }),
          'attributes',
          info.attributes,
        );
        const grant = info.permission;
        check(grant, 'has permissions');
        check(
          grant.canSubscribe && grant.canPublish && grant.canPublishData,
          'can publish and subscribe',
          grant,
        );
        check(
          sameSet(grant.canPublishSources, [TrackSource.CAMERA, TrackSource.MICROPHONE]),
          'camera and microphone only (screen sharing is off)',
          grant.canPublishSources,
        );
        check(
          !grant.hidden && !grant.recorder && !grant.canUpdateMetadata,
          'no extra rights',
          grant,
        );
      },
    );

    const guestToken = await step('a guest asks to join and waits', async () => {
      const guest = expectStatus(
        await api('POST', '/auth/guest', { body: { displayName: 'Smoke Guest' } }),
        201,
        'guest',
      );
      const token = guest.tokens.accessToken as string;
      const body = expectStatus(
        await api('POST', '/meetings/join', { token, body: { code: meeting.code } }),
        202,
        'guest join',
      );
      check(body.status === 'waiting', 'guest waits', body.status);
      check(!('livekit' in body), 'no LiveKit token while waiting', body);
      return { token, requestId: body.joinRequest.id as string };
    });

    await step('nobody but the host is in the room while the guest waits', async () => {
      const participants = await rooms.listParticipants(roomName);
      check(
        participants.length === 1,
        'one participant',
        participants.map((p) => p.identity),
      );
    });

    await step('host admits the guest', async () => {
      const list = expectStatus(
        await api('GET', `/meetings/${meeting.id}/join-requests`, { token: hostToken }),
        200,
        'list requests',
      );
      check(
        list.items.some((item: Json) => item.id === guestToken.requestId),
        'request is listed',
        list.items,
      );
      expectStatus(
        await api('POST', `/meetings/${meeting.id}/join-requests/${guestToken.requestId}/admit`, {
          token: hostToken,
        }),
        200,
        'admit',
      );
    });

    const guest = await step('guest polls and gets LiveKit credentials', async () => {
      const body = expectStatus(
        await api('GET', `/join-requests/${guestToken.requestId}`, { token: guestToken.token }),
        200,
        'poll',
      );
      check(body.joinRequest.status === 'admitted', 'admitted', body.joinRequest);
      check(body.livekit?.token, 'has a token', body);
      return body;
    });

    await step('guest connects; LiveKit sees both members with their roles', async () => {
      sockets.push(await connect(guest.livekit.url, guest.livekit.token));
      const info = await participant(roomName, guest.member.livekitIdentity);
      check(info, 'guest is in the room');
      check(info.name === 'Smoke Guest', 'guest name', info.name);
      check(
        sameRecord(info.attributes, {
          role: 'participant',
          memberId: guest.member.id,
          guest: 'true',
        }),
        'guest attributes',
        info.attributes,
      );
      const identities = (await rooms.listParticipants(roomName)).map((p) => p.identity);
      check(
        sameSet(identities, [host.member.livekitIdentity, guest.member.livekitIdentity]),
        'both members are in the room',
        identities,
      );
    });

    await step('LiveKit refuses a tampered token', async () => {
      const [header, payload, signature] = guest.livekit.token.split('.');
      const flipped = signature[4] === 'A' ? 'B' : 'A';
      const tampered = `${header}.${payload}.${signature.slice(0, 4)}${flipped}${signature.slice(5)}`;
      const refused = await connect(guest.livekit.url, tampered).then(
        (socket) => {
          socket.close();
          return false;
        },
        () => true,
      );
      check(refused, 'tampered token must be refused');
    });
  } finally {
    for (const socket of sockets) socket.close();
    if (hostToken) {
      const deleted = await api('DELETE', '/me', { token: hostToken, body: { password } });
      console.log(
        deleted.status === 204 ? '  (test account deleted)' : `  (delete: ${deleted.status})`,
      );
    }
  }
  console.log(`LiveKit smoke test passed: ${passed} checks.`);
}

main().catch((error: unknown) => {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
