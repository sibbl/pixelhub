import {
  EMPTY_RATE_LIMIT,
  IDLE_INPUT,
  KART_ARCADE_ZONE,
  MAX_CLIENTS,
  MessageType,
  OFFICE_KART_BAYS,
  OFFICE_KART_CLEARANCE,
  SPAWN_POINTS,
  TICK_RATE,
  TILE_SIZE,
  checkRateLimit,
  createWorldMap,
  filterChatRecipients,
  officeKartObstacles,
  sanitizeInput,
  stepPlayer,
  validateChatMessage,
  validateDisplayName,
  type AudioTokenPayload,
  type ChatBroadcast,
  type ChatError,
  type JoinOptions,
  type KartOfficeEvent,
  type MovementInput,
  type Position,
  type RateLimitState,
  type WorldMap,
  PLAYER_COLORS,
} from '@pixelhub/shared';
import { Client, Room, ServerError } from 'colyseus';
import { issueLiveKitToken } from '../audio/livekit';
import {
  chatMessagesTotal,
  playersConnected,
  playersJoinedTotal,
  voiceTokensIssuedTotal,
} from '../metrics';
import { loadConfig, type LiveKitConfig } from '../config';
import { Player, WorldState } from './schema/WorldState';
import { officeOutfits } from './officeOutfits';
import { registerKartHorns } from './kartHorns';
import { driverPass, gameKartFleet, type KartDepot } from './kartFleet';
import { syncParkedKarts } from './schema/ParkedKartState';

/** Per-session server-side bookkeeping (never synced to clients). */
interface SessionData {
  readonly pass: string;
  readonly input: MovementInput;
  readonly chatLimit: RateLimitState;
}

export class WorldRoom extends Room<WorldState> {
  maxClients = MAX_CLIENTS;

  private readonly map: WorldMap = createWorldMap();
  private readonly storage: KartDepot = { kind: 'office', bays: OFFICE_KART_BAYS, bayClear: (bay, id) =>
    !Array.from(this.state.players.values()).some((p) => p.kartId && p.kartId !== id &&
      Math.hypot(p.x - bay.x, p.y - bay.y) < OFFICE_KART_CLEARANCE) };
  private sessions = new Map<string, SessionData>();
  private joinCounter = 0;
  private livekit: LiveKitConfig | null = null;
  private readonly announceKartEvent = (event: KartOfficeEvent): void => {
    this.broadcast(MessageType.KartEvent, event);
  };

  onCreate(): void {
    this.setState(new WorldState());
    // Voice is opt-in via LIVEKIT_* env vars; without them the world runs
    // exactly as before (no token messages, no client voice UI).
    this.livekit = loadConfig().livekit;
    registerKartHorns(this, (id) => {
      const player = this.state.players.get(id);
      return player?.inGrandPrix || player?.racing ? undefined : player;
    });

    this.onMessage(MessageType.Input, (client, payload: unknown) => {
      this.handleInput(client, payload);
    });
    this.onMessage(MessageType.Chat, (client, payload: unknown) => {
      this.handleChat(client, payload);
    });
    this.onMessage(MessageType.ToKartPortal, (client) => {
      const player = this.state.players.get(client.sessionId);
      const session = this.sessions.get(client.sessionId);
      if (!player || !session || player.inGrandPrix || player.racing) return;
      if (player.kartId) {
        gameKartFleet.release(this.storage, client.sessionId, player.kartId);
        player.kartId = 0;
        this.syncStorage();
      }
      player.x = (KART_ARCADE_ZONE.x + KART_ARCADE_ZONE.w / 2) * TILE_SIZE;
      player.y = (KART_ARCADE_ZONE.y + KART_ARCADE_ZONE.h / 2) * TILE_SIZE;
      this.sessions.set(client.sessionId, { ...session, input: IDLE_INPUT });
    });
    this.onMessage(MessageType.TakeKart, (client, requested: unknown) => {
      const player = this.state.players.get(client.sessionId);
      const session = this.sessions.get(client.sessionId);
      if (!player || !session || player.kartId || player.inGrandPrix) return;
      const kart = gameKartFleet.takeOffice(this.storage, client.sessionId, session.pass, requested, player);
      if (!kart) return;
      player.kartId = kart.id;
      player.kartAngle = kart.angle;
      player.x = kart.x;
      player.y = kart.y;
      this.syncStorage();
    });
    this.onMessage(MessageType.ParkKart, (client, id: unknown) => {
      const player = this.state.players.get(client.sessionId);
      if (player?.kartId && player.kartId === id) {
        gameKartFleet.release(this.storage, client.sessionId, player.kartId, { x: player.x, y: player.y, angle: player.kartAngle });
        player.kartId = 0;
        this.syncStorage();
      }
    });
    this.onMessage(MessageType.KartPresence, (client, active: unknown) => {
      const player = this.state.players.get(client.sessionId);
      const session = this.sessions.get(client.sessionId);
      if (player && session && typeof active === 'boolean') {
        if (active && player.kartId) {
          gameKartFleet.release(this.storage, client.sessionId, player.kartId);
          player.kartId = 0;
          this.syncStorage();
        }
        player.inGrandPrix = active;
        this.sessions.set(client.sessionId, { ...session, input: IDLE_INPUT });
      }
    });
    this.presence.subscribe(MessageType.KartEvent, this.announceKartEvent);

    this.setSimulationInterval((dtMs) => this.update(dtMs), 1000 / TICK_RATE);
  }

