import { TILE_SIZE } from './constants';
import { isWalkable, type WorldMap } from './map';
import type { Position } from './types';

/** Sweep one axis up to the first circular obstacle. An existing overlap can separate. */
export function stopAtContact(from: Position, axis: 'x' | 'y', to: number, obstacles: readonly Position[], clearance: number): number {
  const delta = to - from[axis];
  if (!delta || !obstacles.length) return to;
  const sign = Math.sign(delta);
  const across = axis === 'x' ? 'y' : 'x';
  let travel = Math.abs(delta);
  for (const obstacle of obstacles) {
    const ahead = (obstacle[axis] - from[axis]) * sign;
    const side = obstacle[across] - from[across];
    if (ahead <= 0 || ahead >= travel + clearance || Math.abs(side) >= clearance) continue;
    const gap = ahead - Math.sqrt(clearance * clearance - side * side);
    travel = Math.min(travel, Math.max(0, gap));
  }
  return travel === Math.abs(delta) ? to : from[axis] + sign * travel;
}

/**
 * True when a square hitbox centered at (cx, cy) with side `size` (pixels)
 * overlaps any non-walkable tile.
 */
export function isBoxBlocked(map: WorldMap, cx: number, cy: number, size: number): boolean {
  const half = size / 2;
  // Epsilon keeps a box flush against a wall from registering as inside it.
  const eps = 0.001;
  const minTx = Math.floor((cx - half + eps) / TILE_SIZE);
  const maxTx = Math.floor((cx + half - eps) / TILE_SIZE);
  const minTy = Math.floor((cy - half + eps) / TILE_SIZE);
  const maxTy = Math.floor((cy + half - eps) / TILE_SIZE);

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!isWalkable(map, tx, ty)) {
        return true;
      }
    }
  }
  return false;
}
