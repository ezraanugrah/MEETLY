import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../../src/app.js';
import type { LiveKitConfig } from '../../src/config/env.js';
import {
  LIVE_QUIET_MS,
  MAX_LIVE_CHECKS,
  UNSTARTED_MEETING_MS,
} from '../../src/jobs/cleanup.job.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import {
  type Account,
  addMember,
  call,
  createMeeting,
  expectProblem,
  guest,
  register,
  useApp,
} from '../api.js';
import { buildApp } from '../app.js';
import { FakeLiveKit } from '../fakes/livekit.js';
import { testConfig, testDatabaseUrl } from '../helpers.js';

// The test database is shared by test files running in parallel, and keeps rows from earlier
// runs. Every test therefore runs the job at the real time and makes its own rows old by
// backdating them: rows of other tests are new, so a run never touches them. Report counts
// include old rows from earlier runs, so they are checked as minimums.

const CRON_SECRET = 'cron-secret-for-the-cleanup-tests-0123456789';
const LIVEKIT: LiveKitConfig = {
  url: 'wss://livekit.test',
  apiUrl: 'https://livekit.test',
  apiKey: 'APIcleanuptest',
  apiSecret: 'cleanup-test-secret-that-is-long-enough-123',
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let prisma: PrismaClient;
let app: App;
let liveKit: FakeLiveKit;

beforeAll(async () => {
  prisma = createPrismaClient(testDatabaseUrl());
  liveKit = new FakeLiveKit();
  app = buildApp(testConfig({ liveKit: LIVEKIT, cronSecret: CRON_SECRET }), { prisma, liveKit });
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

const earlier = (now: Date, ms: number) => new Date(now.getTime() - ms);
const later = (now: Date, ms: number) => new Date(now.getTime() + ms);
const meetingRow = (id: string) => prisma.meeting.findUnique({ where: { id } });
const auditOf = (meetingId: string) =>
  prisma.auditEvent.findMany({ where: { meetingId }, orderBy: { id: 'asc' } });

/** A pending waiting-room request from a new account. */
async function waiting(meetingId: string, expiresAt: Date) {
  const member = await addMember(prisma, meetingId, await register('Budi'), { admitted: false });
  return prisma.joinRequest.create({ data: { meetingId, memberId: member.id, expiresAt } });
}

const requestStatus = async (id: string) =>
  (await prisma.joinRequest.findUniqueOrThrow({ where: { id } })).status;

/** An instant meeting whose creation is moved `age` into the past. */
async function instantCreated(host: Account, now: Date, age: number) {
  const meeting = await createMeeting(host);
  await prisma.meeting.update({
    where: { id: meeting.id },
    data: { createdAt: earlier(now, age) },
  });
  return meeting.id;
}

/** A scheduled meeting whose planned start is moved to `start`. */
async function scheduledAt(host: Account, start: Date, durationMinutes?: number) {
  const meeting = await createMeeting(host, {
    kind: 'scheduled',
    title: 'Rapat mingguan',
    scheduledStartAt: new Date(Date.now() + HOUR).toISOString(),
    ...(durationMinutes ? { durationMinutes } : {}),
  });
  await prisma.meeting.update({ where: { id: meeting.id }, data: { scheduledStartAt: start } });
  return meeting.id;
}

/** A live meeting that started at `startedAt`, with the given connections. */
async function liveMeeting(
  host: Account,
  startedAt: Date,
  sessions: { joinedAt: Date; leftAt: Date | null }[],
) {
  const meeting = await createMeeting(host);
  await prisma.meeting.update({ where: { id: meeting.id }, data: { status: 'live', startedAt } });
  for (const session of sessions) {
    const member = await addMember(prisma, meeting.id, await register('Citra'));
    await prisma.participantSession.create({
      data: {
        meetingId: meeting.id,
        memberId: member.id,
        livekitParticipantSid: `PA_${randomUUID()}`,
        ...session,
      },
    });
  }
  return { id: meeting.id, room: `mtg_${meeting.id}` };
}

describe('cleanup: meetings that never started', () => {
  it('ends instant meetings nobody joined within 24 hours, with their waiting requests', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const stale = await instantCreated(ana, now, UNSTARTED_MEETING_MS + MINUTE);
    const recent = await instantCreated(ana, now, UNSTARTED_MEETING_MS - MINUTE);
    const request = await waiting(stale, later(now, 10 * MINUTE));

    const report = await app.cleanup.run(now);

    expect(report.meetingsNotStartedEnded).toBeGreaterThanOrEqual(1);
    expect(await meetingRow(stale)).toMatchObject({ status: 'ended', endedAt: now });
    expect(await requestStatus(request.id)).toBe('expired');
    expect((await auditOf(stale)).map((row) => [row.action, row.data])).toEqual([
      ['meeting.ended', { reason: 'not_started' }],
    ]);
    expect(await meetingRow(recent)).toMatchObject({ status: 'upcoming', endedAt: null });
  });

  it('ends scheduled meetings 24 hours after their planned end (60 minutes when none was set)', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const dayAgo = earlier(now, UNSTARTED_MEETING_MS);
    const past = await scheduledAt(ana, earlier(dayAgo, 31 * MINUTE), 30);
    const notYet = await scheduledAt(ana, earlier(dayAgo, 29 * MINUTE), 30);
    const pastDefault = await scheduledAt(ana, earlier(dayAgo, 61 * MINUTE));
    const notYetDefault = await scheduledAt(ana, earlier(dayAgo, 59 * MINUTE));

    await app.cleanup.run(now);

    expect((await meetingRow(past))?.status).toBe('ended');
    expect((await meetingRow(pastDefault))?.status).toBe('ended');
    expect((await meetingRow(notYet))?.status).toBe('upcoming');
    expect((await meetingRow(notYetDefault))?.status).toBe('upcoming');
  });

  it('changes nothing more when run again', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const stale = await instantCreated(ana, now, UNSTARTED_MEETING_MS + MINUTE);

    await app.cleanup.run(now);
    const first = await meetingRow(stale);
    // Two runs at once (a cron call while the hourly timer runs) and one a moment later. Never
    // a run in the future here: it would end the live meetings of test files running alongside.
    await Promise.all([app.cleanup.run(now), app.cleanup.run(now)]);
    await app.cleanup.run();

    expect(await meetingRow(stale)).toEqual(first);
    expect(await auditOf(stale)).toHaveLength(1);
  });
});

