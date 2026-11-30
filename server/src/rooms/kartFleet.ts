import { KART_FLEET_SIZE, KART_PICKUP_RADIUS, type ParkedKart, type Position } from '@pixelhub/shared';

export interface KartDepot {
  readonly kind: 'office' | 'grid';
  readonly bays: readonly Position[];
  readonly bayClear?: (bay: Position, returningId: number) => boolean;
}

type Location =
  | { kind: 'reserve' }
  | { kind: 'bay'; depot: KartDepot; slot: number }
  | { kind: 'parked'; depot: KartDepot; slot: number; pose: Position & { angle: number }; returnAt: number }
  | { kind: 'driving'; depot: KartDepot; slot: number; driver: string; pass: string };

interface Vehicle {
  readonly id: number;
  location: Location;
}

export const PARKING_GRACE_MS = 30_000;

/** A private per-page pass links its office and track sockets without relying on display names. */
export function driverPass(value: unknown, sessionId: string): string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value) ? value : 'session/' + sessionId;
}

/** All rooms in the game server transfer the same numbered vehicles synchronously. */
export class KartFleet {
  private readonly vehicles: Vehicle[] = Array.from({ length: KART_FLEET_SIZE }, (_, index) => ({
    id: index + 1, location: { kind: 'reserve' },
  }));

  constructor(private readonly now: () => number = Date.now) {}

  private freeSlots(depot: KartDepot, returningId = 0): number[] {
    const slots = new Set(depot.bays.keys());
    for (const { location } of this.vehicles) {
      if (location.kind !== 'reserve' && location.depot === depot) {
        slots.delete(location.slot);
      }
    }
    return [...slots].filter((slot) => depot.bayClear?.(depot.bays[slot], returningId) !== false);
  }

  private returnToBay(vehicle: Vehicle, depot: KartDepot, slot: number): void {
    const home = slot >= 0 && depot.bayClear?.(depot.bays[slot], vehicle.id) !== false
      ? slot : this.freeSlots(depot, vehicle.id)[0];
    vehicle.location = home === undefined ? { kind: 'reserve' } : { kind: 'bay', depot, slot: home };
  }

  restock(depot: KartDepot): void {
    const now = this.now();
    for (const vehicle of this.vehicles) {
      const place = vehicle.location;
      if (place.kind === 'parked' && place.returnAt <= now) {
        this.returnToBay(vehicle, place.depot, place.slot);
      }
    }
    for (const slot of this.freeSlots(depot)) {
      const spare = this.vehicles.find(({ location }) => location.kind === 'reserve');
      if (!spare) break;
      spare.location = { kind: 'bay', depot, slot };
    }
  }

  parked(depot: KartDepot): ParkedKart[] {
    const parked: ParkedKart[] = [];
    for (const { id, location } of this.vehicles) {
      if (location.kind === 'bay' && location.depot === depot) {
        parked.push({ id, ...depot.bays[location.slot], angle: 0 });
      } else if (location.kind === 'parked' && location.depot === depot) {
        parked.push({ id, ...location.pose });
      }
    }
    return parked;
  }

  /** A real pickup may call an idle bay kart from another room when the reserve is empty. */
  canDeliverTo(depot: KartDepot): boolean {
    return this.vehicles.some(({ location }) =>
      location.kind === 'reserve' || (location.kind === 'bay' && location.depot !== depot));
  }

  private callKart(depot: KartDepot, slot: number): Vehicle | undefined {
    const spare = this.vehicles.find(({ location }) => location.kind === 'reserve') ??
      this.vehicles.find(({ location }) => location.kind === 'bay' && location.depot !== depot);
    if (spare) spare.location = { kind: 'bay', depot, slot };
    return spare;
  }

  isDriving(pass: string): boolean {
    return this.vehicles.some(({ location }) => location.kind === 'driving' && location.pass === pass);
  }

  hasTrackKart(pass: string): boolean {
    return this.vehicles.some(({ location }) =>
      location.kind === 'driving' && location.pass === pass && location.depot.kind === 'grid');
  }

  takeGrid(depot: KartDepot, driver: string, pass: string): { id: number; slot: number } | undefined {
    if (this.isDriving(pass)) return;
    let car: Vehicle | undefined;
    let slot = Infinity;
    for (const vehicle of this.vehicles) {
      const place = vehicle.location;
      if (place.kind === 'bay' && place.depot === depot && place.slot < slot) {
        car = vehicle;
        slot = place.slot;
      }
    }
    if (!car) {
      const [empty] = this.freeSlots(depot);
      if (empty === undefined) return;
      slot = empty;
      car = this.callKart(depot, slot);
    }
    if (!car) return;
    car.location = { kind: 'driving', depot, slot, driver, pass };
    return { id: car.id, slot };
  }

  takeOffice(depot: KartDepot, driver: string, pass: string, requested: unknown, pos: Position): ParkedKart | undefined {
    if (this.isDriving(pass)) return;
    const parked = this.parked(depot);
    let pickup = parked.find(({ id }) => id === requested);
    let home = -1;
    // Zero requests delivery to a nearby empty bay. A stale numbered pickup never takes a replacement.
    if (requested === 0) {
      const slot = depot.bays.findIndex((bay) => this.inReach(pos, bay) && depot.bayClear?.(bay, 0) !== false &&
        !parked.some((kart) => kart.x === bay.x && kart.y === bay.y));
      if (slot < 0) return;
      // An explicit delivery can use an absent driver's bay without taking its return reservation.
      if (this.freeSlots(depot).includes(slot)) home = slot;
      const car = this.callKart(depot, slot);
      if (car) pickup = { id: car.id, ...depot.bays[slot], angle: 0 };
    } else if (pickup) {
      const place = this.vehicles[pickup.id - 1].location;
      if (place.kind === 'bay' || place.kind === 'parked') home = place.slot;
    }
    if (!pickup || !this.inReach(pos, pickup)) return;
    this.vehicles[pickup.id - 1].location = { kind: 'driving', depot, driver, pass, slot: home };
    return pickup;
  }

  private inReach(a: Position, b: Position): boolean {
    return Math.hypot(a.x - b.x, a.y - b.y) <= KART_PICKUP_RADIUS;
  }

  release(depot: KartDepot, driver: string, id: number, parking?: Position & { angle: number }): void {
    const car = this.vehicles[id - 1];
    const seat = car?.location;
    if (!car || seat?.kind !== 'driving' || seat.depot !== depot || seat.driver !== driver) return;
    if (depot.kind === 'office' && parking && !depot.bays.some((bay) => this.inReach(parking, bay))) {
      car.location = { kind: 'parked', depot, slot: seat.slot, pose: parking, returnAt: this.now() + PARKING_GRACE_MS };
    } else {
      this.returnToBay(car, depot, seat.slot);
    }
  }

  close(depot: KartDepot): void {
    for (const car of this.vehicles) {
      if (car.location.kind !== 'reserve' && car.location.depot === depot) car.location = { kind: 'reserve' };
    }
  }
}

export const gameKartFleet = new KartFleet();
