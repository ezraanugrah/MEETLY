import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { HealthService } from '../health/health.service.js';
import { HOME_LANGUAGES, pickLanguage, renderHomePage, SOURCE_URL } from './home.page.js';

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

/**
 * `GET /`: a landing page for people who open the server's address in a browser (the
 * repository's website link points here). API clients get a short JSON description instead.
 * Public. Shows the live database and LiveKit status from the readiness checks.
 */
export const homeRoutes: FastifyPluginAsyncZod<HomeRoutesOptions> = async (app, options) => {
  const { healthService } = options;

  app.get('/', { schema: { querystring: homeQuerySchema } }, async (request, reply) => {
    const { checks } = await healthService.readiness(request.log);
    const database = checks.database ?? 'error';
    // No `livekit` check means LiveKit is not configured on this server.
    const livekit = checks.livekit ?? 'not_configured';
    reply.header('cache-control', 'no-store').header('vary', 'Accept, Accept-Language');

    if (!(request.headers.accept ?? '').includes('text/html')) {
      return {
        name: 'Meetly API',
        status: 'ok',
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
