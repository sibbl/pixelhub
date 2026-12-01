import { describe, it, expect } from 'vitest';
import { KART_COUNTDOWN_MS, KART_RACE_TIMEOUT_MS, TRACK_KART_CLEARANCE, courses, gridPositions, podiumPosition, type Course } from '@pixelhub/shared';
import { KartRace } from '../src/rooms/KartRace';
import { KartFleet } from '../src/rooms/kartFleet';

function setup(course: Course = courses[0]) {
  let now = 10000;
  const race = new KartRace(course, new KartFleet(), () => now);
  const driver = (id: string) => race.snapshot().drivers.find((p) => p.id === id)!;
  const advance = (ms = 50) => { now += ms; return race.tick(50); };
  return { race, driver, advance };
}

describe('authoritative kart race', () => {
  it('waits for a separate start from a seated driver, even for a solo race', () => {
    const { race, driver, advance } = setup();
    race.join('a', 'Ada');
    expect(race.start('a')).toBe(false);
    race.input('a', { up: true });
    for (let i = 0; i < 8; i++) advance();
    expect(race.start('a')).toBe(false);
    expect(race.mount('a')).toBe(true);
    advance(15_000);
    expect(race.snapshot()).toMatchObject({ phase: 'lobby', countdown: 0 });
    expect(race.start('a')).toBe(true);
    expect(race.start('a')).toBe(false);
    expect(driver('a').kartId).toBeGreaterThan(0);
    expect(race.snapshot().parked).toHaveLength(0);
    race.input('a', { right: true });
    const startX = driver('a').x;
    advance(KART_COUNTDOWN_MS);
    expect(driver('a').x).toBeGreaterThan(startX);
    expect(race.snapshot()).toMatchObject({ phase: 'race', heatSize: 1 });
    race.join('watcher', 'Watcher');
    expect(driver('watcher')).toMatchObject({ kartId: 0, queued: false });
  });

  it('locks the field at confirmation and reopens the lobby if the last starter leaves', () => {
    const { race, driver, advance } = setup();
    race.join('watcher', 'First arrival');
    race.join('starter', 'Starter', true);
    race.join('other', 'Other');
    expect(race.start('starter')).toBe(true);
    expect(race.snapshot()).toMatchObject({ heatSize: 1, countdown: KART_COUNTDOWN_MS / 1000 });
    race.enroll('other');
    expect(driver('other')).toMatchObject({ mounted: false, queued: true });
    race.leave('starter');
    expect(driver('watcher').mounted).toBe(false);
    expect(driver('other').mounted).toBe(true);
    expect(race.snapshot()).toMatchObject({ phase: 'lobby', countdown: 0 });
    race.dismount('other');
    advance();
    expect(race.snapshot()).toMatchObject({ phase: 'lobby', heatSize: 0 });
    expect(race.snapshot().parked).toHaveLength(6);
  });

  it('clears only the active circuit and restores its fleet after a withdrawal and a timeout', () => {
    let now = 100;
    const fleet = new KartFleet();
    const heat = new KartRace(courses[0], fleet, () => now);
    const other = new KartRace(courses[1], fleet, () => now);
    heat.join('one', 'One');
    other.join('walker', 'Walker');
    const before = heat.snapshot().parked;
    const otherGrid = other.snapshot().parked;
    heat.join('two', 'Two', true);
    heat.join('three', 'Three', true);
    expect(heat.start('two')).toBe(true);
    heat.dismount('three');
    expect(heat.snapshot().parked).toEqual([]);
    now += KART_COUNTDOWN_MS;
    heat.tick(50);
    heat.join('late', 'Late');
    expect(heat.snapshot().parked).toEqual([]);
    expect(heat.snapshot().drivers.filter((p) => p.mounted).map((p) => p.id)).toEqual(['two']);
    expect(heat.snapshot().drivers.map((p) => p.id)).toContain('late');
    expect(other.snapshot().parked).toEqual(otherGrid);
    now += KART_RACE_TIMEOUT_MS;
    heat.tick(50);
    expect(heat.snapshot().parked).toEqual(before);
  });

  it('checks a kart back in at the bottom exit even before its socket closes', () => {
    const { race, driver, advance } = setup();
    race.join('a', 'Ada', true);
    const id = driver('a').kartId;
    race.start('a');
    race.input('a', { down: true });
    advance(KART_COUNTDOWN_MS);
    // Vacant lanes clear at confirmation, including their collision bodies.
    expect(race.snapshot().parked).toEqual([]);
    expect(driver('a').y).toBeGreaterThan(courses[0].grid.y);
    for (let i = 0; i < 14; i++) advance();
    expect(driver('a')).toMatchObject({ kartId: 0, y: 400 });
    expect(race.snapshot().parked.map((kart) => kart.id)).toContain(id);
    expect(race.snapshot().phase).toBe('podium');
  });

  it.each(courses)('uses the same six physical lanes for staging, starts and rematches on $name', (course) => {
    const { race, driver, advance } = setup(course);
    race.join('watcher', 'Watcher');
    const bays = race.snapshot().parked;
    expect(bays.map(({ x, y }) => ({ x, y }))).toEqual(gridPositions(course));
    const ids = bays.map((kart) => kart.id);
    for (let i = 0; i < 6; i++) race.join(String(i), 'Driver', true);
    expect(race.snapshot().parked).toHaveLength(0);
    const poses = ids.map((_, i) => driver(String(i)));
    expect(poses.map((p) => p.kartId)).toEqual(ids);
    expect(new Set(poses.map((p) => p.x)).size).toBe(1);
    expect(new Set(poses.map((p) => p.y)).size).toBe(6);
    expect(race.start('3')).toBe(true);
    expect(race.snapshot().countdown).toBe(KART_COUNTDOWN_MS / 1000);
    race.join('late', 'Next', true);
    expect(driver('late')).toMatchObject({ queued: true, mounted: false });
    advance(KART_COUNTDOWN_MS);
    expect(race.snapshot().heatSize).toBe(6);
    race.leave('0');
    expect(driver('late').mounted).toBe(false);
    advance(KART_RACE_TIMEOUT_MS);
    expect(driver('late')).toMatchObject({ queued: false, kartId: ids[0], x: bays[0].x, y: bays[0].y });
    expect(driver('watcher').mounted).toBe(false);
    expect(race.snapshot().parked).toHaveLength(5);
    expect(race.start('late')).toBe(true);
    expect(driver('late').kartId).toBe(ids[0]);
  });

  it('preserves queue order for the next heat when a confirmed driver withdraws', () => {
    const { race, driver, advance } = setup();
    for (let i = 0; i < 6; i++) race.join(String(i), 'Driver', true);
    race.start('4');
    for (const id of ['one', 'two', 'three']) race.join(id, 'Next', true);
    race.dismount('one');
    race.leave('3');
    expect(driver('two').queued).toBe(true);
    advance(KART_COUNTDOWN_MS);
    expect(race.snapshot().heatSize).toBe(6);
    advance(KART_RACE_TIMEOUT_MS);
    expect(driver('two').kartId).toBeGreaterThan(0);
    expect(driver('three').mounted).toBe(true);
    expect(driver('one').queued).toBe(false);
  });

  it('releases an unstarted reservation and gives the seat to a waiting driver', () => {
    const { race, driver, advance } = setup();
    for (let i = 0; i < 7; i++) race.join(String(i), 'Driver', true);
    expect(driver('6').queued).toBe(true);
    advance(90_001);
    expect(driver('6').mounted).toBe(true);
    expect(race.snapshot().parked).toHaveLength(0);
  });

  it('applies slipstream after a driver pulls ahead and the follower moves into the same lane', () => {
    const { race, driver, advance } = setup();
    race.join('lead', 'Leader', true);
    race.join('tail', 'Follower', true);
    race.start('lead');
    race.input('lead', { right: true });
    race.input('tail', { up: true });
    advance(KART_COUNTDOWN_MS);
    advance();
    race.input('tail', { right: true });
    const gap = driver('lead').x - driver('tail').x;
    advance();
    expect(driver('tail').drafting).toBe(true);
    expect(driver('lead').x - driver('tail').x).toBeLessThan(gap);
    race.input('lead', {});
    advance();
    expect(driver('tail').drafting).toBe(false);
  });

  it('stops two oncoming karts and lets them leave contact', () => {
    const { race, driver, advance } = setup();
    race.join('a', 'Ada', true);
    race.join('b', 'Bert', true);
    race.start('a');
    race.input('a', { right: true });
    advance(KART_COUNTDOWN_MS);
    for (let i = 0; i < 7; i++) advance();
    race.input('a', { down: true });
    advance();
    advance();
    race.input('a', { left: true });
    race.input('b', { right: true });
    const gap = () => Math.hypot(driver('a').x - driver('b').x, driver('a').y - driver('b').y);
    for (let i = 0; i < 20; i++) {
      advance();
      expect(gap()).toBeGreaterThanOrEqual(TRACK_KART_CLEARANCE - 0.00001);
      expect(driver('a').x).toBeGreaterThan(driver('b').x);
    }
    expect(gap()).toBeCloseTo(TRACK_KART_CLEARANCE);
    race.input('a', { right: true });
    race.input('b', {});
    advance();
    expect(gap()).toBeGreaterThan(TRACK_KART_CLEARANCE + 4);
  });

  it('uses a walking spectator as a physical blocker and releases the lane when they leave', () => {
    const { race, driver, advance } = setup();
    race.join('a', 'Ada', true);
    race.join('w', 'Watcher');
    race.input('w', { up: true });
    for (let i = 0; i < 10; i++) advance();
    race.input('w', { right: true });
    for (let i = 0; i < 12; i++) advance();
    race.input('w', {});
    race.start('a');
    race.input('a', { right: true });
    advance(KART_COUNTDOWN_MS);
    for (let i = 0; i < 25; i++) advance();
    const blocked = driver('a');
    expect(Math.hypot(blocked.x - driver('w').x, blocked.y - driver('w').y)).toBeCloseTo(TRACK_KART_CLEARANCE);
    race.leave('w');
    advance();
    expect(driver('a').x).toBeGreaterThan(blocked.x);
  });
});

