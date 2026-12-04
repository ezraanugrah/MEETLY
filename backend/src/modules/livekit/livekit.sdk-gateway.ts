import { decodeJwt } from 'jose';
import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
  TwirpError,
  type VideoGrant,
} from 'livekit-server-sdk';
import type { LiveKitConfig } from '../../config/env.js';
import type { LiveKitGateway, TokenRequest } from './livekit.gateway.js';

/** Tokens are only needed to connect; LiveKit refreshes them for connected participants (API §8). */
export const TOKEN_TTL_SECONDS = 10 * 60;

/**
 * Each LiveKit API attempt gives up after this, so a request never hangs on an unreachable
 * server. For LiveKit Cloud the SDK retries other regions (at most 3 attempts in all).
 */
export const LIVEKIT_REQUEST_TIMEOUT_SECONDS = 5;

/**
 * Every grant is set explicitly, because LiveKit allows what a token leaves out (API §8).
 * Clients never get admin rights: host actions go through the Meetly API.
 */
export function tokenGrant(
  request: Pick<TokenRequest, 'roomName' | 'allowScreenShare'>,
): VideoGrant {
  return {
    roomJoin: true,
    room: request.roomName,
    canSubscribe: true,
    canPublish: true,
    canPublishData: true,
    canPublishSources: [
      TrackSource.CAMERA,
      TrackSource.MICROPHONE,
      ...(request.allowScreenShare ? [TrackSource.SCREEN_SHARE] : []),
    ],
    canUpdateOwnMetadata: false,
    canSubscribeMetrics: false,
    roomAdmin: false,
    roomCreate: false,
    roomList: false,
    roomRecord: false,
    ingressAdmin: false,
    hidden: false,
    recorder: false,
    agent: false,
  };
}

/** LiveKit answers "not found" for a room nobody has created yet (or that already closed). */
function isNotFound(error: unknown): boolean {
  return error instanceof TwirpError && (error.status === 404 || error.code === 'not_found');
}

/**
 * The real gateway (docs/ARCHITECTURE.md §6): the only code that touches the LiveKit SDK.
 * Works with a self-hosted server and with LiveKit Cloud alike.
 */
export function createLiveKitGateway(
  config: LiveKitConfig,
  options: { requestTimeoutSeconds?: number } = {},
): LiveKitGateway {
  const rooms = new RoomServiceClient(config.apiUrl, config.apiKey, config.apiSecret, {
    requestTimeout: options.requestTimeoutSeconds ?? LIVEKIT_REQUEST_TIMEOUT_SECONDS,
  });

  return {
    async ensureRoom(roomName, room) {
      // Creating a room that exists returns it unchanged, so this is safe to repeat.
      await rooms.createRoom({
        name: roomName,
        maxParticipants: room.maxParticipants,
        emptyTimeout: room.emptyTimeoutSeconds,
        departureTimeout: room.departureTimeoutSeconds,
      });
    },

    async listParticipants(roomName) {
      try {
        const participants = await rooms.listParticipants(roomName);
        return participants.map((participant) => participant.identity);
      } catch (error) {
        if (isNotFound(error)) return [];
        throw error;
      }
    },

    async createToken(request) {
      const token = new AccessToken(config.apiKey, config.apiSecret, {
        identity: request.identity,
        name: request.name,
        ttl: TOKEN_TTL_SECONDS,
        attributes: { ...request.attributes },
      });
      token.addGrant(tokenGrant(request));
      const jwt = await token.toJwt();
      // The SDK sets `exp` from its own clock; report exactly that.
      const { exp } = decodeJwt(jwt);
      if (exp === undefined) throw new Error('LiveKit token has no expiry');
      return { url: config.url, token: jwt, expiresAt: new Date(exp * 1000) };
    },

    async sendData(roomName, topic, payload, destinationIdentities) {
      // LiveKit sends to the whole room when the list is empty: never broadcast by accident.
      if (destinationIdentities.length === 0) return;
      try {
        await rooms.sendData(
          roomName,
          new TextEncoder().encode(JSON.stringify(payload)),
          DataPacket_Kind.RELIABLE,
          { topic, destinationIdentities },
        );
      } catch (error) {
        if (isNotFound(error)) return; // nobody is in the room to tell
        throw error;
      }
    },

    async ping() {
      // Any authenticated call proves the server answers and accepts our key.
      await rooms.listRooms(['meetly-readiness-check']);
    },
  };
}
