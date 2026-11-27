import {describe, expect, it} from 'vitest';
import {advanceGate, boostTiles, insideRoad} from '../src/kart/rules';

describe('Harbor Loop time trial', () => {
  it('keeps the road and rejects water, infield and edge-grazing', () => {
    expect(insideRoad(320, 61, -5)).toBe(true);
    expect(insideRoad(560, 201, -5)).toBe(true);
    expect(insideRoad(320, 84)).toBe(true);
    expect(insideRoad(320, 84, -5)).toBe(false);
    expect(insideRoad(320, 201)).toBe(false);
    expect(insideRoad(610, 201)).toBe(false);
  });
  it('keeps every boost strip inside the asphalt, clear of the curb', () => {
    for (const {x,y,w,h} of boostTiles) {
      for (let dx = -w/2; dx <= w/2; dx++) {
        for (let dy = -h/2; dy <= h/2; dy++) {
          expect(insideRoad(x + dx, y + dy, -6)).toBe(true);
        }
      }
    }
  });
  it('requires all gates in clockwise order and ignores reverse finishes', () => {
    const finish = [{x:318,y:61},{x:327,y:61}] as const;
    expect(advanceGate(0,...finish)).toEqual({next:0,lap:false});
    expect(advanceGate(0,{x:560,y:198},{x:560,y:201})).toEqual({next:1,lap:false});
    expect(advanceGate(1,{x:323,y:341},{x:319,y:341})).toEqual({next:2,lap:false});
    expect(advanceGate(2,{x:80,y:204},{x:80,y:198})).toEqual({next:3,lap:false});
    expect(advanceGate(3,finish[1],finish[0])).toEqual({next:3,lap:false});
    expect(advanceGate(3,...finish)).toEqual({next:0,lap:true});
  });
});