const racingLines={
 harbor:[[443,341],[503,340],[526,328],[546,306],[542,283],[547,256],[560,222],[560,135],[557,105],[543,83],[522,68],[484,61],[430,61],[412,45],[370,45],[350,61],[175,61],[133,65],[105,77],[86,100],[74,128],[81,159],[80,218],[84,278],[92,305],[108,330],[128,337],[154,339],[203,337],[222,341],[356,341]],
 castle:[[313,350],[332,350],[385,321],[393,319],[440,317],[449,332],[466,337],[516,303],[506,288],[488,258],[500,252],[553,224],[561,212],[559,178],[557,120],[522,96],[487,70],[447,70],[416,64],[376,63],[140,70],[96,118],[109,130],[133,149],[133,158],[123,169],[94,191],[92,207],[92,280],[124,311],[166,350],[214,350],[247,347],[319,347]],
 seaside:[[497,350],[553,291],[544,273],[531,234],[562,188],[575,166],[575,145],[566,132],[549,130],[538,109],[466,66],[428,66],[155,66],[102,115],[67,169],[58,234],[66,266],[67,288],[109,341],[159,341],[218,301],[234,290],[285,291],[323,301],[370,339],[396,342],[442,345],[492,345]],
} as const;

it.each(courses)('two drivers complete two valid laps on $name', (course) => {
  let now = 10000;
  const race = new KartRace(course, new KartFleet(), () => now);
  const racers = ['a', 'b'].map((id) => {
    race.join(id, id);
    race.input(id, { up: true });
    return { id, waypoint: 0, jumps: new Set<number>() };
  });
  const step = (ms: number) => { now += ms; race.tick(ms); };
  for (let i = 0; i < 18; i++) step(17);
  for (const { id } of racers) expect(race.mount(id)).toBe(true);
  expect(race.snapshot().drivers.every((p) => p.angle === 0)).toBe(true);
  expect(race.start('a')).toBe(true);
  now += KART_COUNTDOWN_MS;
  const line = racingLines[course.id];
  let firstId: string | undefined;
  let walkedX = 0;
  for (let tick = 0; tick < 6000; tick++) {
    const state = race.snapshot();
    if (state.phase === 'podium') break;
    const winner = state.drivers.find((p) => p.finished);
    if (winner && !firstId) {
      firstId = winner.id;
      expect(winner).toMatchObject({ ...podiumPosition(course, 1), kartId: 0, mounted: false });
      expect(state.parked).toEqual([]);
      // The trailing racer keeps the full race clock. Check the winner can walk off and stay there.
      now += 20_000;
      race.input(winner.id, { right: true });
      for (let i = 0; i < 10; i++) step(50);
      race.input(winner.id, {});
      walkedX = race.snapshot().drivers.find((p) => p.id === firstId)!.x;
      expect(walkedX).toBeGreaterThan(course.podium.x + 32);
      expect(race.snapshot().phase).toBe('race');
    }
    for (const runner of racers) {
      const p = state.drivers.find((d) => d.id === runner.id)!;
      // Give the following kart space, then steer from each driver's own position.
      if (p.finished || (runner.id === 'b' && tick < 45)) continue;
      for (const ramp of course.ramps ?? []) {
        if (p.lift > 0 && p.x > ramp.landingX && p.x < ramp.takeoff.x) runner.jumps.add(ramp.takeoff.x);
      }
      const [x, y] = line[runner.waypoint % line.length];
      if (Math.hypot(x - p.x, y - p.y) < 4) {
        runner.waypoint++;
        if (runner.waypoint % line.length === 0) {
          expect(p.lap).toBe(runner.waypoint / line.length);
          expect(runner.jumps.size).toBe(course.ramps?.length ?? 0);
          runner.jumps.clear();
        }
        continue;
      }
      race.input(runner.id, { up: y - p.y < -2, down: y - p.y > 2, left: x - p.x < -2, right: x - p.x > 2 });
    }
    step(17);
  }
  const finish = race.snapshot();
  for (const runner of racers) {
    const p = finish.drivers.find((d) => d.id === runner.id)!;
    expect(p, 'at waypoint ' + runner.waypoint % line.length).toMatchObject({ finished: true, lap: 2 });
    expect(p.finishSeconds).toBeGreaterThan(0);
    expect(runner.jumps.size).toBe(course.ramps?.length ?? 0);
  }
  expect(finish.podium).toHaveLength(2);
  expect(finish.podium[0].id).toBe(firstId);
  expect(finish.drivers).toHaveLength(2);
  expect(finish.drivers.find((p) => p.id === firstId)?.x).toBe(walkedX);
  expect(finish.drivers.find((p) => p.id === finish.podium[1].id)).toMatchObject({
    ...podiumPosition(course, 2), mounted: false, kartId: 0,
  });
  expect(finish.parked).toHaveLength(6);
});
