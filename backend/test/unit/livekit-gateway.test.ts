import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { decodeJwt, jwtVerify, SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { LiveKitConfig } from '../../src/config/env.js';
import type { TokenRequest } from '../../src/modules/livekit/livekit.gateway.js';
import {
  createLiveKitGateway,
  createLiveKitWebhookVerifier,
  TOKEN_TTL_SECONDS,
} from '../../src/modules/livekit/livekit.sdk-gateway.js';

const API_KEY = 'APIunittestkey';
const API_SECRET = 'unit-test-secret-0123456789abcdefghijklmnop';
const SECRET_BYTES = new TextEncoder().encode(API_SECRET);

const ROOM = 'mtg_01938f6e-7c1a-7b2e-9d4f-3a5b6c7d8e9f';
const IDENTITY = 'm_01938f6e-7c1a-7b2e-9d4f-aaaaaaaaaaaa';

function tokenRequest(overrides: Partial<TokenRequest> = {}): TokenRequest {
  return {
    roomName: ROOM,
    identity: IDENTITY,
    name: 'Budi Santoso',
    attributes: { role: 'participant', memberId: IDENTITY.slice(2), guest: 'false' },
    allowScreenShare: false,
    ...overrides,
  };
}

/** The grants every participant token carries (API §8): explicit, never admin. */
const BASE_GRANT = {
  roomJoin: true,
  room: ROOM,
  canSubscribe: true,
  canPublish: true,
  canPublishData: true,
  canUpdateOwnMetadata: false,
  canSubscribeMetrics: false,
  roomAdmin: false,
  roomCreate: false,
  roomList: false,
  roomRecord: false,
  ingressAdmin: false,
  hidden: false,
  recorder: false,
  agent: false,
};

describe('LiveKit tokens', () => {
  const gateway = createLiveKitGateway({
    url: 'wss://livekit.example.test',
    apiUrl: 'https://livekit.example.test',
    apiKey: API_KEY,
    apiSecret: API_SECRET,
  });

  it('signs a 10-minute token for one room and one identity, with explicit grants', async () => {
    const before = Math.floor(Date.now() / 1000);
    const credentials = await gateway.createToken(tokenRequest());
    const { payload, protectedHeader } = await jwtVerify(credentials.token, SECRET_BYTES, {
      issuer: API_KEY,
      algorithms: ['HS256'],
    });

    expect(protectedHeader).toEqual({ alg: 'HS256' });
    expect(Object.keys(payload).sort()).toEqual(
      ['attributes', 'exp', 'iss', 'name', 'nbf', 'sub', 'video'].sort(),
    );
    expect(payload.sub).toBe(IDENTITY);
    expect(payload.name).toBe('Budi Santoso');
    expect(payload.attributes).toEqual({
      role: 'participant',
      memberId: IDENTITY.slice(2),
      guest: 'false',
    });
    expect(payload.video).toEqual({ ...BASE_GRANT, canPublishSources: ['camera', 'microphone'] });

    expect(TOKEN_TTL_SECONDS).toBe(600);
    const { nbf = 0, exp = 0 } = payload;
    expect(nbf).toBeGreaterThanOrEqual(before);
    expect(exp - nbf).toBe(600);
    expect(credentials.expiresAt.getTime()).toBe(exp * 1000);
    expect(credentials.url).toBe('wss://livekit.example.test');
  });

  it('adds screen sharing only when the meeting allows it', async () => {
    const credentials = await gateway.createToken(
      tokenRequest({
        allowScreenShare: true,
        attributes: { role: 'host', memberId: 'x', guest: 'true' },
      }),
    );
    const payload = decodeJwt(credentials.token);
    expect(payload.video).toEqual({
      ...BASE_GRANT,
      canPublishSources: ['camera', 'microphone', 'screen_share'],
    });
    // The role is a label for clients; it grants nothing in LiveKit.
    expect(payload.attributes).toEqual({ role: 'host', memberId: 'x', guest: 'true' });
  });

  it('cannot be verified with another secret or another key', async () => {
    const { token } = await gateway.createToken(tokenRequest());
    await expect(
      jwtVerify(token, new TextEncoder().encode(`${API_SECRET}-other`)),
    ).rejects.toThrow();
    await expect(jwtVerify(token, SECRET_BYTES, { issuer: 'APIotherkey' })).rejects.toThrow();
  });
});

interface RecordedCall {
  method: string;
  body: Record<string, unknown>;
  grant: Record<string, unknown>;
  issuer: string | undefined;
}

type Reply = { status: number; body: unknown } | 'hang';

/** A stand-in for the LiveKit server API (Twirp over JSON). It records each call. */
describe('LiveKit server API calls', () => {
  let server: Server;
  let config: LiveKitConfig;
  const calls: RecordedCall[] = [];
  let reply: (method: string) => Reply;

  /** Two microphone tracks (one already muted) and a camera. */
  const publishing = {
    identity: 'm_guest',
    tracks: [
      { sid: 'TR_mic', source: 'MICROPHONE', muted: false },
      { sid: 'TR_cam', source: 'CAMERA', muted: false },
      { sid: 'TR_mic_old', source: 'MICROPHONE', muted: true },
    ],
  };
  const ok = (method: string): Reply => ({
    status: 200,
    body:
      method === 'ListParticipants'
        ? { participants: [{ identity: 'm_host' }, { identity: 'm_guest' }] }
        : method === 'CreateRoom'
          ? { name: ROOM, sid: 'RM_test' }
          : method === 'GetParticipant'
            ? publishing
            : method === 'UpdateParticipant'
              ? { identity: 'm_guest' }
              : {},
  });
  const notFound: Reply = {
    status: 404,
    body: { code: 'not_found', msg: 'requested room does not exist' },
  };

  beforeAll(async () => {
    server = createServer((request, response) => {
      let raw = '';
      request.on('data', (chunk) => (raw += chunk));
      request.on('end', async () => {
        const method = request.url?.replace('/twirp/livekit.RoomService/', '') ?? '';
        const token = String(request.headers.authorization ?? '').replace(/^Bearer /, '');
        // Server calls must be signed with our key, like any LiveKit server would check.
        const { payload } = await jwtVerify(token, SECRET_BYTES, { issuer: API_KEY }).catch(() => ({
          payload: {} as Record<string, unknown>,
        }));
        calls.push({
          method,
          body: JSON.parse(raw || '{}') as Record<string, unknown>,
          grant: (payload.video ?? {}) as Record<string, unknown>,
          issuer: payload.iss as string | undefined,
        });
        const answer = reply(method);
        if (answer === 'hang') return; // never answers: the client's timeout must fire
        response.statusCode = answer.status;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(answer.body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    config = {
      url: `ws://127.0.0.1:${port}`,
      apiUrl: `http://127.0.0.1:${port}`,
      apiKey: API_KEY,
      apiSecret: API_SECRET,
    };
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    calls.length = 0;
    reply = ok;
  });

  it('ensureRoom creates the room with the meeting limits and timeouts', async () => {
    await createLiveKitGateway(config).ensureRoom(ROOM, {
      maxParticipants: 100,
      emptyTimeoutSeconds: 300,
      departureTimeoutSeconds: 120,
    });
    expect(calls).toEqual([
      {
        method: 'CreateRoom',
        body: { name: ROOM, maxParticipants: 100, emptyTimeout: 300, departureTimeout: 120 },
        grant: { roomCreate: true },
        issuer: API_KEY,
      },
    ]);
  });

  it('listParticipants returns the identities in the room', async () => {
    expect(await createLiveKitGateway(config).listParticipants(ROOM)).toEqual([
      'm_host',
      'm_guest',
    ]);
    expect(calls).toEqual([
      {
        method: 'ListParticipants',
        body: { room: ROOM },
        grant: { roomAdmin: true, room: ROOM },
        issuer: API_KEY,
      },
    ]);
  });

  it('listParticipants returns [] for a room that does not exist yet', async () => {
    reply = () => notFound;
    expect(await createLiveKitGateway(config).listParticipants(ROOM)).toEqual([]);
  });

  it('other errors are not hidden', async () => {
    reply = () => ({ status: 401, body: { code: 'unauthenticated', msg: 'invalid token' } });
    await expect(createLiveKitGateway(config).listParticipants(ROOM)).rejects.toMatchObject({
      status: 401,
      code: 'unauthenticated',
    });
    reply = () => ({ status: 500, body: { code: 'internal', msg: 'boom' } });
    await expect(
      createLiveKitGateway(config).ensureRoom(ROOM, {
        maxParticipants: 2,
        emptyTimeoutSeconds: 1,
        departureTimeoutSeconds: 1,
      }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it('sendData sends a reliable JSON message to the given identities only', async () => {
    await createLiveKitGateway(config).sendData(ROOM, 'meetly.lobby', { type: 'x', n: 1 }, [
      'm_host',
    ]);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.method).toBe('SendData');
    expect(call?.grant).toEqual({ roomAdmin: true, room: ROOM });
    expect(call?.body).toMatchObject({
      room: ROOM,
      topic: 'meetly.lobby',
      destinationIdentities: ['m_host'],
    });
    // RELIABLE is 0, the protobuf default, so it is left out of the JSON.
    expect(call?.body).not.toHaveProperty('kind');
    const data = Buffer.from(String(call?.body.data), 'base64').toString('utf8');
    expect(JSON.parse(data)).toEqual({ type: 'x', n: 1 });
  });

  it('sendData with no recipients sends nothing (LiveKit would broadcast)', async () => {
    await createLiveKitGateway(config).sendData(ROOM, 'meetly.lobby', { type: 'x' }, []);
    expect(calls).toEqual([]);
  });

  it('sendData to a room that is gone is not an error', async () => {
    reply = () => notFound;
    await expect(
      createLiveKitGateway(config).sendData(ROOM, 'meetly.lobby', {}, ['m_host']),
    ).resolves.toBeUndefined();
  });

  it('ping lists rooms with our key', async () => {
    await createLiveKitGateway(config).ping();
    expect(calls).toEqual([
      {
        method: 'ListRooms',
        body: { names: ['meetly-readiness-check'] },
        grant: { roomList: true },
        issuer: API_KEY,
      },
    ]);
  });

  it('gives up when the server does not answer', async () => {
    reply = () => 'hang';
    const started = Date.now();
    await expect(
      createLiveKitGateway(config, { requestTimeoutSeconds: 1 }).ping(),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it('muteTracks mutes only the unmuted tracks of that source', async () => {
    expect(await createLiveKitGateway(config).muteTracks(ROOM, 'm_guest', 'microphone')).toBe(1);
    expect(calls.map((call) => call.method)).toEqual(['GetParticipant', 'MutePublishedTrack']);
    expect(calls[0]?.body).toEqual({ room: ROOM, identity: 'm_guest' });
    expect(calls[1]?.body).toEqual({
      room: ROOM,
      identity: 'm_guest',
      trackSid: 'TR_mic',
      muted: true,
    });
    expect(calls[1]?.grant).toEqual({ roomAdmin: true, room: ROOM });

    calls.length = 0;
    expect(await createLiveKitGateway(config).muteTracks(ROOM, 'm_guest', 'camera')).toBe(1);
    expect(calls[1]?.body).toMatchObject({ trackSid: 'TR_cam', muted: true });
  });

  it('muteTracks returns 0 for someone who is not connected', async () => {
    reply = () => notFound;
    expect(await createLiveKitGateway(config).muteTracks(ROOM, 'm_gone', 'microphone')).toBe(0);
    expect(calls.map((call) => call.method)).toEqual(['GetParticipant']);
  });

  it('muteTracks does not count a track whose owner left meanwhile', async () => {
    reply = (method) => (method === 'MutePublishedTrack' ? notFound : ok(method));
    expect(await createLiveKitGateway(config).muteTracks(ROOM, 'm_guest', 'microphone')).toBe(0);
  });

  it('removeParticipant disconnects; someone not there is fine', async () => {
    await createLiveKitGateway(config).removeParticipant(ROOM, 'm_guest');
    expect(calls).toEqual([
      {
        method: 'RemoveParticipant',
        body: { room: ROOM, identity: 'm_guest' },
        grant: { roomAdmin: true, room: ROOM },
        issuer: API_KEY,
      },
    ]);
    reply = () => notFound;
    await expect(
      createLiveKitGateway(config).removeParticipant(ROOM, 'm_guest'),
    ).resolves.toBeUndefined();
  });

  it('updateAttributes sends only the given attributes', async () => {
    await createLiveKitGateway(config).updateAttributes(ROOM, 'm_guest', { role: 'cohost' });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('UpdateParticipant');
    expect(calls[0]?.body).toEqual({
      room: ROOM,
      identity: 'm_guest',
      attributes: { role: 'cohost' },
    });
    reply = () => notFound;
    await expect(
      createLiveKitGateway(config).updateAttributes(ROOM, 'm_gone', { role: 'cohost' }),
    ).resolves.toBeUndefined();
  });

  it('deleteRoom deletes the room; a room that is gone is fine', async () => {
    await createLiveKitGateway(config).deleteRoom(ROOM);
    expect(calls).toEqual([
      { method: 'DeleteRoom', body: { room: ROOM }, grant: { roomCreate: true }, issuer: API_KEY },
    ]);
    reply = () => notFound;
    await expect(createLiveKitGateway(config).deleteRoom(ROOM)).resolves.toBeUndefined();
  });

  it('host actions pass other errors on', async () => {
    reply = () => ({ status: 500, body: { code: 'internal', msg: 'boom' } });
    const gateway = createLiveKitGateway(config);
    await expect(gateway.muteTracks(ROOM, 'm_guest', 'microphone')).rejects.toMatchObject({
      status: 500,
    });
    await expect(gateway.removeParticipant(ROOM, 'm_guest')).rejects.toMatchObject({ status: 500 });
    await expect(gateway.deleteRoom(ROOM)).rejects.toMatchObject({ status: 500 });
  });

  it('fails fast when nothing listens on the port', async () => {
    const gateway = createLiveKitGateway({ ...config, apiUrl: 'http://127.0.0.1:1' });
    await expect(gateway.listParticipants(ROOM)).rejects.toThrow();
  });
});

describe('LiveKit webhook events', () => {
  const verify = createLiveKitWebhookVerifier({
    url: 'ws://localhost:7880',
    apiUrl: 'http://localhost:7880',
    apiKey: API_KEY,
    apiSecret: API_SECRET,
  });

  async function receive(event: Record<string, unknown>) {
    const body = JSON.stringify(event);
    const sha256 = createHash('sha256').update(body).digest('base64');
    const token = await new SignJWT({ sha256 })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(API_KEY)
      .setExpirationTime('5m')
      .sign(SECRET_BYTES);
    return verify(body, token);
  }

  it('turns LiveKit JSON into plain values', async () => {
    const event = await receive({
      event: 'participant_left',
      id: 'EV_1',
      createdAt: '1796000000',
      room: { sid: 'RM_1', name: ROOM, numParticipants: 2 },
      participant: {
        sid: 'PA_1',
        identity: IDENTITY,
        joinedAt: '1795999000',
        joinedAtMs: '1795999000123',
        kind: 'STANDARD',
        disconnectReason: 'CLIENT_INITIATED',
        someFieldFromANewerServer: true,
      },
      someFieldFromANewerServer: 'ignored',
    });
    expect(event).toEqual({
      id: 'EV_1',
      event: 'participant_left',
      createdAt: new Date(1796000000 * 1000),
      room: { name: ROOM, sid: 'RM_1' },
      participant: {
        sid: 'PA_1',
        identity: IDENTITY,
        standard: true,
        joinedAt: new Date(1795999000123),
        leftOnPurpose: true,
        disconnectReason: 'CLIENT_INITIATED',
      },
    });
  });

  it.each([
    ['PARTICIPANT_REMOVED', false],
    ['ROOM_DELETED', false],
    ['SIGNAL_CLOSE', false],
    ['DUPLICATE_IDENTITY', false],
    ['CLIENT_INITIATED', true],
  ])('a leave with reason %s is on purpose: %s', async (reason, onPurpose) => {
    const event = await receive({
      event: 'participant_left',
      id: 'EV_2',
      participant: { sid: 'PA_2', identity: IDENTITY, disconnectReason: reason },
    });
    expect(event.participant).toMatchObject({ leftOnPurpose: onPurpose, disconnectReason: reason });
  });

  it('marks agents, recorders and phone participants as not standard', async () => {
    for (const kind of ['AGENT', 'EGRESS', 'INGRESS', 'SIP']) {
      const event = await receive({
        event: 'participant_joined',
        id: 'EV_3',
        participant: { sid: 'PA_3', identity: 'x', kind },
      });
      expect(event.participant?.standard, kind).toBe(false);
    }
  });

  it('fills what LiveKit left out with null, falling back to whole seconds for joinedAt', async () => {
    const event = await receive({
      event: 'participant_joined',
      id: 'EV_4',
      participant: { sid: 'PA_4', identity: IDENTITY, joinedAt: '1795999000' },
    });
    expect(event.createdAt).toBeNull();
    expect(event.room).toBeNull();
    expect(event.participant).toMatchObject({
      standard: true,
      joinedAt: new Date(1795999000 * 1000),
      leftOnPurpose: false,
      disconnectReason: 'UNKNOWN_REASON',
    });
    const roomOnly = await receive({ event: 'room_started', id: 'EV_5', room: { name: ROOM } });
    expect(roomOnly.participant).toBeNull();
  });

  it('refuses a missing or wrong signature with 401', async () => {
    const body = JSON.stringify({ event: 'room_started', id: 'EV_6' });
    await expect(verify(body, undefined)).rejects.toMatchObject({ status: 401 });
    await expect(verify(body, 'not-a-jwt')).rejects.toMatchObject({ status: 401 });
  });
});
