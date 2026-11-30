import { courses, drivingSurface } from '@pixelhub/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GhostRecorder, ghostAt, readGhost, saveGhost } from '../src/kart/ghost';
import { KartTrails } from '../src/kart/trails';

const start = { x: 324, y: 341, angle: 0, lift: 0 };
const storage = new Map<string, string>();

afterEach(() => {
  vi.unstubAllGlobals();
  storage.clear();
});

describe('personal time-trial ghost', () => {
  it('replays the complete fastest finish for this driver and course after reload', () => {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const recorder = new GhostRecorder(start);
    recorder.record(1, { ...start, x: 350, lift: 10 });
    const run = recorder.finish(2.25, { ...start, x: 380 });
    saveGhost('harbor', 'Ada', run);
    saveGhost('harbor', 'Ada', recorder.finish(4, start));
    expect(readGhost('harbor', 'Ada')).toEqual(run);
    expect(readGhost('castle', 'Ada')).toBeUndefined();
    expect(readGhost('harbor', 'Bert')).toBeUndefined();
    expect(ghostAt(run, 0.5)).toMatchObject({ x: 337, lift: 5 });
    expect(ghostAt(run, 2.25)?.x).toBe(380);
    expect(ghostAt(run, 2.26)).toBeUndefined();
    const key = [...storage.keys()][0];
    storage.set(key, JSON.stringify({ seconds: 5, samples: [null, { ...start, time: 5 }] }));
    expect(readGhost('harbor', 'Ada')).toBeUndefined();
  });

  it('retains both ends of a long run with bounded storage', () => {
    const recorder = new GhostRecorder(start);
    for (let t = 1; t < 10000; t++) recorder.record(t, start);
    const run = recorder.finish(10000, start);
    expect(run.samples.length).toBeLessThanOrEqual(2049);
    expect(ghostAt(run, 0)).toEqual(start);
    expect(ghostAt(run, 10000)).toEqual(start);
  });
});

function drawingContext() {
  const strokes = vi.fn();
  const flecks = vi.fn();
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke: strokes, fillRect: flecks,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, strokes, flecks };
}

describe('terrain trails', () => {
  it.each(courses)('leaves two fading tire marks and surface spray on $offroadSurface', (course) => {
    const trails = new KartTrails();
    const { ctx, strokes, flecks } = drawingContext();
    const kart = { ...start, id: 'racer', x: 180, y: 150 };
    expect(drivingSurface(course, kart.x, kart.y)).toBe(course.offroadSurface);
    trails.update(course, [{ ...kart, x: kart.x - 4 }], 0);
    trails.update(course, [kart], 25);
    trails.paint(ctx, 25);
    expect(strokes).toHaveBeenCalledTimes(2);
    expect(flecks).toHaveBeenCalledTimes(2);
    trails.update(course, [kart], 3000);
    trails.paint(ctx, 3000);
    expect(strokes).toHaveBeenCalledTimes(2);
    expect(flecks).toHaveBeenCalledTimes(2);
  });

  it('splashes on takeoff and landing without leaving midair tire marks', () => {
    const trails = new KartTrails();
    const { ctx, strokes, flecks } = drawingContext();
    const course = courses[2];
    const kart = { ...start, ...course.ramps![0].takeoff, id: 'racer' };
    trails.update(course, [kart], 0);
    trails.update(course, [{ ...kart, x: kart.x - 10, lift: 8 }], 50);
    trails.update(course, [{ ...kart, x: kart.x - 26, lift: 10 }], 120);
    trails.update(course, [{ ...kart, x: kart.x - 40, lift: 0 }], 220);
    trails.paint(ctx, 220);
    expect(strokes).not.toHaveBeenCalled();
    expect(flecks).toHaveBeenCalledTimes(18);
  });
});
