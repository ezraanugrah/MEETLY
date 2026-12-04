import type {
  LiveKitCredentials,
  LiveKitGateway,
  MuteSource,
  RoomOptions,
  TokenRequest,
} from '../../src/modules/livekit/livekit.gateway.js';

export interface FakeTrack {
  sid: string;
  source: MuteSource;
  muted: boolean;
}

/**
 * Stand-in for LiveKit in tests (docs/PROGRESS.md: tests use a fake gateway; the real server is
 * checked separately in task 3.3). It records what the API asked for. It never makes calls.
 */
export class FakeLiveKit implements LiveKitGateway {
  readonly rooms = new Map<string, RoomOptions>();
  /** Identities "connected" per room; tests fill it. */
  readonly connected = new Map<string, string[]>();
  readonly tokens: TokenRequest[] = [];
  readonly messages: { roomName: string; topic: string; payload: unknown; to: string[] }[] = [];
  /** Tracks published per `room/identity`; tests fill it with `publish`. */
  readonly tracks = new Map<string, FakeTrack[]>();
  readonly removed: { roomName: string; identity: string }[] = [];
  readonly attributeUpdates: {
    roomName: string;
    identity: string;
    attributes: Record<string, string>;
  }[] = [];
  readonly deletedRooms: string[] = [];
  /** When true, every call fails like an unreachable server. */
  down = false;

  async ensureRoom(roomName: string, options: RoomOptions): Promise<void> {
    this.failIfDown();
    if (!this.rooms.has(roomName)) this.rooms.set(roomName, options);
  }

  async listParticipants(roomName: string): Promise<string[]> {
    this.failIfDown();
    return [...(this.connected.get(roomName) ?? [])];
  }

  async createToken(request: TokenRequest): Promise<LiveKitCredentials> {
    this.failIfDown();
    this.tokens.push(request);
    return {
      url: 'wss://livekit.test',
      token: `token-for-${request.identity}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    };
  }

  async sendData(roomName: string, topic: string, payload: unknown, to: string[]): Promise<void> {
    this.failIfDown();
    this.messages.push({ roomName, topic, payload, to });
  }

  async muteTracks(roomName: string, identity: string, source: MuteSource): Promise<number> {
    this.failIfDown();
    if (!this.isConnected(roomName, identity)) return 0;
    const toMute = (this.tracks.get(`${roomName}/${identity}`) ?? []).filter(
      (track) => track.source === source && !track.muted,
    );
    for (const track of toMute) track.muted = true;
    return toMute.length;
  }

  async removeParticipant(roomName: string, identity: string): Promise<void> {
    this.failIfDown();
    this.removed.push({ roomName, identity });
    this.disconnect(roomName, identity);
  }

  async updateAttributes(
    roomName: string,
    identity: string,
    attributes: Record<string, string>,
  ): Promise<void> {
    this.failIfDown();
    if (this.isConnected(roomName, identity)) {
      this.attributeUpdates.push({ roomName, identity, attributes });
    }
  }

  async deleteRoom(roomName: string): Promise<void> {
    this.failIfDown();
    this.deletedRooms.push(roomName);
    this.rooms.delete(roomName);
    this.connected.delete(roomName);
  }

  async ping(): Promise<void> {
    this.failIfDown();
  }

  /** Test helper: the identity is in the room, publishing these tracks. */
  join(roomName: string, identity: string, sources: MuteSource[] = []): FakeTrack[] {
    const people = this.connected.get(roomName) ?? [];
    if (!people.includes(identity)) this.connected.set(roomName, [...people, identity]);
    const tracks = sources.map((source, index) => ({
      sid: `TR_${identity}_${index}`,
      source,
      muted: false,
    }));
    this.tracks.set(`${roomName}/${identity}`, tracks);
    return tracks;
  }

  tracksOf(roomName: string, identity: string): FakeTrack[] {
    return this.tracks.get(`${roomName}/${identity}`) ?? [];
  }

  isConnected(roomName: string, identity: string): boolean {
    return (this.connected.get(roomName) ?? []).includes(identity);
  }

  private disconnect(roomName: string, identity: string): void {
    const people = this.connected.get(roomName) ?? [];
    this.connected.set(
      roomName,
      people.filter((person) => person !== identity),
    );
  }

  tokensFor(identity: string): TokenRequest[] {
    return this.tokens.filter((token) => token.identity === identity);
  }

  messagesFor(roomName: string) {
    return this.messages.filter((message) => message.roomName === roomName);
  }

  private failIfDown(): void {
    if (this.down) throw new Error('connect ECONNREFUSED 127.0.0.1:7880');
  }
}
