import { describe, expect, it } from 'vitest';
import { KART_FLEET_SIZE, OFFICE_KART_BAYS, courses, gridPositions } from '@pixelhub/shared';
import { KartRace } from '../src/rooms/KartRace';
import { KartFleet, PARKING_GRACE_MS, type KartDepot } from '../src/rooms/kartFleet';

const storage = (): KartDepot => ({ kind: 'office', bays: OFFICE_KART_BAYS });
const grid = (): KartDepot => ({ kind: 'grid', bays: gridPositions(courses[0]) });

describe('shared fleet', () => {
  it('keeps the exact office bay empty while its numbered kart is out and parks the same kart on return', () => {
    let now = 1000;
    const fleet = new KartFleet(() => now);
    const office = storage();
    fleet.restock(office);
    const before = fleet.parked(office);
    const pickup = before[3];
    fleet.takeOffice(office, 'driver', 'tab', pickup.id, pickup);
    now += 120_000;
    fleet.restock(office);
    expect(fleet.parked(office)).toEqual(before.filter((kart) => kart.id !== pickup.id));
    fleet.release(office, 'driver', pickup.id, pickup);
    expect(fleet.parked(office)).toEqual(before);
  });

  it('protects a numbered pickup and permits a handoff until the parking grace expires', () => {
    let now = 1000;
    const fleet = new KartFleet(() => now);
    const office = storage();
    fleet.restock(office);
    const pickup = fleet.parked(office)[0];
    const offsite = { x: 350, y: 500, angle: 1.2 };
    expect(fleet.takeOffice(office, 'one', 'tab1', pickup.id, offsite)).toBeUndefined();
    expect(fleet.takeOffice(office, 'one', 'tab1', pickup.id, pickup)).toEqual(pickup);
    fleet.restock(office);
    expect(fleet.parked(office)).toHaveLength(5);
    expect(fleet.takeOffice(office, 'two', 'tab2', pickup.id, pickup)).toBeUndefined();
    expect(fleet.takeGrid(grid(), 'same user in an overlay', 'tab1')).toBeUndefined();
    fleet.release(office, 'two', pickup.id);
    fleet.release(office, 'one', pickup.id, offsite);
    now += PARKING_GRACE_MS - 1;
    fleet.restock(office);
    expect(fleet.takeOffice(office, 'two', 'tab2', pickup.id, offsite)?.id).toBe(pickup.id);
    fleet.release(office, 'one', pickup.id);
    now += PARKING_GRACE_MS;
    fleet.restock(office);
    expect(fleet.parked(office).some((p) => p.id === pickup.id)).toBe(false);
    fleet.release(office, 'two', pickup.id, offsite);
    now += PARKING_GRACE_MS;
    fleet.restock(office);
    expect(fleet.parked(office)).toContainEqual(pickup);
    expect(fleet.parked(office)).toHaveLength(6);
  });

  it('defers restock at an occupied bay and never delivers a second kart on top of a driver', () => {
    let blocked = false;
    const office: KartDepot = { kind: 'office', bays: [OFFICE_KART_BAYS[0]], bayClear: () => !blocked };
    const fleet = new KartFleet();
    fleet.restock(office);
    const [kart] = fleet.parked(office);
    fleet.takeOffice(office, 'a', 'one', kart.id, kart);
    blocked = true;
    expect(fleet.takeOffice(office, 'b', 'two', 0, kart)).toBeUndefined();
    fleet.release(office, 'a', kart.id);
    fleet.restock(office);
    expect(fleet.parked(office)).toEqual([]);
    blocked = false;
    fleet.restock(office);
    expect(fleet.parked(office)).toEqual([kart]);
  });

  it('checks out all 50 across offices, solo and group heats, and gives a returned ID to the next driver', () => {
    const fleet = new KartFleet();
    const office = storage();
    const held = new Set<number>();
    const races = Array.from({ length: 8 }, (_, i) => new KartRace(courses[i % 3], fleet));
    // A spectator-only room holds six visible karts that can be called into service elsewhere.
    const viewing = new KartRace(courses[0], fleet);
    viewing.join('viewer', 'Viewer');
    for (let i = 0; i < 7; i++) {
      fleet.restock(office);
      const pickup = fleet.parked(office)[0];
      held.add(fleet.takeOffice(office, 'office' + i, 'office' + i, pickup?.id ?? 0, pickup ?? OFFICE_KART_BAYS[0])!.id);
    }
    for (const [index, race] of races.entries()) {
      const count = index === 0 ? 1 : 6;
      for (let i = 0; i < count; i++) race.join(index + '/' + i, 'Driver', true);
      expect(race.start(index + '/0')).toBe(true);
      for (const p of race.snapshot().drivers) held.add(p.kartId);
    }
    expect([...held].sort((a, b) => a - b)).toEqual(Array.from({ length: KART_FLEET_SIZE }, (_, i) => i + 1));
    expect(viewing.snapshot().parked).toHaveLength(0);
    expect(fleet.takeOffice(office, 'extra', 'extra', 0, OFFICE_KART_BAYS[0])).toBeUndefined();
    const waiting = new KartRace(courses[0], fleet);
    waiting.join('fifty-one', 'Next', true);
    expect(waiting.snapshot().drivers[0]).toMatchObject({ mounted: false, queued: true });
    const released = races[0].snapshot().drivers[0].kartId;
    races[0].dispose();
    waiting.tick(50);
    expect(waiting.snapshot().drivers[0]).toMatchObject({ kartId: released, queued: false });
    // Even if a stale old room disposal arrives again, the new holder keeps the vehicle.
    races[0].dispose();
    const extra = new KartRace(courses[1], fleet);
    extra.join('another', 'Another', true);
    expect(extra.snapshot().drivers[0].mounted).toBe(false);
  });
});
