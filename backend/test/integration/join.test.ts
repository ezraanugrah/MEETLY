import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, buildApp } from '../../src/app.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { uuidv7 } from '../../src/lib/uuid.js';
import {
  type Account,
  addMember as addMemberRow,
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

interface JoinRequestBody {
  id: string;
  status: string;
  displayName: string;
  isGuest: boolean;
  createdAt: string;
  expiresAt: string;
}

interface AdmittedBody {
  status: 'admitted';
  meeting: { id: string; code: string; title: string; options: Record<string, boolean> };
  member: { id: string; role: string; livekitIdentity: string };
  livekit: { url: string; token: string; expiresAt: string };
}

interface WaitingBody {
  status: 'waiting';
  meeting: { id: string; title: string };
  joinRequest: JoinRequestBody;
  pollAfterMs: number;
}

let prisma: PrismaClient;
let app: App;
const liveKit = new FakeLiveKit();

const addMember = (
  meetingId: string,
  account: Account | null,
  options?: Parameters<typeof addMemberRow>[3],
) => addMemberRow(prisma, meetingId, account, options);

const join = (account: Account, code: string, extra: Record<string, unknown> = {}) =>
  call('POST', '/v1/meetings/join', { token: account.token, body: { code, ...extra } });

const poll = (account: Account, requestId: string) =>
  call('GET', `/v1/join-requests/${requestId}`, { token: account.token });

const lobby = (account: Account, meetingId: string, action = '') =>
  call(action ? 'POST' : 'GET', `/v1/meetings/${meetingId}/join-requests${action}`, {
    token: account.token,
  });

async function waitInLobby(account: Account, code: string, extra = {}): Promise<WaitingBody> {
  const response = await join(account, code, extra);
  expect(response.statusCode, response.body).toBe(202);
  return response.json() as WaitingBody;
}

async function joinNow(account: Account, code: string, extra = {}): Promise<AdmittedBody> {
  const response = await join(account, code, extra);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as AdmittedBody;
}

const openMeeting = (host: Account, options: Record<string, unknown> = {}) =>
  createMeeting(host, { kind: 'instant', options: { waitingRoomEnabled: false, ...options } });

const roomOf = (meeting: MeetingBody) => `mtg_${meeting.id}`;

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

describe('POST /v1/meetings/join — admitted', () => {
  it('lets the host in at once, with a LiveKit token for their member identity', async () => {
    const ana = await register('Ana Putri');
    const meeting = await createMeeting(ana); // waiting room on: the host skips it
    const body = await joinNow(ana, meeting.code);

    expect(body.meeting).toEqual({
      id: meeting.id,
      code: meeting.code,
      title: meeting.title,
      options: { muteOnEntry: false, allowScreenShare: true },
    });
    expect(body.member.role).toBe('host');
    expect(body.member.livekitIdentity).toBe(`m_${body.member.id}`);
    expect(body.livekit.token).toBe(`token-for-m_${body.member.id}`);
    expect(liveKit.tokensFor(body.member.livekitIdentity)).toEqual([
      {
        roomName: roomOf(meeting),
        identity: `m_${body.member.id}`,
        name: 'Ana Putri',
        attributes: { role: 'host', memberId: body.member.id, guest: 'false' },
        allowScreenShare: true,
      },
    ]);
    expect(liveKit.rooms.get(roomOf(meeting))).toEqual({
      maxParticipants: 10,
      emptyTimeoutSeconds: 300,
      departureTimeoutSeconds: 120,
    });
    const member = await prisma.meetingMember.findUniqueOrThrow({ where: { id: body.member.id } });
    expect(member.admittedAt).not.toBeNull();
  });

  it('admits a signed-in user directly when the waiting room is off, under their name', async () => {
    const ana = await register();
    const budi = await register('Budi Santoso');
    const meeting = await openMeeting(ana, { allowScreenShare: false, muteOnEntry: true });
    const body = await joinNow(
      budi,
      `${meeting.code.slice(0, 3)}-${meeting.code.slice(3, 6)}-${meeting.code.slice(6)}`,
    );
    expect(body.member.role).toBe('participant');
    expect(body.meeting.options).toEqual({ muteOnEntry: true, allowScreenShare: false });
    const [token] = liveKit.tokensFor(body.member.livekitIdentity);
    expect(token).toMatchObject({ name: 'Budi Santoso', allowScreenShare: false });

    const carla = await register('Carla');
    const named = await joinNow(carla, meeting.code, { displayName: 'Carla (Jakarta)' });
    expect(liveKit.tokensFor(named.member.livekitIdentity)[0]?.name).toBe('Carla (Jakarta)');
  });

  it('lets guests join with a name only; the guest name wins over displayName', async () => {
    const ana = await register();
    const visitor = await guest('Tamu Rapat');
    const meeting = await openMeeting(ana);
    const body = await joinNow(visitor, meeting.code, { displayName: 'Someone Else' });
    const [token] = liveKit.tokensFor(body.member.livekitIdentity);
    expect(token).toMatchObject({
      name: 'Tamu Rapat',
      attributes: { role: 'participant', memberId: body.member.id, guest: 'true' },
    });
    const member = await prisma.meetingMember.findUniqueOrThrow({ where: { id: body.member.id } });
    expect(member).toMatchObject({ guestSessionId: visitor.id, userId: null });
  });

  it('reuses the membership on a repeated join', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await openMeeting(ana);
    const first = await joinNow(budi, meeting.code);
    const second = await joinNow(budi, meeting.code);
    expect(second.member.id).toBe(first.member.id);
    const parallel = await Promise.all([1, 2, 3, 4].map(() => join(budi, meeting.code)));
    expect(new Set(parallel.map((r) => (r.json() as AdmittedBody).member.id))).toEqual(
      new Set([first.member.id]),
    );
    expect(await prisma.meetingMember.count({ where: { meetingId: meeting.id } })).toBe(2);
  });
});

