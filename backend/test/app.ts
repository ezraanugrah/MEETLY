import { type AppDeps, buildApp as buildRealApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import { checkResponse } from './contract/responses.js';

/**
 * The app as tests use it: the real `buildApp`, plus a contract check of every response it sends
 * against openapi.yaml (task 3.6). A response that differs fails the test that received it.
 */
export function buildApp(config: AppConfig, deps: AppDeps) {
  const app = buildRealApp(config, deps);
  app.addHook('onSend', async (request, reply, payload) => {
    const contentType = reply.getHeader('content-type');
    checkResponse({
      method: request.method,
      route: request.routeOptions.url,
      url: request.url,
      status: reply.statusCode,
      contentType: typeof contentType === 'string' ? contentType : undefined,
      payload,
    });
    return payload;
  });
  return app;
}
