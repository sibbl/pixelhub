import {
  IDLE_INPUT, KART_COUNTDOWN_MS, KART_FINISH_WINDOW_MS, KART_LAPS,
  KART_RACE_TIMEOUT_MS, atGrid, atOfficeExit, computeFinishSeconds, draftingKartIds, gridPositions,
  PLAYER_COLORS, TRACK_KART_CLEARANCE, drivingSurface, sanitizeInput, stepKartDrive, stepKartWalk, trackObstacles,
  type Course, type KartFlight, type KartPhase, type KartPlayer, type KartSnapshot,
  type MovementInput, type Point, type RaceStanding,
} from '@pixelhub/shared';
import { KartFleet, type KartDepot } from './kartFleet';

type Entrant = Omit<KartPlayer, 'queued' | 'mounted'> & Readonly<{
  pass: string;
  input: MovementInput;
  stagedAt: number;
  flight: KartFlight | undefined;
}>;

const GRID_HOLD_MS = 90_000;

export class KartRace {
  private readonly grid: KartDepot;
  private readonly entrants = new Map<string, Entrant>();
  private readonly waiting = new Set<string>();
  private finishes: RaceStanding[] = [];
  private phase: KartPhase = 'lobby';
  private raceStartAt = 0;
  private firstFinishAt = 0;
  private heatSize = 0;

  constructor(readonly course: Course, private readonly fleet: KartFleet, private readonly now = Date.now) {
    this.grid = { kind: 'grid', bays: gridPositions(course), bayClear: (bay, id) =>
      !this.drivers().some((p) => p.kartId !== id && Math.hypot(p.x - bay.x, p.y - bay.y) < TRACK_KART_CLEARANCE) };
  }

  join(id: string, name: string, joinGrid = false, pass = id, color = PLAYER_COLORS[0]): void {
    if (this.entrants.has(id)) return;
    this.fleet.restock(this.grid);
    this.entrants.set(id, {
      id, name, pass, color, ...this.course.approach[0], angle: -Math.PI / 2, kartId: 0, stagedAt: 0,
      boost: 0, lift: 0, lap: 0, gate: 0, drafting: false, finished: false, finishSeconds: 0,
      input: IDLE_INPUT, flight: undefined,
    });
    if (joinGrid) this.queue(id);
  }

  leave(id: string): void {
    const entrant = this.entrants.get(id);
    if (entrant) this.fleet.release(this.grid, id, entrant.kartId);
    this.waiting.delete(id);
    this.entrants.delete(id);
    this.updateGrid();
  }

  dispose(): void {
    this.entrants.clear();
    this.waiting.clear();
    this.fleet.close(this.grid);
  }

  input(id: string, payload: unknown): void {
    const entrant = this.entrants.get(id);
    if (entrant) this.entrants.set(id, { ...entrant, input: sanitizeInput(payload) });
  }

  private queue(id: string): void {
    this.waiting.add(id);
    this.updateGrid();
  }

  /** Walk-up signups and chat invitations use the same first-come queue. */
  mount(id: string): boolean {
    const entrant = this.entrants.get(id);
    if (!entrant || entrant.kartId || !atGrid(this.course, entrant.x, entrant.y)) return false;
    this.queue(id);
    return true;
  }

  enroll(id: string): void {
    const entrant = this.entrants.get(id);
    if (entrant && !entrant.kartId && (this.phase === 'countdown' || this.phase === 'race')) this.queue(id);
  }

  private returnToGrid(entrant: Entrant): void {
    this.fleet.release(this.grid, entrant.id, entrant.kartId);
    this.entrants.set(entrant.id, {
      ...entrant, x: this.course.grid.x - 12, y: this.course.grid.y, kartId: 0, boost: 0, lift: 0, flight: undefined,
      drafting: false, input: IDLE_INPUT,
    });
  }

  dismount(id: string): boolean {
    if (this.waiting.delete(id)) return true;
    const entrant = this.entrants.get(id);
    if (!entrant?.kartId) return false;
    this.returnToGrid(entrant);
    this.updateGrid();
    return true;
  }

  private updateGrid(): void {
    if (this.phase === 'race') return;
    if (this.phase === 'countdown') {
      if (this.drivers().length) return;
      this.phase = 'lobby';
      this.raceStartAt = 0;
      this.heatSize = 0;
    }
    for (const id of this.waiting) {
      const entrant = this.entrants.get(id)!;
      const seat = this.fleet.takeGrid(this.grid, id, entrant.pass);
      if (!seat) continue;
      this.waiting.delete(id);
      this.entrants.set(id, {
        ...entrant, ...this.grid.bays[seat.slot], kartId: seat.id, stagedAt: this.now(), angle: 0,
        lap: 0, gate: 0, finished: false, finishSeconds: 0, boost: 0, lift: 0, flight: undefined,
        input: IDLE_INPUT,
      });
    }
  }

  private drivers(): Entrant[] {
    return [...this.entrants.values()].filter((entrant) => entrant.kartId > 0);
  }

