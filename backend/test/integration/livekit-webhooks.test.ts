import { createHash, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../../src/app.js';
import type { LiveKitConfig } from '../../src/config/env.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import {
  type Account,
  addMember,
  call,
  createMeeting,
  expectProblem,
  type MeetingBody,
  register,
  useApp,
} from '../api.js';
import { buildApp } from '../app.js';
import { FakeLiveKit } from '../fakes/livekit.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';

const LIVEKIT: LiveKitConfig = {
  url: 'wss://livekit.test',
  apiUrl: 'https://livekit.test',
  apiKey: 'APIwebhooktest',
  apiSecret: 'webhook-test-secret-that-is-long-enough-123',
};

let prisma: PrismaClient;
let app: App;
let liveKit: FakeLiveKit;

interface Person {
  account: Account;
  memberId: string;
  identity: string;
}

interface Cast {
  meeting: MeetingBody;
  room: string;
  host: Person;
  cohost: Person;
  participant: Person;
}

async function joinAs(account: Account, code: string): Promise<Person> {
  const response = await call('POST', '/v1/meetings/join', {
    token: account.token,
    body: { code },
  });
  expect(response.statusCode, response.body).toBe(200);
  const body = response.json() as { member: { id: string; livekitIdentity: string } };
  return { account, memberId: body.member.id, identity: body.member.livekitIdentity };
}

/** An instant meeting (still upcoming) with a host, a co-host and a participant. */
async function cast(): Promise<Cast> {
  const ana = await register('Ana Host');
  const meeting = await createMeeting(ana, {
    kind: 'instant',
    options: { waitingRoomEnabled: false },
  });
  const host = await joinAs(ana, meeting.code);
  const cohost = await joinAs(await register('Budi Cohost'), meeting.code);
  const participant = await joinAs(await register('Citra Peserta'), meeting.code);
  await prisma.meetingMember.update({ where: { id: cohost.memberId }, data: { role: 'cohost' } });
  return { meeting, room: `mtg_${meeting.id}`, host, cohost, participant };
}

const seconds = (date: Date) => String(Math.floor(date.getTime() / 1000));

/** LiveKit participant sids are unique across rooms (and the test database keeps old rows). */
const RUN = randomUUID().slice(0, 8);
const SID = Object.fromEntries(
  ['a', 'b', 'back', 'h', 'host1', 'late', 'part1', 'quick', 'quick2', 'same'].map((name) => [
    name,
    `PA_${name}_${RUN}`,
  ]),
) as Record<
  'a' | 'b' | 'back' | 'h' | 'host1' | 'late' | 'part1' | 'quick' | 'quick2' | 'same',
  string
>;

interface EventInput {
  event: string;
  room: string;
  id?: string;
  createdAt?: Date;
  participant?: {
    identity: string;
    sid?: string;
    joinedAt?: Date;
    kind?: string;
    disconnectReason?: string;
  };
}

/** A webhook body as LiveKit writes it (protobuf JSON: int64 as strings, enums by name). */
function eventBody(input: EventInput): string {
  const createdAt = input.createdAt ?? new Date();
  const p = input.participant;
  return JSON.stringify({
    event: input.event,
    room: { sid: `RM_${input.room.slice(-8)}`, name: input.room },
    ...(p
      ? {
          participant: {
            sid: p.sid ?? `PA_${randomUUID()}`,
            identity: p.identity,
            state: 'ACTIVE',
            joinedAt: seconds(p.joinedAt ?? createdAt),
            joinedAtMs: String((p.joinedAt ?? createdAt).getTime()),
            kind: p.kind ?? 'STANDARD',
            ...(p.disconnectReason ? { disconnectReason: p.disconnectReason } : {}),
          },
        }
      : {}),
    id: input.id ?? `EV_${randomUUID()}`,
    createdAt: seconds(createdAt),
  });
}

/** Signs like the LiveKit server: HS256, issuer = API key, `sha256` = base64 SHA-256 of the body. */
async function sign(
  body: string,
  options: { key?: string; secret?: string; expiresIn?: string; sha256?: string } = {},
): Promise<string> {
  const sha256 = options.sha256 ?? createHash('sha256').update(body).digest('base64');
  return new SignJWT({ sha256 })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(options.key ?? LIVEKIT.apiKey)
    .setNotBefore('0s')
    .setExpirationTime(options.expiresIn ?? '5m')
    .sign(new TextEncoder().encode(options.secret ?? LIVEKIT.apiSecret));
}