describe('POST /v1/meetings/join — refusals, in the order of API §6', () => {
  it('1: unknown or malformed IDs, ended and cancelled meetings', async () => {
    const ana = await register();
    let unknown = 1_000_000_000;
    while (await prisma.meeting.findUnique({ where: { code: String(unknown) } })) unknown++;
    expectProblem(await join(ana, String(unknown)), 404, 'MEETING_NOT_FOUND');
    const malformed = await join(ana, '0123456789');
    expectProblem(malformed, 400, 'VALIDATION_FAILED');
    expect(fieldErrors(malformed)).toEqual(['code']);

    const ended = await createMeeting(ana);
    await prisma.meeting.update({
      where: { id: ended.id },
      data: { status: 'ended', endedAt: new Date() },
    });
    expectProblem(await join(ana, ended.code), 410, 'MEETING_ENDED');
    const cancelled = await createMeeting(ana);
    await call('POST', `/v1/meetings/${cancelled.id}/cancel`, { token: ana.token });
    expectProblem(await join(ana, cancelled.code), 410, 'MEETING_ENDED');
  });

  it('2: removed members cannot come back, whatever else is true', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await openMeeting(ana);
    await addMember(meeting.id, budi, { removed: true });
    expectProblem(await join(budi, meeting.code), 403, 'REMOVED_FROM_MEETING');
    expectProblem(
      await call('POST', `/v1/meetings/${meeting.id}/rejoin`, { token: budi.token }),
      403,
      'REMOVED_FROM_MEETING',
    );
  });

  it('4: a locked meeting refuses new people, but not admitted members (FR-HOST-07)', async () => {
    const ana = await register();
    const inside = await register('Inside');
    const outside = await register('Outside');
    const meeting = await openMeeting(ana, { password: 'rahasia' });
    await joinNow(inside, meeting.code, { password: 'rahasia' });
    await call('PATCH', `/v1/meetings/${meeting.id}`, {
      token: ana.token,
      body: { options: { locked: true } },
    });

    // Lock is checked before the password.
    expectProblem(await join(outside, meeting.code, { password: 'salah' }), 423, 'MEETING_LOCKED');
    expect((await join(inside, meeting.code)).statusCode).toBe(200);
    expect((await join(ana, meeting.code)).statusCode).toBe(200);
    expect(
      (await call('POST', `/v1/meetings/${meeting.id}/rejoin`, { token: inside.token })).statusCode,
    ).toBe(200);
  });

  it('5: the meeting password; the host never needs it (FR-PASS-01)', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await openMeeting(ana, { password: 'rahasia' });

    const missing = await join(budi, meeting.code);
    expectProblem(missing, 401, 'PASSWORD_REQUIRED');
    // Not an access-token problem: the app must not refresh its session.
    expect(missing.headers['www-authenticate']).toBeUndefined();
    expectProblem(await join(budi, meeting.code, { password: 'Rahasia' }), 401, 'PASSWORD_INVALID');
    expect((await join(budi, meeting.code, { password: 'rahasia' })).statusCode).toBe(200);
    expect((await join(ana, meeting.code)).statusCode).toBe(200);
  });

  it('5: five wrong passwords in 15 minutes block that caller, even with the right one', async () => {
    const ana = await register();
    const guesser = await register('Guesser');
    const other = await register('Other');
    const meeting = await openMeeting(ana, { password: 'rahasia' });

    for (let i = 0; i < 3; i++) {
      expectProblem(await join(guesser, meeting.code), 401, 'PASSWORD_REQUIRED'); // not counted
    }
    for (let i = 1; i <= 5; i++) {
      expectProblem(
        await join(guesser, meeting.code, { password: `tebakan-${i}` }),
        401,
        'PASSWORD_INVALID',
      );
    }
    const blocked = await join(guesser, meeting.code, { password: 'rahasia' });
    expectProblem(blocked, 429, 'RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // Per caller and meeting: someone else is not affected.
    expect((await join(other, meeting.code, { password: 'rahasia' })).statusCode).toBe(200);
  });

  it('6: the waiting room holds new people and tells the host and co-hosts (FR-WAIT-01)', async () => {
    const ana = await register();
    const cohost = await register('Co Host');
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    const host = await joinNow(ana, meeting.code);
    const co = await addMember(meeting.id, cohost, { role: 'cohost' });

    const waiting = await waitInLobby(budi, meeting.code);
    expect(waiting).toMatchObject({
      status: 'waiting',
      meeting: { id: meeting.id, title: meeting.title },
      joinRequest: { status: 'pending', displayName: 'Budi', isGuest: false },
      pollAfterMs: 2000,
    });
    const minutes = (Date.parse(waiting.joinRequest.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(9.9);
    expect(minutes).toBeLessThanOrEqual(10);
    // No media while waiting: no token for the waiting member.
    const waitingMember = await prisma.meetingMember.findFirstOrThrow({
      where: { meetingId: meeting.id, userId: budi.id },
    });
    expect(waitingMember.admittedAt).toBeNull();
    expect(liveKit.tokensFor(waitingMember.livekitIdentity)).toEqual([]);

    // Asking again reuses the request; hosts are told once.
    const again = await waitInLobby(budi, meeting.code);
    expect(again.joinRequest.id).toBe(waiting.joinRequest.id);
    const notices = liveKit.messagesFor(roomOf(meeting));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      topic: 'meetly.lobby',
      payload: { type: 'join_request.created', joinRequest: { id: waiting.joinRequest.id } },
    });
    expect(new Set(notices[0]?.to)).toEqual(
      new Set([host.member.livekitIdentity, co.livekitIdentity]),
    );
  });

  it('6: parallel joins while waiting share one membership and one request', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    const responses = await Promise.all([1, 2, 3, 4, 5].map(() => join(budi, meeting.code)));
    expect(responses.map((r) => r.statusCode)).toEqual([202, 202, 202, 202, 202]);
    const ids = new Set(responses.map((r) => (r.json() as WaitingBody).joinRequest.id));
    expect(ids.size).toBe(1);
    expect(await prisma.joinRequest.count({ where: { meetingId: meeting.id } })).toBe(1);
  });

  it('7: the 11th person gets MEETING_FULL; a reconnecting member does not count twice (FR-MEET-06)', async () => {
    const ana = await register();
    const late = await register('Late');
    const meeting = await openMeeting(ana);
    const host = await joinNow(ana, meeting.code);
    const others = Array.from({ length: 9 }, () => `m_${uuidv7()}`);
    liveKit.connected.set(roomOf(meeting), [host.member.livekitIdentity, ...others]);

    const full = await join(late, meeting.code);
    expectProblem(full, 409, 'MEETING_FULL');
    expect((full.json() as { maxParticipants: number }).maxParticipants).toBe(10);
    expect((await join(ana, meeting.code)).statusCode).toBe(200);
    expect(
      (await call('POST', `/v1/meetings/${meeting.id}/rejoin`, { token: ana.token })).statusCode,
    ).toBe(200);
  });

  it('8: LiveKit down means 503 LIVEKIT_UNAVAILABLE, and the member is not marked admitted', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await openMeeting(ana);
    liveKit.down = true;
    try {
      const response = await join(budi, meeting.code);
      expectProblem(response, 503, 'LIVEKIT_UNAVAILABLE');
      expect(response.headers['retry-after']).toBe('5');
    } finally {
      liveKit.down = false;
    }
    const member = await prisma.meetingMember.findFirstOrThrow({
      where: { meetingId: meeting.id, userId: budi.id },
    });
    expect(member.admittedAt).toBeNull();
  });

  it('a waiting-room notice that fails does not fail the join', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    await joinNow(ana, meeting.code);
    liveKit.down = true;
    try {
      expect((await join(budi, meeting.code)).statusCode).toBe(202);
    } finally {
      liveKit.down = false;
    }
  });

  it('is limited to 30 joins a minute per account or guest', async () => {
    const fixed = new Date('2026-12-04T09:00:30Z');
    const limited = buildApp(testConfig(), {
      prisma,
      liveKit,
      rateLimiter: { cleanupProbability: 0, now: () => fixed },
    });
    await limited.ready();
    try {
      const ana = await register();
      const visitor = await guest();
      const meeting = await openMeeting(ana);
      for (let i = 0; i < 30; i++) {
        const ok = await call(
          'POST',
          '/v1/meetings/join',
          { token: visitor.token, body: { code: meeting.code } },
          limited,
        );
        expect(ok.statusCode).toBe(200);
      }
      const blocked = await call(
        'POST',
        '/v1/meetings/join',
        { token: visitor.token, body: { code: meeting.code } },
        limited,
      );
      expectProblem(blocked, 429, 'RATE_LIMITED');
      expect(blocked.headers['retry-after']).toBe('30');
    } finally {
      await limited.close();
    }
  });
});