describe('cleanup: waiting-room requests', () => {
  it('expires requests past their expiry, or of a meeting that ended', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const open = (await createMeeting(ana)).id;
    const ended = (await createMeeting(ana)).id;
    await prisma.meeting.update({ where: { id: ended }, data: { status: 'ended', endedAt: now } });

    const overdue = await waiting(open, earlier(now, 1000));
    const current = await waiting(open, later(now, 5 * MINUTE));
    const orphaned = await waiting(ended, later(now, 5 * MINUTE));

    const report = await app.cleanup.run(now);

    expect(report.waitingRequestsExpired).toBeGreaterThanOrEqual(2);
    expect(await requestStatus(overdue.id)).toBe('expired');
    expect(await requestStatus(orphaned.id)).toBe('expired');
    expect(await requestStatus(current.id)).toBe('pending');
    expect(
      (await prisma.joinRequest.findUniqueOrThrow({ where: { id: overdue.id } })).decidedAt,
    ).toEqual(now);
  });
});

describe('cleanup: live meetings whose room is gone (lost room_finished)', () => {
  beforeAll(async () => {
    // A run checks the 50 oldest quiet live meetings, and earlier test runs leave some behind.
    // Check those first, so the runs below reach this file's meetings.
    for (;;) {
      const report = await app.cleanup.run();
      if ((report.liveMeetings?.checked ?? 0) < MAX_LIVE_CHECKS) break;
    }
  });

  it('ends them at the last join or leave we know of, and deletes the room', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const lastLeave = earlier(now, 90 * MINUTE);
    const meeting = await liveMeeting(ana, earlier(now, 2 * HOUR), [
      { joinedAt: earlier(now, 2 * HOUR), leftAt: lastLeave },
      // Its participant_left was lost too: it is closed when the meeting ends.
      { joinedAt: earlier(now, 100 * MINUTE), leftAt: null },
    ]);
    await waiting(meeting.id, later(now, 5 * MINUTE));

    const report = await app.cleanup.run(now);

    expect(report.liveMeetings?.ended).toBeGreaterThanOrEqual(1);
    expect(await meetingRow(meeting.id)).toMatchObject({ status: 'ended', endedAt: lastLeave });
    const sessions = await prisma.participantSession.findMany({
      where: { meetingId: meeting.id },
    });
    expect(sessions.map((session) => session.leftAt)).toEqual([lastLeave, lastLeave]);
    expect(
      await prisma.joinRequest.count({ where: { meetingId: meeting.id, status: 'pending' } }),
    ).toBe(0);
    expect((await auditOf(meeting.id)).map((row) => [row.action, row.data])).toEqual([
      ['meeting.ended', { reason: 'room_gone' }],
    ]);
    expect(liveKit.deletedRooms).toContain(meeting.room);
  });

  it('ends a meeting without any connection at its start', async () => {
    const now = new Date();
    const startedAt = earlier(now, HOUR);
    const meeting = await liveMeeting(await register('Ana Host'), startedAt, []);

    await app.cleanup.run(now);

    expect(await meetingRow(meeting.id)).toMatchObject({ status: 'ended', endedAt: startedAt });
  });

  it('leaves a meeting alone while LiveKit still has someone in the room', async () => {
    const now = new Date();
    const meeting = await liveMeeting(await register('Ana Host'), earlier(now, 3 * HOUR), [
      { joinedAt: earlier(now, 3 * HOUR), leftAt: null },
    ]);
    liveKit.connected.set(meeting.room, ['m_someone']);

    await app.cleanup.run(now);

    expect((await meetingRow(meeting.id))?.status).toBe('live');
    expect(liveKit.deletedRooms).not.toContain(meeting.room);
  });

  it('does not check meetings with a join or leave in the last 15 minutes', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const recentLeave = await liveMeeting(ana, earlier(now, 2 * HOUR), [
      { joinedAt: earlier(now, 2 * HOUR), leftAt: earlier(now, LIVE_QUIET_MS - MINUTE) },
    ]);
    const recentJoin = await liveMeeting(ana, earlier(now, 2 * HOUR), [
      { joinedAt: earlier(now, LIVE_QUIET_MS - MINUTE), leftAt: null },
    ]);
    const justStarted = await liveMeeting(ana, earlier(now, LIVE_QUIET_MS - MINUTE), []);

    // LiveKit would call each room empty: they stay live only because they are not checked.
    await app.cleanup.run(now);

    for (const meeting of [recentLeave, recentJoin, justStarted]) {
      expect((await meetingRow(meeting.id))?.status).toBe('live');
    }
  });

  it('never ends a meeting it could not check, and still does the rest', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const meeting = await liveMeeting(ana, earlier(now, 2 * HOUR), []);
    const overdue = await waiting((await createMeeting(ana)).id, earlier(now, 1000));
    liveKit.down = true;

    const report = await app.cleanup.run(now);

    expect(report.liveMeetings?.skipped).toBeGreaterThanOrEqual(1);
    expect((await meetingRow(meeting.id))?.status).toBe('live');
    expect(await requestStatus(overdue.id)).toBe('expired');

    liveKit.down = false;
    await app.cleanup.run(now);
    expect((await meetingRow(meeting.id))?.status).toBe('ended');
  });

  it('does not ask LiveKit when the server has no LiveKit settings', async () => {
    const now = new Date();
    const meeting = await liveMeeting(await register('Ana Host'), earlier(now, 2 * HOUR), []);
    const withoutLiveKit = buildApp(testConfig(), { prisma });
    try {
      const report = await withoutLiveKit.cleanup.run(now);
      expect(report.liveMeetings).toBeNull();
      expect((await meetingRow(meeting.id))?.status).toBe('live');
    } finally {
      await withoutLiveKit.close();
    }
  });
});