async function post(
  body: string,
  authorization: string | null,
  contentType = 'application/webhook+json',
  target: App = app,
) {
  return target.inject({
    method: 'POST',
    url: '/webhooks/livekit',
    headers: {
      'content-type': contentType,
      ...(authorization === null ? {} : { authorization }),
    },
    payload: body,
  });
}

/** Signs and posts one event; expects LiveKit's delivery to be accepted. */
async function deliver(input: EventInput | string): Promise<string> {
  const body = typeof input === 'string' ? input : eventBody(input);
  const response = await post(body, await sign(body));
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { outcome: string }).outcome;
}

const joined = (c: Cast, person: Person, extra: Partial<EventInput['participant']> = {}) =>
  ({
    event: 'participant_joined',
    room: c.room,
    participant: { identity: person.identity, ...extra },
  }) satisfies EventInput;

const left = (
  c: Cast,
  person: Person,
  extra: Partial<EventInput['participant']> = {},
  event = 'participant_left',
) =>
  ({
    event,
    room: c.room,
    participant: { identity: person.identity, disconnectReason: 'CLIENT_INITIATED', ...extra },
  }) satisfies EventInput;

const meetingRow = (id: string) => prisma.meeting.findUniqueOrThrow({ where: { id } });
const sessionsOf = (meetingId: string) =>
  prisma.participantSession.findMany({ where: { meetingId }, orderBy: { joinedAt: 'asc' } });
const auditOf = async (meetingId: string) =>
  (await prisma.auditEvent.findMany({ where: { meetingId }, orderBy: { id: 'asc' } })).map(
    (row) => ({
      action: row.action,
      actor: row.actorMemberId,
      target: row.targetMemberId,
      data: row.data,
    }),
  );
const roleOf = async (memberId: string) =>
  (await prisma.meetingMember.findUniqueOrThrow({ where: { id: memberId } })).role;

beforeAll(async () => {
  prisma = createPrismaClient(testDatabaseUrl());
  liveKit = new FakeLiveKit();
  app = buildApp(testConfig({ liveKit: LIVEKIT }), { prisma, liveKit });
  await app.ready();
  useApp(app);
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

beforeEach(() => {
  liveKit.down = false;
});

describe('POST /webhooks/livekit: signature (API §8)', () => {
  it('accepts a body signed with our key and records the event id', async () => {
    const c = await cast();
    const body = eventBody({ ...joined(c, c.host), id: `EV_${randomUUID()}` });
    const response = await post(body, await sign(body));
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ outcome: 'handled' });
    const id = (JSON.parse(body) as { id: string }).id;
    expect(await prisma.livekitWebhookEvent.count({ where: { id } })).toBe(1);
  });

  it.each([
    ['no Authorization header', async () => null],
    [
      'another secret',
      async (body: string) => sign(body, { secret: 'another-secret-of-enough-length-000' }),
    ],
    ['another API key', async (body: string) => sign(body, { key: 'APIsomeoneelse' })],
    ['an expired signature', async (body: string) => sign(body, { expiresIn: '-2m' })],
    ['a hash of another body', async (body: string) => sign(`${body} `)],
    ['no hash at all', async (body: string) => sign(body, { sha256: '' })],
    ['a bearer prefix on garbage', async () => 'Bearer not-a-jwt'],
  ])('refuses %s with 401 and changes nothing', async (_name, authorization) => {
    const c = await cast();
    const body = eventBody(joined(c, c.host));
    const response = await post(body, await authorization(body));
    expectProblem(response, 401, 'UNAUTHENTICATED');
    const id = (JSON.parse(body) as { id: string }).id;
    expect(await prisma.livekitWebhookEvent.count({ where: { id } })).toBe(0);
    expect((await meetingRow(c.meeting.id)).status).toBe('upcoming');
    expect(await sessionsOf(c.meeting.id)).toEqual([]);
  });

  it('refuses a signed body that was changed afterwards', async () => {
    const c = await cast();
    const signed = eventBody(joined(c, c.participant));
    const tampered = signed.replace(c.participant.identity, c.host.identity);
    const response = await post(tampered, await sign(signed));
    expectProblem(response, 401, 'UNAUTHENTICATED');
  });

  it('also reads the body raw when LiveKit sends application/json', async () => {
    const c = await cast();
    const body = eventBody(joined(c, c.host));
    const response = await post(body, await sign(body), 'application/json');
    expect(response.statusCode, response.body).toBe(200);
  });

  it('refuses other content types with 415', async () => {
    const body = 'event=room_started';
    const response = await post(body, await sign(body), 'application/x-www-form-urlencoded');
    expect(response.statusCode).toBe(415);
  });

  it('answers 503 on a server without LiveKit settings: nothing can check the signature', async () => {
    const bare = buildApp(testConfig({ liveKit: null }), { prisma });
    await bare.ready();
    try {
      const body = eventBody({ event: 'room_started', room: `mtg_${randomUUID()}` });
      const response = await post(body, await sign(body), 'application/webhook+json', bare);
      expectProblem(response, 503, 'LIVEKIT_UNAVAILABLE');
    } finally {
      await bare.close();
    }
  });

  it('keeps the normal JSON parser and body limit on every other route', async () => {
    const response = await call('POST', '/v1/auth/guest', { body: { displayName: 'Tamu' } });
    expect(response.statusCode).toBe(201);
  });
});