  onAuth(_client: Client, options: JoinOptions): { name: string } {
    const result = validateDisplayName(options?.name);
    if (!result.ok) {
      throw new ServerError(400, result.error);
    }
    return { name: result.value };
  }

  onJoin(client: Client, options?: JoinOptions, auth?: { name: string }): void {
    if (!auth) {
      throw new ServerError(500, 'Missing auth data.');
    }
    const spawn = this.spawnPosition(this.joinCounter);
    const color = typeof options?.color === 'string' && PLAYER_COLORS.includes(options.color)
      ? options.color : PLAYER_COLORS[this.joinCounter % PLAYER_COLORS.length];
    this.joinCounter += 1;

    const player = new Player();
    player.name = auth.name;
    player.color = color;
    player.x = spawn.x;
    player.y = spawn.y;
    this.state.players.set(client.sessionId, player);

    const pass = driverPass(options?.kartPass, client.sessionId);
    officeOutfits.set(pass, { sessionId: client.sessionId, color });
    this.sessions.set(client.sessionId, { input: IDLE_INPUT, chatLimit: EMPTY_RATE_LIMIT, pass });
    this.syncStorage();
    playersConnected.set(this.sessions.size);
    playersJoinedTotal.inc();
    this.sendAudioToken(client, auth.name);
  }

  /**
   * Issues LiveKit credentials for this player, fire-and-forget: a token
   * failure only disables voice for that client, never the whole join.
   */
  private sendAudioToken(client: Client, displayName: string): void {
    const livekit = this.livekit;
    if (!livekit) {
      return;
    }
    issueLiveKitToken(livekit, client.sessionId, displayName)
      .then((token) => {
        // The client may have left while the token was being signed.
        if (!this.sessions.has(client.sessionId)) {
          return;
        }
        const payload: AudioTokenPayload = { token, url: livekit.url };
        client.send(MessageType.AudioToken, payload);
        voiceTokensIssuedTotal.inc();
      })
      .catch((error: unknown) => {
        // eslint-disable-next-line no-console
        console.error(`Failed to issue LiveKit token for ${client.sessionId}`, error);
      });
  }