describe('cleanup: retention (docs/DATABASE.md §7)', () => {
  it('deletes ended and cancelled meetings 12 months after they ended, with their rows', async () => {
    const now = new Date();
    const ana = await register('Ana Host');
    const yearAgo = new Date(now);
    yearAgo.setUTCMonth(yearAgo.getUTCMonth() - 12);

    const old = await liveMeeting(ana, earlier(yearAgo, 2 * DAY), [
      { joinedAt: earlier(yearAgo, 2 * DAY), leftAt: earlier(yearAgo, DAY) },
    ]);
    await prisma.meeting.update({
      where: { id: old.id },
      data: { status: 'ended', endedAt: earlier(yearAgo, DAY) },
    });
    await waiting(old.id, earlier(yearAgo, DAY));
    const cancelled = (await createMeeting(ana)).id;
    await prisma.meeting.update({
      where: { id: cancelled },
      data: { status: 'cancelled', endedAt: earlier(yearAgo, MINUTE) },
    });
    const kept = (await createMeeting(ana)).id;
    await prisma.meeting.update({
      where: { id: kept },
      data: { status: 'ended', endedAt: later(yearAgo, DAY) },
    });

    const report = await app.cleanup.run(now);

    expect(report.deleted.meetings).toBeGreaterThanOrEqual(2);
    expect(await meetingRow(old.id)).toBeNull();
    expect(await meetingRow(cancelled)).toBeNull();
    expect(await prisma.meetingMember.count({ where: { meetingId: old.id } })).toBe(0);
    expect(await prisma.joinRequest.count({ where: { meetingId: old.id } })).toBe(0);
    expect(await prisma.participantSession.count({ where: { meetingId: old.id } })).toBe(0);
    expect(await meetingRow(kept)).not.toBeNull();
    // The account itself stays.
    expect(await prisma.user.count({ where: { id: ana.id } })).toBe(1);
  });

  it('deletes audit events after 90 days and webhook ids after 7 days', async () => {
    const now = new Date();
    const old = await prisma.auditEvent.create({
      data: { action: 'test.old', createdAt: earlier(now, 90 * DAY + MINUTE) },
    });
    const recent = await prisma.auditEvent.create({
      data: { action: 'test.recent', createdAt: earlier(now, 90 * DAY - MINUTE) },
    });
    const oldEvent = `EV_${randomUUID()}`;
    const recentEvent = `EV_${randomUUID()}`;
    await prisma.livekitWebhookEvent.createMany({
      data: [
        { id: oldEvent, event: 'room_started', receivedAt: earlier(now, 7 * DAY + MINUTE) },
        { id: recentEvent, event: 'room_started', receivedAt: earlier(now, 7 * DAY - MINUTE) },
      ],
    });

    await app.cleanup.run(now);

    expect(await prisma.auditEvent.count({ where: { id: old.id } })).toBe(0);
    expect(await prisma.auditEvent.count({ where: { id: recent.id } })).toBe(1);
    expect(await prisma.livekitWebhookEvent.count({ where: { id: oldEvent } })).toBe(0);
    expect(await prisma.livekitWebhookEvent.count({ where: { id: recentEvent } })).toBe(1);
  });

  it('deletes refresh tokens 7 days after they expired or were revoked', async () => {
    const now = new Date();
    const ana = await register('Ana');
    const token = (dates: { expiresAt: Date; revokedAt?: Date }) =>
      prisma.refreshToken.create({
        data: {
          userId: ana.id,
          familyId: randomUUID(),
          tokenHash: randomBytes(32),
          authenticatedAt: earlier(now, 40 * DAY),
          createdAt: earlier(now, 40 * DAY),
          ...dates,
        },
      });
    const expired = await token({ expiresAt: earlier(now, 7 * DAY + MINUTE) });
    const revoked = await token({
      expiresAt: later(now, DAY),
      revokedAt: earlier(now, 7 * DAY + MINUTE),
    });
    const recentlyExpired = await token({ expiresAt: earlier(now, 7 * DAY - MINUTE) });
    const recentlyRevoked = await token({
      expiresAt: later(now, DAY),
      revokedAt: earlier(now, 7 * DAY - MINUTE),
    });

    await app.cleanup.run(now);

    const left = await prisma.refreshToken.findMany({
      where: { id: { in: [expired.id, revoked.id, recentlyExpired.id, recentlyRevoked.id] } },
      select: { id: true },
    });
    expect(left.map((row) => row.id).sort()).toEqual(
      [recentlyExpired.id, recentlyRevoked.id].sort(),
    );
  });

  it('deletes guest sessions 7 days after they expired; their names stay in meetings', async () => {
    const now = new Date();
    const tamu = await guest('Tamu Lama');
    const meeting = (await createMeeting(await register('Ana Host'))).id;
    const member = await addMember(prisma, meeting, tamu, { guestSessionId: tamu.id });
    await prisma.meetingMember.update({
      where: { id: member.id },
      data: { displayName: 'Tamu Lama' },
    });
    await prisma.guestSession.update({
      where: { id: tamu.id },
      data: { createdAt: earlier(now, 8 * DAY), expiresAt: earlier(now, 7 * DAY + MINUTE) },
    });
    const current = await guest('Tamu Baru');
    await prisma.guestSession.update({
      where: { id: current.id },
      data: { createdAt: earlier(now, 8 * DAY), expiresAt: earlier(now, 7 * DAY - MINUTE) },
    });

    await app.cleanup.run(now);

    expect(await prisma.guestSession.count({ where: { id: tamu.id } })).toBe(0);
    expect(await prisma.refreshToken.count({ where: { guestSessionId: tamu.id } })).toBe(0);
    expect(
      await prisma.meetingMember.findUniqueOrThrow({ where: { id: member.id } }),
    ).toMatchObject({ guestSessionId: null, displayName: 'Tamu Lama' });
    expect(await prisma.guestSession.count({ where: { id: current.id } })).toBe(1);
  });

  it('deletes rate-limit counters after a day', async () => {
    const now = new Date();
    const key = `test:${randomUUID()}`;
    await prisma.rateLimitCounter.createMany({
      data: [
        { key, windowStart: earlier(now, DAY + MINUTE), count: 3 },
        { key, windowStart: earlier(now, DAY - MINUTE), count: 1 },
      ],
    });

    await app.cleanup.run(now);

    const left = await prisma.rateLimitCounter.findMany({ where: { key } });
    expect(left.map((row) => row.windowStart)).toEqual([earlier(now, DAY - MINUTE)]);
  });
});

