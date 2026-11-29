import { describe, expect, it } from 'vitest';
import { boostTiles, insideRoad } from '../kart/rules';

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
    for (const { x, y, w, h } of boostTiles) {
      for (let dx = -w / 2; dx <= w / 2; dx++) {
        for (let dy = -h / 2; dy <= h / 2; dy++) {
          expect(insideRoad(x + dx, y + dy, -6)).toBe(true);
        }
      }
    }
  });
});
