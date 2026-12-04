import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, buildApp } from '../../src/app.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { uuidv7 } from '../../src/lib/uuid.js';
import { createUsersRepository } from '../../src/modules/auth/users.repository.js';
import { createMeetingsRepository } from '../../src/modules/meetings/meetings.repository.js';
import { createMeetingsService } from '../../src/modules/meetings/meetings.service.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';

const PASSWORD = 'kopi susu gula aren';
const DAY_MS = 24 * 60 * 60 * 1000;

interface MeetingBody {
  id: string;
  code: string;
  title: string;
  kind: string;
  status: string;
  scheduledStartAt: string | null;
  durationMinutes: number | null;
  startedAt: string | null;
  endedAt: string | null;
  options: {
    waitingRoomEnabled: boolean;
    passwordSet: boolean;
    muteOnEntry: boolean;
    allowScreenShare: boolean;
    locked: boolean;
    maxParticipants: number;
  };
  host: { displayName: string } | null;
  myRole: string | null;
}

interface Account {
  id: string;
  token: string;
}

let prisma: PrismaClient;
let app: App;

const uniqueEmail = () => `meet.${randomUUID()}@example.test`;
const uniqueIp = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;

function call(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  options: { token?: string; body?: unknown; ip?: string; language?: string } = {},
  target: App = app,
) {
  return target.inject({
    method,
    url,
    remoteAddress: options.ip ?? uniqueIp(),
    headers: {
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.language ? { 'accept-language': options.language } : {}),
    },
    ...(options.body === undefined ? {} : { payload: options.body as object }),
  });
}

async function register(displayName = 'Ana Putri'): Promise<Account> {
  const response = await call('POST', '/v1/auth/register', {
    body: { email: uniqueEmail(), password: PASSWORD, displayName },
  });
  expect(response.statusCode).toBe(201);
  const body = response.json() as { user: { id: string }; tokens: { accessToken: string } };
  return { id: body.user.id, token: body.tokens.accessToken };
}

async function guest(displayName = 'Tamu'): Promise<Account> {
  const response = await call('POST', '/v1/auth/guest', { body: { displayName } });
  expect(response.statusCode).toBe(201);
  const body = response.json() as { guest: { id: string }; tokens: { accessToken: string } };
  return { id: body.guest.id, token: body.tokens.accessToken };
}

