import { MapSchema, Schema, type } from '@colyseus/schema';
import { ParkedKartState } from './ParkedKartState';

/**
 * Synchronized player state. Colyseus schemas are mutable by design. This is
 * the one place where in-place updates are the framework contract.
 */
export class Player extends Schema {
  @type('string') name = '';
  @type('string') color = '';
  @type('number') x = 0;
  @type('number') y = 0;
  @type('boolean') inGrandPrix = false;
  @type('boolean') racing = false;
  @type('uint8') kartId = 0;
  @type('number') kartAngle = 0;
}

export class WorldState extends Schema {
  @type('boolean') canDeliverKart = false;
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: ParkedKartState }) parked = new MapSchema<ParkedKartState>();
}
