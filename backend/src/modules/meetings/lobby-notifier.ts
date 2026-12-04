import type { LiveKitGateway } from '../livekit/livekit.gateway.js';
import { toJoinRequestDto } from './join.schemas.js';
import type { JoinRequestRecord } from './join-requests.repository.js';
import type { MeetingRecord, MeetingsRepository } from './meetings.repository.js';

/** LiveKit data topic for waiting-room notices to hosts and co-hosts (API §8). */
export const LOBBY_TOPIC = 'meetly.lobby';

export type LobbyNotice = 'join_request.created' | 'join_request.updated';

export type LobbyNotifier = (
  meeting: MeetingRecord,
  type: LobbyNotice,
  request: JoinRequestRecord,
) => Promise<void>;

/**
 * Tells the host and co-hosts in the room about a waiting-room change. Best effort: a failure
 * is logged and never fails the request (hosts also see the list through the API).
 */
export function createLobbyNotifier(deps: {
  meetings: MeetingsRepository;
  liveKit: LiveKitGateway;
  onError: (error: unknown, context: string) => void;
}): LobbyNotifier {
  return async (meeting, type, request) => {
    try {
      const staff = await deps.meetings.listStaffIdentities(meeting.id);
      if (staff.length === 0) return;
      await deps.liveKit.sendData(
        meeting.livekitRoomName,
        LOBBY_TOPIC,
        { type, joinRequest: toJoinRequestDto(request) },
        staff,
      );
    } catch (error) {
      deps.onError(error, `lobby notice ${type}`);
    }
  };
}