async function createMeeting(
  account: Account,
  body: Record<string, unknown> = { kind: 'instant' },
  language?: string,
): Promise<MeetingBody> {
  const response = await call('POST', '/v1/meetings', {
    token: account.token,
    body,
    ...(language ? { language } : {}),
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json() as MeetingBody;
}

const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

/** Test fixture until the join flow (task 3.2) exists: a member row written directly. */
async function addMember(
  meetingId: string,
  account: Account | null,
  options: {
    role?: 'host' | 'cohost' | 'participant';
    admitted?: boolean;
    removed?: boolean;
    guestSessionId?: string;
  } = {},
) {
  const id = uuidv7();
  return prisma.meetingMember.create({
    data: {
      id,
      meetingId,
      userId: account?.id ?? null,
      guestSessionId: options.guestSessionId ?? null,
      displayName: 'Member',
      role: options.role ?? 'participant',
      livekitIdentity: `m_${id}`,
      admittedAt: options.admitted === false ? null : new Date(),
      removedAt: options.removed ? new Date() : null,
    },
  });
}

function expectProblem(
  response: { statusCode: number; json: () => unknown },
  status: number,
  code: string,
) {
  expect(response.statusCode).toBe(status);
  expect((response.json() as { code: string }).code).toBe(code);
}

function fieldErrors(response: { json: () => unknown }): string[] {
  return ((response.json() as { errors?: { field: string }[] }).errors ?? []).map((e) => e.field);
}

beforeAll(async () => {
  prisma = createPrismaClient(testDatabaseUrl());
  app = buildApp(testConfig(), { prisma, rateLimiter: { cleanupProbability: 0 } });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('POST /v1/meetings', () => {
  it('creates an instant meeting with the caller as host and safe defaults (FR-MEET-01)', async () => {
    const ana = await register('Ana Putri');
    const meeting = await createMeeting(ana);

    expect(meeting.code).toMatch(/^[1-9][0-9]{9}$/);
    expect(meeting).toMatchObject({
      title: "Ana Putri's meeting",
      kind: 'instant',
      status: 'upcoming',
      scheduledStartAt: null,
      durationMinutes: null,
      startedAt: null,
      endedAt: null,
      options: {
        waitingRoomEnabled: true,
        passwordSet: false,
        muteOnEntry: false,
        allowScreenShare: true,
        locked: false,
        maxParticipants: 10,
      },
      host: { displayName: 'Ana Putri' },
      myRole: 'host',
    });

    const row = await prisma.meeting.findUniqueOrThrow({
      where: { id: meeting.id },
      include: { members: true },
    });
    expect(row.livekitRoomName).toBe(`mtg_${meeting.id}`);
    expect(row.hostUserId).toBe(ana.id);
    expect(row.members).toHaveLength(1);
    expect(row.members[0]).toMatchObject({ userId: ana.id, role: 'host' });
    expect(row.members[0]?.livekitIdentity).toBe(`m_${row.members[0]?.id}`);
  });

  it('names the meeting in the creator language', async () => {
    const ana = await register('Ana Putri');
    const meeting = await createMeeting(ana, { kind: 'instant' }, 'id-ID,id;q=0.9,en;q=0.8');
    expect(meeting.title).toBe('Rapat Ana Putri');
  });

  it('keeps the given title and options, and stores the password only as a hash', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana, {
      kind: 'instant',
      title: '  Team Sync  ',
      options: {
        waitingRoomEnabled: false,
        password: 'rahasia',
        muteOnEntry: true,
        allowScreenShare: false,
      },
    });
    expect(meeting.title).toBe('Team Sync');
    expect(meeting.options).toMatchObject({
      waitingRoomEnabled: false,
      passwordSet: true,
      muteOnEntry: true,
      allowScreenShare: false,
    });
    expect(JSON.stringify(meeting)).not.toContain('rahasia');
    const row = await prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('schedules a meeting with a default length of 60 minutes (FR-MEET-07)', async () => {
    const ana = await register();
    const start = inHours(24);
    const meeting = await createMeeting(ana, { kind: 'scheduled', scheduledStartAt: start });
    expect(meeting).toMatchObject({
      kind: 'scheduled',
      status: 'upcoming',
      scheduledStartAt: start,
      durationMinutes: 60,
    });
  });

  it.each([
    [{ kind: 'scheduled' }, 'scheduledStartAt'],
    [{ kind: 'scheduled', scheduledStartAt: inHours(-1) }, 'scheduledStartAt'],
    [{ kind: 'scheduled', scheduledStartAt: inHours(24 * 400) }, 'scheduledStartAt'],
    [{ kind: 'scheduled', scheduledStartAt: '2027-01-01T10:00:00' }, 'scheduledStartAt'],
    [{ kind: 'instant', scheduledStartAt: inHours(2) }, 'scheduledStartAt'],
    [{ kind: 'scheduled', scheduledStartAt: inHours(2), durationMinutes: 4 }, 'durationMinutes'],
    [{ kind: 'scheduled', scheduledStartAt: inHours(2), durationMinutes: 1441 }, 'durationMinutes'],
    [{ kind: 'instant', title: 'x'.repeat(101) }, 'title'],
    [{ kind: 'instant', title: '   ' }, 'title'],
    [{ kind: 'instant', options: { password: 'abc' } }, 'options.password'],
    [{ kind: 'instant', options: { password: 'x'.repeat(65) } }, 'options.password'],
    [{ kind: 'webinar' }, 'kind'],
    [{ kind: 'instant', options: { lockd: true } }, 'options'],
    [{ kind: 'instant', hostId: 'someone-else' }, ''],
  ])('refuses %j (%s)', async (body, field) => {
    const ana = await register();
    const response = await call('POST', '/v1/meetings', { token: ana.token, body });
    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(fieldErrors(response)).toContain(field);
  });

  it('is for accounts only: guests get 403, no token gets 401', async () => {
    const visitor = await guest();
    expectProblem(
      await call('POST', '/v1/meetings', { token: visitor.token, body: { kind: 'instant' } }),
      403,
      'FORBIDDEN',
    );
    const anonymous = await call('POST', '/v1/meetings', { body: { kind: 'instant' } });
    expectProblem(anonymous, 401, 'UNAUTHENTICATED');
    expect(anonymous.headers['www-authenticate']).toBe('Bearer');
  });

  it('retries with a new code when the drawn one is taken (FR-MEET-02)', async () => {
    const ana = await register();
    const existing = await createMeeting(ana);
    const fresh = 9_000_000_000 + Math.floor(Math.random() * 999_999_999);
    const draws = [Number(existing.code), fresh];
    const service = createMeetingsService({
      meetings: createMeetingsRepository(prisma),
      users: createUsersRepository(prisma),
      random: () => draws.shift() ?? 0,
    });
    const { meeting } = await service.create(
      { sub: ana.id, typ: 'user', sid: randomUUID(), authTime: new Date() },
      {
        kind: 'instant',
        options: { waitingRoomEnabled: true, muteOnEntry: false, allowScreenShare: true },
      },
      'en',
    );
    expect(meeting.code).toBe(String(fresh));
    expect(draws).toEqual([]);
  });
});

describe('database rules (docs/DATABASE.md §4)', () => {
  async function insertMeeting(data: Partial<Prisma.MeetingUncheckedCreateInput> = {}) {
    const id = uuidv7();
    return prisma.meeting.create({
      data: {
        id,
        code: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)),
        title: 'Fixture',
        kind: 'instant',
        livekitRoomName: `mtg_${id}`,
        ...data,
      },
    });
  }

  const violation = (promise: Promise<unknown>) =>
    expect(promise).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);

  it('refuses a duplicate meeting code', async () => {
    const first = await insertMeeting();
    await violation(insertMeeting({ code: first.code }));
  });

  it.each(['0123456789', '123456789 ', '12345abcde'])('refuses the code %j', async (code) => {
    await expect(insertMeeting({ code })).rejects.toThrow();
  });

  it('refuses more than 10 participants, a scheduled meeting without a start, and bad lengths', async () => {
    await expect(insertMeeting({ maxParticipants: 11 })).rejects.toThrow();
    await expect(insertMeeting({ maxParticipants: 1 })).rejects.toThrow();
    await expect(insertMeeting({ kind: 'scheduled' })).rejects.toThrow();
    await expect(insertMeeting({ scheduledDurationMinutes: 4 })).rejects.toThrow();
  });

  it('allows one host per meeting and one membership per person', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await insertMeeting();
    await addMember(meeting.id, ana, { role: 'host' });
    await violation(addMember(meeting.id, budi, { role: 'host' }));
    await addMember(meeting.id, budi);
    await violation(addMember(meeting.id, budi));
  });

  it('allows one pending waiting-room request per member', async () => {
    const ana = await register();
    const meeting = await insertMeeting();
    const member = await addMember(meeting.id, ana, { admitted: false });
    const request = {
      meetingId: meeting.id,
      memberId: member.id,
      expiresAt: new Date(Date.now() + 600_000),
    };
    await prisma.joinRequest.create({ data: request });
    await violation(prisma.joinRequest.create({ data: request }));
    await prisma.joinRequest.updateMany({
      where: { memberId: member.id },
      data: { status: 'denied' },
    });
    await prisma.joinRequest.create({ data: request });
  });
});