describe('replays (NFR-REL-03)', () => {
  it('a repeated event id changes nothing', async () => {
    const c = await cast();
    const id = `EV_${randomUUID()}`;
    const body = eventBody({ ...joined(c, c.host), id });
    expect(await deliver(body)).toBe('handled');
    const before = {
      meeting: await meetingRow(c.meeting.id),
      sessions: await sessionsOf(c.meeting.id),
      audit: await auditOf(c.meeting.id),
    };
    expect(await deliver(body)).toBe('duplicate');
    // Signed again (another JWT) but the same event: still a duplicate.
    expect(await deliver(body)).toBe('duplicate');
    expect(await meetingRow(c.meeting.id)).toEqual(before.meeting);
    expect(await sessionsOf(c.meeting.id)).toEqual(before.sessions);
    expect(await auditOf(c.meeting.id)).toEqual(before.audit);
  });

  it('a repeated rejection does not remove or audit twice', async () => {
    const c = await cast();
    await prisma.meetingMember.update({
      where: { id: c.participant.memberId },
      data: { removedAt: new Date() },
    });
    const body = eventBody(joined(c, c.participant));
    await deliver(body);
    await deliver(body);
    expect(liveKit.removed.filter((r) => r.identity === c.participant.identity)).toHaveLength(1);
    expect(
      (await auditOf(c.meeting.id)).filter((a) => a.action === 'participant.rejected'),
    ).toHaveLength(1);
  });

  it('a failed attempt is forgotten, so the next delivery of the same event is applied', async () => {
    const c = await cast();
    await prisma.meetingMember.update({
      where: { id: c.participant.memberId },
      data: { removedAt: new Date() },
    });
    const body = eventBody(joined(c, c.participant));
    liveKit.down = true;
    const failed = await post(body, await sign(body));
    expectProblem(failed, 503, 'LIVEKIT_UNAVAILABLE');
    expect((await auditOf(c.meeting.id)).some((a) => a.action === 'participant.rejected')).toBe(
      false,
    );
    liveKit.down = false;
    expect(await deliver(body)).toBe('handled');
    expect(liveKit.removed).toContainEqual({ roomName: c.room, identity: c.participant.identity });
  });
});

