import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { App } from '../src/app.js';
import type { PrismaClient } from '../src/lib/prisma.js';
import { uuidv7 } from '../src/lib/uuid.js';

// Helpers for integration tests that go through the HTTP API (`app.inject`).

export const PASSWORD = 'kopi susu gula aren';

export interface Account {
  id: string;
  token: string;
}

export interface MeetingBody {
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

let currentApp: App | undefined;

/** The app the helpers call; set once per test file in `beforeAll`. */
export function useApp(app: App): void {
  currentApp = app;
}

function appOrThrow(): App {
  if (!currentApp) throw new Error('Call useApp(app) in beforeAll first.');
  return currentApp;
}

export const uniqueEmail = () => `meet.${randomUUID()}@example.test`;

/** Every call gets its own IP unless given one, so per-IP limits never mix tests. */
export const uniqueIp = () =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;

export const inHours = (hours: number) =>
  new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

export function call(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  options: { token?: string; body?: unknown; ip?: string; language?: string } = {},
  target: App = appOrThrow(),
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

export async function register(displayName = 'Ana Putri'): Promise<Account> {
  const response = await call('POST', '/v1/auth/register', {
    body: { email: uniqueEmail(), password: PASSWORD, displayName },
  });
  expect(response.statusCode).toBe(201);
  const body = response.json() as { user: { id: string }; tokens: { accessToken: string } };
  return { id: body.user.id, token: body.tokens.accessToken };
}

export async function guest(displayName = 'Tamu'): Promise<Account> {
  const response = await call('POST', '/v1/auth/guest', { body: { displayName } });
  expect(response.statusCode).toBe(201);
  const body = response.json() as { guest: { id: string }; tokens: { accessToken: string } };
  return { id: body.guest.id, token: body.tokens.accessToken };
}

export async function createMeeting(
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

/** A member row written straight to the database, for rules that need one in a given state. */
export async function addMember(
  prisma: PrismaClient,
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
      userId: options.guestSessionId ? null : (account?.id ?? null),
      guestSessionId: options.guestSessionId ?? null,
      displayName: 'Member',
      role: options.role ?? 'participant',
      livekitIdentity: `m_${id}`,
      admittedAt: options.admitted === false ? null : new Date(),
      removedAt: options.removed ? new Date() : null,
    },
  });
}

export function expectProblem(
  response: { statusCode: number; json: () => unknown },
  status: number,
  code: string,
) {
  expect(response.statusCode).toBe(status);
  expect((response.json() as { code: string }).code).toBe(code);
}

export function fieldErrors(response: { json: () => unknown }): string[] {
  return ((response.json() as { errors?: { field: string }[] }).errors ?? []).map((e) => e.field);
}
