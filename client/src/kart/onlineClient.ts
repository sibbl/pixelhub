import {
  KART_MAX_RACERS,
  KART_ROOM_NAME,
  KartMessageType,
  stepKartDrive,
  stepKartWalk,
  trackObstacles,
  validateDisplayName,
  type Course,
  type CourseId,
  type KartBoards,
  type KartDriveState,
  type KartPhase,
  type KartPlayer,
  type ParkedKart,
  type KartMessageTypeValue,
  type KartSnapshot,
  type MovementInput,
  type RaceStanding,
} from '@pixelhub/shared';
import { Client, type Room } from 'colyseus.js';
import { connectionErrorCode, lostSeat, requiresLogin } from '../net/retry';
import { buildEndpoint, kartPass } from '../net/connection';

export type LocalKartPhase = 'walk' | 'grid' | 'countdown' | 'race' | 'finished' | 'finish';

export interface RemoteKartState {
  readonly phase: KartPhase;
  readonly heatSize: number;
  readonly parked?: { forEach(cb: (kart: ParkedKart) => void): void };
  readonly countdown: number;
  readonly elapsed: number;
  readonly canStart: boolean;
  readonly drivers?: { forEach(cb: (driver: KartPlayer) => void): void };
  readonly podium?: { forEach(cb: (standing: RaceStanding) => void): void };
}

export interface OnlineHudState {
  readonly phase: LocalKartPhase;
  readonly buttonLabel: string;
  readonly action?: KartMessageTypeValue;
}

const TELEPORT_SNAP_DISTANCE = 40;
const INTERPOLATION_RATE = 12;

export function snapshotFromRoomState(state: RemoteKartState): KartSnapshot {
  const drivers: KartPlayer[] = [];
  state.drivers?.forEach((driver) => {
    drivers.push({
      id: driver.id,
      name: driver.name,
      color: driver.color,
      x: driver.x,
      y: driver.y,
      angle: driver.angle,
      boost: driver.boost,
      lift: driver.lift,
      lap: driver.lap,
      gate: driver.gate,
      mounted: driver.mounted,
      kartId: driver.kartId,
      drafting: driver.drafting,
      queued: driver.queued,
      finished: driver.finished,
      finishSeconds: driver.finishSeconds ?? 0,
    });
  });
  const podium: RaceStanding[] = [];
  state.podium?.forEach((standing) => {
    podium.push({
      id: standing.id,
      name: standing.name,
      color: standing.color,
      seconds: standing.seconds,
      x: standing.x,
      y: standing.y,
    });
  });
  const parked: ParkedKart[] = [];
  state.parked?.forEach(({ id, x, y, angle }) => parked.push({ id, x, y, angle }));
  return {
    phase: state.phase,
    heatSize: state.heatSize,
    parked,
    countdown: state.countdown,
    elapsed: state.elapsed,
    canStart: state.canStart,
    drivers,
    podium,
  };
}

export function deriveOnlineHudState(
  snapshot: KartSnapshot,
  sessionId: string,
  isNearGrid: boolean,
): OnlineHudState | undefined {
  const me = snapshot.drivers.find((driver) => driver.id === sessionId);
  if (!me) return undefined;

  const grid = snapshot.drivers.filter((p) => p.mounted);
  const open = snapshot.canStart;
  const full = grid.length === KART_MAX_RACERS;
  if (me.queued) return {
    phase: 'walk', buttonLabel: 'Leave queue', action: KartMessageType.Dismount,
  };
  if (!me.mounted && !open) return {
    phase: me.finished ? 'finished' : 'walk', action: isNearGrid ? KartMessageType.Enroll : undefined,
    buttonLabel: me.finished && !isNearGrid ? 'Finished' : 'Join next race',
  };
  if (open) {
    return {
      phase: me.mounted ? 'grid' : me.finished && snapshot.phase === 'podium' ? 'finish' : 'walk',
      action: !me.mounted && isNearGrid ? KartMessageType.Mount : undefined,
      buttonLabel: full ? 'Join waiting list' : 'Get in kart',
    };
  }
  if (snapshot.phase === 'countdown') return {
    phase: 'countdown', buttonLabel: 'Get ready',
  };
  return {
    phase: me.finished ? 'finished' : 'race', buttonLabel: me.finished ? 'Finished' : 'Racing',
  };
}

