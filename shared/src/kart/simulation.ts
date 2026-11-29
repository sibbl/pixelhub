import { directionFor } from '../movement';
import type { MovementInput } from '../types';
import {
  drivingSurface,
  isWalkway,
  nextRaceGate,
  surfacePace,
  type Course,
  type Point,
  type Surface,
} from './courses';
import { stepKartJump, type KartFlight } from './jumps';

export const KART_WALK_SPEED = 112;
export const KART_DRIVE_SPEED = 151;
export const KART_BOOST_BONUS = 74;
export const KART_BOOST_DURATION = 0.77;
export const KART_LAPS = 2;
export const KART_MAX_RACERS = 8;
export const KART_COUNTDOWN_MS = 3000;
export const KART_RACE_TIMEOUT_MS = 120_000;
export const KART_FINISH_WINDOW_MS = 18_000;
export const KART_LEADERBOARD_RATE_MAX = 6;
export const KART_LEADERBOARD_RATE_WINDOW_MS = 5000;

export type KartDriveState = Readonly<{
  x: number;
  y: number;
  angle: number;
  boost: number;
  lift: number;
  flight: KartFlight | undefined;
  lap: number;
  gate: number;
}>;

export type KartDriveStepResult = Readonly<{
  state: KartDriveState;
  surface: Surface;
  moved: boolean;
  blocked: boolean;
  boostTriggered: boolean;
  launched: boolean;
  airborne: boolean;
  crossedLap: boolean;
  finishFraction: number | undefined;
}>;

export function inputsEqual(a: MovementInput, b: MovementInput): boolean {
  return a.up === b.up && a.down === b.down && a.left === b.left && a.right === b.right;
}

export const kartInputsEqual = inputsEqual;

export function computeFinishSeconds(
  elapsedSeconds: number,
  dt: number,
  finishFraction: number | undefined,
): number {
  const fraction = finishFraction ?? 1;
  return Math.max(0.001, elapsedSeconds - dt * (1 - fraction));
}

export function isOnBoostPad(course: Course, x: number, y: number): boolean {
  return course.boosts.some(
    (pad) => Math.abs(pad.x - x) < pad.w / 2 && Math.abs(pad.y - y) < pad.h / 2,
  );
}

/** Deterministic pedestrian step along a course's entrance-to-grid walkway. */
export function stepKartWalk(
  course: Course,
  position: Point,
  input: MovementInput,
  dt: number,
): Point {
  const { dx, dy } = directionFor(input);
  if (dx === 0 && dy === 0) return position;
  const candidateX = position.x + dx * dt * KART_WALK_SPEED;
  const candidateY = position.y + dy * dt * KART_WALK_SPEED;
  const x = isWalkway(course, candidateX, position.y) ? candidateX : position.x;
  const y = isWalkway(course, x, candidateY) ? candidateY : position.y;
  return { x, y };
}

/** Deterministic kart driving, boost, ramp jump, and ordered checkpoint step. */
export function stepKartDrive(
  course: Course,
  current: KartDriveState,
  input: MovementInput,
  dt: number,
  advanceGates: boolean,
): KartDriveStepResult {
  const { dx, dy } = directionFor(input);
  const decayedBoost = Math.max(0, current.boost - dt);
  const surface = drivingSurface(course, current.x, current.y);
  const speed =
    KART_DRIVE_SPEED * surfacePace[surface] +
    (surface === 'asphalt' && decayedBoost > 0 ? KART_BOOST_BONUS : 0);

  const jump = stepKartJump(
    course,
    current.flight,
    { x: current.x, y: current.y },
    dx,
    dy,
    dt,
    speed,
  );
  if (jump) {
    return {
      state: {
        ...current,
        x: jump.x,
        y: jump.y,
        angle: Math.PI,
        boost: decayedBoost,
        lift: jump.lift,
        flight: jump.flight,
      },
      surface,
      moved: true,
      blocked: false,
      boostTriggered: false,
      launched: !current.flight,
      airborne: true,
      crossedLap: false,
      finishFraction: undefined,
    };
  }

  if (dx === 0 && dy === 0) {
    return {
      state: { ...current, boost: decayedBoost, lift: 0, flight: undefined },
      surface,
      moved: false,
      blocked: false,
      boostTriggered: false,
      launched: false,
      airborne: false,
      crossedLap: false,
      finishFraction: undefined,
    };
  }

  const angle = Math.atan2(dy, dx);
  const candidateX = current.x + dx * dt * speed;
  const candidateY = current.y + dy * dt * speed;
  const canMoveX = drivingSurface(course, candidateX, current.y) !== 'blocked';
  const x = canMoveX ? candidateX : current.x;
  const canMoveY = drivingSurface(course, x, candidateY) !== 'blocked';
  const y = canMoveY ? candidateY : current.y;

  const boostTriggered = isOnBoostPad(course, x, y) && !isOnBoostPad(course, current.x, current.y);
  const boost = boostTriggered ? KART_BOOST_DURATION : decayedBoost;

  let gate = current.gate;
  let lap = current.lap;
  let crossedLap = false;
  let finishFraction: number | undefined;

  if (advanceGates) {
    const gateStep = nextRaceGate(course, current.gate, { x: current.x, y: current.y }, { x, y });
    gate = gateStep.next;
    if (gateStep.lap) {
      lap += 1;
      crossedLap = true;
      const finishLine = course.gates[course.gates.length - 1];
      const horizontal = finishLine.direction === 'east' || finishLine.direction === 'west';
      const previous = horizontal ? current.x : current.y;
      const next = horizontal ? x : y;
      const target = horizontal ? finishLine.x : finishLine.y;
      finishFraction = Math.min(1, Math.max(0, (target - previous) / (next - previous || 1)));
    }
  }

  return {
    state: {
      x,
      y,
      angle,
      boost,
      lift: 0,
      flight: undefined,
      lap,
      gate,
    },
    surface,
    moved: x !== current.x || y !== current.y,
    blocked: !canMoveX || !canMoveY,
    boostTriggered,
    launched: false,
    airborne: false,
    crossedLap,
    finishFraction,
  };
}
