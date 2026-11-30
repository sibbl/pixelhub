import { describe, expect, it } from 'vitest';
import {
  CASTLE_BRAZIERS,
  atGrid,
  courses,
  drivingSurface,
  gridPositions,
  isRoad,
  isWalkway,
  nextRaceGate,
  stationPosition,
  trackStationAt,
  surfacePace,
} from '../kart/courses';

describe.each(courses)('$name', (course) => {
  it('gives all six nose-to-line lanes a clear asphalt launch', () => {
    const lanes = gridPositions(course);
    expect(lanes).toHaveLength(6);
    expect(new Set(lanes.map((p) => p.x))).toEqual(new Set([course.grid.x]));
    const ys = lanes.map((p) => p.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(10);
    for (const lane of lanes) {
      expect(atGrid(course, lane.x, lane.y)).toBe(true);
      for (let dx = 0; dx <= 36; dx++) expect(drivingSurface(course, lane.x + dx, lane.y)).toBe('asphalt');
    }
  });
  it('keeps the whole boost inside driveable asphalt', () => {
    for (const boost of course.boosts) {
      for (let dx = -boost.w / 2; dx <= boost.w / 2; dx++) {
        for (let dy = -boost.h / 2; dy <= boost.h / 2; dy++) {
          expect(isRoad(course, boost.x + dx, boost.y + dy, -6)).toBe(true);
        }
      }
    }
  });

  it('connects Entry, both stations and the grid', () => {
    const path = course.approach;
    for (let i = 1; i < path.length; i++) {
      for (let t = 0; t <= 1; t += 0.05) {
        expect(
          isWalkway(
            course,
            path[i - 1].x + (path[i].x - path[i - 1].x) * t,
            path[i - 1].y + (path[i].y - path[i - 1].y) * t,
          ),
        ).toBe(true);
      }
    }
    expect(isWalkway(course, course.stand.x, course.stand.y + 23)).toBe(false);
    expect(isWalkway(course, course.grid.x, course.grid.y - 35)).toBe(false);
    expect(atGrid(course, course.approach[0].x, course.approach[0].y)).toBe(false);
    expect(atGrid(course, course.grid.x, course.grid.y)).toBe(true);
    expect(trackStationAt(course, path[0])).toBeUndefined();
    for (const station of ['scores', 'tracks'] as const) {
      const target = stationPosition(course, station);
      expect(trackStationAt(course, target)).toBe(station);
      expect(atGrid(course, target.x, target.y)).toBe(false);
      for (let x = Math.min(target.x, path[0].x); x <= Math.max(target.x, path[0].x); x++) {
        expect(isWalkway(course, x, target.y)).toBe(true);
      }
      expect(isWalkway(course, target.x, 400)).toBe(false);
    }
    expect(isRoad(course, course.grid.x, course.grid.y, -5)).toBe(true);

    const start = course.gates[course.gates.length - 1];
    expect(start.y).toBeGreaterThan(300);
    expect(start.direction).toBe('east');
    for (const boost of course.boosts) expect(boost.angle).toBe(boost.y > 200 ? 0 : Math.PI);
    expect(course.grid.x).toBeLessThan(start.x);
    expect(course.approach[0].y).toBeGreaterThan(start.y);
  });

  it('only accepts gates in order, crossed in the correct direction', () => {
    let next = 0;
    for (const [index, gate] of course.gates.entries()) {
      const dx = gate.direction === 'east' ? 4 : gate.direction === 'west' ? -4 : 0;
      const dy = gate.direction === 'south' ? 4 : gate.direction === 'north' ? -4 : 0;
      const before = { x: gate.x - dx, y: gate.y - dy };
      const after = { x: gate.x + dx, y: gate.y + dy };
      expect(isRoad(course, gate.x, gate.y, -5)).toBe(true);
      expect(nextRaceGate(course, next, after, before)).toEqual({ next, lap: false });
      const step = nextRaceGate(course, next, before, after);
      expect(step.lap).toBe(index === course.gates.length - 1);
      next = step.next;
    }
    expect(next).toBe(0);
    const finish = course.gates[course.gates.length - 1];
    expect(
      nextRaceGate(course, 0, { x: finish.x - 3, y: finish.y }, { x: finish.x + 3, y: finish.y }),
    ).toEqual({ next: 0, lap: false });
  });

  it('counts every lane of every gate and eight pixels of shoulder on either side', () => {
    for (const [i, gate] of course.gates.entries()) {
      const eastWest = gate.direction === 'east' || gate.direction === 'west';
      const sign = gate.direction === 'east' || gate.direction === 'south' ? 1 : -1;
      const point = (across: number, along = 0) => ({
        x: gate.x + (eastWest ? along * sign : across),
        y: gate.y + (eastWest ? across : along * sign),
      });
      for (const side of [-1, 1]) {
        let edge = 0;
        while (isRoad(course, point(edge + side).x, point(edge + side).y)) edge += side;
        for (let offset = 0; offset <= Math.abs(edge) + 8; offset++) {
          const crossing = nextRaceGate(course, i, point(offset * side, -2), point(offset * side, 2));
          expect(crossing.next).toBe((i + 1) % course.gates.length);
        }
        const outside = edge + 9 * side;
        expect(nextRaceGate(course, i, point(outside, -2), point(outside, 2)).next).toBe(i);
      }
    }
  });

  it('blocks obstacles, podiums, and braziers and slows non-road surfaces', () => {
    expect(drivingSurface(course, course.grid.x, course.grid.y)).toBe('asphalt');
    expect(drivingSurface(course, course.stand.x, course.stand.y)).toBe('blocked');
    expect(drivingSurface(course, course.podium.x, course.podium.y)).toBe('blocked');
    for (const barrier of course.barriers) {
      expect(drivingSurface(course, barrier.x, barrier.y)).toBe('blocked');
    }
    expect(surfacePace.grass).toBeLessThan(surfacePace.asphalt);
    expect(surfacePace.ash).toBeLessThan(surfacePace.asphalt);
    expect(surfacePace.sand).toBeLessThan(surfacePace.asphalt);
    if (course.id === 'harbor') expect(drivingSurface(course, 342, 250)).toBe('blocked');
    if (course.id === 'castle') {
      for (const brazier of CASTLE_BRAZIERS) {
        expect(drivingSurface(course, brazier.x, brazier.y)).toBe('blocked');
      }
    }
  });
});