describe('GET /v1/meetings/:id', () => {
  it('shows the meeting to its host and admitted members, with their role', async () => {
    const ana = await register('Ana Putri');
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    await addMember(meeting.id, budi, { role: 'cohost' });

    const asHost = await call('GET', `/v1/meetings/${meeting.id}`, { token: ana.token });
    expect(asHost.statusCode).toBe(200);
    expect(asHost.json()).toMatchObject({ id: meeting.id, myRole: 'host' });

    const asCohost = await call('GET', `/v1/meetings/${meeting.id}`, { token: budi.token });
    expect(asCohost.json()).toMatchObject({ myRole: 'cohost', host: { displayName: 'Ana Putri' } });
  });

  it('is not found for strangers, waiting or removed members, unknown ids and malformed ids', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    const stranger = await register();
    const waiting = await register();
    const removed = await register();
    await addMember(meeting.id, waiting, { admitted: false });
    await addMember(meeting.id, removed, { removed: true });

    for (const account of [stranger, waiting, removed]) {
      expectProblem(
        await call('GET', `/v1/meetings/${meeting.id}`, { token: account.token }),
        404,
        'NOT_FOUND',
      );
    }
    expectProblem(
      await call('GET', `/v1/meetings/${uuidv7()}`, { token: ana.token }),
      404,
      'NOT_FOUND',
    );
    expectProblem(
      await call('GET', '/v1/meetings/1234567890', { token: ana.token }),
      404,
      'NOT_FOUND',
    );
  });

  it('is for accounts only', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    const visitor = await guest();
    expectProblem(
      await call('GET', `/v1/meetings/${meeting.id}`, { token: visitor.token }),
      403,
      'FORBIDDEN',
    );
  });
});

