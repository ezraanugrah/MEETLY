import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, buildApp } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { uuidv7 } from '../../src/lib/uuid.js';
import {
  type Account,
  addMember,
  call,
  createMeeting,
  expectProblem,
  fieldErrors,
  guest,
  type MeetingBody,
  register,
  useApp,
} from '../api.js';
import { FakeLiveKit } from '../fakes/livekit.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';

interface MemberBody {
  id: string;
  displayName: string;
  role: string;
  isGuest: boolean;
  livekitIdentity: string;
  admittedAt: string | null;
}

interface Person {
  account: Account;
  memberId: string;
  identity: string;
}

/** A live meeting with a host, a co-host, a participant and a guest, all connected. */
interface Cast {
  meeting: MeetingBody;
  room: string;
  host: Person;
  cohost: Person;
  participant: Person;
  guest: Person;
}

let prisma: PrismaClient;
let app: App;
const liveKit = new FakeLiveKit();

async function joinAs(account: Account, code: string): Promise<Person> {
  const response = await call('POST', '/v1/meetings/join', {
    token: account.token,
    body: { code },
  });
  expect(response.statusCode, response.body).toBe(200);
  const body = response.json() as { member: { id: string; livekitIdentity: string } };
  return { account, memberId: body.member.id, identity: body.member.livekitIdentity };
}

async function cast(options: Record<string, unknown> = {}): Promise<Cast> {
  const ana = await register('Ana Host');
  const meeting = await createMeeting(ana, {
    kind: 'instant',
    options: { waitingRoomEnabled: false, ...options },
  });
  const host = await joinAs(ana, meeting.code);
  const cohost = await joinAs(await register('Budi Cohost'), meeting.code);
  const participant = await joinAs(await register('Citra Peserta'), meeting.code);
  const tamu = await joinAs(await guest('Tamu Rapat'), meeting.code);
  // Set up the co-host directly, so these tests do not depend on the endpoint under test.
  await prisma.meetingMember.update({ where: { id: cohost.memberId }, data: { role: 'cohost' } });
  const room = `mtg_${meeting.id}`;
  for (const person of [host, cohost, participant, tamu]) {
    liveKit.join(room, person.identity, ['microphone', 'camera']);
  }
  return { meeting, room, host, cohost, participant, guest: tamu };
}

const base = (meeting: MeetingBody) => `/v1/meetings/${meeting.id}`;

const mute = (by: Person, c: Cast, target: Person, source = 'microphone') =>
  call('POST', `${base(c.meeting)}/members/${target.memberId}/mute`, {
    token: by.account.token,
    body: { source },
  });

const remove = (by: Person, c: Cast, target: Person) =>
  call('POST', `${base(c.meeting)}/members/${target.memberId}/remove`, { token: by.account.token });

const setRole = (by: Person, c: Cast, target: Person, role: string) =>
  call('PATCH', `${base(c.meeting)}/members/${target.memberId}`, {
    token: by.account.token,
    body: { role },
  });

const transfer = (by: Person, c: Cast, target: Person | string) =>
  call('POST', `${base(c.meeting)}/transfer-host`, {
    token: by.account.token,
    body: { memberId: typeof target === 'string' ? target : target.memberId },
  });

const end = (by: Person, c: Cast) =>
  call('POST', `${base(c.meeting)}/end`, { token: by.account.token });

const listMembers = (by: Person, c: Cast) =>
  call('GET', `${base(c.meeting)}/members`, { token: by.account.token });

async function auditOf(meetingId: string) {
  const rows = await prisma.auditEvent.findMany({ where: { meetingId }, orderBy: { id: 'asc' } });
  return rows.map((row) => ({
    action: row.action,
    actor: row.actorMemberId,
    target: row.targetMemberId,
    data: row.data,
  }));
}

const micOf = (c: Cast, person: Person) =>
  liveKit.tracksOf(c.room, person.identity).find((track) => track.source === 'microphone');

const roleIn = async (memberId: string) =>
  (await prisma.meetingMember.findUniqueOrThrow({ where: { id: memberId } })).role;

