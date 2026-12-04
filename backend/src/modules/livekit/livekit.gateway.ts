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

/** A published track a host can mute (FR-HOST-01). */
export type MuteSource = 'microphone' | 'camera';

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
  /**
   * Server-mutes the participant's published tracks of `source` and returns how many it muted.
   * 0 when they publish none or are not connected. LiveKit lets nobody unmute someone else.
   */
  muteTracks(roomName: string, identity: string, source: MuteSource): Promise<number>;
  /**
   * Disconnects the participant; nothing happens if they are not connected. LiveKit does not
   * revoke the token they hold (checked on 1.13.11, ADR 029), so until it expires they could
   * reconnect with it: the API refuses them new tokens, and webhooks (task 3.5) remove them again.
   */
  removeParticipant(roomName: string, identity: string): Promise<void>;
  /** Changes the given attributes (others stay); nothing happens if they are not connected. */
  updateAttributes(
    roomName: string,
    identity: string,
    attributes: Record<string, string>,
  ): Promise<void>;
  /** Deletes the room, which disconnects everyone; nothing happens if it does not exist. */
  deleteRoom(roomName: string): Promise<void>;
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

/** Runs a gateway call; a LiveKit failure becomes `503 LIVEKIT_UNAVAILABLE`, nothing else is hidden. */
export async function viaLiveKit<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw liveKitUnavailable(undefined, error);
  }
}

/**
 * Used while LIVEKIT_* settings are missing (ADR 028, 029). Whatever would start or join a call
 * answers `503 LIVEKIT_UNAVAILABLE`, so nothing pretends a call can start (docs/PROGRESS.md: no
 * fake video calls). Calls about people in a room see an empty room, which is the truth: without
 * LiveKit nobody can be in one. So removing someone or ending a meeting still works.
 */
export function createUnconfiguredLiveKitGateway(): LiveKitGateway {
  const fail = async (): Promise<never> => {
    throw liveKitUnavailable('Video calls are not set up on this server yet.');
  };
  const nobodyThere = async (): Promise<void> => {};
  return {
    ensureRoom: fail,
    createToken: fail,
    ping: fail,
    listParticipants: async () => [],
    muteTracks: async () => 0,
    sendData: nobodyThere,
    removeParticipant: nobodyThere,
    updateAttributes: nobodyThere,
    deleteRoom: nobodyThere,
  };
}