describe('PATCH /v1/meetings/:id', () => {
  it('lets the host change the title, options and password (FR-PASS-02)', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    const changed = await call('PATCH', `/v1/meetings/${meeting.id}`, {
      token: ana.token,
      body: {
        title: 'Weekly review',
        options: {
          waitingRoomEnabled: false,
          password: 'baru1234',
          muteOnEntry: true,
          locked: true,
        },
      },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json()).toMatchObject({
      title: 'Weekly review',
      options: {
        waitingRoomEnabled: false,
        passwordSet: true,
        muteOnEntry: true,
        allowScreenShare: true,
        locked: true,
      },
      myRole: 'host',
    });

    const removed = await call('PATCH', `/v1/meetings/${meeting.id}`, {
      token: ana.token,
      body: { options: { password: null } },
    });
    expect((removed.json() as MeetingBody).options.passwordSet).toBe(false);
    const row = await prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });
    expect(row.passwordHash).toBeNull();
  });

  it('moves an upcoming scheduled meeting, not into the past, and never an instant one', async () => {
    const ana = await register();
    const scheduled = await createMeeting(ana, {
      kind: 'scheduled',
      scheduledStartAt: inHours(24),
    });
    const newStart = inHours(48);
    const moved = await call('PATCH', `/v1/meetings/${scheduled.id}`, {
      token: ana.token,
      body: { scheduledStartAt: newStart, durationMinutes: 90 },
    });
    expect(moved.json()).toMatchObject({ scheduledStartAt: newStart, durationMinutes: 90 });

    const past = await call('PATCH', `/v1/meetings/${scheduled.id}`, {
      token: ana.token,
      body: { scheduledStartAt: inHours(-2) },
    });
    expectProblem(past, 400, 'VALIDATION_FAILED');

    const instant = await createMeeting(ana);
    const response = await call('PATCH', `/v1/meetings/${instant.id}`, {
      token: ana.token,
      body: { scheduledStartAt: inHours(3) },
    });
    expectProblem(response, 400, 'VALIDATION_FAILED');
    expect(fieldErrors(response)).toEqual(['scheduledStartAt']);
  });

  it('lets a co-host lock and unlock, and nothing else (FR-HOST-05, FR-HOST-07)', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const meeting = await createMeeting(ana);
    await addMember(meeting.id, budi, { role: 'cohost' });

    const locked = await call('PATCH', `/v1/meetings/${meeting.id}`, {
      token: budi.token,
      body: { options: { locked: true } },
    });
    expect(locked.statusCode).toBe(200);
    expect(locked.json()).toMatchObject({ options: { locked: true }, myRole: 'cohost' });

    for (const body of [
      { title: 'Mine now' },
      { options: { locked: false, password: 'abcd' } },
      { options: { waitingRoomEnabled: false } },
    ]) {
      expectProblem(
        await call('PATCH', `/v1/meetings/${meeting.id}`, { token: budi.token, body }),
        403,
        'FORBIDDEN',
      );
    }
  });

  it('refuses participants (403) and strangers (404)', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const stranger = await register();
    const meeting = await createMeeting(ana);
    await addMember(meeting.id, budi);
    const body = { options: { locked: true } };
    expectProblem(
      await call('PATCH', `/v1/meetings/${meeting.id}`, { token: budi.token, body }),
      403,
      'FORBIDDEN',
    );
    expectProblem(
      await call('PATCH', `/v1/meetings/${meeting.id}`, { token: stranger.token, body }),
      404,
      'NOT_FOUND',
    );
  });

  it('refuses changes after the meeting ended', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    await prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'ended', endedAt: new Date() },
    });
    expectProblem(
      await call('PATCH', `/v1/meetings/${meeting.id}`, {
        token: ana.token,
        body: { title: 'Too late' },
      }),
      410,
      'MEETING_ENDED',
    );
  });
});