describe('GET /internal/cleanup (Vercel Cron)', () => {
  it('runs the job for the cron secret and returns the report', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/internal/cleanup',
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toMatchObject({
      startedAt: expect.any(String),
      waitingRequestsExpired: expect.any(Number),
      meetingsNotStartedEnded: expect.any(Number),
      liveMeetings: { checked: expect.any(Number), ended: expect.any(Number) },
      deleted: { meetings: expect.any(Number), rateLimitCounters: expect.any(Number) },
    });
  });

  it.each([
    ['no authorization', undefined],
    ['a wrong secret', `Bearer ${CRON_SECRET}x`],
    ['a prefix of the secret', `Bearer ${CRON_SECRET.slice(0, 10)}`],
    ['the secret without Bearer', CRON_SECRET],
    ['a user access token', 'user-token'],
  ])('answers 401 to %s', async (_name, authorization) => {
    const header =
      authorization === 'user-token' ? `Bearer ${(await register('Ana')).token}` : authorization;
    const response = await app.inject({
      method: 'GET',
      url: '/internal/cleanup',
      headers: header === undefined ? {} : { authorization: header },
    });
    expectProblem(response, 401, 'UNAUTHENTICATED');
    expect(response.headers['www-authenticate']).toBe('Bearer');
  });

  it('answers 503 when the server has no CRON_SECRET', async () => {
    const withoutSecret = buildApp(testConfig(), { prisma });
    try {
      const response = await call(
        'GET',
        '/internal/cleanup',
        { token: CRON_SECRET },
        withoutSecret,
      );
      expectProblem(response, 503, 'NOT_CONFIGURED');
    } finally {
      await withoutSecret.close();
    }
  });
});