beforeAll(async () => {
  prisma = createPrismaClient(testDatabaseUrl());
  app = buildApp(testConfig(), { prisma, liveKit, rateLimiter: { cleanupProbability: 0 } });
  await app.ready();
  useApp(app);
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('GET /v1/meetings/{id}/members', () => {
  it('lists the people in the meeting: host first, then co-hosts, then by arrival', async () => {
    const c = await cast();
    await addMember(prisma, c.meeting.id, await register('Waiting'), { admitted: false });
    await addMember(prisma, c.meeting.id, await register('Removed'), { removed: true });

    for (const caller of [c.host, c.cohost]) {
      const response = await listMembers(caller, c);
      expect(response.statusCode, response.body).toBe(200);
      const items = (response.json() as { items: MemberBody[] }).items;
      expect(items.map((item) => [item.id, item.role, item.isGuest])).toEqual([
        [c.host.memberId, 'host', false],
        [c.cohost.memberId, 'cohost', false],
        [c.participant.memberId, 'participant', false],
        [c.guest.memberId, 'participant', true],
      ]);
      expect(items[2]).toMatchObject({
        displayName: 'Citra Peserta',
        livekitIdentity: c.participant.identity,
      });
      expect(items[2]?.admittedAt).toEqual(expect.any(String));
    }
  });
});

describe('POST /v1/meetings/{id}/members/{memberId}/mute', () => {
  it('mutes the microphone of a participant; LiveKit lets nobody unmute it for them', async () => {
    const c = await cast();
    const response = await mute(c.host, c, c.participant);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ tracksMuted: 1 });
    expect(micOf(c, c.participant)?.muted).toBe(true);
    expect(
      liveKit.tracksOf(c.room, c.participant.identity).find((t) => t.source === 'camera')?.muted,
    ).toBe(false);
    expect(await auditOf(c.meeting.id)).toEqual([
      {
        action: 'participant.muted',
        actor: c.host.memberId,
        target: c.participant.memberId,
        data: { source: 'microphone', tracks: 1 },
      },
    ]);
  });

  it('mutes the camera; muting again finds nothing to mute', async () => {
    const c = await cast();
    expect((await mute(c.cohost, c, c.guest, 'camera')).json()).toEqual({ tracksMuted: 1 });
    expect((await mute(c.cohost, c, c.guest, 'camera')).json()).toEqual({ tracksMuted: 0 });
  });

  it('answers 0 for someone who is not connected', async () => {
    const c = await cast();
    liveKit.connected.set(c.room, [c.host.identity]);
    expect((await mute(c.host, c, c.participant)).json()).toEqual({ tracksMuted: 0 });
  });

  it('nobody can mute the host; co-hosts cannot mute co-hosts; nobody targets themselves', async () => {
    const c = await cast();
    const second = await joinAs(await register('Dewi Cohost'), c.meeting.code);
    await prisma.meetingMember.update({ where: { id: second.memberId }, data: { role: 'cohost' } });

    expectProblem(await mute(c.cohost, c, c.host), 403, 'FORBIDDEN');
    expectProblem(await mute(c.cohost, c, second), 403, 'FORBIDDEN');
    expectProblem(await mute(c.cohost, c, c.cohost), 403, 'FORBIDDEN');
    expectProblem(await mute(c.host, c, c.host), 403, 'FORBIDDEN');
    // The host may mute a co-host.
    expect((await mute(c.host, c, c.cohost)).json()).toEqual({ tracksMuted: 1 });
    expect(micOf(c, c.host)?.muted).toBe(false);
  });

  it('only members in this meeting can be targeted', async () => {
    const c = await cast();
    const other = await cast();
    const waiting = await addMember(prisma, c.meeting.id, await register('W'), { admitted: false });
    const outsider = { ...other.participant };
    const waitingPerson = { ...c.participant, memberId: waiting.id };

    expectProblem(await mute(c.host, c, outsider), 404, 'NOT_FOUND');
    expectProblem(await mute(c.host, c, waitingPerson), 404, 'NOT_FOUND');
    expectProblem(
      await mute(c.host, c, { ...c.participant, memberId: uuidv7() }),
      404,
      'NOT_FOUND',
    );
    expectProblem(await mute(c.host, c, { ...c.participant, memberId: 'nope' }), 404, 'NOT_FOUND');
    expect(micOf(other, other.participant)?.muted).toBe(false);
  });

  it('refuses an unknown source', async () => {
    const c = await cast();
    const response = await mute(c.host, c, c.participant, 'screen_share');
    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(fieldErrors(response)).toEqual(['source']);
  });

  it('answers 503 when LiveKit is down and writes nothing', async () => {
    const c = await cast();
    liveKit.down = true;
    const response = await mute(c.host, c, c.participant);
    liveKit.down = false;
    expectProblem(response, 503, 'LIVEKIT_UNAVAILABLE');
    expect(await auditOf(c.meeting.id)).toEqual([]);
  });
});