describe('participant_joined', () => {
  it('records the connection and makes the meeting live from the first join', async () => {
    const c = await cast();
    const joinedAt = new Date(Date.now() - 5000);
    await deliver(joined(c, c.host, { sid: SID.host1, joinedAt }));
    await deliver(joined(c, c.participant, { sid: SID.part1 }));

    const meeting = await meetingRow(c.meeting.id);
    expect(meeting.status).toBe('live');
    expect(meeting.startedAt?.getTime()).toBe(joinedAt.getTime());
    const sessions = await sessionsOf(c.meeting.id);
    expect(sessions.map((s) => [s.memberId, s.livekitParticipantSid, s.leftAt])).toEqual([
      [c.host.memberId, SID.host1, null],
      [c.participant.memberId, SID.part1, null],
    ]);
    expect(liveKit.removed).not.toContainEqual(expect.objectContaining({ roomName: c.room }));
    // The API shows the meeting live with its start time.
    const response = await call('GET', `/v1/meetings/${c.meeting.id}`, {
      token: c.host.account.token,
    });
    expect(response.json()).toMatchObject({ status: 'live', startedAt: joinedAt.toISOString() });
  });

  it('the host counts before being admitted (the host is never in the waiting room)', async () => {
    const ana = await register('Ana Host');
    const meeting = await createMeeting(ana, { kind: 'instant' });
    const host = await prisma.meetingMember.findFirstOrThrow({ where: { meetingId: meeting.id } });
    expect(host.admittedAt).toBeNull();
    await deliver({
      event: 'participant_joined',
      room: `mtg_${meeting.id}`,
      participant: { identity: host.livekitIdentity },
    });
    expect((await meetingRow(meeting.id)).status).toBe('live');
  });

  it('removes a removed member who connects with a token they still hold (ADR 029 gap)', async () => {
    const c = await cast();
    await deliver(joined(c, c.host));
    const removal = await call(
      'POST',
      `/v1/meetings/${c.meeting.id}/members/${c.participant.memberId}/remove`,
      { token: c.host.account.token },
    );
    expect(removal.statusCode).toBe(204);
    liveKit.removed.length = 0;

    await deliver(joined(c, c.participant, { sid: SID.back }));
    expect(liveKit.removed).toEqual([{ roomName: c.room, identity: c.participant.identity }]);
    expect((await auditOf(c.meeting.id)).at(-1)).toEqual({
      action: 'participant.rejected',
      actor: null,
      target: c.participant.memberId,
      data: { reason: 'removed' },
    });
    // Not attendance: no session, also not when they are gone again.
    await deliver(
      left(c, c.participant, { sid: SID.back, disconnectReason: 'PARTICIPANT_REMOVED' }),
    );
    expect((await sessionsOf(c.meeting.id)).map((s) => s.memberId)).toEqual([c.host.memberId]);
  });

  it('removes someone still in the waiting room', async () => {
    const c = await cast();
    const waiting = await addMember(prisma, c.meeting.id, await register('Dewi Menunggu'), {
      admitted: false,
    });
    await deliver({
      event: 'participant_joined',
      room: c.room,
      participant: { identity: waiting.livekitIdentity },
    });
    expect(liveKit.removed).toContainEqual({ roomName: c.room, identity: waiting.livekitIdentity });
    expect((await auditOf(c.meeting.id)).at(-1)).toMatchObject({
      action: 'participant.rejected',
      target: waiting.id,
      data: { reason: 'not_admitted' },
    });
    expect((await meetingRow(c.meeting.id)).status).toBe('upcoming');
  });

  it.each([
    ['a member of another meeting', async () => (await cast()).participant.identity],
    ['an unknown member id', async () => `m_${randomUUID()}`],
    ['an identity the API never issues', async () => 'lk-cli-user'],
  ])('removes %s', async (_name, identityOf) => {
    const c = await cast();
    const identity = await identityOf();
    await deliver({ event: 'participant_joined', room: c.room, participant: { identity } });
    expect(liveKit.removed).toContainEqual({ roomName: c.room, identity });
    expect((await auditOf(c.meeting.id)).at(-1)).toMatchObject({
      action: 'participant.rejected',
      target: null,
      data: { reason: 'not_a_member' },
    });
    expect(await sessionsOf(c.meeting.id)).toEqual([]);
  });

  it('closes the room again when someone connects to an ended meeting', async () => {
    const c = await cast();
    expect(
      (await call('POST', `/v1/meetings/${c.meeting.id}/end`, { token: c.host.account.token }))
        .statusCode,
    ).toBe(204);
    liveKit.deletedRooms.length = 0;
    await deliver(joined(c, c.participant));
    expect(liveKit.deletedRooms).toEqual([c.room]);
    expect(await sessionsOf(c.meeting.id)).toEqual([]);
  });

  it('leaves agents and recorders alone', async () => {
    const c = await cast();
    await deliver({
      event: 'participant_joined',
      room: c.room,
      participant: { identity: 'EG_recorder', kind: 'EGRESS' },
    });
    expect(liveKit.removed).not.toContainEqual(
      expect.objectContaining({ identity: 'EG_recorder' }),
    );
    expect((await meetingRow(c.meeting.id)).status).toBe('upcoming');
  });
});

