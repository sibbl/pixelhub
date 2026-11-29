import { describe, expect, it } from 'vitest';
import { courses, drivingSurface, isRoad, isWater } from '../kart/courses';
import { stepKartJump } from '../kart/jumps';

const seaside = courses.find((course) => course.id === 'seaside')!;

describe.each(seaside.ramps!)('Seaside jump from $takeoff.x', (ramp) => {
  const { x, y } = ramp.takeoff;
  const mid = (x + ramp.landingX) / 2;

  it('interrupts asphalt with a water gap while keeping both ramps driveable', () => {
    expect(isRoad(seaside, mid, y)).toBe(false);
    expect(isWater(seaside, mid, y)).toBe(true);
    expect(drivingSurface(seaside, mid, y)).toBe('blocked');
    expect(drivingSurface(seaside, x, y)).toBe('asphalt');
    expect(drivingSurface(seaside, ramp.landingX, y)).toBe('asphalt');
  });

  it('launches westbound only inside the marked opening, then lands without steering', () => {
    expect(stepKartJump(seaside, undefined, { x: x - 1, y }, 1, 0, 0.035, 151)).toBeUndefined();
    expect(
      stepKartJump(seaside, undefined, { x: x + 1, y: y + ramp.halfWidth + 1 }, -1, 0, 0.035, 151),
    ).toBeUndefined();

    const first = stepKartJump(seaside, undefined, { x: x + 1, y }, -1, 0, 0.035, 151)!;
    expect(first.flight).toBeDefined();
    expect(first.lift).toBeGreaterThan(0);

    const midflight = stepKartJump(seaside, first.flight, first, 0, 0, 0.05, 0)!;
    expect(midflight.lift).toBeGreaterThan(first.lift);
    expect(isWater(seaside, midflight.x, midflight.y)).toBe(true);

    const landing = stepKartJump(seaside, midflight.flight, midflight, 1, 1, 0.2, 0);
    expect(landing).toEqual({ x: ramp.landingX, y, flight: undefined, lift: 0 });
  });

  it('launches when realigned on the front half of the visual orange ramp', () => {
    const frontRampLaunch = stepKartJump(seaside, undefined, { x: x - 2, y }, -1, 0, 0.035, 151);
    expect(frontRampLaunch?.flight).toBeDefined();
    expect(frontRampLaunch?.lift).toBeGreaterThan(0);
    // Once past the lip into the water channel, launch does not trigger.
    expect(stepKartJump(seaside, undefined, { x: x - 5, y }, -1, 0, 0.035, 151)).toBeUndefined();
  });
});
