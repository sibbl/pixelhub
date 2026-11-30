import { Client, Room, ServerError } from 'colyseus';
import {
  EMPTY_RATE_LIMIT,
  KART_LEADERBOARD_RATE_MAX,
  KART_LEADERBOARD_RATE_WINDOW_MS,
  KartMessageType,
  MessageType,
  MAX_CLIENTS,
  TICK_RATE,
  checkRateLimit,
  courses,
  validateDisplayName,
  type KartOfficeEvent,
  type KartSnapshot,
  type RateLimitState,
} from '@pixelhub/shared';
import {
  kartPlayersConnected,
  kartRacesCompletedTotal,
  kartRacesStartedTotal,
} from '../metrics';
import { KartRace } from './KartRace';
import { registerKartHorns } from './kartHorns';
import { officeOutfits } from './officeOutfits';
import { driverPass, gameKartFleet } from './kartFleet';
import { syncParkedKarts } from './schema/ParkedKartState';
import { removeKartLobbyRoom, updateKartLobbyRoom } from './kartLobbyStatus';
import { getDefaultKartScoreStore, type KartScoreStore } from './kartScores';
import { KartDriverState, KartStandingState, KartState } from './schema/KartState';

interface KartJoinOptions {
  readonly course?: string;
  readonly name?: unknown;
  readonly joinGrid?: unknown;
  readonly kartPass?: unknown;
}

const ANNOUNCEMENT_COOLDOWN_MS = 10_000;

export class KartRoom extends Room<KartState> {
  maxClients = MAX_CLIENTS;
  private race!: KartRace;
  private scoreStore!: KartScoreStore;
  private leaderboardLimits = new Map<string, RateLimitState>();
  private lastStartAnnouncement = -Infinity;

  onCreate(options: KartJoinOptions): void {
    const course = courses.find((candidate) => candidate.id === options?.course);
    if (!course) {
      throw new ServerError(400, 'Unknown race track.');
    }

    this.scoreStore = getDefaultKartScoreStore();
    this.setState(new KartState());
    this.race = new KartRace(course, gameKartFleet);
    registerKartHorns(this, (id) => this.state.drivers.get(id));

    this.onMessage(KartMessageType.Input, (client, payload: unknown) => {
      this.race.input(client.sessionId, payload);
    });
    this.onMessage(KartMessageType.Mount, (client) => {
      if (this.race.mount(client.sessionId)) {
        this.syncState(this.race.snapshot());
      }
    });
    this.onMessage(KartMessageType.Dismount, (client) => {
      if (this.race.dismount(client.sessionId)) this.syncState(this.race.snapshot());
    });
    this.onMessage(KartMessageType.Enroll, (client) => {
      this.race.enroll(client.sessionId);
      this.syncState(this.race.snapshot());
    });
    this.onMessage(KartMessageType.Start, (client) => {
      if (this.race.start(client.sessionId)) {
        kartRacesStartedTotal.inc();
        this.syncState(this.race.snapshot());
        const now = Date.now();
        // A canceled countdown's existing invitation still joins the same grid.
        if (now - this.lastStartAnnouncement >= ANNOUNCEMENT_COOLDOWN_MS) {
          this.lastStartAnnouncement = now;
          this.announce({ kind: 'start', course: course.id, roomId: this.roomId });
        }
      }
    });
    this.onMessage(KartMessageType.Leaderboard, (client) => {
      const currentLimit = this.leaderboardLimits.get(client.sessionId) ?? EMPTY_RATE_LIMIT;
      const decision = checkRateLimit(
        currentLimit,
        Date.now(),
        KART_LEADERBOARD_RATE_MAX,
        KART_LEADERBOARD_RATE_WINDOW_MS,
      );
      this.leaderboardLimits.set(client.sessionId, decision.state);
      if (!decision.allowed) return;
      client.send(KartMessageType.Leaderboard, this.scoreStore.getBoards(course.id));
    });

    this.setSimulationInterval((dtMs) => {
      const finishes = this.race.tick(dtMs);
      if (finishes !== null) {
        kartRacesCompletedTotal.inc();
        if (finishes.length > 0) {
          const now = new Date();
          const previousRecord = this.scoreStore.getBoards(course.id, now).all[0];
          const updatedBoards = this.scoreStore.recordScores(
            course.id,
            finishes.map(({ name, seconds }) => ({ name, seconds, finishedAt: +now })),
            now,
          );
          this.broadcast(KartMessageType.Leaderboard, updatedBoards);
          const record = updatedBoards.all[0];
          if (record && (!previousRecord || record.seconds < previousRecord.seconds)) {
            this.announce({
              kind: 'record', course: course.id, roomId: this.roomId,
              name: record.name, seconds: record.seconds,
            });
          }
        }
      }
      this.syncState(this.race.snapshot());
    }, 1000 / TICK_RATE);
  }

