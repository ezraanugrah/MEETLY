import { decodeJwt } from 'jose';
import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
  TwirpError,
  type VideoGrant,
  type WebhookEvent,
  WebhookReceiver,
} from 'livekit-server-sdk';
import type { LiveKitConfig } from '../../config/env.js';
import {
  invalidWebhook,
  type LiveKitGateway,
  type LiveKitWebhookEvent,
  type MuteSource,
  type TokenRequest,
  type WebhookVerifier,
} from './livekit.gateway.js';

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

/** LiveKit answers "not found" for a room or participant that is not there (or already gone). */
function isNotFound(error: unknown): boolean {
  return error instanceof TwirpError && (error.status === 404 || error.code === 'not_found');
}

/** Runs `call`; "not found" means there was nothing to act on. */
async function unlessGone<T>(call: () => Promise<T>, gone: T): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (isNotFound(error)) return gone;
    throw error;
  }
}

const MUTE_SOURCES: Record<MuteSource, TrackSource> = {
  microphone: TrackSource.MICROPHONE,
  camera: TrackSource.CAMERA,
};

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
      const participants = await unlessGone(() => rooms.listParticipants(roomName), []);
      return participants.map((participant) => participant.identity);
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
      const data = new TextEncoder().encode(JSON.stringify(payload));
      await unlessGone(
        () =>
          rooms.sendData(roomName, data, DataPacket_Kind.RELIABLE, {
            topic,
            destinationIdentities,
          }),
        undefined,
      );
    },

    async muteTracks(roomName, identity, source) {
      const participant = await unlessGone(() => rooms.getParticipant(roomName, identity), null);
      if (!participant) return 0;
      const tracks = participant.tracks.filter(
        (track) => track.source === MUTE_SOURCES[source] && !track.muted,
      );
      let muted = 0;
      for (const track of tracks) {
        // `false` back means the participant left meanwhile.
        const done = await unlessGone(
          () => rooms.mutePublishedTrack(roomName, identity, track.sid, true).then(() => true),
          false,
        );
        if (done) muted += 1;
      }
      return muted;
    },

    async removeParticipant(roomName, identity) {
      // No `revokeTokenTs`: LiveKit 1.13.11 accepted a held token after removal with or without it.
      await unlessGone(() => rooms.removeParticipant(roomName, identity), undefined);
    },

    async updateAttributes(roomName, identity, attributes) {
      await unlessGone(
        () => rooms.updateParticipant(roomName, identity, { attributes }).then(() => undefined),
        undefined,
      );
    },

    async deleteRoom(roomName) {
      await unlessGone(() => rooms.deleteRoom(roomName), undefined);
    },

    async ping() {
      // Any authenticated call proves the server answers and accepts our key.
      await rooms.listRooms(['meetly-readiness-check']);
    },
  };
}

/**
 * `livekit.DisconnectReason` values (`@livekit/protocol`, not re-exported by the SDK). LiveKit
 * sends the names in webhook JSON; the SDK turns them into these numbers.
 */
const DISCONNECT_REASONS = [
  'UNKNOWN_REASON',
  'CLIENT_INITIATED',
  'DUPLICATE_IDENTITY',
  'SERVER_SHUTDOWN',
  'PARTICIPANT_REMOVED',
  'ROOM_DELETED',
  'STATE_MISMATCH',
  'JOIN_FAILURE',
  'MIGRATION',
  'SIGNAL_CLOSE',
  'ROOM_CLOSED',
  'USER_UNAVAILABLE',
  'USER_REJECTED',
  'SIP_TRUNK_FAILURE',
  'CONNECTION_TIMEOUT',
  'MEDIA_FAILURE',
  'AGENT_ERROR',
] as const;

/** `livekit.ParticipantInfo.Kind.STANDARD`: a person's app (not an agent, egress, ingress or SIP). */
const STANDARD_KIND = 0;

const fromSeconds = (seconds: bigint) => (seconds > 0n ? new Date(Number(seconds) * 1000) : null);

function toWebhookEvent(event: WebhookEvent): LiveKitWebhookEvent {
  const { room, participant } = event;
  const reason = participant
    ? (DISCONNECT_REASONS[participant.disconnectReason] ?? `REASON_${participant.disconnectReason}`)
    : '';
  return {
    id: event.id,
    event: event.event,
    createdAt: fromSeconds(event.createdAt),
    room: room ? { name: room.name, sid: room.sid } : null,
    participant: participant
      ? {
          sid: participant.sid,
          identity: participant.identity,
          standard: participant.kind === STANDARD_KIND,
          joinedAt:
            participant.joinedAtMs > 0n
              ? new Date(Number(participant.joinedAtMs))
              : fromSeconds(participant.joinedAt),
          leftOnPurpose: reason === 'CLIENT_INITIATED',
          disconnectReason: reason,
        }
      : null,
  };
}

/**
 * Checks LiveKit webhooks (API §8): the `Authorization` header is a JWT signed with our API
 * secret, issued for our API key, whose `sha256` claim is the hash of the raw body.
 */
export function createLiveKitWebhookVerifier(config: LiveKitConfig): WebhookVerifier {
  const receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
  return async (rawBody, authorization) => {
    if (!authorization) throw invalidWebhook();
    let event: WebhookEvent;
    try {
      event = await receiver.receive(rawBody, authorization);
    } catch (error) {
      throw invalidWebhook(error);
    }
    return toWebhookEvent(event);
  };
}
