import { z } from 'zod';

export const checkStatusSchema = z.enum(['ok', 'error']);

export const healthzResponseSchema = z.object({
  status: z.literal('ok'),
});

export const readyzResponseSchema = z.object({
  status: z.literal('ready'),
  /** One entry per dependency: `database` now, `livekit` from Phase 3. */
  checks: z.record(z.string(), checkStatusSchema),
});