describe('POST /v1/meetings/{id}/mute-all', () => {
  it("mutes every participant's microphone, guests included; hosts and co-hosts keep theirs", async () => {
    const c = await cast();
    const response = await call('POST', `${base(c.meeting)}/mute-all`, {
      token: c.cohost.account.token,
      body: { source: 'microphone' },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ participantsMuted: 2 });
    expect(micOf(c, c.participant)?.muted).toBe(true);
    expect(micOf(c, c.guest)?.muted).toBe(true);
    expect(micOf(c, c.host)?.muted).toBe(false);
    expect(micOf(c, c.cohost)?.muted).toBe(false);
    const cameras = liveKit
      .tracksOf(c.room, c.participant.identity)
      .filter((track) => track.source === 'camera');
    expect(cameras.every((track) => !track.muted)).toBe(true);
    expect(await auditOf(c.meeting.id)).toEqual([
      {
        action: 'participants.muted_all',
        actor: c.cohost.memberId,
        target: null,
        data: { source: 'microphone', participants: 2 },
      },
    ]);
  });

  it('is for microphones only', async () => {
    const c = await cast();
    const response = await call('POST', `${base(c.meeting)}/mute-all`, {
      token: c.host.account.token,
      body: { source: 'camera' },
    });
    expectProblem(response, 400, 'VALIDATION_FAILED');
  });
});

describe('POST /v1/meetings/{id}/members/{memberId}/ask-unmute', () => {
  it('sends a prompt to that participant only and unmutes nothing', async () => {
    const c = await cast();
    await mute(c.host, c, c.participant);
    const response = await call(
      'POST',
      `${base(c.meeting)}/members/${c.participant.memberId}/ask-unmute`,
      { token: c.cohost.account.token, body: { source: 'microphone' } },
    );
    expect(response.statusCode, response.body).toBe(204);
    expect(liveKit.messagesFor(c.room).filter((m) => m.topic === 'meetly.control')).toEqual([
      {
        roomName: c.room,
        topic: 'meetly.control',
        payload: { type: 'ask_unmute', source: 'microphone' },
        to: [c.participant.identity],
      },
    ]);
    expect(micOf(c, c.participant)?.muted).toBe(true);
    expect((await auditOf(c.meeting.id)).at(-1)).toEqual({
      action: 'participant.asked_to_unmute',
      actor: c.cohost.memberId,
      target: c.participant.memberId,
      data: { source: 'microphone' },
    });
  });

  it('follows the same targeting rules as mute', async () => {
    const c = await cast();
    const ask = (by: Person, target: Person) =>
      call('POST', `${base(c.meeting)}/members/${target.memberId}/ask-unmute`, {
        token: by.account.token,
        body: { source: 'camera' },
      });
    expectProblem(await ask(c.cohost, c.host), 403, 'FORBIDDEN');
    expectProblem(await ask(c.host, c.host), 403, 'FORBIDDEN');
    expect((await ask(c.host, c.cohost)).statusCode).toBe(204);
  });
});

