import { isBoxBlocked, stopAtContact } from './collision';
import { PLAYER_HITBOX, PLAYER_SPEED, TILE_SIZE } from './constants';
import type { WorldMap } from './map';
import type { MovementInput, Position } from './types';

/** Longest step the simulation will integrate at once (guards huge dt). */
const MAX_STEP_MS = 250;
export const OFFICE_KART_CLEARANCE = 26;

export function officeKartObstacles(
  ownKart: number, drivers: Iterable<Position & { kartId: number }>, parked: Iterable<Position & { id: number }>,
): Position[] {
  if (!ownKart) return [];
  return [...Array.from(drivers).filter((p) => p.kartId && p.kartId !== ownKart),
    ...Array.from(parked).filter((p) => p.id !== ownKart)];
}

interface Direction {
  readonly dx: number;
  readonly dy: number;
}

/** Normalized direction for an input (diagonals are not faster). */
export function directionFor(input: MovementInput): Direction {
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx === 0 && dy === 0) {
    return { dx: 0, dy: 0 };
  }
  const len = Math.hypot(dx, dy);
  return { dx: dx / len, dy: dy / len };
}

/**
 * Advances a player one simulation step. Pure: returns a new Position.
 * Axes resolve independently so players slide along walls.
 */
export function stepPlayer(
  map: WorldMap,
  pos: Position,
  input: MovementInput,
  dtMs: number,
  driving = false,
  obstacles: readonly Position[] = [],
): Position {
  const dt = Math.min(Math.max(dtMs, 0), MAX_STEP_MS) / 1000;
  const { dx, dy } = directionFor(input);
  if (dx === 0 && dy === 0) {
    return pos;
  }

  // Substeps keep a kart from jumping a one-tile wall after a long frame.
  const distance = (driving ? 260 : PLAYER_SPEED) * dt;
  const steps = driving ? Math.max(1, Math.ceil(distance / PLAYER_HITBOX)) : 1;
  const dist = distance / steps;
  const half = PLAYER_HITBOX / 2;
  const maxX = map.width * TILE_SIZE - half;
  const maxY = map.height * TILE_SIZE - half;

  let { x, y } = pos;
  for (let i = 0; i < steps; i++) {
    const tryX = stopAtContact({ x, y }, 'x', Math.min(Math.max(x + dx * dist, half), maxX), obstacles, OFFICE_KART_CLEARANCE);
    if (!isBoxBlocked(map, tryX, y, PLAYER_HITBOX)) x = tryX;
    const tryY = stopAtContact({ x, y }, 'y', Math.min(Math.max(y + dy * dist, half), maxY), obstacles, OFFICE_KART_CLEARANCE);
    if (!isBoxBlocked(map, x, tryY, PLAYER_HITBOX)) y = tryY;
  }

  return { x, y };
}

/** Coerces an untrusted client payload into a safe MovementInput. */
export function sanitizeInput(raw: unknown): MovementInput {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    up: obj.up === true,
    down: obj.down === true,
    left: obj.left === true,
    right: obj.right === true,
  };
}