describe('room_started and rooms that are not ours', () => {
  it('does nothing for an open meeting: live starts with the first person', async () => {
    const c = await cast();
    await deliver({ event: 'room_started', room: c.room });
    expect((await meetingRow(c.meeting.id)).status).toBe('upcoming');
    expect(liveKit.deletedRooms).not.toContain(c.room);
  });

  it('deletes a room started for an ended or cancelled meeting, or for no meeting', async () => {
    const c = await cast();
    await call('POST', `/v1/meetings/${c.meeting.id}/end`, { token: c.host.account.token });
    const ana = await register('Ana Batal');
    const later = await createMeeting(ana, {
      kind: 'scheduled',
      title: 'Batal',
      scheduledStartAt: new Date(Date.now() + 3600_000).toISOString(),
      durationMinutes: 30,
    });
    expect(
      (await call('POST', `/v1/meetings/${later.id}/cancel`, { token: ana.token })).statusCode,
    ).toBe(200);
    const nobody = `mtg_${randomUUID()}`;
    liveKit.deletedRooms.length = 0;

    for (const room of [c.room, `mtg_${later.id}`, nobody]) {
      await deliver({ event: 'room_started', room });
    }
    expect(liveKit.deletedRooms).toEqual([c.room, `mtg_${later.id}`, nobody]);
  });

  it('records but ignores rooms that are not meeting rooms, and events it does not use', async () => {
    const before = liveKit.deletedRooms.length;
    expect(await deliver({ event: 'room_started', room: 'someone-elses-room' })).toBe('handled');
    expect(
      await deliver({
        event: 'participant_joined',
        room: 'someone-elses-room',
        participant: { identity: 'x' },
      }),
    ).toBe('handled');
    const c = await cast();
    expect(
      await deliver({
        event: 'track_published',
        room: c.room,
        participant: { identity: c.host.identity },
      }),
    ).toBe('handled');
    expect(liveKit.deletedRooms).toHaveLength(before);
    expect(liveKit.removed).not.toContainEqual(expect.objectContaining({ identity: 'x' }));
    expect((await meetingRow(c.meeting.id)).status).toBe('upcoming');
  });
});

describe('participant_left and participant_connection_aborted', () => {
  it('closes the connection with the time of the event', async () => {
    const c = await cast();
    await deliver(joined(c, c.participant, { sid: SID.a }));
    const at = new Date(Math.floor(Date.now() / 1000) * 1000 + 60_000);
    await deliver({ ...left(c, c.participant, { sid: SID.a }), createdAt: at });
    await deliver(joined(c, c.participant, { sid: SID.b }));
    await deliver(
      left(
        c,
        c.participant,
        { sid: SID.b, disconnectReason: 'SIGNAL_CLOSE' },
        'participant_connection_aborted',
      ),
    );

    const sessions = await sessionsOf(c.meeting.id);
    expect(sessions.map((s) => s.livekitParticipantSid).sort()).toEqual([SID.a, SID.b]);
    expect(sessions.find((s) => s.livekitParticipantSid === SID.a)?.leftAt?.getTime()).toBe(
      at.getTime(),
    );
    expect(sessions.every((s) => s.leftAt !== null)).toBe(true);
  });

  it('keeps attendance right when the leave arrives before the join', async () => {
    const c = await cast();
    const joinedAt = new Date(Date.now() - 30_000);
    await deliver(left(c, c.participant, { sid: SID.late, joinedAt }));
    await deliver(joined(c, c.participant, { sid: SID.late, joinedAt }));
    const sessions = await sessionsOf(c.meeting.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.joinedAt.getTime()).toBe(joinedAt.getTime());
    expect(sessions[0]?.leftAt).not.toBeNull();
  });

  it('an aborted connection that never got into the call is not attendance', async () => {
    const c = await cast();
    await deliver(
      left(
        c,
        c.participant,
        { disconnectReason: 'SIGNAL_CLOSE' },
        'participant_connection_aborted',
      ),
    );
    expect(await sessionsOf(c.meeting.id)).toEqual([]);
  });

  it('a leave in the same second as the join is never dated before it (event times are whole seconds)', async () => {
    const c = await cast();
    const joinedAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 700);
    await deliver(joined(c, c.participant, { sid: SID.quick, joinedAt }));
    await deliver({ ...left(c, c.participant, { sid: SID.quick, joinedAt }), createdAt: joinedAt });
    await deliver({ ...left(c, c.host, { sid: SID.quick2, joinedAt }), createdAt: joinedAt });
    const sessions = await sessionsOf(c.meeting.id);
    expect(sessions.map((s) => [s.joinedAt.getTime(), s.leftAt?.getTime()])).toEqual([
      [joinedAt.getTime(), joinedAt.getTime()],
      [joinedAt.getTime(), joinedAt.getTime()],
    ]);
  });
});