  start(id: string): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'podium') return false;
    if (!this.entrants.get(id)?.kartId) return false;
    this.phase = 'countdown';
    this.raceStartAt = this.now() + KART_COUNTDOWN_MS;
    this.finishes = [];
    this.firstFinishAt = 0;
    this.heatSize = this.drivers().length;
    return true;
  }

  tick(ms: number): readonly RaceStanding[] | null {
    const now = this.now();
    const dt = Math.min(75, Math.max(0, ms)) / 1000;
    if (this.entrants.size) this.fleet.restock(this.grid);
    this.updateGrid();
    if (this.waiting.size && (this.phase === 'lobby' || this.phase === 'podium')) {
      for (const entrant of this.drivers()) {
        if (![...this.waiting].some((id) => !this.fleet.isDriving(this.entrants.get(id)!.pass))) break;
        if (now - entrant.stagedAt < GRID_HOLD_MS) continue;
        this.returnToGrid(entrant);
        this.updateGrid();
      }
    }
    if (this.phase === 'countdown' && now >= this.raceStartAt) {
      this.phase = 'race';
    }

    const racers = this.drivers().filter((entrant) => !entrant.finished);
    const drafting = this.phase === 'race' ? draftingKartIds(this.course, racers) : new Set<string>();
    for (const [id, entrant] of this.entrants) {
      let next = entrant;
      const obstacles = this.phase === 'race'
        ? trackObstacles(this.course, entrant, this.entrants.values()) : [];
      if (!entrant.kartId) {
        next = { ...entrant, ...stepKartWalk(this.course, entrant, entrant.input, dt, obstacles) };
      } else if (this.phase === 'race' && !entrant.finished) {
        next = this.stepDriver(entrant, dt, now, drafting.has(id), obstacles);
      }
      if (atOfficeExit(this.course, next)) {
        this.fleet.release(this.grid, id, next.kartId);
        this.waiting.delete(id);
        next = { ...next, kartId: 0, input: IDLE_INPUT, drafting: false };
      }
      this.entrants.set(id, next);
    }
    if (this.phase !== 'race') return null;
    const drivers = this.drivers();
    if (drivers.some((entrant) => !entrant.finished) && now - this.raceStartAt < KART_RACE_TIMEOUT_MS &&
        (!this.firstFinishAt || now - this.firstFinishAt < KART_FINISH_WINDOW_MS)) return null;

    this.phase = 'podium';
    this.finishes.sort((a, b) => a.seconds - b.seconds);
    for (const entrant of drivers) this.returnToGrid(entrant);
    this.updateGrid();
    return this.finishes;
  }

  private stepDriver(entrant: Entrant, dt: number, now: number, drafting: boolean, obstacles: readonly Point[]): Entrant {
    const result = stepKartDrive(this.course, entrant, entrant.input, dt, true, drafting, obstacles);
    const updated: Entrant = { ...entrant, ...result.state, drafting };
    if (!result.crossedLap || updated.lap !== KART_LAPS) return updated;
    if (!this.firstFinishAt) this.firstFinishAt = now;
    const seconds = computeFinishSeconds((now - this.raceStartAt) / 1000, dt, result.finishFraction);
    const fraction = result.finishFraction ?? 1;
    const x = entrant.x + (updated.x - entrant.x) * fraction;
    const y = entrant.y + (updated.y - entrant.y) * fraction;
    this.finishes.push({ id: updated.id, name: updated.name, color: updated.color, seconds, x, y });
    const parking = this.finishParking(obstacles) ?? { x, y };
    return { ...updated, ...parking, finished: true, finishSeconds: seconds, boost: 0, drafting: false };
  }

  /** A stationary finisher must leave the line clear for the rest of the field. */
  private finishParking(obstacles: readonly Point[]): Point | undefined {
    const { stand } = this.course;
    for (const dy of [27, -25, 42, -40]) {
      for (let dx = -50; dx <= 50; dx += 16) {
        const x = stand.x + dx;
        const y = stand.y + dy;
        if (drivingSurface(this.course, x, y) === this.course.offroadSurface &&
            obstacles.every((p) => Math.hypot(p.x - x, p.y - y) >= TRACK_KART_CLEARANCE)) return { x, y };
      }
    }
  }

  snapshot(): KartSnapshot {
    const now = this.now();
    return {
      phase: this.phase, heatSize: this.heatSize,
      countdown: this.phase === 'countdown' ? Math.max(0, Math.ceil((this.raceStartAt - now) / 1000)) : 0,
      elapsed: this.phase === 'race' ? Math.max(0, (now - this.raceStartAt) / 1000) : 0,
      canStart: this.phase === 'lobby' || this.phase === 'podium',
      drivers: [...this.entrants.values()].map(({ pass: _pass, input: _input, stagedAt: _stagedAt, flight: _flight, ...entrant }) => ({
        ...entrant, mounted: entrant.kartId > 0, queued: this.waiting.has(entrant.id),
      })),
      parked: this.phase === 'lobby' || this.phase === 'podium' ? this.fleet.parked(this.grid) : [],
      podium: this.phase === 'podium' ? this.finishes.slice(0, 3) : [],
    };
  }
}
