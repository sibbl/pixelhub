import {
  IDLE_INPUT,
  KART_COUNTDOWN_MS,
  KART_FINISH_WINDOW_MS,
  KART_LAPS,
  KART_MAX_RACERS,
  KART_RACE_TIMEOUT_MS,
  atGrid,
  computeFinishSeconds,
  drivingSurface,
  sanitizeInput,
  stepKartDrive,
  stepKartWalk,
  type Course,
  type KartFlight,
  type KartPhase,
  type KartPlayer,
  type KartSnapshot,
  type MovementInput,
  type RaceStanding,
} from '@pixelhub/shared';

type Entrant = Readonly<
  KartPlayer & {
    input: MovementInput;
    racing: boolean;
    flight: KartFlight | undefined;
  }
>;

const PODIUM_X_OFFSETS = [0, -18, 18] as const;
const PODIUM_Y_OFFSETS = [-11, -5, -3] as const;

export class KartRace {
  private entrants = new Map<string, Entrant>();
  private finishes: readonly RaceStanding[] = [];
  private phase: KartPhase = 'lobby';
  private raceStartAt = 0;
  private firstFinishAt = 0;
  private hostId = '';

  constructor(
    readonly course: Course,
    private readonly now: () => number = () => Date.now(),
  ) {}

  join(id: string, name: string): void {
    const entrance = this.course.approach[0];
    this.entrants.set(id, {
      id,
      name,
      x: entrance.x,
      y: entrance.y,
      angle: -Math.PI / 2,
      boost: 0,
      lift: 0,
      lap: 0,
      gate: 0,
      mounted: false,
      finished: false,
      finishSeconds: 0,
      input: IDLE_INPUT,
      racing: false,
      flight: undefined,
    });
    if (!this.hostId) {
      this.hostId = id;
    }
  }

  leave(id: string): void {
    this.entrants.delete(id);
    if (id === this.hostId) {
      this.hostId = this.entrants.keys().next().value ?? '';
    }
  }

  input(id: string, payload: unknown): void {
    const entrant = this.entrants.get(id);
    if (!entrant) return;
    this.entrants.set(id, { ...entrant, input: sanitizeInput(payload) });
  }

  mount(id: string): boolean {
    const entrant = this.entrants.get(id);
    if (!entrant) return false;
    const mountedCount = this.mountedEntrants().length;
    if (
      (this.phase !== 'lobby' && this.phase !== 'podium') ||
      entrant.mounted ||
      !atGrid(this.course, entrant.x, entrant.y) ||
      mountedCount >= KART_MAX_RACERS
    ) {
      return false;
    }
    this.entrants.set(id, this.placeOnGrid({ ...entrant, mounted: true }, mountedCount));
    return true;
  }

  start(id: string): boolean {
    const mounted = this.mountedEntrants();
    if (
      id !== this.hostId ||
      (this.phase !== 'lobby' && this.phase !== 'podium') ||
      mounted.length < 2
    ) {
      return false;
    }
    this.phase = 'countdown';
    this.raceStartAt = this.now() + KART_COUNTDOWN_MS;
    this.finishes = [];
    this.firstFinishAt = 0;

    let slot = 0;
    for (const [entrantId, entrant] of this.entrants) {
      const reset: Entrant = {
        ...entrant,
        finished: false,
        finishSeconds: 0,
        racing: entrant.mounted,
      };
      this.entrants.set(
        entrantId,
        entrant.mounted ? this.placeOnGrid(reset, slot++) : reset,
      );
    }
    return true;
  }

  private mountedEntrants(): Entrant[] {
    return [...this.entrants.values()].filter((entrant) => entrant.mounted);
  }

