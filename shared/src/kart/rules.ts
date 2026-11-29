export interface BoostTile {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly angle: number;
}

export const boostTiles: readonly BoostTile[] = [
  { x: 488, y: 61, w: 28, h: 26, angle: Math.PI },
  { x: 172, y: 341, w: 34, h: 26, angle: 0 },
];

export function insideRoad(x: number, y: number, pad = 0): boolean {
  const dx = Math.abs(x - 320) - (240 - 63);
  const dy = Math.abs(y - 201) - (140 - 63);
  const signedDistance = Math.hypot(Math.max(0, dx), Math.max(0, dy)) + Math.min(0, Math.max(dx, dy)) - 63;
  return Math.abs(signedDistance) <= 25 + pad;
}
