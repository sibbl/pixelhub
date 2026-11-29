import { Client, Room, ServerError } from 'colyseus';
import {
  KartMessageType,
  MAX_CLIENTS,
  TICK_RATE,
  courses,
  validateDisplayName,
  type KartSnapshot,
} from '@pixelhub/shared';
import { KartRace } from './KartRace';
import { kartBoards, recordKartScores } from './kartScores';
import { KartDriverState, KartStandingState, KartState } from './schema/KartState';

interface KartJoinOptions {
  readonly course?: string;
  readonly name?: unknown;
}

export class KartRoom extends Room<KartState> {
  maxClients = MAX_CLIENTS;
  private race!: KartRace;

  onCreate(options: KartJoinOptions): void {
    const course = courses.find((candidate) => candidate.id === options?.course);
    if (!course) {
      throw new ServerError(400, 'Unknown race track.');
    }

    this.setState(new KartState());
    this.race = new KartRace(course);

    this.onMessage(KartMessageType.Input, (client, payload: unknown) => {
      this.race.input(client.sessionId, payload);
    });
    this.onMessage(KartMessageType.Mount, (client) => {
      if (this.race.mount(client.sessionId)) {
        this.syncState(this.race.snapshot());
      }
    });
    this.onMessage(KartMessageType.Start, (client) => {
      if (this.race.start(client.sessionId)) {
        this.syncState(this.race.snapshot());
      }
    });
    this.onMessage(KartMessageType.Leaderboard, (client) => {
      client.send(KartMessageType.Leaderboard, kartBoards(course.id));
    });

    this.setSimulationInterval((dtMs) => {
      const finishes = this.race.tick(dtMs);
      if (finishes?.length) {
        const now = new Date();
        const updatedBoards = recordKartScores(
          course.id,
          finishes.map(({ name, seconds }) => ({ name, seconds, finishedAt: +now })),
          now,
        );
        this.broadcast(KartMessageType.Leaderboard, updatedBoards);
      }
      this.syncState(this.race.snapshot());
    }, 1000 / TICK_RATE);
  }

  onAuth(_client: Client, options: KartJoinOptions): string {
    const result = validateDisplayName(options?.name);
    if (!result.ok) {
      throw new ServerError(400, result.error);
    }
    return result.value;
  }

  onJoin(client: Client, _options?: KartJoinOptions, name?: string): void {
    if (!name) {
      throw new ServerError(500, 'Missing driver.');
    }
    this.race.join(client.sessionId, name);
    this.syncState(this.race.snapshot());
    client.send(KartMessageType.Leaderboard, kartBoards(this.race.course.id));
  }

  onLeave(client: Client): void {
    this.race.leave(client.sessionId);
    this.syncState(this.race.snapshot());
  }

  private syncState(snapshot: KartSnapshot): void {
    this.state.phase = snapshot.phase;
    this.state.host = snapshot.host;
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
      entry.finished = driver.finished;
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
        entry.seconds = standing.seconds;
        this.state.podium.push(entry);
      }
    }
  }
}