describe('POST /v1/meetings/:id/cancel', () => {
  it('cancels an upcoming meeting and closes its waiting room (FR-MEET-08)', async () => {
    const ana = await register();
    const waiting = await register();
    const meeting = await createMeeting(ana, { kind: 'scheduled', scheduledStartAt: inHours(5) });
    const member = await addMember(meeting.id, waiting, { admitted: false });
    await prisma.joinRequest.create({
      data: {
        meetingId: meeting.id,
        memberId: member.id,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });

    const response = await call('POST', `/v1/meetings/${meeting.id}/cancel`, { token: ana.token });
    expect(response.statusCode).toBe(200);
    const body = response.json() as MeetingBody;
    expect(body.status).toBe('cancelled');
    expect(body.endedAt).not.toBeNull();
    const requests = await prisma.joinRequest.findMany({ where: { meetingId: meeting.id } });
    expect(requests.map((request) => request.status)).toEqual(['expired']);

    expectProblem(
      await call('POST', `/v1/meetings/${meeting.id}/cancel`, { token: ana.token }),
      410,
      'MEETING_ENDED',
    );
  });

  it('cannot cancel a live meeting', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    await prisma.meeting.update({
      where: { id: meeting.id },
      data: { status: 'live', startedAt: new Date() },
    });
    expectProblem(
      await call('POST', `/v1/meetings/${meeting.id}/cancel`, { token: ana.token }),
      410,
      'MEETING_ENDED',
    );
  });

  it('is for the host only', async () => {
    const ana = await register();
    const cohost = await register();
    const participant = await register();
    const stranger = await register();
    const visitor = await guest();
    const meeting = await createMeeting(ana);
    await addMember(meeting.id, cohost, { role: 'cohost' });
    await addMember(meeting.id, participant);
    const url = `/v1/meetings/${meeting.id}/cancel`;

    expectProblem(await call('POST', url, { token: cohost.token }), 403, 'FORBIDDEN');
    expectProblem(await call('POST', url, { token: participant.token }), 403, 'FORBIDDEN');
    expectProblem(await call('POST', url, { token: visitor.token }), 403, 'FORBIDDEN');
    expectProblem(await call('POST', url, { token: stranger.token }), 404, 'NOT_FOUND');
    const row = await prisma.meeting.findUniqueOrThrow({ where: { id: meeting.id } });
    expect(row.status).toBe('upcoming');
  });
});