describe('the host leaves without ending (USER_FLOW §6)', () => {
  async function liveCast() {
    const c = await cast();
    for (const person of [c.host, c.cohost, c.participant]) {
      await deliver(joined(c, person));
      liveKit.join(c.room, person.identity);
    }
    return c;
  }

  const hostLeaves = (c: Cast, extra: Partial<EventInput['participant']> = {}, event?: string) => {
    liveKit.connected.set(
      c.room,
      (liveKit.connected.get(c.room) ?? []).filter((identity) => identity !== c.host.identity),
    );
    return deliver(left(c, c.host, extra, event));
  };

  it('a co-host in the call becomes host and the old host co-host', async () => {
    const c = await liveCast();
    liveKit.attributeUpdates.length = 0;
    await hostLeaves(c);
    expect(await roleOf(c.cohost.memberId)).toBe('host');
    expect(await roleOf(c.host.memberId)).toBe('cohost');
    expect((await auditOf(c.meeting.id)).at(-1)).toEqual({
      action: 'meeting.host_transferred',
      actor: null,
      target: c.cohost.memberId,
      data: { reason: 'host_left', from: c.host.memberId },
    });
    expect(liveKit.attributeUpdates).toEqual([
      { roomName: c.room, identity: c.cohost.identity, attributes: { role: 'host' } },
    ]);
    // The new host can use host controls at once.
    const response = await call('POST', `/v1/meetings/${c.meeting.id}/end`, {
      token: c.cohost.account.token,
    });
    expect(response.statusCode).toBe(204);
  });

  it('a co-host who is not in the call is not promoted: the host keeps the role', async () => {
    const c = await liveCast();
    liveKit.connected.set(c.room, [c.host.identity, c.participant.identity]);
    await hostLeaves(c);
    expect(await roleOf(c.host.memberId)).toBe('host');
    expect(await roleOf(c.cohost.memberId)).toBe('cohost');
  });

  it.each([
    ['a dropped connection', { disconnectReason: 'SIGNAL_CLOSE' }, 'participant_left'],
    [
      'an aborted connection',
      { disconnectReason: 'CLIENT_INITIATED' },
      'participant_connection_aborted',
    ],
    ['a second device taking over', { disconnectReason: 'DUPLICATE_IDENTITY' }, 'participant_left'],
  ])('%s keeps the host role (they can come back)', async (_name, extra, event) => {
    const c = await liveCast();
    await hostLeaves(c, extra, event);
    expect(await roleOf(c.host.memberId)).toBe('host');
    expect(await roleOf(c.cohost.memberId)).toBe('cohost');
  });

  it('nothing changes when the host is already back in the room', async () => {
    const c = await liveCast();
    await deliver(left(c, c.host)); // still listed as connected (rejoined)
    expect(await roleOf(c.host.memberId)).toBe('host');
  });

  it('nothing changes after the host handed over or ended', async () => {
    const c = await liveCast();
    await call('POST', `/v1/meetings/${c.meeting.id}/end`, { token: c.host.account.token });
    await hostLeaves(c, { disconnectReason: 'ROOM_DELETED' });
    await hostLeaves(c);
    expect(await roleOf(c.host.memberId)).toBe('host');
    expect(
      (await auditOf(c.meeting.id)).filter((a) => a.action === 'meeting.host_transferred'),
    ).toEqual([]);
  });
});

