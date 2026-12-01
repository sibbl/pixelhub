import { directionFor } from '../movement';
import { stopAtContact } from '../collision';
import type { MovementInput } from '../types';
import {
  TRACK_HEIGHT,
  drivingSurface,
  nextRaceGate,
  onPodium,
  surfacePace,
  type Course,
  type Point,
  type Surface,
} from './courses';
import { stepKartJump, type KartFlight } from './jumps';

export const KART_WALK_SPEED = 112;
// Adjacent starting lanes are twelve pixels apart.
export const TRACK_KART_CLEARANCE = 11;
export const KART_DRIVE_SPEED = 151;
export const KART_BOOST_BONUS = 74;
const DRAFT_SPEED_BONUS = 24;
export const KART_BOOST_DURATION = 0.77;
export const KART_LAPS = 2;
export const KART_FLEET_SIZE = 50;
export const KART_COUNTDOWN_MS = 3000;
export const KART_RACE_TIMEOUT_MS = 120_000;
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

/** Calculate every tow from the same pre-tick positions, independent of update order. */
export function draftingKartIds(
  course: Course,
  racers: readonly (Point & { id: string; input: MovementInput; flight: KartFlight | undefined })[],
): ReadonlySet<string> {
  const moving = racers
    .filter((kart) => !kart.flight && drivingSurface(course, kart.x, kart.y) === 'asphalt')
    .map((kart) => ({ ...kart, ...directionFor(kart.input) }));
  const drafting = new Set<string>();
  for (const kart of moving) {
    const inWake = moving.some((lead) => {
      if (lead.id === kart.id || kart.dx * lead.dx + kart.dy * lead.dy < 0.9) return false;
      const x = lead.x - kart.x;
      const y = lead.y - kart.y;
      const ahead = x * lead.dx + y * lead.dy;
      const sideways = Math.abs(x * lead.dy - y * lead.dx);
      return ahead >= 8 && ahead <= 48 && sideways <= 9;
    });
    if (inWake) drafting.add(kart.id);
  }
  return drafting;
}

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

interface TrackBody extends Point { readonly id: string; readonly kartId: number; readonly lift: number }

/** The same ground traffic and reserved jump landings feed server movement and local prediction. */
export function trackObstacles(
  course: Course, mover: TrackBody, people: Iterable<TrackBody>,
): Point[] {
  const obstacles: Point[] = [];
  for (const other of people) {
    if (other.id === mover.id || (!other.kartId && !mover.kartId)) continue;
    obstacles.push(other);
    if (other.lift > 0) {
      const ramp = course.ramps?.find((r) => other.x <= r.takeoff.x && other.x > r.landingX &&
        Math.abs(other.y - r.takeoff.y) <= r.halfWidth);
      if (ramp) obstacles.push({ x: ramp.landingX, y: other.y });
    }
  }
  return obstacles;
}

/** Pedestrians share the circuit's dry terrain, obstacles, bridges and office exit. */
export function stepKartWalk(
  course: Course,
  position: Point,
  input: MovementInput,
  dt: number,
  obstacles: readonly Point[] = [],
): Point {
  const { dx, dy } = directionFor(input);
  if (dx === 0 && dy === 0) return position;
  const candidateX = stopAtContact(position, 'x', position.x + dx * dt * KART_WALK_SPEED, obstacles, TRACK_KART_CLEARANCE);
  const walkable = (x: number, y: number): boolean => onPodium(course, x, y) || drivingSurface(course, x, y) !== 'blocked';
  const x = walkable(candidateX, position.y) ? candidateX : position.x;
  const candidateY = stopAtContact({ x, y: position.y }, 'y', Math.min(TRACK_HEIGHT, position.y + dy * dt * KART_WALK_SPEED), obstacles, TRACK_KART_CLEARANCE);
  const y = walkable(x, candidateY) ? candidateY : position.y;
  return { x, y };
}

/** Deterministic kart driving, boost, ramp jump, and ordered checkpoint step. */
export function stepKartDrive(
  course: Course,
  current: KartDriveState,
  input: MovementInput,
  dt: number,
  advanceGates: boolean,
  drafting = false,
  obstacles: readonly Point[] = [],
): KartDriveStepResult {
  const { dx, dy } = directionFor(input);
  const decayedBoost = Math.max(0, current.boost - dt);
  const surface = drivingSurface(course, current.x, current.y);
  const speed =
    KART_DRIVE_SPEED * surfacePace[surface] +
    (surface === 'asphalt' && decayedBoost > 0 ? KART_BOOST_BONUS : 0) +
    (surface === 'asphalt' && drafting ? DRAFT_SPEED_BONUS : 0);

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
    // Only commit to the channel when the flight path and landing are clear.
    // Other traffic yields the landing while a kart is airborne.
    const landing = current.flight?.ramp.landingX ?? jump.flight?.ramp.landingX ?? jump.x;
    const target = current.flight ? jump.x : landing;
    if (Math.abs(stopAtContact({ x: current.x, y: jump.y }, 'x', target, obstacles, TRACK_KART_CLEARANCE) - target) > 0.000001) {
      return {
        state: { ...current, boost: decayedBoost }, surface, moved: false, blocked: true,
        boostTriggered: false, launched: false, airborne: Boolean(current.flight), crossedLap: false, finishFraction: undefined,
      };
    }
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
  const candidateY = Math.min(TRACK_HEIGHT, current.y + dy * dt * speed);
  const contactX = stopAtContact(current, 'x', candidateX, obstacles, TRACK_KART_CLEARANCE);
  const x = drivingSurface(course, contactX, current.y) !== 'blocked' ? contactX : current.x;
  const contactY = stopAtContact({ x, y: current.y }, 'y', candidateY, obstacles, TRACK_KART_CLEARANCE);
  const y = drivingSurface(course, x, contactY) !== 'blocked' ? contactY : current.y;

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
    blocked: x !== candidateX || y !== candidateY,
    boostTriggered,
    launched: false,
    airborne: false,
    crossedLap,
    finishFraction,
  };
}