function lerpAngle(from: number, to: number, alpha: number): number {
  let delta = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return from + delta * alpha;
}

interface SmoothedDriver {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly lift: number;
}

/**
 * Provides client-side prediction for the local driver and smooth interpolation
 * for remote drivers between 20 Hz Colyseus schema patches (ADR-002).
 */
export class KartOnlinePredictor {
  private localDrive: KartDriveState | undefined;
  private localMounted = false;
  private lastPhase: KartPhase | undefined;
  private remoteDrivers = new Map<string, SmoothedDriver>();

  reset(): void {
    this.localDrive = undefined;
    this.localMounted = false;
    this.lastPhase = undefined;
    this.remoteDrivers.clear();
  }

  reconcile(snapshot: KartSnapshot, sessionId: string): void {
    const me = snapshot.drivers.find((driver) => driver.id === sessionId);
    if (!me) return;

    const modeChanged =
      !this.localDrive ||
      this.localMounted !== me.mounted ||
      this.lastPhase !== snapshot.phase;

    const drift = this.localDrive ? Math.hypot(me.x - this.localDrive.x, me.y - this.localDrive.y) : Infinity;

    if (modeChanged || drift > TELEPORT_SNAP_DISTANCE) {
      this.localDrive = {
        x: me.x,
        y: me.y,
        angle: me.angle,
        boost: me.boost,
        lift: me.lift,
        flight: undefined,
        lap: me.lap,
        gate: me.gate,
      };
    } else if (this.localDrive) {
      this.localDrive = {
        ...this.localDrive,
        boost: me.boost,
        lift: me.lift,
        lap: me.lap,
        gate: me.gate,
      };
    }

    this.localMounted = me.mounted;
    this.lastPhase = snapshot.phase;

    const activeIds = new Set(snapshot.drivers.map((driver) => driver.id));
    for (const id of [...this.remoteDrivers.keys()]) {
      if (!activeIds.has(id) || id === sessionId) {
        this.remoteDrivers.delete(id);
      }
    }
  }

  advance(
    course: Course,
    snapshot: KartSnapshot,
    sessionId: string,
    input: MovementInput,
    dt: number,
  ): KartSnapshot {
    const smoothing = 1 - Math.exp(-dt * INTERPOLATION_RATE);
    const predictedDrivers: KartPlayer[] = [];

    for (const driver of snapshot.drivers) {
      if (driver.id === sessionId) {
        const predicted = this.advanceLocal(course, snapshot, driver, input, dt, smoothing);
        predictedDrivers.push(predicted);
      } else {
        predictedDrivers.push(this.advanceRemote(driver, smoothing));
      }
    }

    return { ...snapshot, drivers: predictedDrivers };
  }

  private advanceLocal(
    course: Course,
    snapshot: KartSnapshot,
    authoritative: KartPlayer,
    input: MovementInput,
    dt: number,
    smoothing: number,
  ): KartPlayer {
    let current: KartDriveState = this.localDrive ?? {
      x: authoritative.x,
      y: authoritative.y,
      angle: authoritative.angle,
      boost: authoritative.boost,
      lift: authoritative.lift,
      flight: undefined,
      lap: authoritative.lap,
      gate: authoritative.gate,
    };

    if (!authoritative.finished || !authoritative.mounted) {
      const obstacles = snapshot.phase === 'race' ? trackObstacles(course, authoritative, snapshot.drivers) : [];
      if (!authoritative.mounted) {
        const nextPos = stepKartWalk(course, current, input, dt, obstacles);
        current = { ...current, x: nextPos.x, y: nextPos.y };
      } else if (snapshot.phase === 'race') {
        const step = stepKartDrive(course, current, input, dt, false, authoritative.drafting, obstacles);
        current = step.state;
      }
    }

    const error = Math.hypot(authoritative.x - current.x, authoritative.y - current.y);
    const reconciledX =
      error > TELEPORT_SNAP_DISTANCE
        ? authoritative.x
        : current.x + (authoritative.x - current.x) * smoothing;
    const reconciledY =
      error > TELEPORT_SNAP_DISTANCE
        ? authoritative.y
        : current.y + (authoritative.y - current.y) * smoothing;

    this.localDrive = {
      ...current,
      x: reconciledX,
      y: reconciledY,
      lift: current.flight ? current.lift : authoritative.lift,
    };

    return {
      ...authoritative,
      x: this.localDrive.x,
      y: this.localDrive.y,
      angle: this.localDrive.angle,
      lift: this.localDrive.lift,
    };
  }