describe('POST /v1/meetings/{id}/members/{memberId}/remove', () => {
  it('disconnects the participant and blocks rejoining (FR-HOST-04)', async () => {
    const c = await cast();
    const response = await remove(c.host, c, c.participant);
    expect(response.statusCode, response.body).toBe(204);
    expect(liveKit.removed).toContainEqual({ roomName: c.room, identity: c.participant.identity });
    expect(liveKit.isConnected(c.room, c.participant.identity)).toBe(false);

    const tokensBefore = liveKit.tokensFor(c.participant.identity).length;
    const again = await call('POST', '/v1/meetings/join', {
      token: c.participant.account.token,
      body: { code: c.meeting.code },
    });
    expectProblem(again, 403, 'REMOVED_FROM_MEETING');
    expectProblem(
      await call('POST', `${base(c.meeting)}/rejoin`, { token: c.participant.account.token }),
      403,
      'REMOVED_FROM_MEETING',
    );
    expect(liveKit.tokensFor(c.participant.identity)).toHaveLength(tokensBefore);

    const members = (await listMembers(c.host, c)).json() as { items: MemberBody[] };
    expect(members.items.map((m) => m.id)).not.toContain(c.participant.memberId);
    const row = await prisma.meetingMember.findUniqueOrThrow({
      where: { id: c.participant.memberId },
    });
    expect(row.removedAt).not.toBeNull();
    expect(row.removedByMemberId).toBe(c.host.memberId);
    expect(await auditOf(c.meeting.id)).toEqual([
      {
        action: 'participant.removed',
        actor: c.host.memberId,
        target: c.participant.memberId,
        data: {},
      },
    ]);
  });

  it('co-hosts can remove guests and participants, not co-hosts or the host', async () => {
    const c = await cast();
    expect((await remove(c.cohost, c, c.guest)).statusCode).toBe(204);
    expectProblem(await remove(c.cohost, c, c.host), 403, 'FORBIDDEN');
    expectProblem(await remove(c.cohost, c, c.cohost), 403, 'FORBIDDEN');
    expect((await remove(c.host, c, c.cohost)).statusCode).toBe(204);
    // A removed co-host loses host controls with the membership.
    expectProblem(await listMembers(c.cohost, c), 404, 'NOT_FOUND');
  });

  it('is safe to repeat when LiveKit failed: the block stays, the second call disconnects', async () => {
    const c = await cast();
    liveKit.down = true;
    expectProblem(await remove(c.host, c, c.participant), 503, 'LIVEKIT_UNAVAILABLE');
    liveKit.down = false;
    // Already blocked in the database, although still connected.
    expectProblem(
      await call('POST', `${base(c.meeting)}/rejoin`, { token: c.participant.account.token }),
      403,
      'REMOVED_FROM_MEETING',
    );
    expect(liveKit.isConnected(c.room, c.participant.identity)).toBe(true);

    expect((await remove(c.host, c, c.participant)).statusCode).toBe(204);
    expect(liveKit.isConnected(c.room, c.participant.identity)).toBe(false);
    expect((await auditOf(c.meeting.id)).map((row) => row.action)).toEqual(['participant.removed']);
  });
});

