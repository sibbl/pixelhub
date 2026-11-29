import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../types';
import { courses } from '../kart/courses';
import {
  KART_BOOST_DURATION,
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
  it('walks along the approach path and clamps outside the walkway', () => {
    const start = harbor.approach[0];
    const movedUp = stepKartWalk(harbor, start, { ...IDLE_INPUT, up: true }, 0.1);
    expect(movedUp.y).toBeLessThan(start.y);
    expect(movedUp.x).toBe(start.x);

    const pushedFarLeft = stepKartWalk(harbor, start, { ...IDLE_INPUT, left: true }, 1);
    expect(pushedFarLeft.x).toBe(start.x);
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