describe('POST /v1/meetings/lookup', () => {
  it('tells users and guests the status and whether a password is needed (FR-MEET-04)', async () => {
    const ana = await register();
    const visitor = await guest();
    const open = await createMeeting(ana);
    const locked = await createMeeting(ana, {
      kind: 'instant',
      options: { password: 'rahasia' },
    });
    const spaced = `${open.code.slice(0, 3)} ${open.code.slice(3, 6)} ${open.code.slice(6)}`;
    const dashed = `${locked.code.slice(0, 3)}-${locked.code.slice(3, 6)}-${locked.code.slice(6)}`;

    const first = await call('POST', '/v1/meetings/lookup', {
      token: visitor.token,
      body: { code: spaced },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ code: open.code, status: 'upcoming', requiresPassword: false });

    const second = await call('POST', '/v1/meetings/lookup', {
      token: ana.token,
      body: { code: dashed },
    });
    expect(second.json()).toEqual({
      code: locked.code,
      status: 'upcoming',
      requiresPassword: true,
    });
  });

  it('reports cancelled meetings and unknown or malformed ids', async () => {
    const ana = await register();
    const meeting = await createMeeting(ana);
    await call('POST', `/v1/meetings/${meeting.id}/cancel`, { token: ana.token });
    const cancelled = await call('POST', '/v1/meetings/lookup', {
      token: ana.token,
      body: { code: meeting.code },
    });
    expect((cancelled.json() as { status: string }).status).toBe('cancelled');

    // Codes are random, so find one no meeting has rather than assuming.
    let unknown = '1000000000';
    while (await prisma.meeting.findUnique({ where: { code: unknown } })) {
      unknown = String(Number(unknown) + 1);
    }
    expectProblem(
      await call('POST', '/v1/meetings/lookup', { token: ana.token, body: { code: unknown } }),
      404,
      'MEETING_NOT_FOUND',
    );
    const malformed = await call('POST', '/v1/meetings/lookup', {
      token: ana.token,
      body: { code: '012 345 6789' },
    });
    expectProblem(malformed, 400, 'VALIDATION_FAILED');
    expect(fieldErrors(malformed)).toEqual(['code']);
    expectProblem(
      await call('POST', '/v1/meetings/lookup', { body: { code: meeting.code } }),
      401,
      'UNAUTHENTICATED',
    );
  });

  it('allows 30 lookups a minute per account or guest, then 429 with Retry-After', async () => {
    const fixed = new Date('2026-12-04T09:00:10Z');
    const limited = buildApp(testConfig(), {
      prisma,
      rateLimiter: { cleanupProbability: 0, now: () => fixed },
    });
    await limited.ready();
    try {
      const visitor = await guest();
      const ana = await register();
      const meeting = await createMeeting(ana);
      for (let i = 0; i < 30; i++) {
        const ok = await call(
          'POST',
          '/v1/meetings/lookup',
          { token: visitor.token, body: { code: meeting.code } },
          limited,
        );
        expect(ok.statusCode).toBe(200);
      }
      const blocked = await call(
        'POST',
        '/v1/meetings/lookup',
        { token: visitor.token, body: { code: meeting.code } },
        limited,
      );
      expectProblem(blocked, 429, 'RATE_LIMITED');
      expect(blocked.headers['retry-after']).toBe('50');
    } finally {
      await limited.close();
    }
  });
});