describe('PATCH /v1/meetings/{id}/members/{memberId}', () => {
  it('makes a participant co-host: the badge changes in the room, and so do their rights', async () => {
    const c = await cast();
    expectProblem(await listMembers(c.participant, c), 403, 'FORBIDDEN');

    const response = await setRole(c.host, c, c.participant, 'cohost');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ id: c.participant.memberId, role: 'cohost' });
    expect(liveKit.attributeUpdates).toContainEqual({
      roomName: c.room,
      identity: c.participant.identity,
      attributes: { role: 'cohost' },
    });
    expect((await listMembers(c.participant, c)).statusCode).toBe(200);
    expect((await mute(c.participant, c, c.guest)).statusCode).toBe(200);

    const back = await setRole(c.host, c, c.participant, 'participant');
    expect(back.json()).toMatchObject({ role: 'participant' });
    expectProblem(await listMembers(c.participant, c), 403, 'FORBIDDEN');
    expect(
      (await auditOf(c.meeting.id)).filter((row) => row.action === 'member.role_changed'),
    ).toEqual([
      {
        action: 'member.role_changed',
        actor: c.host.memberId,
        target: c.participant.memberId,
        data: { from: 'participant', to: 'cohost' },
      },
      {
        action: 'member.role_changed',
        actor: c.host.memberId,
        target: c.participant.memberId,
        data: { from: 'cohost', to: 'participant' },
      },
    ]);
  });

  it('a guest cannot be co-host', async () => {
    const c = await cast();
    expectProblem(await setRole(c.host, c, c.guest, 'cohost'), 403, 'FORBIDDEN');
    expect(await roleIn(c.guest.memberId)).toBe('participant');
  });

  it('only the host can change roles; nobody can set "host" this way', async () => {
    const c = await cast();
    expectProblem(await setRole(c.cohost, c, c.participant, 'cohost'), 403, 'FORBIDDEN');
    expectProblem(await setRole(c.host, c, c.host, 'participant'), 403, 'FORBIDDEN');
    const response = await setRole(c.host, c, c.participant, 'host');
    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(fieldErrors(response)).toEqual(['role']);
    expect(await roleIn(c.participant.memberId)).toBe('participant');
  });

  it('setting the role a member already has changes nothing and writes no audit row', async () => {
    const c = await cast();
    const response = await setRole(c.host, c, c.cohost, 'cohost');
    expect(response.json()).toMatchObject({ role: 'cohost' });
    expect(await auditOf(c.meeting.id)).toEqual([]);
  });

  it('the role changes even when LiveKit is down (the badge is best effort)', async () => {
    const c = await cast();
    liveKit.down = true;
    const response = await setRole(c.host, c, c.participant, 'cohost');
    liveKit.down = false;
    expect(response.statusCode).toBe(200);
    expect(await roleIn(c.participant.memberId)).toBe('cohost');
  });
});

describe('POST /v1/meetings/{id}/transfer-host', () => {
  it('makes the target host and the caller co-host (FR-HOST-06)', async () => {
    const c = await cast();
    const response = await transfer(c.host, c, c.participant);
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as { host: MemberBody; previousHost: MemberBody };
    expect(body.host).toMatchObject({ id: c.participant.memberId, role: 'host' });
    expect(body.previousHost).toMatchObject({ id: c.host.memberId, role: 'cohost' });

    const hosts = await prisma.meetingMember.findMany({
      where: { meetingId: c.meeting.id, role: 'host' },
    });
    expect(hosts.map((h) => h.id)).toEqual([c.participant.memberId]);
    const meeting = await call('GET', base(c.meeting), { token: c.host.account.token });
    expect(meeting.json()).toMatchObject({
      host: { displayName: 'Citra Peserta' },
      myRole: 'cohost',
    });
    expect(liveKit.attributeUpdates).toEqual(
      expect.arrayContaining([
        { roomName: c.room, identity: c.participant.identity, attributes: { role: 'host' } },
        { roomName: c.room, identity: c.host.identity, attributes: { role: 'cohost' } },
      ]),
    );
    expect((await auditOf(c.meeting.id)).at(-1)).toEqual({
      action: 'meeting.host_transferred',
      actor: c.host.memberId,
      target: c.participant.memberId,
      data: {},
    });

    // The former host keeps co-host controls but loses host-only ones.
    expectProblem(await end(c.host, c), 403, 'FORBIDDEN');
    expectProblem(await transfer(c.host, c, c.host), 403, 'FORBIDDEN');
    expect((await mute(c.host, c, c.guest)).statusCode).toBe(200);
  });

  it('refuses guests, the caller, people not in the meeting and co-host callers', async () => {
    const c = await cast();
    const waiting = await addMember(prisma, c.meeting.id, await register('W'), { admitted: false });
    expectProblem(await transfer(c.host, c, c.guest), 403, 'FORBIDDEN');
    expectProblem(await transfer(c.host, c, c.host), 403, 'FORBIDDEN');
    expectProblem(await transfer(c.host, c, waiting.id), 404, 'NOT_FOUND');
    expectProblem(await transfer(c.host, c, 'not-a-uuid'), 404, 'NOT_FOUND');
    expectProblem(await transfer(c.cohost, c, c.participant), 403, 'FORBIDDEN');
    expect(await roleIn(c.host.memberId)).toBe('host');
  });
});