  async onLeave(client: Client, consented: boolean): Promise<void> {
    const player = this.state.players.get(client.sessionId);
    if (player?.kartId) {
      gameKartFleet.release(this.storage, client.sessionId, player.kartId);
      player.kartId = 0;
      this.syncStorage();
    }
    const session = this.sessions.get(client.sessionId);
    if (!consented && player && session) {
      this.sessions.set(client.sessionId, { ...session, input: IDLE_INPUT });
      try {
        const replacement = await this.allowReconnection(client, 12);
        this.sendAudioToken(replacement, player.name);
        return;
      } catch { /* Grace expired or the server is shutting down. */ }
    }
    this.state.players.delete(client.sessionId);
    if (session && officeOutfits.get(session.pass)?.sessionId === client.sessionId) officeOutfits.delete(session.pass);
    this.sessions.delete(client.sessionId);
    playersConnected.set(this.sessions.size);
  }

  onDispose(): void {
    gameKartFleet.close(this.storage);
    this.presence.unsubscribe(MessageType.KartEvent, this.announceKartEvent);
  }

  /** One simulation tick. Public so tests can drive it deterministically. */
  update(dtMs: number): void {
    if (this.sessions.size) this.syncStorage();
    this.state.players.forEach((player, sessionId) => {
      const session = this.sessions.get(sessionId);
      if (!session) {
        return;
      }
      player.racing = gameKartFleet.hasTrackKart(session.pass);
      if (player.inGrandPrix || player.racing) return;
      const obstacles = officeKartObstacles(player.kartId, this.state.players.values(), this.state.parked.values());
      const next = stepPlayer(this.map, player, session.input, dtMs, player.kartId > 0, obstacles);
      if (player.kartId && (next.x !== player.x || next.y !== player.y)) {
        player.kartAngle = Math.atan2(next.y - player.y, next.x - player.x);
      }
      player.x = next.x;
      player.y = next.y;
    });
  }

  private syncStorage(): void {
    gameKartFleet.restock(this.storage);
    this.state.canDeliverKart = gameKartFleet.canDeliverTo(this.storage);
    syncParkedKarts(this.state.parked, gameKartFleet.parked(this.storage));
  }

  private handleInput(client: Client, payload: unknown): void {
    const session = this.sessions.get(client.sessionId);
    const player = this.state.players.get(client.sessionId);
    if (!session || !player || player.inGrandPrix || player.racing) {
      return;
    }
    this.sessions.set(client.sessionId, { ...session, input: sanitizeInput(payload) });
  }

  private handleChat(client: Client, payload: unknown): void {
    const session = this.sessions.get(client.sessionId);
    const sender = this.state.players.get(client.sessionId);
    if (!session || !sender) {
      return;
    }

    const text = typeof payload === 'object' && payload !== null
      ? (payload as { text?: unknown }).text
      : undefined;
    const validated = validateChatMessage(text);
    if (!validated.ok) {
      this.sendChatError(client, validated.error);
      return;
    }

    const limit = checkRateLimit(session.chatLimit, Date.now());
    this.sessions.set(client.sessionId, { ...session, chatLimit: limit.state });
    if (!limit.allowed) {
      this.sendChatError(client, 'You are sending messages too fast. Wait a few seconds.');
      return;
    }

    const roster: ReadonlyArray<readonly [string, Position]> = [...this.state.players.entries()].map(
      ([id, p]) => [id, { x: p.x, y: p.y }] as const,
    );
    const recipients = new Set(filterChatRecipients({ x: sender.x, y: sender.y }, roster));
    chatMessagesTotal.inc();

    const message: ChatBroadcast = {
      senderId: client.sessionId,
      senderName: sender.name,
      text: validated.value,
      sentAt: Date.now(),
    };
    for (const target of this.clients) {
      if (recipients.has(target.sessionId)) {
        target.send(MessageType.Chat, message);
      }
    }
  }

  private sendChatError(client: Client, reason: string): void {
    const error: ChatError = { reason };
    client.send(MessageType.ChatError, error);
  }

  private spawnPosition(index: number): Position {
    const [tx, ty] = SPAWN_POINTS[index % SPAWN_POINTS.length];
    return {
      x: tx * TILE_SIZE + TILE_SIZE / 2,
      y: ty * TILE_SIZE + TILE_SIZE / 2,
    };
  }
}
