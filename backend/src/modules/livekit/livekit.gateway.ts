import { AppError } from '../../lib/errors.js';

/** What a client needs to connect to a LiveKit room (docs/API_SPECIFICATION.md §2). */
export interface LiveKitCredentials {
  url: string;
  token: string;
  expiresAt: Date;
}

export interface RoomOptions {
  /** Also enforced by LiveKit itself (FR-MEET-06). */
  maxParticipants: number;
  /** Seconds an empty room stays open after it was created and nobody joined. */
  emptyTimeoutSeconds: number;
  /** Seconds the room stays open after the last person left (time to reconnect). */
  departureTimeoutSeconds: number;
}

/** The access token for one member (docs/API_SPECIFICATION.md §8). */
export interface TokenRequest {
  roomName: string;
  /** `m_<memberId>`, never a user id or email. */
  identity: string;
  /** Display name shown to the others. */
  name: string;
  attributes: { role: string; memberId: string; guest: 'true' | 'false' };
  /** Screen sharing is added to camera and microphone when the meeting allows it. */
  allowScreenShare: boolean;
}

/**
 * The only door to LiveKit (docs/ARCHITECTURE.md §6): services call this interface; only its
 * implementation touches the LiveKit SDK. Tests use a fake.
 */
export interface LiveKitGateway {
  /** Creates the room with these limits if it does not exist yet. */
  ensureRoom(roomName: string, options: RoomOptions): Promise<void>;
  /** Identities connected to the room now; empty when the room does not exist. */
  listParticipants(roomName: string): Promise<string[]>;
  createToken(request: TokenRequest): Promise<LiveKitCredentials>;
  /**
   * Sends a reliable data message on `topic` to the given identities in the room.
   * An empty list sends nothing (LiveKit would read it as "everyone").
   */
  sendData(
    roomName: string,
    topic: string,
    payload: unknown,
    destinationIdentities: string[],
  ): Promise<void>;
  /** Resolves when the LiveKit API answers and accepts our key (readiness check). */
  ping(): Promise<void>;
}

export function liveKitUnavailable(detail = 'The media server is not reachable.', cause?: unknown) {
  return new AppError({
    status: 503,
    code: 'LIVEKIT_UNAVAILABLE',
    title: 'Media server unavailable',
    detail,
    headers: { 'retry-after': '5' },
    cause,
  });
}

/**
 * Used while LIVEKIT_* settings are missing: every call answers `503 LIVEKIT_UNAVAILABLE`, so
 * nothing pretends a call can start (docs/PROGRESS.md: no fake video calls).
 */
export function createUnconfiguredLiveKitGateway(): LiveKitGateway {
  const fail = async (): Promise<never> => {
    throw liveKitUnavailable('Video calls are not set up on this server yet.');
  };
  return {
    ensureRoom: fail,
    listParticipants: fail,
    createToken: fail,
    sendData: fail,
    ping: fail,
  };
}
