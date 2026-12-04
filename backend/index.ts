/**
 * Vercel entrypoint (Vercel project settings: Root Directory `backend`, Framework Preset Fastify).
 * Locally, run `src/server.ts` instead (`npm run dev`, `npm start`).
 *
 * Vercel's Fastify preset serves the first of app, index, server, src/app, src/index, src/server
 * (.ts/.js) that imports `fastify`, so this file must stay at the top level and keep the import
 * below. Without it Vercel picks `src/app.ts`, which builds the app but never serves it.
 */
import 'fastify';
import { createVercelHandler } from './src/vercel.js';

export default createVercelHandler(process.env);
