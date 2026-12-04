import type {
  LiveKitCredentials,
  LiveKitGateway,
  RoomOptions,
  TokenRequest,
} from '../../src/modules/livekit/livekit.gateway.js';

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

  async ping(): Promise<void> {
    this.failIfDown();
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