  private placeOnGrid(entrant: Entrant, slot: number): Entrant {
    const row = Math.floor(slot / 2);
    const candidateX = this.course.grid.x - row * 9;
    const candidateY = this.course.grid.y + (slot % 2 ? 8 : -8);
    // Keep the back rows in-bounds on courses where the straight is shorter.
    const blocked = drivingSurface(this.course, candidateX, candidateY) === 'blocked';
    // Preserve `entrant.input` so holding a direction across mount/countdown/rematch works with input-on-change clients.
    return {
      ...entrant,
      x: blocked ? this.course.grid.x : candidateX,
      y: blocked ? this.course.grid.y : candidateY,
      angle: 0,
      boost: 0,
      flight: undefined,
      lift: 0,
      lap: 0,
      gate: 0,
    };
  }

  tick(ms: number): readonly RaceStanding[] | null {
    const now = this.now();
    const dt = Math.min(75, Math.max(0, ms)) / 1000;
    if (this.phase === 'countdown' && now >= this.raceStartAt) {
      this.phase = 'race';
    }

    for (const [entrantId, entrant] of this.entrants) {
      if (entrant.finished) continue;
      if (!entrant.mounted) {
        const nextPos = stepKartWalk(this.course, entrant, entrant.input, dt);
        this.entrants.set(entrantId, { ...entrant, x: nextPos.x, y: nextPos.y });
        continue;
      }
      if (this.phase === 'race' && entrant.racing) {
        this.entrants.set(entrantId, this.stepDriver(entrant, dt, now));
      }
    }

    if (this.phase === 'race') {
      const anyRacersRemaining = [...this.entrants.values()].some(
        (entrant) => entrant.racing && !entrant.finished,
      );
      const timedOut = now - this.raceStartAt >= KART_RACE_TIMEOUT_MS;
      const finishWindowExpired =
        this.firstFinishAt > 0 && now - this.firstFinishAt >= KART_FINISH_WINDOW_MS;

      if (!anyRacersRemaining || timedOut || finishWindowExpired) {
        this.phase = 'podium';
        const sorted = [...this.finishes].sort((a, b) => a.seconds - b.seconds);
        this.finishes = sorted;
        sorted.slice(0, 3).forEach((finish, index) => {
          const entrant = this.entrants.get(finish.id);
          if (!entrant) return;
          this.entrants.set(finish.id, {
            ...entrant,
            x: this.course.podium.x + PODIUM_X_OFFSETS[index],
            y: this.course.podium.y + PODIUM_Y_OFFSETS[index],
          });
        });
        return sorted;
      }
    }
    return null;
  }

  private stepDriver(entrant: Entrant, dt: number, now: number): Entrant {
    const result = stepKartDrive(this.course, entrant, entrant.input, dt, true);
    const updated: Entrant = { ...entrant, ...result.state };

    if (result.crossedLap && updated.lap === KART_LAPS) {
      if (!this.firstFinishAt) {
        this.firstFinishAt = now;
      }
      const seconds = computeFinishSeconds((now - this.raceStartAt) / 1000, dt, result.finishFraction);
      this.finishes = [...this.finishes, { id: updated.id, name: updated.name, seconds }];
      return { ...updated, finished: true, finishSeconds: seconds, boost: 0 };
    }
    return updated;
  }

  snapshot(): KartSnapshot {
    const now = this.now();
    return {
      phase: this.phase,
      host: this.hostId,
      countdown: Math.max(0, Math.ceil((this.raceStartAt - now) / 1000)),
      elapsed: this.phase === 'race' ? Math.max(0, (now - this.raceStartAt) / 1000) : 0,
      canStart: (this.phase === 'lobby' || this.phase === 'podium') && this.mountedEntrants().length >= 2,
      drivers: [...this.entrants.values()].map(
        ({ id, name, x, y, angle, boost, lift, lap, gate, mounted, finished, finishSeconds }) => ({
          id,
          name,
          x,
          y,
          angle,
          boost,
          lift,
          lap,
          gate,
          mounted,
          finished,
          finishSeconds,
        }),
      ),
      podium: this.phase === 'podium' ? this.finishes.slice(0, 3) : [],
    };
  }
}