describe('waiting room, as the person waiting (GET/DELETE /v1/join-requests/:id)', () => {
  it('polls pending, then gets connection details once a host admits (FR-WAIT-02)', async () => {
    const ana = await register();
    const visitor = await guest('Tamu');
    const meeting = await createMeeting(ana);
    const waiting = await waitInLobby(visitor, meeting.code);

    const pending = await poll(visitor, waiting.joinRequest.id);
    expect(pending.json()).toEqual({ joinRequest: waiting.joinRequest, pollAfterMs: 2000 });

    const admit = await lobby(ana, meeting.id, `/${waiting.joinRequest.id}/admit`);
    expect(admit.statusCode).toBe(200);
    expect((admit.json() as { joinRequest: JoinRequestBody }).joinRequest.status).toBe('admitted');

    const admitted = await poll(visitor, waiting.joinRequest.id);
    const body = admitted.json() as AdmittedBody & { joinRequest: JoinRequestBody };
    expect(body.joinRequest.status).toBe('admitted');
    expect(body.member.role).toBe('participant');
    expect(body.livekit.token).toBe(`token-for-${body.member.livekitIdentity}`);
    expect(body.meeting.id).toBe(meeting.id);

    // Admitted once: later joins go straight in, even with the waiting room still on.
    expect((await join(visitor, meeting.code)).statusCode).toBe(200);
  });

  it('shows a denial, refuses asking again for 5 minutes, then allows a new request', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    const waiting = await waitInLobby(budi, meeting.code);
    const deny = await lobby(ana, meeting.id, `/${waiting.joinRequest.id}/deny`);
    expect((deny.json() as { joinRequest: JoinRequestBody }).joinRequest.status).toBe('denied');

    const denied = await poll(budi, waiting.joinRequest.id);
    expect(denied.json()).toEqual({ joinRequest: { ...waiting.joinRequest, status: 'denied' } });

    const tooSoon = await join(budi, meeting.code);
    expectProblem(tooSoon, 403, 'JOIN_DENIED');
    const retry = (tooSoon.json() as { retryAfterSeconds: number }).retryAfterSeconds;
    expect(retry).toBeGreaterThan(290);
    expect(retry).toBeLessThanOrEqual(300);

    await prisma.joinRequest.update({
      where: { id: waiting.joinRequest.id },
      data: { decidedAt: new Date(Date.now() - 6 * 60_000) },
    });
    const later = await waitInLobby(budi, meeting.code);
    expect(later.joinRequest.id).not.toBe(waiting.joinRequest.id);
  });

  it('expires after 10 minutes, and when the meeting ends (FR-WAIT-03)', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const carla = await register('Carla');
    const meeting = await createMeeting(ana);
    const first = await waitInLobby(budi, meeting.code);
    await prisma.joinRequest.update({
      where: { id: first.joinRequest.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await poll(budi, first.joinRequest.id);
    expect((expired.json() as { joinRequest: JoinRequestBody }).joinRequest.status).toBe('expired');
    const second = await waitInLobby(budi, meeting.code);
    expect(second.joinRequest.id).not.toBe(first.joinRequest.id);

    const third = await waitInLobby(carla, meeting.code);
    await prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'ended', endedAt: new Date() },
    });
    const ended = await poll(carla, third.joinRequest.id);
    expect((ended.json() as { joinRequest: JoinRequestBody }).joinRequest.status).toBe('expired');
    const rows = await prisma.joinRequest.findMany({
      where: { meetingId: meeting.id, status: 'pending' },
    });
    expect(rows).toEqual([]);
  });

  it('lets the person waiting cancel, and tells the hosts', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    await joinNow(ana, meeting.code);
    const waiting = await waitInLobby(budi, meeting.code);

    const response = await call('DELETE', `/v1/join-requests/${waiting.joinRequest.id}`, {
      token: budi.token,
    });
    expect(response.statusCode).toBe(204);
    const after = await poll(budi, waiting.joinRequest.id);
    expect((after.json() as { joinRequest: JoinRequestBody }).joinRequest.status).toBe('cancelled');
    const last = liveKit.messagesFor(roomOf(meeting)).at(-1);
    expect(last?.payload).toMatchObject({
      type: 'join_request.updated',
      joinRequest: { id: waiting.joinRequest.id, status: 'cancelled' },
    });
    // Cancelling again is harmless.
    expect(
      (await call('DELETE', `/v1/join-requests/${waiting.joinRequest.id}`, { token: budi.token }))
        .statusCode,
    ).toBe(204);
  });

  it("is private: someone else's request is not found", async () => {
    const ana = await register();
    const budi = await register('Budi');
    const visitor = await guest();
    const meeting = await createMeeting(ana);
    const waiting = await waitInLobby(budi, meeting.code);
    for (const account of [ana, visitor]) {
      expectProblem(await poll(account, waiting.joinRequest.id), 404, 'NOT_FOUND');
      expectProblem(
        await call('DELETE', `/v1/join-requests/${waiting.joinRequest.id}`, {
          token: account.token,
        }),
        404,
        'NOT_FOUND',
      );
    }
    expectProblem(await poll(budi, 'not-a-uuid'), 404, 'NOT_FOUND');
  });

  it('turning the waiting room off lets everyone waiting in (FR-WAIT-04)', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const visitor = await guest();
    const meeting = await createMeeting(ana);
    const first = await waitInLobby(budi, meeting.code);
    const second = await waitInLobby(visitor, meeting.code);

    const patched = await call('PATCH', `/v1/meetings/${meeting.id}`, {
      token: ana.token,
      body: { options: { waitingRoomEnabled: false } },
    });
    expect(patched.statusCode).toBe(200);
    for (const [account, request] of [
      [budi, first],
      [visitor, second],
    ] as const) {
      const body = (await poll(account, request.joinRequest.id)).json() as AdmittedBody & {
        joinRequest: JoinRequestBody;
      };
      expect(body.joinRequest.status).toBe('admitted');
      expect(body.livekit).toBeDefined();
    }
    const audit = await prisma.auditEvent.findMany({ where: { meetingId: meeting.id } });
    expect(audit.map((event) => [event.action, event.data])).toEqual([
      ['join_request.admitted_all', { reason: 'waiting_room_off', admitted: 2, pending: 0 }],
    ]);
  });
});

