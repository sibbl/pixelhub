import { MapSchema, Schema, type } from '@colyseus/schema';
import type { ParkedKart } from '@pixelhub/shared';

export class ParkedKartState extends Schema {
  @type('uint8') id = 0;
  @type('number') x = 0;
  @type('number') y = 0;
  @type('number') angle = 0;
}

export function syncParkedKarts(map: MapSchema<ParkedKartState>, parked: readonly ParkedKart[]): void {
  const remaining = new Set(map.keys());
  for (const kart of parked) {
    const key = String(kart.id);
    remaining.delete(key);
    let entry = map.get(key);
    if (!entry) {
      entry = new ParkedKartState();
      map.set(key, entry);
    }
    entry.id = kart.id;
    entry.x = kart.x;
    entry.y = kart.y;
    entry.angle = kart.angle;
  }
  for (const key of remaining) map.delete(key);
}
