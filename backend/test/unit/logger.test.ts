import { Writable } from 'node:stream';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { loggerOptions } from '../../src/lib/logger.js';

/** Builds a Fastify logger with the app's options, writing JSON lines into `lines`. */
function captureLogger() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(JSON.parse(chunk.toString()));
      callback();
    },
  });
  const options = loggerOptions({ logLevel: 'info' });
  const app = Fastify({ logger: { ...(options as object), stream } });
  return { log: app.log, lines };
}

describe('logger redaction', () => {
  it('censors credentials at the top level and in nested objects', () => {
    const { log, lines } = captureLogger();
    log.info(
      {
        password: 'p1',
        token: 't1',
        refreshToken: 'r1',
        idToken: 'i1',
        body: { password: 'p2', user: { password: 'p3', accessToken: 'a3' }, email: 'ana@x.io' },
        request: { headers: { authorization: 'Bearer abc', cookie: 'sid=1', host: 'api' } },
      },
      'login attempt',
    );

    const line = JSON.stringify(lines[0]);
    for (const secret of ['p1', 't1', 'r1', 'i1', 'p2', 'p3', 'a3', 'Bearer abc', 'sid=1']) {
      expect(line).not.toContain(`"${secret}"`);
    }
    expect(lines[0]).toMatchObject({
      password: '[Redacted]',
      body: { password: '[Redacted]', email: 'ana@x.io', user: { password: '[Redacted]' } },
      request: { headers: { authorization: '[Redacted]', cookie: '[Redacted]', host: 'api' } },
    });
  });
});