describe('POST /v1/meetings/:id/rejoin', () => {
  it('gives an admitted member new credentials for the same membership', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await openMeeting(ana);
    const first = await joinNow(budi, meeting.code);
    const response = await call('POST', `/v1/meetings/${meeting.id}/rejoin`, {
      token: budi.token,
    });
    expect(response.statusCode).toBe(200);
    expect((response.json() as AdmittedBody).member.id).toBe(first.member.id);
    expect(liveKit.tokensFor(first.member.livekitIdentity)).toHaveLength(2);
  });

  it('refuses people who were never admitted, strangers and ended meetings', async () => {
    const ana = await register();
    const waiting = await register('Waiting');
    const stranger = await register('Stranger');
    const meeting = await createMeeting(ana);
    await waitInLobby(waiting, meeting.code);
    const url = `/v1/meetings/${meeting.id}/rejoin`;
    expectProblem(await call('POST', url, { token: waiting.token }), 403, 'FORBIDDEN');
    expectProblem(await call('POST', url, { token: stranger.token }), 404, 'MEETING_NOT_FOUND');
    expectProblem(
      await call('POST', `/v1/meetings/${uuidv7()}/rejoin`, { token: ana.token }),
      404,
      'MEETING_NOT_FOUND',
    );
    await prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'ended', endedAt: new Date() },
    });
    expectProblem(await call('POST', url, { token: ana.token }), 410, 'MEETING_ENDED');
  });
});

