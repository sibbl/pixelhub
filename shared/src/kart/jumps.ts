import type { Course, KartRamp, Point } from './courses';

export type KartFlight = Readonly<{ ramp: KartRamp; y: number; speed: number }>;
export type JumpStep = Readonly<Point & { flight: KartFlight | undefined; lift: number }>;

/** Pixels the painted orange ramp extends past `takeoff.x` toward the water channel. */
const RAMP_FRONT_EXTENT = 4;
const MIN_LAUNCH_SPEED = 185;
const MAX_LIFT_PIXELS = 14;

/** Both solo and multiplayer use the same ramp trigger and flight arc. */
export function stepKartJump(
  course: Course,
  flight: KartFlight | undefined,
  from: Point,
  dx: number,
  dy: number,
  dt: number,
  speed: number,
): JumpStep | undefined {
  let activeFlight = flight;
  let nextX = from.x;

  if (!activeFlight) {
    if (dx >= 0 || speed <= 0 || dt <= 0) return undefined;
    const nextGroundX = from.x + dx * dt * speed;
    for (const ramp of course.ramps ?? []) {
      const { takeoff } = ramp;
      const frontLipX = takeoff.x - RAMP_FRONT_EXTENT;
      if (from.x < frontLipX || nextGroundX > takeoff.x) continue;

      if (from.x >= takeoff.x) {
        const timeToLip = (takeoff.x - from.x) / (dx * speed);
        const y = from.y + dy * timeToLip * speed;
        if (Math.abs(y - takeoff.y) > ramp.halfWidth) continue;
        activeFlight = { ramp, y, speed: Math.max(MIN_LAUNCH_SPEED, speed) };
        nextX = takeoff.x - activeFlight.speed * (dt - timeToLip);
      } else {
        // Already positioned on the front half of the visual orange ramp; launch immediately westbound.
        if (Math.abs(from.y - takeoff.y) > ramp.halfWidth) continue;
        activeFlight = { ramp, y: from.y, speed: Math.max(MIN_LAUNCH_SPEED, speed) };
        nextX = from.x - activeFlight.speed * dt;
      }
      break;
    }
    if (!activeFlight) return undefined;
  } else {
    nextX -= activeFlight.speed * dt;
  }

  const { ramp, y } = activeFlight;
  if (nextX <= ramp.landingX) {
    return { x: ramp.landingX, y, flight: undefined, lift: 0 };
  }
  const progress = Math.min(1, Math.max(0, (ramp.takeoff.x - nextX) / (ramp.takeoff.x - ramp.landingX)));
  return { x: nextX, y, flight: activeFlight, lift: Math.round(MAX_LIFT_PIXELS * Math.sin(Math.PI * progress)) };
}