  onAuth(_client: Client, options: KartJoinOptions): string {
    if (options?.course && options.course !== this.race.course.id) {
      throw new ServerError(400, 'This invitation belongs to another circuit.');
    }
    const result = validateDisplayName(options?.name);
    if (!result.ok) {
      throw new ServerError(400, result.error);
    }
    return result.value;
  }

  onJoin(client: Client, options?: KartJoinOptions, name?: string): void {
    if (!name) {
      throw new ServerError(500, 'Missing driver.');
    }
    const pass = driverPass(options?.kartPass, client.sessionId);
    this.race.join(client.sessionId, name, options?.joinGrid === true, pass, officeOutfits.get(pass)?.color);
    this.leaderboardLimits.set(client.sessionId, EMPTY_RATE_LIMIT);
    kartPlayersConnected.inc();
    this.syncState(this.race.snapshot());
    client.send(KartMessageType.Leaderboard, this.scoreStore.getBoards(this.race.course.id));
  }

  onLeave(client: Client): void {
    this.race.leave(client.sessionId);
    this.leaderboardLimits.delete(client.sessionId);
    kartPlayersConnected.dec();
    this.syncState(this.race.snapshot());
  }

  onDispose(): void {
    this.race?.dispose();
    removeKartLobbyRoom(this.roomId);
  }

  private announce(event: KartOfficeEvent): void {
    this.presence.publish(MessageType.KartEvent, event);
  }

  private syncState(snapshot: KartSnapshot): void {
    updateKartLobbyRoom(this.roomId, {
      course: this.race.course.id,
      players: snapshot.drivers.length,
      racers: snapshot.drivers.filter((driver) => driver.mounted).length,
      phase: snapshot.phase,
    });
    this.state.phase = snapshot.phase;
    this.state.heatSize = snapshot.heatSize;
    syncParkedKarts(this.state.parked, snapshot.parked);
    this.state.countdown = snapshot.countdown;
    this.state.elapsed = snapshot.elapsed;
    this.state.canStart = snapshot.canStart;

    const activeIds = new Set<string>();
    for (const driver of snapshot.drivers) {
      activeIds.add(driver.id);
      let entry = this.state.drivers.get(driver.id);
      if (!entry) {
        entry = new KartDriverState();
        entry.id = driver.id;
        entry.name = driver.name;
        entry.color = driver.color;
        this.state.drivers.set(driver.id, entry);
      }
      entry.x = driver.x;
      entry.y = driver.y;
      entry.angle = driver.angle;
      entry.boost = driver.boost;
      entry.lift = driver.lift;
      entry.lap = driver.lap;
      entry.gate = driver.gate;
      entry.mounted = driver.mounted;
      entry.kartId = driver.kartId;
      entry.drafting = driver.drafting;
      entry.queued = driver.queued;
      entry.finished = driver.finished;
      entry.finishSeconds = driver.finishSeconds;
    }
    for (const existingId of [...this.state.drivers.keys()]) {
      if (!activeIds.has(existingId)) {
        this.state.drivers.delete(existingId);
      }
    }

    const podiumChanged =
      this.state.podium.length !== snapshot.podium.length ||
      snapshot.podium.some(
        (standing, index) =>
          this.state.podium[index]?.id !== standing.id ||
          this.state.podium[index]?.seconds !== standing.seconds,
      );
    if (podiumChanged) {
      this.state.podium.splice(0, this.state.podium.length);
      for (const standing of snapshot.podium) {
        const entry = new KartStandingState();
        entry.id = standing.id;
        entry.name = standing.name;
        entry.color = standing.color;
        entry.seconds = standing.seconds;
        entry.x = standing.x;
        entry.y = standing.y;
        this.state.podium.push(entry);
      }
    }
  }
}
