import type { Course, KartSnapshot } from '@pixelhub/shared';
import { box, label } from './canvasDraw';
import { paintHarborEmberEffects } from './emberHarborArt';
import { kartPaint } from './paint';
import type { KartPose } from './ghost';
import type { KartTrails } from './trails';
import { HORN_FLASH_MS, hornWaves } from './hornFlash';

export interface KartFrameView {
  readonly course: Course;
  readonly trackLayer: HTMLCanvasElement;
  readonly trails: KartTrails;
  readonly ghost: KartPose | undefined;
  readonly frameAt: number;
  readonly celebrationAt?: number;
  readonly honks: ReadonlyMap<string, number>;
  readonly onlineSessionId: string | undefined;
  readonly snapshot: KartSnapshot | undefined;
}

/** Quantizes a heading in radians to one of 8 compass octants (0=E, 1=SE, …, 7=NE). */
export function kartFacingOctant(heading: number): number {
  return ((Math.round(heading / (Math.PI / 4)) % 8) + 8) % 8;
}

function paintCardinalKart(ctx: CanvasRenderingContext2D, paint: string, boosting: boolean, shirt?: string): void {
  if (boosting) {
    box(ctx, -10, -2, 5, 4, '#65e5c2');
    box(ctx, -8, -1, 3, 2, '#efffa0');
  }
  box(ctx, -6, -3, 13, 7, '#252838');
  for (const axle of [-5, 3]) {
    box(ctx, axle, -5, 3, 2, '#161b29');
    box(ctx, axle, 3, 3, 2, '#161b29');
  }
  box(ctx, -6, -3, 11, 6, paint);
  box(ctx, 5, -2, 2, 4, '#efefe5');
  box(ctx, -6, -2, 1, 4, '#ec705c');
  box(ctx, -3, -2, 4, 4, '#30334c');
  if (shirt) {
    box(ctx, -4, -2, 3, 5, shirt);
    box(ctx, -2, -2, 3, 3, '#ebad85');
    box(ctx, -2, -2, 3, 1, '#f6eee5');
  }
}

/** Crisp pixel-art diagonal kart facing SE (+x, +y); mirrored for SW/NW/NE. */
function paintDiagonalKart(ctx: CanvasRenderingContext2D, paint: string, boosting: boolean, shirt?: string): void {
  if (boosting) {
    box(ctx, -9, -9, 4, 4, '#65e5c2');
    box(ctx, -7, -7, 3, 3, '#efffa0');
  }
  // Wheels perpendicular to the diagonal body.
  box(ctx, 1, -6, 3, 3, '#161b29');
  box(ctx, -6, 1, 3, 3, '#161b29');
  box(ctx, 4, -2, 3, 3, '#161b29');
  box(ctx, -2, 4, 3, 3, '#161b29');
  // Stepped diagonal chassis outline.
  box(ctx, -6, -6, 6, 6, '#252838');
  box(ctx, -4, -4, 8, 8, '#252838');
  box(ctx, -1, -1, 7, 7, '#252838');
  // Stepped diagonal painted hull.
  box(ctx, -5, -5, 5, 5, paint);
  box(ctx, -3, -3, 7, 7, paint);
  box(ctx, -1, -1, 6, 6, paint);
  // Front nose bumper and rear tail lights.
  box(ctx, 3, 2, 3, 3, '#efefe5');
  box(ctx, 2, 3, 3, 3, '#efefe5');
  box(ctx, -5, -5, 2, 2, '#ec705c');
  box(ctx, -6, -4, 2, 1, '#ec705c');
  box(ctx, -4, -6, 1, 2, '#ec705c');
  // Cockpit and driver helmet.
  box(ctx, -2, -2, 4, 4, '#30334c');
  if (shirt) {
    box(ctx, -3, -2, 4, 4, shirt);
    box(ctx, -1, -2, 3, 3, '#ebad85');
    box(ctx, -1, -2, 3, 1, '#f6eee5');
  }
}

function paintKartSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  paint = '#eaca49',
  height = 0,
  boosting = false,
  shirt?: string,
): void {
  if (height) box(ctx, x - 6, y - 2, 13, 5, '#193c53a6');
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y - height));
  const octant = kartFacingOctant(heading);
  if (octant % 2 === 0) {
    if (octant === 2) ctx.transform(0, 1, -1, 0, 0, 0);
    else if (octant === 4) ctx.transform(-1, 0, 0, -1, 0, 0);
    else if (octant === 6) ctx.transform(0, -1, 1, 0, 0, 0);
    paintCardinalKart(ctx, paint, boosting, shirt);
  } else {
    const flipX = octant === 3 || octant === 5 ? -1 : 1;
    const flipY = octant === 5 || octant === 7 ? -1 : 1;
    ctx.scale(flipX, flipY);
    paintDiagonalKart(ctx, paint, boosting, shirt);
  }
  ctx.restore();
}

