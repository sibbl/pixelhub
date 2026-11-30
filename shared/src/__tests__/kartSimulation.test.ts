import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../types';
import { atOfficeExit, courses, drivingSurface, isWalkway, TRACK_HEIGHT } from '../kart/courses';
import {
  KART_BOOST_DURATION,
  draftingKartIds,
  kartInputsEqual,
  stepKartDrive,
  stepKartWalk,
  type KartDriveState,
} from '../kart/simulation';

const harbor = courses[0];

const idleDriveState = (x: number, y: number): KartDriveState => ({
  x,
  y,
  angle: 0,
  boost: 0,
  lift: 0,
  flight: undefined,
  lap: 0,
  gate: 0,
});

describe('shared kart simulation core', () => {
  it.each(courses)('lets pedestrians and karts exit $name only through Entry', (course) => {
    const down = { ...IDLE_INPUT, down: true };
    let walker = course.approach[0];
    let kart = idleDriveState(course.grid.x, course.grid.y);
    expect(atOfficeExit(course, walker)).toBe(false);
    for (let i = 0; i < 24; i++) {
      walker = stepKartWalk(course, walker, down, 0.05);
      kart = stepKartDrive(course, kart, down, 0.05, true).state;
    }
    expect(atOfficeExit(course, walker)).toBe(true);
    expect(atOfficeExit(course, kart)).toBe(true);
    expect(kart.lap).toBe(0);
    expect(atOfficeExit(course, { x: walker.x + 20, y: TRACK_HEIGHT })).toBe(false);
    expect(drivingSurface(course, walker.x + 20, TRACK_HEIGHT)).toBe('blocked');
  });

  it('gives a tow only behind a moving, aligned kart on asphalt', () => {
    const input = { ...IDLE_INPUT, right: true };
    const follower = { ...idleDriveState(340, 341), id: 'follower', input };
    const leader = { ...follower, id: 'leader', x: 365 };
    expect([...draftingKartIds(harbor, [follower, leader])]).toEqual(['follower']);
    for (const other of [
      { ...leader, y: 357 }, { ...leader, x: 400 }, { ...leader, input: IDLE_INPUT },
      { ...leader, input: { ...IDLE_INPUT, left: true } },
      { ...leader, flight: { ramp: courses[2].ramps![0], y: 341, speed: 190 } },
    ]) expect(draftingKartIds(harbor, [other, follower]).size).toBe(0);
    const solo = stepKartDrive(harbor, follower, input, 0.05, true);
    const drafted = stepKartDrive(harbor, follower, input, 0.05, true, true);
    expect(drafted.state.x).toBeGreaterThan(solo.state.x);
    expect(drafted.state.boost).toBe(0);
  });
  it.each(courses)('walks off the approach onto the racing surface and infield of $name', (course) => {
    let p = course.approach[0];
    const up = { ...IDLE_INPUT, up: true };
    for (let i = 0; i < 11; i++) p = stepKartWalk(course, p, up, 0.05);
    for (let i = 0; i < 4; i++) p = stepKartWalk(course, p, { ...IDLE_INPUT, left: true }, 0.05);
    for (let i = 0; i < 7; i++) p = stepKartWalk(course, p, up, 0.05);
    expect(isWalkway(course, p.x, p.y)).toBe(false);
    expect(p.y).toBeLessThan(course.grid.y - 36);
    const field = { x: 180, y: 150 };
    expect(drivingSurface(course, field.x, field.y)).toBe(course.offroadSurface);
    expect(stepKartWalk(course, field, up, 0.025).y).toBeLessThan(field.y);
    const cone = course.cones[0];
    const before = { x: cone.x - 11, y: cone.y };
    expect(stepKartWalk(course, before, { ...IDLE_INPUT, right: true }, 0.05)).toEqual(before);
    const pier = { x: course.approach[0].x - 78, y: 395 };
    expect(stepKartWalk(course, pier, { ...IDLE_INPUT, down: true }, 0.05)).toEqual(pier);
  });

  it('sweeps boosted movement past a shallow contact and allows backing away from an overlap', () => {
    const kart = { ...idleDriveState(400, 341), boost: 0.6 };
    const obstacle = { x: 411, y: 351.9 };
    const right = { ...IDLE_INPUT, right: true };
    const stopped = stepKartDrive(harbor, kart, right, 0.075, true, false, [obstacle]);
    expect(stopped.blocked).toBe(true);
    expect(stopped.state.x).toBeLessThan(obstacle.x);
    expect(Math.hypot(stopped.state.x - obstacle.x, stopped.state.y - obstacle.y)).toBeCloseTo(11);
    expect(stepKartDrive(harbor, kart, { ...IDLE_INPUT, left: true }, 0.05, true, false, [{ x: 402, y: 341 }]).state.x).toBeLessThan(400);
  });

  it('keeps a kart on dry land when a spectator or kart occupies the jump landing', () => {
    const course = courses[2];
    const ramp = course.ramps![0];
    const kart = idleDriveState(ramp.takeoff.x + 1, ramp.takeoff.y);
    const left = { ...IDLE_INPUT, left: true };
    const landing = { x: ramp.landingX - 3, y: kart.y };
    const waiting = stepKartDrive(course, kart, left, 0.05, true, false, [landing]);
    expect(waiting).toMatchObject({ blocked: true, launched: false, state: { x: kart.x } });
    expect(stepKartDrive(course, waiting.state, left, 0.05, true).launched).toBe(true);
  });

  it('triggers boost once on entering a boost pad and not on subsequent frames inside it', () => {
    const pad = harbor.boosts[1]; // bottom straight pad
    const entering = stepKartDrive(
      harbor,
      idleDriveState(pad.x - pad.w / 2 - 2, pad.y),
      { ...IDLE_INPUT, right: true },
      0.05,
      false,
    );
    expect(entering.boostTriggered).toBe(true);
    expect(entering.state.boost).toBe(KART_BOOST_DURATION);

    const stayingInside = stepKartDrive(
      harbor,
      entering.state,
      { ...IDLE_INPUT, right: true },
      0.01,
      false,
    );
    expect(stayingInside.boostTriggered).toBe(false);
    expect(stayingInside.state.boost).toBeLessThan(KART_BOOST_DURATION);
  });

  it('computes finishFraction when crossing the final gate on a lap', () => {
    const finishGate = harbor.gates[harbor.gates.length - 1];
    const approaching: KartDriveState = {
      ...idleDriveState(finishGate.x - 2, finishGate.y),
      gate: harbor.gates.length - 1,
    };
    const result = stepKartDrive(harbor, approaching, { ...IDLE_INPUT, right: true }, 0.05, true);
    expect(result.crossedLap).toBe(true);
    expect(result.state.lap).toBe(1);
    expect(result.state.gate).toBe(0);
    expect(result.finishFraction).toBeGreaterThan(0);
    expect(result.finishFraction).toBeLessThan(1);
  });

  it('compares movement inputs by value', () => {
    expect(kartInputsEqual(IDLE_INPUT, { up: false, down: false, left: false, right: false })).toBe(true);
    expect(kartInputsEqual(IDLE_INPUT, { ...IDLE_INPUT, right: true })).toBe(false);
  });
});
