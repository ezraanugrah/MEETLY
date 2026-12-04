import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVercelHandler, type VercelHandler } from '../../src/vercel.js';

/** Serves the handler the way Vercel's Node runtime does: a plain (req, res) listener. */
async function serve(handler: VercelHandler): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => void handler(req, res));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}` };
}

describe('Vercel handler', () => {
  let handler: VercelHandler | undefined;
  let server: Server | undefined;

  afterEach(async () => {
    server?.close();
    await handler?.close();
    server = undefined;
    handler = undefined;
    vi.restoreAllMocks();
  });

  it('serves the API when the environment is valid', async () => {
    handler = createVercelHandler({ ...process.env, LOG_LEVEL: 'silent' });
    let url: string;
    ({ server, url } = await serve(handler));

    const health = await fetch(`${url}/healthz`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });

    const ready = await fetch(`${url}/readyz`);
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: 'ready', checks: { database: 'ok' } });

    const missing = await fetch(`${url}/does-not-exist`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toMatch(/^application\/problem\+json/);
  });

  it('answers 503 NOT_CONFIGURED instead of crashing when DATABASE_URL is missing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    handler = createVercelHandler({ NODE_ENV: 'production' });
    let url: string;
    ({ server, url } = await serve(handler));

    const response = await fetch(`${url}/healthz`, {
      headers: { 'x-request-id': 'vercel-test-1' },
    });
    expect(response.status).toBe(503);
    expect(response.headers.get('content-type')).toMatch(/^application\/problem\+json/);
    expect(response.headers.get('x-request-id')).toBe('vercel-test-1');
    expect(await response.json()).toEqual({
      type: 'https://meetly.app/problems/not-configured',
      title: 'Service Unavailable',
      status: 503,
      code: 'NOT_CONFIGURED',
      detail: 'The server is not configured yet.',
      requestId: 'vercel-test-1',
    });

    // The log names the variable; the response does not.
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0]?.[0])).toContain('DATABASE_URL: is required');
  });

  it('never logs the value of an invalid DATABASE_URL', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    handler = createVercelHandler({ DATABASE_URL: 'mysql://user:s3cret-value@db/meetly' });

    expect(log).toHaveBeenCalledOnce();
    const message = String(log.mock.calls[0]?.[0]);
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('s3cret-value');
  });
});