describe('GET /v1/meetings', () => {
  it('lists upcoming meetings by start time and pages through them without gaps (FR-MEET-09)', async () => {
    const ana = await register();
    const later = await createMeeting(ana, { kind: 'scheduled', scheduledStartAt: inHours(30) });
    const soon = await createMeeting(ana, { kind: 'scheduled', scheduledStartAt: inHours(2) });
    const instantA = await createMeeting(ana);
    const instantB = await createMeeting(ana);
    const middle = await createMeeting(ana, { kind: 'scheduled', scheduledStartAt: inHours(10) });

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const response = await call('GET', `/v1/meetings?scope=upcoming&limit=2${query}`, {
        token: ana.token,
      });
      expect(response.statusCode).toBe(200);
      const body = response.json() as { items: MeetingBody[]; nextCursor: string | null };
      expect(body.items.length).toBeLessThanOrEqual(2);
      seen.push(...body.items.map((item) => item.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor !== null && pages < 10);

    expect(seen).toEqual([instantA.id, instantB.id, soon.id, middle.id, later.id]);
    expect(pages).toBe(3);
  });

  it('lists past meetings newest first, and meetings the user joined with their role', async () => {
    const ana = await register();
    const budi = await register('Budi');
    const own = await createMeeting(ana);
    const joined = await createMeeting(budi);
    const waitingOnly = await createMeeting(budi);
    const removedFrom = await createMeeting(budi);
    await addMember(joined.id, ana);
    await addMember(waitingOnly.id, ana, { admitted: false });
    await addMember(removedFrom.id, ana, { removed: true });

    const upcoming = await call('GET', '/v1/meetings', { token: ana.token });
    const items = (upcoming.json() as { items: MeetingBody[] }).items;
    expect(items.map((item) => [item.id, item.myRole])).toEqual([
      [own.id, 'host'],
      [joined.id, 'participant'],
    ]);

    const first = await createMeeting(ana);
    const second = await createMeeting(ana);
    await call('POST', `/v1/meetings/${first.id}/cancel`, { token: ana.token });
    await call('POST', `/v1/meetings/${second.id}/cancel`, { token: ana.token });
    const past = await call('GET', '/v1/meetings?scope=past', { token: ana.token });
    const pastItems = (past.json() as { items: MeetingBody[] }).items;
    expect(pastItems.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(pastItems.every((item) => item.status === 'cancelled')).toBe(true);
  });

  it('refuses bad paging input and guests', async () => {
    const ana = await register();
    for (const query of ['?limit=0', '?limit=51', '?scope=all', '?cursor=bm9wZQ']) {
      expectProblem(
        await call('GET', `/v1/meetings${query}`, { token: ana.token }),
        400,
        'VALIDATION_FAILED',
      );
    }
    const visitor = await guest();
    expectProblem(await call('GET', '/v1/meetings', { token: visitor.token }), 403, 'FORBIDDEN');
  });
});

describe('account deletion and meetings (docs/DATABASE.md §7)', () => {
  it('cancels upcoming meetings and removes the name from meetings', async () => {
    const ana = await register('Ana Putri');
    const budi = await register('Budi');
    const upcoming = await createMeeting(ana);
    const ended = await createMeeting(ana);
    await prisma.meeting.update({
      where: { id: ended.id },
      data: { status: 'ended', endedAt: new Date(Date.now() - DAY_MS) },
    });
    const elsewhere = await createMeeting(budi);
    await addMember(elsewhere.id, ana);

    const response = await call('DELETE', '/v1/me', {
      token: ana.token,
      body: { password: PASSWORD },
    });
    expect(response.statusCode).toBe(204);

    const rows = await prisma.meeting.findMany({
      where: { id: { in: [upcoming.id, ended.id] } },
      include: { members: true },
    });
    for (const row of rows) {
      expect(row.hostUserId).toBeNull();
      expect(row.members.map((member) => [member.userId, member.displayName])).toEqual([
        [null, 'Deleted user'],
      ]);
    }
    expect(rows.find((row) => row.id === upcoming.id)?.status).toBe('cancelled');
    expect(rows.find((row) => row.id === ended.id)?.status).toBe('ended');

    const view = await call('GET', `/v1/meetings/${elsewhere.id}`, { token: budi.token });
    expect(view.statusCode).toBe(200);
    const members = await prisma.meetingMember.findMany({ where: { meetingId: elsewhere.id } });
    expect(members.map((member) => member.displayName).sort()).toEqual(['Budi', 'Deleted user']);
  });
});