  private advanceRemote(authoritative: KartPlayer, smoothing: number): KartPlayer {
    const previous = this.remoteDrivers.get(authoritative.id);
    if (!previous || Math.hypot(authoritative.x - previous.x, authoritative.y - previous.y) > TELEPORT_SNAP_DISTANCE) {
      const snapped: SmoothedDriver = {
        x: authoritative.x,
        y: authoritative.y,
        angle: authoritative.angle,
        lift: authoritative.lift,
      };
      this.remoteDrivers.set(authoritative.id, snapped);
      return authoritative;
    }

    const next: SmoothedDriver = {
      x: previous.x + (authoritative.x - previous.x) * smoothing,
      y: previous.y + (authoritative.y - previous.y) * smoothing,
      angle: lerpAngle(previous.angle, authoritative.angle, smoothing),
      lift: previous.lift + (authoritative.lift - previous.lift) * smoothing,
    };
    this.remoteDrivers.set(authoritative.id, next);
    return {
      ...authoritative,
      x: next.x,
      y: next.y,
      angle: next.angle,
      lift: next.lift,
    };
  }
}

export type KartConnectResult =
  | Readonly<{ ok: true; room: Room<RemoteKartState> }>
  | Readonly<{ ok: false; message: string; recovery: 'retry' | 'login' | 'choose' | 'stop' }>;

export interface KartRoomCallbacks {
  readonly onSnapshot: (snapshot: KartSnapshot) => void;
  readonly onLeaderboard: (boards: KartBoards) => void;
  readonly onHonk: (gain: number) => void;
  readonly onHonkFlash: (id: string) => void;
  readonly onLeave: () => void;
}

export async function connectKartRoom(
  courseId: CourseId,
  rawName: string,
  callbacks: KartRoomCallbacks,
  target?: { roomId: string; invitation: boolean },
): Promise<KartConnectResult> {
  const validated = validateDisplayName(rawName);
  if (!validated.ok) {
    return { ok: false, message: validated.error, recovery: 'stop' };
  }

  try {
    const client = new Client(buildEndpoint());
    const options = { name: validated.value, course: courseId, kartPass };
    let room: Room<RemoteKartState> | undefined;
    if (target) {
      try {
        room = await client.joinById<RemoteKartState>(target.roomId, target.invitation ? { ...options, joinGrid: true } : options);
      } catch (error) {
        if (!lostSeat(error)) throw error;
        if (target.invitation) return {
          ok: false, message: 'This race room is unavailable.', recovery: 'choose',
        };
      }
    }
    room ??= await client.joinOrCreate<RemoteKartState>(KART_ROOM_NAME, options);
    room.onStateChange((state) => callbacks.onSnapshot(snapshotFromRoomState(state)));
    room.onMessage(KartMessageType.Honk, callbacks.onHonk);
    room.onMessage(KartMessageType.HonkFlash, callbacks.onHonkFlash);
    room.onMessage(KartMessageType.Leaderboard, (boards: KartBoards) =>
      callbacks.onLeaderboard(boards),
    );
    room.onLeave(() => callbacks.onLeave());
    return { ok: true, room };
  } catch (error) {
    if (requiresLogin(error)) return { ok: false, message: 'Session expired.', recovery: 'login' };
    if (connectionErrorCode(error) === 400) return { ok: false, message: 'Could not enter this circuit.', recovery: 'stop' };
    return { ok: false, message: 'Reconnecting to the track…', recovery: 'retry' };
  }
}
