export const HORN_FLASH_MS = 480;
let waves: HTMLCanvasElement | undefined;

/** Two pixel-art sound waves shared by the office and race renderers. */
export function hornWaves(): HTMLCanvasElement {
  if (waves) return waves;
  waves = document.createElement('canvas');
  waves.width = 11;
  waves.height = 12;
  const ctx = waves.getContext('2d')!;
  for (const [offset, color] of [[1, '#332936'], [0, '#ffe49b']] as const) {
    ctx.fillStyle = color;
    for (const [x, y, h] of [[1, 4, 1], [2, 5, 3], [1, 8, 1], [5, 1, 2], [7, 3, 2], [8, 5, 3], [7, 8, 2], [5, 10, 1]]) {
      ctx.fillRect(x + offset, y + offset, 2, h);
    }
  }
  return waves;
}