describe('room_finished', () => {
  it('ends a live meeting: closes connections and expires waiting-room requests', async () => {
    const c = await cast();
    await deliver(joined(c, c.host, { sid: SID.h }));
    const waiting = await addMember(prisma, c.meeting.id, await register('Eka Menunggu'), {
      admitted: false,
    });
    await prisma.joinRequest.create({
      data: {
        meetingId: c.meeting.id,
        memberId: waiting.id,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    const finishedAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 180_000);
    const id = `EV_${randomUUID()}`;
    await deliver({ event: 'room_finished', room: c.room, createdAt: finishedAt, id });

    const meeting = await meetingRow(c.meeting.id);
    expect(meeting.status).toBe('ended');
    expect(meeting.endedAt?.getTime()).toBe(finishedAt.getTime());
    expect((await sessionsOf(c.meeting.id)).map((s) => s.leftAt?.getTime())).toEqual([
      finishedAt.getTime(),
    ]);
    expect(
      (await prisma.joinRequest.findFirstOrThrow({ where: { memberId: waiting.id } })).status,
    ).toBe('expired');
    expect((await auditOf(c.meeting.id)).at(-1)).toEqual({
      action: 'meeting.ended',
      actor: null,
      target: null,
      data: { reason: 'room_finished' },
    });
    // Joining now answers 410.
    const join = await call('POST', '/v1/meetings/join', {
      token: c.participant.account.token,
      body: { code: c.meeting.code },
    });
    expectProblem(join, 410, 'MEETING_ENDED');
  });

  it('a room that finishes in the same second it went live ends no earlier than it started', async () => {
    const c = await cast();
    const joinedAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 800);
    await deliver(joined(c, c.host, { sid: SID.same, joinedAt }));
    await deliver({ event: 'room_finished', room: c.room, createdAt: joinedAt });
    const meeting = await meetingRow(c.meeting.id);
    expect(meeting.status).toBe('ended');
    expect(meeting.endedAt?.getTime()).toBe(joinedAt.getTime());
    expect((await sessionsOf(c.meeting.id))[0]?.leftAt?.getTime()).toBe(joinedAt.getTime());
  });

  it('does not end a meeting nobody connected to (the empty room just timed out)', async () => {
    const c = await cast();
    await deliver({ event: 'room_finished', room: c.room });
    expect((await meetingRow(c.meeting.id)).status).toBe('upcoming');
    // The next join creates the room again.
    expect(
      (
        await call('POST', '/v1/meetings/join', {
          token: c.participant.account.token,
          body: { code: c.meeting.code },
        })
      ).statusCode,
    ).toBe(200);
  });

  it('a late room_finished of an older room does not end a meeting that went live after it', async () => {
    const c = await cast();
    const oldRoomFinished = new Date(Date.now() - 60_000);
    await deliver(joined(c, c.host));
    await deliver({ event: 'room_finished', room: c.room, createdAt: oldRoomFinished });
    expect((await meetingRow(c.meeting.id)).status).toBe('live');
    expect((await sessionsOf(c.meeting.id))[0]?.leftAt).toBeNull();
  });

  it('after the host ended the meeting it writes no second end', async () => {
    const c = await cast();
    await deliver(joined(c, c.host));
    await call('POST', `/v1/meetings/${c.meeting.id}/end`, { token: c.host.account.token });
    await deliver({ event: 'room_finished', room: c.room });
    const ends = (await auditOf(c.meeting.id)).filter((a) => a.action === 'meeting.ended');
    expect(ends).toEqual([expect.objectContaining({ actor: c.host.memberId })]);
    expect((await sessionsOf(c.meeting.id))[0]?.leftAt).not.toBeNull();
  });
});
