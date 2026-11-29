import { CASTLE_BRAZIERS, isRoad, isWater, type Course, type CourseId } from '@pixelhub/shared';
import { box } from './canvasDraw';

const beacons = [
  { x: 604, y: 176 },
  { x: 628, y: 236 },
  { x: 280, y: 251 },
  { x: 398, y: 275 },
] as const;

const lavaPools = [
  { x: 445, y: 215, rx: 80, ry: 53 },
  { x: 26, y: 196, rx: 23, ry: 134 },
  { x: 611, y: 205, rx: 24, ry: 131 },
  { x: 346, y: 17, rx: 213, ry: 13 },
] as const;

function paintFlame(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number): void {
  const flicker = [0, 3, 1, 4][frame % 4];
  const lean = (frame % 3) - 1;
  box(ctx, x - 6, y - 5, 13, 6, '#ef4f31');
  box(ctx, x - 4, y - 11 - flicker, 9, 9 + flicker, '#ef4f31');
  box(ctx, x - 1 + lean, y - 15 - flicker, 4, 8, '#ef4f31');
  box(ctx, x - 4, y - 6, 9, 6, '#ff9b3f');
  box(ctx, x - 2 + lean, y - 9 - flicker, 5, 8 + flicker, '#ffad48');
  box(ctx, x - 1, y - 4, 3, 4, '#fff0a0');
  box(ctx, x + lean * 4, y - 16 - flicker, 2, 2, '#ffd177');
}

export function paintEmberKeep(ctx: CanvasRenderingContext2D, course: Course): void {
  // Stepped basalt borders and orange channels only in already blocked lava.
  for (let y = 2; y < 398; y += 4) {
    for (let x = 2; x < 638; x += 4) {
      if (!isWater(course, x, y) || isRoad(course, x, y, 9)) continue;
      const hash = (x * 3 + y * 7 + Math.floor(y / 16) * 11) % 43;
      const shielded = !(
        isWater(course, x - 8, y) &&
        isWater(course, x + 8, y) &&
        isWater(course, x, y - 8) &&
        isWater(course, x, y + 8)
      );
      if (shielded) box(ctx, x - 2, y - 2, 4, 4, hash < 23 ? '#582e30' : '#81382e');
      else if (hash < 9) box(ctx, x - 2, y - 1, 4, 2, '#ec5732');
      else if (hash < 13) box(ctx, x - 2, y - 2, 4, 3, '#fe8740');
      else if (hash < 17) box(ctx, x - 2, y - 2, 4, 2, '#6a292e');
    }
  }
  // Dark blocks keep the heated scenery separate from the driveable surface.
  for (const { x, y } of CASTLE_BRAZIERS) {
    box(ctx, x - 8, y + 3, 18, 5, '#291c29');
    box(ctx, x - 6, y, 13, 6, '#4a3543');
    box(ctx, x - 8, y - 3, 17, 5, '#66404b');
    box(ctx, x - 6, y - 3, 13, 2, '#a86b55');
  }
}

export function paintHarbor(ctx: CanvasRenderingContext2D): void {
  // The boathouse quay, pilings and container piles stay outside the race lane.
  box(ctx, 596, 105, 44, 138, '#263440');
  box(ctx, 600, 111, 40, 124, '#7b6053');
  for (let y = 112; y < 235; y += 6) box(ctx, 600, y, 40, 2, '#aa8270');
  for (let y = 116; y < 238; y += 19) {
    box(ctx, 592, y, 6, 7, '#344756');
    box(ctx, 594, y, 4, 3, '#658184');
    box(ctx, 600, y, 4, 9, '#ceae81');
  }
  const containers = [
    [606, 116, '#af5845', '#dd926f'],
    [606, 144, '#46657e', '#648fa7'],
    [615, 186, '#557b68', '#85a58d'],
    [606, 213, '#b17b4e', '#e1ad66'],
  ] as const;
  for (const [x, y, bodyColor, highlightColor] of containers) {
    box(ctx, x + 2, y + 2, 25, 12, '#382e37');
    box(ctx, x, y, 25, 11, bodyColor);
    for (let dx = 3; dx < 23; dx += 4) box(ctx, x + dx, y + 2, 1, 7, highlightColor);
  }
  // Two little docks frame the central lake, away from the entrance.
  for (const [x, y, width] of [
    [269, 255, 32],
    [378, 279, 34],
  ] as const) {
    box(ctx, x, y, width, 10, '#203944');
    for (let offset = 0; offset < width; offset += 4) box(ctx, x + offset, y, 3, 7, '#b78c63');
    box(ctx, x + 4, y + 6, 3, 6, '#453a3d');
    box(ctx, x + width - 7, y + 6, 3, 6, '#453a3d');
  }
  for (const { x, y } of beacons) {
    box(ctx, x - 2, y, 5, 8, '#283c48');
    box(ctx, x - 3, y - 2, 7, 4, '#465965');
  }
}

const courseEffects: Readonly<
  Partial<Record<CourseId, (ctx: CanvasRenderingContext2D, course: Course, now: number) => void>>
> = {
  castle: (ctx, course, now) => {
    const frame = Math.floor(now / 115);
    for (const [index, { x, y }] of CASTLE_BRAZIERS.entries()) {
      paintFlame(ctx, x, y, frame + index);
    }
    for (const [poolIndex, { x, y, rx, ry }] of lavaPools.entries()) {
      for (let spark = 0; spark < 14; spark++) {
        const sparkX = x + ((((spark * 131 + poolIndex * 31) % 181) / 90) - 1) * rx;
        const sparkY = y + ((((spark * 97 + poolIndex * 43) % 177) / 88) - 1) * ry;
        if (!isWater(course, sparkX, sparkY) || isRoad(course, sparkX, sparkY, 12)) continue;
        const age = (frame + spark * 7 + poolIndex * 3) % 19;
        if (age < 6) {
          const risenY = sparkY - Math.floor(age / 2);
          box(ctx, sparkX, risenY, age < 3 ? 3 : 2, 1, age < 3 ? '#ffcf67' : '#ff8f44');
          if (age < 3) box(ctx, sparkX + 1, risenY - 1, 1, 3, '#ff9b47');
        }
      }
    }
  },
  harbor: (ctx, course, now) => {
    const frame = Math.floor(now / 180);
    for (const [index, { x, y }] of beacons.entries()) {
      const lit = (frame + index * 2) % 8 < 4;
      box(ctx, x - 1, y - 2, 3, 2, lit ? '#ffd57b' : '#bd7952');
      if (lit) box(ctx, x, y - 3, 1, 1, '#fff5af');
    }
    for (let index = 0; index < 10; index++) {
      const rippleX = 270 + ((index * 31) % 148);
      const rippleY = 232 + ((index * 37) % 53);
      if (
        (rippleX < 243 || rippleX >= 397 || rippleY > 269) &&
        isWater(course, rippleX, rippleY) &&
        (frame + index * 3) % 9 < 4
      ) {
        box(ctx, rippleX, rippleY, 4 + (index % 3), 1, '#62a9ae');
      }
    }
  },
};

export function paintHarborEmberEffects(
  ctx: CanvasRenderingContext2D,
  course: Course,
  now: number,
): void {
  courseEffects[course.id]?.(ctx, course, now);
}
