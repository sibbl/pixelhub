import { ArraySchema, MapSchema, Schema, type } from '@colyseus/schema';
import type { KartPhase } from '@pixelhub/shared';
import { ParkedKartState } from './ParkedKartState';

/**
 * Synchronized kart driver state. Colyseus schemas are mutable by design;
 * in-place updates here are the framework contract for delta serialization.
 */
export class KartDriverState extends Schema {
  @type('string') id = '';
  @type('string') name = '';
  @type('number') x = 0;
  @type('number') y = 0;
  @type('number') angle = 0;
  @type('number') boost = 0;
  @type('number') lift = 0;
  @type('number') lap = 0;
  @type('number') gate = 0;
  @type('boolean') mounted = false;
  @type('uint8') kartId = 0;
  @type('boolean') drafting = false;
  @type('boolean') queued = false;
  @type('boolean') finished = false;
  @type('number') finishSeconds = 0;
  @type('string') color = '';
}

export class KartStandingState extends Schema {
  @type('string') id = '';
  @type('string') name = '';
  @type('number') seconds = 0;
  @type('number') x = 0;
  @type('number') y = 0;
  @type('string') color = '';
}

export class KartState extends Schema {
  @type('string') phase: KartPhase = 'lobby';
  @type('uint8') heatSize = 0;
  @type('number') countdown = 0;
  @type('number') elapsed = 0;
  @type('boolean') canStart = false;
  @type({ map: KartDriverState }) drivers = new MapSchema<KartDriverState>();
  @type({ map: ParkedKartState }) parked = new MapSchema<ParkedKartState>();
  @type([KartStandingState]) podium = new ArraySchema<KartStandingState>();
}
