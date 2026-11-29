export function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
}

export function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color = '#fff4e3',
  size = 9,
  align: CanvasTextAlign = 'left',
): void {
  ctx.font = `700 ${size}px ui-monospace,monospace`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, Math.round(x), Math.round(y));
}

export function formatRaceTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.floor(seconds * 100));
  const minutes = Math.floor(centiseconds / 6000);
  const wholeSeconds = String(Math.floor(centiseconds / 100) % 60).padStart(2, '0');
  const hundredths = String(centiseconds % 100).padStart(2, '0');
  return `${minutes}:${wholeSeconds}.${hundredths}`;
}
