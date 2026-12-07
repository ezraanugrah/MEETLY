import type { LiveKitGateway } from '../modules/livekit/livekit.gateway.js';
import type { RoomEventsRepository } from '../modules/meetings/room-events.repository.js';
import type { CleanupRepository, RetentionCounts } from './cleanup.repository.js';

/** Instant meetings nobody joined, and scheduled ones past their planned end, end after this. */
export const UNSTARTED_MEETING_MS = 24 * 60 * 60 * 1000;
/**
 * A live meeting is checked with LiveKit only after this long without anyone connecting or
 * leaving: well past LiveKit's own timeouts (empty room 300 s, departure 120 s, ADR 028).
 */
export const LIVE_QUIET_MS = 15 * 60 * 1000;
/** Rooms checked per run (one LiveKit call each, 5 s timeout); the rest wait for the next run. */
export const MAX_LIVE_CHECKS = 50;

export interface CleanupReport {
  startedAt: string;
  durationMs: number;
  waitingRequestsExpired: number;
  meetingsNotStartedEnded: number;
  /** `null`: LiveKit is not configured here, so no meeting can be live and nothing was checked. */
  liveMeetings: { checked: number; ended: number; skipped: number } | null;
  deleted: RetentionCounts;
}

export interface CleanupJob {
  /** One complete run. Safe to repeat or to overlap with another run. */
  run(now?: Date): Promise<CleanupReport>;
}

/**
 * Housekeeping (task 3.6, ADR 031): expires stale waiting-room requests, ends meetings that never
 * started or whose room is gone, and deletes data past its retention period
 * (docs/DATABASE.md §7). Run hourly by the long-running server and daily by Vercel Cron.
 */
export function createCleanupJob(deps: {
  cleanup: CleanupRepository;
  roomEvents: RoomEventsRepository;
  liveKit: LiveKitGateway;
  /** False when the server has no LiveKit settings: then no meeting is ever live. */
  liveKitConfigured: boolean;
  onLiveKitError: (error: unknown, context: string) => void;
}): CleanupJob {
  const { cleanup, roomEvents, liveKit } = deps;

  /** Ends live meetings whose room LiveKit reports empty or gone (its `room_finished` was lost). */
  async function endAbandonedLiveMeetings(now: Date) {
    const candidates = await cleanup.idleLiveMeetings(
      new Date(now.getTime() - LIVE_QUIET_MS),
      MAX_LIVE_CHECKS,
    );
    let ended = 0;
    let skipped = 0;
    for (const [index, meeting] of candidates.entries()) {
      let connected: string[];
      try {
        connected = await liveKit.listParticipants(meeting.livekitRoomName);
      } catch (error) {
        // Never end a meeting we could not check: LiveKit may be down while people talk. The
        // rest wait for the next run too, so an unreachable LiveKit costs one timeout, not 50.
        skipped = candidates.length - index;
        deps.onLiveKitError(error, 'cleanup: listing participants');
        break;
      }
      if (connected.length > 0) continue;
      // Ended at the last join or leave we know of, not when this run noticed: the history
      // must not show a meeting a day longer because the daily run found it late.
      if (await roomEvents.finishRoom(meeting.id, meeting.lastActivityAt, 'room_gone')) ended += 1;
      try {
        await liveKit.deleteRoom(meeting.livekitRoomName);
      } catch (error) {
        deps.onLiveKitError(error, 'cleanup: deleting room');
      }
    }
    return { checked: candidates.length, ended, skipped };
  }

  return {
    async run(now = new Date()) {
      const started = Date.now();
      // Meetings first: ending one expires its waiting requests in the same transaction.
      const meetingsNotStartedEnded = await cleanup.endUnstartedMeetings(now, UNSTARTED_MEETING_MS);
      const liveMeetings = deps.liveKitConfigured ? await endAbandonedLiveMeetings(now) : null;
      const waitingRequestsExpired = await cleanup.expireWaitingRequests(now);
      const deleted = await cleanup.deleteExpired(now);
      return {
        startedAt: now.toISOString(),
        durationMs: Date.now() - started,
        waitingRequestsExpired,
        meetingsNotStartedEnded,
        liveMeetings,
        deleted,
      };
    },
  };
}
