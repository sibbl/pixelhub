import { ArraySchema, MapSchema, Schema, type } from '@colyseus/schema';
import type { KartPhase } from '@pixelhub/shared';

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
  @type('boolean') finished = false;
  @type('number') finishSeconds = 0;
}

export class KartStandingState extends Schema {
  @type('string') id = '';
  @type('string') name = '';
  @type('number') seconds = 0;
}

export class KartState extends Schema {
  @type('string') phase: KartPhase = 'lobby';
  @type('string') host = '';
  @type('number') countdown = 0;
  @type('number') elapsed = 0;
  @type('boolean') canStart = false;
  @type({ map: KartDriverState }) drivers = new MapSchema<KartDriverState>();
  @type([KartStandingState]) podium = new ArraySchema<KartStandingState>();
}