function paintDriverSprite(ctx: CanvasRenderingContext2D, x: number, y: number, shirt: string): void {
  box(ctx, x - 5, y + 4, 10, 3, '#19232e');
  box(ctx, x - 4, y - 2, 8, 7, shirt);
  box(ctx, x - 3, y - 8, 6, 6, '#f2c9a2');
  box(ctx, x - 3, y - 9, 6, 2, '#4a3628');
  box(ctx, x - 3, y + 5, 2, 3, '#273747');
  box(ctx, x + 1, y + 5, 2, 3, '#273747');
}

export function paintKartFrame(ctx: CanvasRenderingContext2D, view: KartFrameView): void {
  const { course, onlineSessionId, snapshot } = view;
  const localOnlineDriver = snapshot?.drivers.find((driver) => driver.id === onlineSessionId);

  ctx.drawImage(view.trackLayer, 0, 0);
  paintHarborEmberEffects(ctx, course, view.frameAt);
  const movingKarts = snapshot?.phase === 'race' ? snapshot.drivers.filter((p) => p.mounted && !p.finished) : [];
  view.trails.update(course, movingKarts, view.frameAt);
  view.trails.paint(ctx, view.frameAt);
  if (view.ghost) {
    const { x, y, angle, lift } = view.ghost;
    ctx.save();
    ctx.globalAlpha = 0.43;
    paintKartSprite(ctx, x, y, angle, '#bbecff', lift);
    ctx.restore();
    if (localOnlineDriver && Math.hypot(localOnlineDriver.x - x, localOnlineDriver.y - y) > 18) {
      label(ctx, 'PB GHOST', x, y - lift - 10, '#c2e7f6', 7, 'center');
    }
  }

  for (const kart of snapshot?.parked ?? []) {
    paintKartSprite(ctx, kart.x, kart.y, kart.angle, kartPaint(kart.id));
  }
  for (const driver of snapshot?.drivers ?? []) {
    if (driver.mounted) {
      paintKartSprite(ctx, driver.x, driver.y, driver.angle, kartPaint(driver.kartId), driver.lift, driver.boost > 0, driver.color);
      if (driver.id === onlineSessionId) box(ctx, driver.x - 5, driver.y - driver.lift - 7, 10, 1, '#f0ffc9');
      const honk = view.honks.get(driver.id);
      if (honk !== undefined) {
        const progress = Math.max(0, (view.frameAt - honk) / HORN_FLASH_MS);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress);
        ctx.drawImage(hornWaves(), Math.round(driver.x + 7 + progress * 6), Math.round(driver.y - driver.lift - 13));
        ctx.restore();
      }
    } else {
      paintDriverSprite(ctx, driver.x, driver.y, driver.color);
    }
    if (driver.id !== onlineSessionId) {
      if (driver.mounted && snapshot?.phase !== 'race') {
        label(ctx, driver.name, driver.x - 11, driver.y + 2, '#f9edce', 7, 'right');
      } else {
        label(ctx, driver.name, driver.x, driver.y - driver.lift - 16, '#f9edce', 7, 'center');
      }
    }
  }
  if (snapshot?.phase === 'podium' && view.celebrationAt !== undefined) {
    paintPodiumConfetti(ctx, course, (view.frameAt - view.celebrationAt) / 1000);
  }
}

const confettiColors = ['#ffe568', '#ee759e', '#76ded6', '#99b9ff', '#fc9d61'] as const;

function paintPodiumConfetti(ctx: CanvasRenderingContext2D, course: Course, elapsed: number): void {
  if (elapsed < 0 || elapsed > 3) return;
  for (let i = 0; i < 56; i++) {
    const age = elapsed - (i % 7) * 0.13;
    if (age < 0) continue;
    const side = i % 2 ? 1 : -1;
    const rise = (78 + (i * 13) % 70) * age - 80 * age * age;
    if (rise < 0) continue;
    const x = course.podium.x + side * (31 - age * (12 + (i * 7) % 40)) + 3 * Math.sin(age * 8 + i);
    box(ctx, x, course.podium.y - 5 - rise, 1 + Math.abs(Math.cos(i + age * 10)) * 2, 2, confettiColors[i % confettiColors.length]);
  }
}
