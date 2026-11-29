import {
  KART_COURSE_IDS,
  KART_ROOM_NAME,
  KartMessageType,
  stepKartDrive,
  stepKartWalk,
  validateDisplayName,
  type Course,
  type CourseId,
  type KartBoards,
  type KartDriveState,
  type KartPhase,
  type KartPlayer,
  type KartSnapshot,
  type MovementInput,
  type RaceStanding,
} from '@pixelhub/shared';
import { Client, type Room } from 'colyseus.js';
import { buildEndpoint } from '../net/connection';

export type LocalKartPhase = 'walk' | 'practice' | 'countdown' | 'race' | 'finished' | 'finish';

export interface RemoteKartState {
  readonly phase: KartPhase;
  readonly host: string;
  readonly countdown: number;
  readonly elapsed: number;
  readonly canStart: boolean;
  readonly drivers?: { forEach(cb: (driver: KartPlayer) => void): void };
  readonly podium?: { forEach(cb: (standing: RaceStanding) => void): void };
}

export interface OnlineHudState {
  readonly phase: LocalKartPhase;
  readonly buttonLabel: string;
  readonly buttonDisabled: boolean;
  readonly statusText: string;
  readonly onlineSummary: string;
}

const TELEPORT_SNAP_DISTANCE = 40;
const INTERPOLATION_RATE = 12;

export function snapshotFromRoomState(state: RemoteKartState): KartSnapshot {
  const drivers: KartPlayer[] = [];
  state.drivers?.forEach((driver) => {
    drivers.push({
      id: driver.id,
      name: driver.name,
      x: driver.x,
      y: driver.y,
      angle: driver.angle,
      boost: driver.boost,
      lift: driver.lift,
      lap: driver.lap,
      gate: driver.gate,
      mounted: driver.mounted,
      finished: driver.finished,
      finishSeconds: driver.finishSeconds ?? 0,
    });
  });
  const podium: RaceStanding[] = [];
  state.podium?.forEach((standing) => {
    podium.push({
      id: standing.id,
      name: standing.name,
      seconds: standing.seconds,
    });
  });
  return {
    phase: state.phase,
    host: state.host,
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

  const isHost = snapshot.host === me.id;
  const canMount = !me.mounted && isNearGrid && (snapshot.phase === 'lobby' || snapshot.phase === 'podium');
  const canStart = isHost && snapshot.canStart;

  const phase: LocalKartPhase = !me.mounted
    ? 'walk'
    : snapshot.phase === 'podium'
      ? 'finish'
      : snapshot.phase === 'countdown'
        ? 'countdown'
        : snapshot.phase === 'race' && me.finished
          ? 'finished'
          : snapshot.phase === 'race'
            ? 'race'
            : 'practice';

  const buttonLabel = canStart
    ? snapshot.phase === 'podium'
      ? 'Rematch '
      : 'Start multiplayer '
    : !me.mounted
      ? 'Mount kart '
      : snapshot.phase === 'podium'
        ? isHost
          ? 'Need 2 drivers '
          : 'Waiting for host '
        : snapshot.phase === 'lobby'
          ? 'Waiting for host '
          : me.finished
            ? 'Finished '
            : 'Race running ';

  const statusText = !me.mounted
    ? isNearGrid && (snapshot.phase === 'lobby' || snapshot.phase === 'podium')
      ? 'Press X to mount your kart.'
      : 'Follow the marked path to the grid.'
    : snapshot.phase === 'podium'
      ? canStart
        ? 'Podium · ready for rematch.'
        : isHost
          ? 'Podium · waiting for a second driver.'
          : 'Podium · waiting for host rematch.'
      : snapshot.phase === 'lobby' && !snapshot.canStart
        ? 'Waiting for a second driver to mount.'
        : me.finished
          ? 'Finished! Waiting for other drivers.'
          : `Multiplayer ${snapshot.phase}`;

  const racers = snapshot.drivers.filter((driver) => driver.mounted).length;
  const detail =
    snapshot.phase === 'lobby'
      ? `${racers}/8 on grid`
      : snapshot.phase === 'podium'
        ? 'Podium'
        : `${racers} racing`;

  return {
    phase,
    buttonLabel,
    buttonDisabled: !(canMount || canStart),
    statusText,
    onlineSummary: `${snapshot.drivers.length} online · ${detail}`,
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
      this.lastPhase !== snapshot.phase ||
      me.finished;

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
        const predicted = this.advanceLocal(course, snapshot.phase, driver, input, dt, smoothing);
        predictedDrivers.push(predicted);
      } else {
        predictedDrivers.push(this.advanceRemote(driver, smoothing));
      }
    }

    return { ...snapshot, drivers: predictedDrivers };
  }

  private advanceLocal(
    course: Course,
    phase: KartPhase,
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

    if (!authoritative.finished) {
      if (!authoritative.mounted) {
        const nextPos = stepKartWalk(course, current, input, dt);
        current = { ...current, x: nextPos.x, y: nextPos.y };
      } else if (phase === 'race') {
        const step = stepKartDrive(course, current, input, dt, false);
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
  | Readonly<{ ok: false; message: string }>;

export interface KartRoomCallbacks {
  readonly onSnapshot: (snapshot: KartSnapshot) => void;
  readonly onLeaderboard: (boards: KartBoards) => void;
  readonly onLeave: () => void;
}

export interface KartLaunchParams {
  readonly name: string | undefined;
  readonly course: CourseId | undefined;
  readonly autojoin: boolean;
  readonly embedded: boolean;
}

export function parseKartLaunchParams(search: string): KartLaunchParams {
  const params = new URLSearchParams(search);
  const rawName = params.get('name')?.trim();
  const rawCourse = params.get('course');
  const course = KART_COURSE_IDS.includes(rawCourse as CourseId)
    ? (rawCourse as CourseId)
    : undefined;
  return {
    name: rawName || undefined,
    course,
    autojoin: params.get('autojoin') === '1',
    embedded: params.get('embedded') === '1',
  };
}

export async function connectKartRoom(
  courseId: CourseId,
  rawName: string,
  callbacks: KartRoomCallbacks,
): Promise<KartConnectResult> {
  const validated = validateDisplayName(rawName);
  if (!validated.ok) {
    return { ok: false, message: validated.error };
  }

  try {
    const room = await new Client(buildEndpoint()).joinOrCreate<RemoteKartState>(KART_ROOM_NAME, {
      name: validated.value,
      course: courseId,
    });
    room.onStateChange((state) => callbacks.onSnapshot(snapshotFromRoomState(state)));
    room.onMessage(KartMessageType.Leaderboard, (boards: KartBoards) =>
      callbacks.onLeaderboard(boards),
    );
    room.onLeave(() => callbacks.onLeave());
    return { ok: true, room };
  } catch (error) {
    const statusCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? Number((error as { code: unknown }).code)
        : 0;
    const message =
      statusCode >= 400 && statusCode < 500 && error instanceof Error && error.message
        ? error.message
        : 'Race server unavailable; solo practice.';
    return { ok: false, message };
  }
}
