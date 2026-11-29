import { KART_LAPS, type Course, type KartDriveState, type KartSnapshot } from '@pixelhub/shared';
import { box, formatRaceTime, label } from './canvasDraw';
import { paintHarborEmberEffects } from './emberHarborArt';
import type { LocalKartPhase } from './onlineClient';

export interface KartFrameView {
  readonly course: Course;
  readonly trackLayer: HTMLCanvasElement;
  readonly frameAt: number;
  readonly phase: LocalKartPhase;
  readonly drive: KartDriveState;
  readonly blockedFlash: number;
  readonly countdown: number;
  readonly elapsed: number;
  readonly best: number;
  readonly isNearGrid: boolean;
  readonly onlineSessionId: string | undefined;
  readonly snapshot: KartSnapshot | undefined;
}

const DRIVER_PAINTS = [
  '#eaca49',
  '#91cbf6',
  '#ef8ca8',
  '#a6e58f',
  '#a99be8',
  '#fca165',
  '#75d4cc',
  '#cf9686',
] as const;

/** Quantizes a heading in radians to one of 8 compass octants (0=E, 1=SE, …, 7=NE). */
export function kartFacingOctant(heading: number): number {
  return ((Math.round(heading / (Math.PI / 4)) % 8) + 8) % 8;
}

function paintCardinalKart(ctx: CanvasRenderingContext2D, paint: string, boosting: boolean): void {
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
  box(ctx, -2, -2, 3, 3, '#ebad85');
  box(ctx, -2, -2, 3, 1, '#f6eee5');
}

/** Crisp pixel-art diagonal kart facing SE (+x, +y); mirrored for SW/NW/NE. */
function paintDiagonalKart(ctx: CanvasRenderingContext2D, paint: string, boosting: boolean): void {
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
  box(ctx, -1, -2, 3, 3, '#ebad85');
  box(ctx, -1, -2, 3, 1, '#f6eee5');
}

function paintKartSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  paint = '#eaca49',
  height = 0,
  boosting = false,
): void {
  if (height) box(ctx, x - 6, y - 2, 13, 5, '#193c53a6');
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y - height));
  const octant = kartFacingOctant(heading);
  if (octant % 2 === 0) {
    if (octant === 2) ctx.transform(0, 1, -1, 0, 0, 0);
    else if (octant === 4) ctx.transform(-1, 0, 0, -1, 0, 0);
    else if (octant === 6) ctx.transform(0, -1, 1, 0, 0, 0);
    paintCardinalKart(ctx, paint, boosting);
  } else {
    const flipX = octant === 3 || octant === 5 ? -1 : 1;
    const flipY = octant === 5 || octant === 7 ? -1 : 1;
    ctx.scale(flipX, flipY);
    paintDiagonalKart(ctx, paint, boosting);
  }
  ctx.restore();
}

function paintDriverSprite(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  box(ctx, x - 5, y + 4, 10, 3, '#19232e');
  box(ctx, x - 4, y - 2, 8, 7, '#819af4');
  box(ctx, x - 3, y - 8, 6, 6, '#e8b68a');
  box(ctx, x - 3, y - 9, 6, 2, '#383042');
  box(ctx, x - 3, y + 5, 2, 3, '#273747');
  box(ctx, x + 1, y + 5, 2, 3, '#273747');
}

