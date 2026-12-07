import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { checkStatusSchema } from '../health/health.schemas.js';
import type { HealthService } from '../health/health.service.js';
import {
  HOME_LANGUAGES,
  pickLanguage,
  renderHomePage,
  SOURCE_URL,
  type VideoStatus,
} from './home.page.js';

export interface HomeRoutesOptions {
  healthService: HealthService;
}

/** The page has no scripts, fonts or external resources; inline styles only. */
const HOME_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const homeQuerySchema = z.object({
  // An unknown value is ignored (the page falls back to Accept-Language), never a 400.
  lang: z.enum(HOME_LANGUAGES).optional().catch(undefined),
});

/** What API clients (anything not asking for `text/html`) get. */
const homeJsonSchema = z.object({
  name: z.literal('Meetly API'),
  status: z.literal('ok'),
  checks: z.object({
    database: checkStatusSchema,
    livekit: z.union([checkStatusSchema, z.literal('not_configured')]),
  }),
  links: z.object({ healthz: z.string(), readyz: z.string(), source: z.url() }),
});

const homeResponseSchema = {
  200: {
    description: 'JSON for API clients; the landing page for browsers (`Accept: text/html`).',
    content: {
      'application/json': { schema: homeJsonSchema },
      'text/html': { schema: z.string() },
    },
  },
};

/**
 * `GET /`: a landing page for people who open the server's address in a browser (the
 * repository's website link points here). API clients get a short JSON description instead.
 * Public. Shows the live database and LiveKit status from the readiness checks.
 */
export const homeRoutes: FastifyPluginAsyncZod<HomeRoutesOptions> = async (app, options) => {
  const { healthService } = options;

  const schema = { querystring: homeQuerySchema, response: homeResponseSchema };
  app.get('/', { schema }, async (request, reply) => {
    const { checks } = await healthService.readiness(request.log);
    const database = checks.database ?? 'error';
    // No `livekit` check means LiveKit is not configured on this server.
    const livekit: VideoStatus = checks.livekit ?? 'not_configured';
    reply.header('cache-control', 'no-store').header('vary', 'Accept, Accept-Language');

    if (!(request.headers.accept ?? '').includes('text/html')) {
      return {
        name: 'Meetly API' as const,
        status: 'ok' as const,
        checks: { database, livekit },
        links: { healthz: '/healthz', readyz: '/readyz', source: SOURCE_URL },
      };
    }

    const lang = pickLanguage(request.headers['accept-language'], request.query.lang);
    return reply
      .type('text/html; charset=utf-8')
      .header('content-language', lang)
      .header('content-security-policy', HOME_CSP)
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .send(renderHomePage({ lang, database, livekit }));
  });
};