describe('waiting room, host side (API §7)', () => {
  it('lists waiting people oldest first for the host and co-hosts', async () => {
    const ana = await register();
    const cohost = await register('Co');
    const meeting = await createMeeting(ana);
    await addMember(meeting.id, cohost, { role: 'cohost' });
    const budi = await register('Budi');
    const visitor = await guest('Tamu');
    const first = await waitInLobby(budi, meeting.code);
    const second = await waitInLobby(visitor, meeting.code);

    for (const account of [ana, cohost]) {
      const response = await lobby(account, meeting.id);
      expect(response.statusCode).toBe(200);
      expect((response.json() as { items: JoinRequestBody[] }).items).toEqual([
        first.joinRequest,
        second.joinRequest,
      ]);
    }
  });

  it('writes an audit event for each decision, and answers a repeat with the current state', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const carla = await register('Carla');
    const meeting = await createMeeting(ana);
    const host = await prisma.meetingMember.findFirstOrThrow({
      where: { meetingId: meeting.id, role: 'host' },
    });
    const one = await waitInLobby(budi, meeting.code);
    const two = await waitInLobby(carla, meeting.code);

    await lobby(ana, meeting.id, `/${one.joinRequest.id}/admit`);
    await lobby(ana, meeting.id, `/${two.joinRequest.id}/deny`);
    const repeat = await lobby(ana, meeting.id, `/${one.joinRequest.id}/deny`);
    expect((repeat.json() as { joinRequest: JoinRequestBody }).joinRequest.status).toBe('admitted');

    const members = await prisma.meetingMember.findMany({ where: { meetingId: meeting.id } });
    const memberOf = (userId: string) => members.find((m) => m.userId === userId)?.id;
    const audit = await prisma.auditEvent.findMany({
      where: { meetingId: meeting.id },
      orderBy: { id: 'asc' },
    });
    expect(audit.map((e) => [e.action, e.actorMemberId, e.targetMemberId])).toEqual([
      ['join_request.admitted', host.id, memberOf(budi.id)],
      ['join_request.denied', host.id, memberOf(carla.id)],
    ]);
    const requests = await prisma.joinRequest.findMany({ where: { meetingId: meeting.id } });
    expect(requests.every((request) => request.decidedByMemberId === host.id)).toBe(true);
  });

  it('admit-all lets in as many as the room has places for, oldest first', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    const host = await joinNow(ana, meeting.code);
    liveKit.connected.set(roomOf(meeting), [
      host.member.livekitIdentity,
      ...Array.from({ length: 7 }, () => `m_${uuidv7()}`),
    ]); // 8 connected, 2 places left
    const people = [await register('P1'), await register('P2'), await guest('P3')];
    const requests: WaitingBody[] = [];
    for (const person of people) requests.push(await waitInLobby(person, meeting.code));

    const response = await lobby(ana, meeting.id, '/admit-all');
    expect(response.json()).toEqual({ admitted: 2, pending: 1 });
    const statuses = await prisma.joinRequest.findMany({
      where: { meetingId: meeting.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(statuses.map((r) => r.status)).toEqual(['admitted', 'admitted', 'pending']);
    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { meetingId: meeting.id, action: 'join_request.admitted_all' },
    });
    expect(audit.data).toEqual({ admitted: 2, pending: 1 });
  });

  it('refuses decisions once the meeting ended, and requests of other meetings', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    const other = await createMeeting(ana);
    const waiting = await waitInLobby(budi, other.code);
    expectProblem(
      await lobby(ana, meeting.id, `/${waiting.joinRequest.id}/admit`),
      404,
      'NOT_FOUND',
    );
    await prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'ended', endedAt: new Date() },
    });
    expectProblem(await lobby(ana, meeting.id, '/admit-all'), 410, 'MEETING_ENDED');
  });

  // FR-HOST-09: every waiting-room host endpoint refuses participants and guests.
  it.each([
    ['list', ''],
    ['admit', '/REQUEST/admit'],
    ['deny', '/REQUEST/deny'],
    ['admit all', '/admit-all'],
  ])('%s: participant 403, guest 403, outsider 404', async (_name, action) => {
    const ana = await register();
    const participant = await register('Participant');
    const visitor = await guest('Tamu');
    const outsider = await register('Outsider');
    const meeting = await createMeeting(ana);
    await addMember(meeting.id, participant);
    const guestMember = await addMember(meeting.id, null, { guestSessionId: visitor.id });
    expect(guestMember.guestSessionId).toBe(visitor.id);
    const waiter = await register('Waiter');
    const waiting = await waitInLobby(waiter, meeting.code);
    const path = action.replace('REQUEST', waiting.joinRequest.id);

    expectProblem(await lobby(participant, meeting.id, path), 403, 'FORBIDDEN');
    expectProblem(await lobby(visitor, meeting.id, path), 403, 'FORBIDDEN');
    expectProblem(await lobby(outsider, meeting.id, path), 404, 'NOT_FOUND');
    const request = await prisma.joinRequest.findUniqueOrThrow({
      where: { id: waiting.joinRequest.id },
    });
    expect(request.status).toBe('pending');
    expect(await prisma.auditEvent.count({ where: { meetingId: meeting.id } })).toBe(0);
  });
});

describe('without LiveKit configured (the default until task 3.3)', () => {
  it('says so with 503 instead of pretending a call can start', async () => {
    const plain = buildApp(testConfig(), { prisma, rateLimiter: { cleanupProbability: 0 } });
    await plain.ready();
    try {
      const ana = await register();
      const meeting = await openMeeting(ana);
      const response = await call(
        'POST',
        '/v1/meetings/join',
        { token: ana.token, body: { code: meeting.code } },
        plain,
      );
      expectProblem(response, 503, 'LIVEKIT_UNAVAILABLE');
      expect((response.json() as { detail: string }).detail).toBe(
        'Video calls are not set up on this server yet.',
      );
    } finally {
      await plain.close();
    }
  });
});