export function paintKartFrame(ctx: CanvasRenderingContext2D, view: KartFrameView): void {
  const {
    course,
    phase,
    drive,
    blockedFlash,
    countdown,
    elapsed,
    best,
    isNearGrid,
    onlineSessionId,
    snapshot,
  } = view;
  const isOnline = Boolean(onlineSessionId && snapshot);
  const localOnlineDriver =
    onlineSessionId && snapshot
      ? snapshot.drivers.find((driver) => driver.id === onlineSessionId)
      : undefined;

  ctx.drawImage(view.trackLayer, 0, 0);
  paintHarborEmberEffects(ctx, course, view.frameAt);

  if (onlineSessionId && snapshot) {
    for (const [index, driver] of snapshot.drivers.entries()) {
      const onPodium =
        snapshot.phase === 'podium' && snapshot.podium.some((place) => place.id === driver.id);
      if (onPodium || !driver.mounted || snapshot.phase === 'podium') {
        paintDriverSprite(ctx, driver.x, driver.y);
      } else {
        paintKartSprite(
          ctx,
          driver.x,
          driver.y,
          driver.angle,
          DRIVER_PAINTS[index % DRIVER_PAINTS.length],
          driver.lift,
          driver.boost > 0,
        );
      }
      if (driver.id !== onlineSessionId && !onPodium) {
        label(ctx, driver.name, driver.x, driver.y - 16 - (driver.lift ?? 0), '#f9edce', 7, 'center');
      }
    }
    if (
      phase === 'walk' &&
      (snapshot.phase === 'lobby' || snapshot.phase === 'podium') &&
      isNearGrid
    ) {
      label(ctx, 'X  MOUNT', course.grid.x, course.grid.y + 23, course.accent, 8, 'center');
    }
  } else if (phase === 'walk') {
    paintKartSprite(ctx, course.grid.x, course.grid.y, 0, '#eaca49');
    paintDriverSprite(ctx, drive.x, drive.y);
    if (isNearGrid) {
      box(ctx, course.grid.x - 30, course.grid.y + 16, 60, 14, '#172733');
      label(ctx, 'X  MOUNT', course.grid.x, course.grid.y + 26, course.accent, 8, 'center');
    }
  } else if (phase === 'finish') {
    paintDriverSprite(ctx, course.podium.x, course.podium.y - 11);
  } else {
    box(ctx, drive.x - 8, drive.y - 13 - drive.lift, 17, 2, drive.boost > 0 ? '#73eee0' : '#dafa85');
    if (blockedFlash > 0) box(ctx, drive.x - 7, drive.y + 9, 14, 2, '#ff885f');
    paintKartSprite(ctx, drive.x, drive.y, drive.angle, '#eaca49', drive.lift, drive.boost > 0);
  }

  box(ctx, 8, 8, 120, 37, '#182431');
  box(ctx, 8, 8, 2, 37, '#d9f681');
  const modeHeading =
    phase === 'walk'
      ? 'ON FOOT'
      : isOnline
        ? 'MULTIPLAYER'
        : phase === 'practice'
          ? 'PRACTICE'
          : 'TIME TRIAL';
  label(ctx, modeHeading, 16, 20, '#c3dc9e', 8);
  label(
    ctx,
    phase === 'walk'
      ? 'FIND THE GRID'
      : phase === 'finish' || phase === 'finished'
        ? 'FINISHED'
        : `LAP ${Math.min(KART_LAPS, drive.lap + 1)} / ${KART_LAPS}`,
    16,
    37,
    '#fcf3db',
    12,
  );

  box(ctx, 513, 8, 119, 37, '#182431');
  const winningTime =
    isOnline && snapshot && snapshot.phase === 'podium' ? snapshot.podium[0]?.seconds : undefined;
  const timerHeading =
    isOnline && snapshot?.phase === 'podium'
      ? 'WINNING TIME'
      : phase === 'finished'
        ? 'FINISH TIME'
        : 'TIME';
  const displayedTime =
    phase === 'finished' && localOnlineDriver && localOnlineDriver.finishSeconds > 0
      ? formatRaceTime(localOnlineDriver.finishSeconds)
      : isOnline && snapshot?.phase === 'podium' && !winningTime
        ? '--:--.--'
        : formatRaceTime(winningTime ?? elapsed);
  label(ctx, timerHeading, 522, 20, '#aebabf', 7);
  label(ctx, displayedTime, 522, 37, '#faf4da', 14);
  box(ctx, 630, 8, 2, 37, '#77d7c6');

  if (phase === 'walk') {
    box(ctx, 8, 368, 171, 23, '#182431');
    label(ctx, 'FOLLOW THE MARKED PATH', 18, 382, '#d7dfbc', 8);
  } else {
    box(ctx, 8, 368, 159, 23, '#182431');
    label(
      ctx,
      drive.boost > 0 ? '◆ BOOST ACTIVE' : '◇ BOOST  /  DRIVE OVER ARROWS',
      16,
      382,
      drive.boost > 0 ? '#a6ffdb' : '#b0c9c1',
      7,
    );
  }

  // Solo best time stays separate from multiplayer races.
  if (!isOnline && best) {
    box(ctx, 514, 368, 118, 23, '#182431');
    label(ctx, `BEST  ${formatRaceTime(best)}`, 522, 382, '#c8ec91', 8);
  }

  if (phase === 'countdown') {
    box(ctx, 275, 174, 90, 88, '#171f2bf2');
    box(ctx, 275, 174, 90, 2, '#d9f681');
    label(ctx, 'GET READY', 320, 193, '#c8ec91', 8, 'center');
    label(ctx, String(Math.max(1, Math.ceil(countdown))), 320, 243, '#fff2ca', 44, 'center');
  }

  if (phase === 'finished') {
    box(ctx, 197, 198, 246, 56, '#172733');
    box(ctx, 197, 198, 246, 2, course.accent);
    label(ctx, 'FINISHED', 320, 222, course.accent, 15, 'center');
    label(ctx, 'WAITING FOR OTHER DRIVERS', 320, 241, '#b3c0cd', 8, 'center');
  }

  if (isOnline && snapshot && snapshot.phase === 'podium') {
    box(ctx, 198, 190, 244, 103, '#172733');
    box(ctx, 198, 190, 244, 2, course.accent);
    label(ctx, 'PODIUM  /  TOP 3', 212, 208, course.accent, 11);
    if (!snapshot.podium.length) {
      label(ctx, 'No driver completed the race.', 212, 235, '#f4eacb', 9);
    }
    for (const [index, standing] of snapshot.podium.entries()) {
      label(ctx, `${index + 1}  ${standing.name}`, 212, 231 + index * 16, '#ece6d0', 10);
      label(ctx, formatRaceTime(standing.seconds), 428, 231 + index * 16, '#ece6d0', 10, 'right');
    }
  } else if (!isOnline && phase === 'finish') {
    box(ctx, 197, 190, 226, 85, '#172733');
    box(ctx, 197, 190, 226, 2, course.accent);
    label(ctx, `WINNER • ${formatRaceTime(elapsed)}`, 310, 224, course.accent, 17, 'center');
    label(ctx, 'SCORE SAVED HERE · ENTER FOR REMATCH', 310, 253, '#b3c0cd', 7, 'center');
  }

  if (phase === 'race') {
    const gate = course.gates[drive.gate];
    const horizontal = gate.direction === 'east' || gate.direction === 'west';
    for (let offset = -14; offset <= 14; offset += 7) {
      if (horizontal) box(ctx, gate.x - 1, gate.y + offset, 2, 3, '#f7e6a6');
      else box(ctx, gate.x + offset, gate.y - 1, 3, 2, '#f7e6a6');
    }
    box(ctx, 8, 346, 138, 16, '#182431');
    label(ctx, `CHECKPOINT ${drive.gate} / ${course.gates.length - 1}`, 16, 357, course.accent, 8);
  }
}