describe('POST /v1/meetings/{id}/end', () => {
  it('ends the meeting for everyone: status ended, LiveKit room deleted, no more joins', async () => {
    const c = await cast();
    await prisma.meeting.update({
      where: { id: c.meeting.id },
      data: { waitingRoomEnabled: true },
    });
    const late = await guest('Late');
    const waiting = await call('POST', '/v1/meetings/join', {
      token: late.token,
      body: { code: c.meeting.code },
    });
    expect(waiting.statusCode).toBe(202);
    const requestId = (waiting.json() as { joinRequest: { id: string } }).joinRequest.id;

    const response = await end(c.host, c);
    expect(response.statusCode, response.body).toBe(204);
    expect(liveKit.deletedRooms).toContain(c.room);
    const meeting = (await call('GET', base(c.meeting), { token: c.host.account.token })).json();
    expect(meeting).toMatchObject({ status: 'ended', endedAt: expect.any(String) });
    expect((await prisma.joinRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe(
      'expired',
    );
    expectProblem(
      await call('POST', '/v1/meetings/join', {
        token: c.participant.account.token,
        body: { code: c.meeting.code },
      }),
      410,
      'MEETING_ENDED',
    );
    expectProblem(await mute(c.host, c, c.participant), 410, 'MEETING_ENDED');

    // Repeating it deletes the room again (after a LiveKit failure) and writes nothing new.
    expect((await end(c.host, c)).statusCode).toBe(204);
    expect(liveKit.deletedRooms.filter((room) => room === c.room)).toHaveLength(2);
    expect((await auditOf(c.meeting.id)).filter((row) => row.action === 'meeting.ended')).toEqual([
      { action: 'meeting.ended', actor: c.host.memberId, target: null, data: {} },
    ]);
  });

  it('only the host can end it; a cancelled meeting cannot be ended', async () => {
    const c = await cast();
    expectProblem(await end(c.cohost, c), 403, 'FORBIDDEN');
    expectProblem(await end(c.participant, c), 403, 'FORBIDDEN');
    await prisma.meeting.update({ where: { id: c.meeting.id }, data: { status: 'cancelled' } });
    expectProblem(await end(c.host, c), 410, 'MEETING_ENDED');
  });

  it('when LiveKit fails the meeting is already ended (no new tokens); repeating finishes it', async () => {
    const c = await cast();
    liveKit.down = true;
    expectProblem(await end(c.host, c), 503, 'LIVEKIT_UNAVAILABLE');
    liveKit.down = false;
    expect((await prisma.meeting.findUniqueOrThrow({ where: { id: c.meeting.id } })).status).toBe(
      'ended',
    );
    expect((await end(c.host, c)).statusCode).toBe(204);
    expect(liveKit.deletedRooms).toContain(c.room);
  });
});

describe('locking is audited (PATCH /v1/meetings/{id})', () => {
  it('writes meeting.locked and meeting.unlocked, only when the value changes', async () => {
    const c = await cast();
    const lock = (by: Person, locked: boolean) =>
      call('PATCH', base(c.meeting), { token: by.account.token, body: { options: { locked } } });
    expect((await lock(c.cohost, true)).statusCode).toBe(200);
    expect((await lock(c.cohost, true)).statusCode).toBe(200);
    expect((await lock(c.host, false)).statusCode).toBe(200);
    expectProblem(await lock(c.participant, true), 403, 'FORBIDDEN');
    expect(await auditOf(c.meeting.id)).toEqual([
      { action: 'meeting.locked', actor: c.cohost.memberId, target: null, data: {} },
      { action: 'meeting.unlocked', actor: c.host.memberId, target: null, data: {} },
    ]);
  });
});

describe('FR-HOST-09: every host endpoint refuses participants, guests and outsiders', () => {
  /** Each host endpoint, aimed at the participant where it needs a target. */
  const endpoints = (c: Cast) => {
    const m = base(c.meeting);
    const target = c.participant.memberId;
    return [
      { name: 'list members', method: 'GET', url: `${m}/members` },
      {
        name: 'mute',
        method: 'POST',
        url: `${m}/members/${target}/mute`,
        body: { source: 'camera' },
      },
      { name: 'mute all', method: 'POST', url: `${m}/mute-all`, body: { source: 'microphone' } },
      {
        name: 'ask to unmute',
        method: 'POST',
        url: `${m}/members/${target}/ask-unmute`,
        body: { source: 'microphone' },
      },
      { name: 'remove', method: 'POST', url: `${m}/members/${target}/remove` },
      {
        name: 'change role',
        method: 'PATCH',
        url: `${m}/members/${target}`,
        body: { role: 'cohost' },
        hostOnly: true,
      },
      {
        name: 'transfer host',
        method: 'POST',
        url: `${m}/transfer-host`,
        body: { memberId: target },
        hostOnly: true,
      },
      { name: 'end', method: 'POST', url: `${m}/end`, hostOnly: true },
      { name: 'lock', method: 'PATCH', url: m, body: { options: { locked: true } } },
      { name: 'waiting list', method: 'GET', url: `${m}/join-requests` },
      { name: 'admit all', method: 'POST', url: `${m}/join-requests/admit-all` },
      { name: 'admit', method: 'POST', url: `${m}/join-requests/${uuidv7()}/admit` },
      { name: 'deny', method: 'POST', url: `${m}/join-requests/${uuidv7()}/deny` },
    ] as const;
  };

  it('answers 403 to participants and guests, 404 to outsiders, 401 without a token', async () => {
    const c = await cast();
    const outsider = await register('Orang Luar');
    // A participant and a guest who are in the meeting, distinct from the target.
    const other = await joinAs(await register('Eko Peserta'), c.meeting.code);

    for (const endpoint of endpoints(c)) {
      const send = (token?: string) =>
        call(endpoint.method, endpoint.url, {
          ...(token ? { token } : {}),
          ...('body' in endpoint ? { body: endpoint.body } : {}),
        });
      const label = `${endpoint.name}`;
      expect((await send(other.account.token)).statusCode, `${label}: participant`).toBe(403);
      expect((await send(c.guest.account.token)).statusCode, `${label}: guest`).toBe(403);
      expect((await send(outsider.token)).statusCode, `${label}: outsider`).toBe(404);
      expect((await send()).statusCode, `${label}: no token`).toBe(401);
      if ('hostOnly' in endpoint) {
        expect((await send(c.cohost.account.token)).statusCode, `${label}: co-host`).toBe(403);
      }
    }

    // Nothing happened.
    const meeting = await prisma.meeting.findUniqueOrThrow({ where: { id: c.meeting.id } });
    expect(meeting).toMatchObject({ status: 'upcoming', locked: false });
    expect(await roleIn(c.participant.memberId)).toBe('participant');
    expect(await roleIn(c.host.memberId)).toBe('host');
    expect(micOf(c, c.participant)?.muted).toBe(false);
    expect(liveKit.isConnected(c.room, c.participant.identity)).toBe(true);
    expect(await auditOf(c.meeting.id)).toEqual([]);
  });
});

describe('host controls on a server without LiveKit', () => {
  it('removing and ending still work: nobody can be connected without LiveKit', async () => {
    const plain = buildApp(testConfig({ liveKit: null }), { prisma });
    await plain.ready();
    try {
      const ana = await register('Ana Host');
      const meeting = await createMeeting(ana, { kind: 'instant' });
      const budi = await register('Budi');
      const member = await addMember(prisma, meeting.id, budi);
      const send = (method: 'POST', url: string, body?: unknown) =>
        call(method, url, { token: ana.token, ...(body ? { body } : {}) }, plain);

      expect(
        (
          await send('POST', `/v1/meetings/${meeting.id}/members/${member.id}/mute`, {
            source: 'microphone',
          })
        ).json(),
      ).toEqual({ tracksMuted: 0 });
      expect(
        (await send('POST', `/v1/meetings/${meeting.id}/members/${member.id}/remove`)).statusCode,
      ).toBe(204);
      expect((await send('POST', `/v1/meetings/${meeting.id}/end`)).statusCode).toBe(204);
      expect((await prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } })).status).toBe(
        'ended',
      );
    } finally {
      await plain.close();
    }
  });
});
