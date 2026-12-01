import {
  STATION_WALKWAY_HALF_WIDTH, TRACK_HEIGHT, gateRoadSpan, gridPositions, isRoad, isWater,
  segmentDistanceSquared, stationPosition, type Course, type CourseId,
} from '@pixelhub/shared';
import { box, label } from './canvasDraw';
import { paintEmberKeep, paintHarbor } from './emberHarborArt';

interface CourseTheme {
  readonly base: readonly string[];
  readonly road: readonly string[];
  readonly water: readonly string[];
  readonly rippleColor: string;
  readonly curb: string;
  readonly path: string;
  readonly shade: string;
  readonly stand: string;
  readonly paintProp: (ctx: CanvasRenderingContext2D, x: number, y: number) => void;
  readonly paintBarrier: (ctx: CanvasRenderingContext2D, x: number, y: number) => void;
  readonly paintLandmark: (ctx: CanvasRenderingContext2D, course: Course) => void;
  readonly paintCoastline?: (
    ctx: CanvasRenderingContext2D,
    course: Course,
    x: number,
    y: number,
    noise: number,
  ) => void;
}

const deterministicNoise = (x: number, y: number): number =>
  ((Math.imul(x + 321, 73856093) ^ Math.imul(y + 417, 19349663)) >>> 0) % 100;

function paintPlant(ctx: CanvasRenderingContext2D, x: number, y: number, palm: boolean): void {
  box(ctx, x - 7, y + 5, 17, 5, '#0003');
  box(ctx, x - 1, y - 2, 4, 13, '#906146');
  if (palm) {
    const sweep = (x % 3) - 1;
    box(ctx, x + 1, y - 1, 2, 10, '#c49056');
    box(ctx, x - 1, y - 6, 3, 6, '#ac7549');
    box(ctx, x - 11 + sweep, y - 12, 23, 4, '#176951');
    box(ctx, x - 15 + sweep, y - 9, 12, 3, '#227752');
    box(ctx, x + 5 + sweep, y - 8, 12, 3, '#227752');
    box(ctx, x - 13 + sweep, y - 11, 10, 2, '#47aa6a');
    box(ctx, x + 6 + sweep, y - 10, 9, 2, '#43a965');
    box(ctx, x - 5 + sweep, y - 16, 14, 4, '#287d54');
    box(ctx, x - 3 + sweep, y - 17, 9, 3, '#5fba6c');
    box(ctx, x - 7, y - 7, 6, 4, '#399f65');
    box(ctx, x + 2, y - 6, 7, 3, '#399f65');
    box(ctx, x + 1, y - 7, 3, 3, '#6f503c');
  } else {
    box(ctx, x - 9, y - 6, 19, 12, '#226d56');
    box(ctx, x - 6, y - 11, 13, 17, '#297b5b');
    box(ctx, x - 6, y - 9, 5, 9, '#52a467');
    box(ctx, x + 4, y - 4, 5, 7, '#1f654f');
  }
}

function paintTower(ctx: CanvasRenderingContext2D, x: number, y: number, tint: string): void {
  box(ctx, x - 12, y - 12, 26, 27, '#241f2d');
  box(ctx, x - 10, y - 11, 20, 23, '#655a70');
  box(ctx, x - 9, y - 12, 19, 3, '#8e8095');
  box(ctx, x - 6, y - 5, 12, 11, '#79667e');
  for (let offset = -9; offset < 9; offset += 7) box(ctx, x + offset, y - 16, 5, 5, '#897491');
  box(ctx, x - 2, y - 4, 4, 7, tint);
  box(ctx, x + 7, y + 4, 3, 8, '#4b4054');
}

function paintBadge(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  box(ctx, x - Math.round(text.length * 2.8) - 4, y - 10, Math.round(text.length * 5.6) + 8, 13, '#182431');
  label(ctx, text, x, y, color, 8, 'center');
}

const themes: Readonly<Record<CourseId, CourseTheme>> = {
  harbor: {
    base: ['#275044', '#2d5645', '#315a48', '#2a5344'],
    road: ['#555364', '#595668', '#514e60'],
    water: ['#1d5669', '#1c596d', '#206076'],
    rippleColor: '#6db8ae',
    curb: '#e26b5c',
    path: '#baa687',
    shade: '#4e6152',
    stand: '#596f80',
    paintProp: (ctx, x, y) => {
      box(ctx, x, y, 3, 1, '#407756');
      box(ctx, x + 2, y - 2, 1, 2, '#63a86d');
    },
    paintBarrier: (ctx, x, y) => paintPlant(ctx, x, y, false),
    paintLandmark: (ctx) => paintHarbor(ctx),
  },
  castle: {
    base: ['#3a2c3a', '#46303b', '#4a3039', '#392a35'],
    road: ['#585061', '#5c5161', '#504859'],
    water: ['#982d26', '#c53b25', '#d24629'],
    rippleColor: '#ed8050',
    curb: '#f58948',
    path: '#adaa98',
    shade: '#574655',
    stand: '#604d65',
    paintProp: (ctx, x, y) => {
      box(ctx, x - 3, y - 4, 9, 7, '#655368');
      box(ctx, x - 3, y - 5, 6, 2, '#8c6e76');
    },
    paintBarrier: (ctx, x, y) => {
      box(ctx, x - 10, y + 4, 21, 5, '#372b3c');
      box(ctx, x - 8, y - 5, 17, 11, '#7d6c83');
      box(ctx, x - 4, y - 8, 10, 5, '#ae8894');
    },
    paintLandmark: (ctx, course) => {
      paintEmberKeep(ctx, course);
      for (const [x, y] of [
        [234, 205],
        [404, 205],
        [234, 266],
        [404, 266],
      ] as const) {
        paintTower(ctx, x, y, '#ffad66');
      }
      box(ctx, 238, 208, 162, 54, '#453a4d');
      box(ctx, 240, 214, 158, 44, '#594a61');
      for (let x = 248; x <= 390; x += 14) {
        box(ctx, x, 208, 8, 4, '#8d758a');
        box(ctx, x, 257, 8, 3, '#8d758a');
      }
    },
  },
  seaside: {
    base: ['#e3b766', '#e7bf72', '#eec984', '#e7bf75'],
    road: ['#55596e', '#595d72', '#50566b'],
    water: ['#167787', '#197c8d', '#1a8192'],
    rippleColor: '#6db8ae',
    curb: '#f68459',
    path: '#f5d9a7',
    shade: '#a18359',
    stand: '#52839a',
    paintProp: (ctx, x, y) => {
      box(ctx, x, y, 3, 1, '#c98f58');
      box(ctx, x + 2, y - 2, 1, 2, '#e0c286');
    },
    paintBarrier: (ctx, x, y) => paintPlant(ctx, x, y, true),
    paintCoastline: (ctx, course, x, y, noise) => {
      const touchesLand = (dist: number): boolean =>
        !isWater(course, x + dist, y) ||
        !isWater(course, x - dist, y) ||
        !isWater(course, x, y + dist) ||
        !isWater(course, x, y - dist);
      if (touchesLand(13)) {
        box(ctx, x, y, 4, 4, touchesLand(5) ? (noise < 28 ? '#c8f6d7' : '#55cbc1') : '#28a0a4');
      } else if (noise < 9) {
        box(ctx, x, y + 2, 6, 1, noise < 4 ? '#87d5ca' : '#4cb7b9');
      }
    },
    paintLandmark: (ctx) => {
      for (const [x, y] of [
        [215, 222],
        [248, 198],
        [394, 206],
        [436, 236],
      ] as const) {
        box(ctx, x - 10, y + 8, 22, 3, '#8d7958');
        box(ctx, x, y - 1, 2, 11, '#f0deb7');
        box(ctx, x - 10, y - 6, 22, 6, '#eb795b');
        box(ctx, x - 6, y - 10, 14, 4, '#fcebcc');
        box(ctx, x - 2, y - 10, 5, 10, '#f5a269');
      }
      // Tiny, unreachable islands and reefs contrast with the busy palm-lined beach.
      for (const [x, y] of [
        [290, 213],
        [613, 249],
        [23, 280],
      ] as const) {
        paintPlant(ctx, x, y, true);
      }
      for (const [x, y] of [
        [19, 212],
        [618, 171],
        [575, 373],
        [397, 378],
        [119, 383],
        [25, 333],
      ] as const) {
        box(ctx, x - 4, y, 9, 2, '#49adb4');
        box(ctx, x - 2, y - 2, 3, 2, '#8ad4c7');
        box(ctx, x + 3, y + 3, 3, 1, '#48a7b3');
      }
      for (const [x, y] of [
        [610, 145],
        [605, 265],
        [47, 116],
      ] as const) {
        box(ctx, x - 1, y + 7, 24, 3, '#d4eee4');
        box(ctx, x, y + 2, 19, 5, '#3f515f');
        box(ctx, x + 3, y - 2, 13, 4, '#f5e4c0');
        box(ctx, x + 9, y - 12, 2, 10, '#e7765d');
      }
    },
  },
};

const artwork = new Map<Course, HTMLCanvasElement>();

/** The picker and the race camera use the same static map. */
export function courseMap(course: Course): HTMLCanvasElement {
  const cached = artwork.get(course);
  if (cached) return cached;
  const map = document.createElement('canvas');
  map.width = 640;
  map.height = TRACK_HEIGHT;
  map.setAttribute('aria-hidden', 'true');
  paintCourse(map.getContext('2d')!, course);
  artwork.set(course, map);
  return map;
}

function paintCourse(ctx: CanvasRenderingContext2D, course: Course): void {
  const courseTheme = themes[course.id];
  const accent = course.accent;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < 400; y += 4) {
    for (let x = 0; x < 640; x += 4) {
      const noise = deterministicNoise(x, y);
      const wet = isWater(course, x, y);
      const road = isRoad(course, x, y);
      const edge = !road && isRoad(course, x, y, 5);
      const palette = road ? courseTheme.road : wet ? courseTheme.water : courseTheme.base;
      box(
        ctx,
        x,
        y,
        4,
        4,
        edge ? (Math.floor((x + y) / 10) % 2 ? courseTheme.curb : '#f4ddbb') : palette[noise % palette.length],
      );
      if (!road && !edge && wet && noise < 11) {
        box(ctx, x, y + 2, 5, 1, courseTheme.rippleColor);
      }
      if (wet) {
        courseTheme.paintCoastline?.(ctx, course, x, y, noise);
      }
    }
  }

  // Keep the entrance-to-grid approach clear.
  const isSafePropSpot = (x: number, y: number): boolean =>
    !isRoad(course, x, y, 15) &&
    !isWater(course, x, y) &&
    !course.approach.slice(1).some((end, index) => {
      const start = course.approach[index];
      return (
        x >= Math.min(start.x, end.x) - 20 &&
        x <= Math.max(start.x, end.x) + 20 &&
        y >= Math.min(start.y, end.y) - 20 &&
        y <= Math.max(start.y, end.y) + 20
      );
    });

  for (let index = 0; index < 84; index++) {
    const x = 26 + ((deterministicNoise(index, 11) * 47) % 590);
    const y = 24 + ((deterministicNoise(index, 19) * 37) % 346);
    if (!isSafePropSpot(x, y) || (x > 233 && x < 409 && y > 106 && y < 286)) continue;
    courseTheme.paintProp(ctx, x, y);
  }

  courseTheme.paintLandmark(ctx, course);

  const stand = course.stand;
  const path = [{ ...course.approach[0], y: TRACK_HEIGHT }, ...course.approach];
  for (let y = 0; y < 400; y += 2) {
    for (let x = 0; x < 640; x += 2) {
      let minDist = Infinity;
      let vertical = false;
      for (let index = 1; index < path.length; index++) {
        const start = path[index - 1];
        const end = path[index];
        const dist = segmentDistanceSquared(x + 1, y + 1, start, end);
        if (dist < minDist) {
          minDist = dist;
          vertical = Math.abs(start.y - end.y) > Math.abs(start.x - end.x);
        }
      }
      if (minDist > 13 ** 2) continue;
      if (isRoad(course, x + 1, y + 1)) {
        const stripe = ((vertical ? y : x) % 12) < 4;
        if (stripe && minDist < 8 ** 2) box(ctx, x, y, 2, 2, '#e8d9ba');
        continue;
      }
      const bridge = isWater(course, x, y);
      box(
        ctx,
        x,
        y,
        2,
        2,
        minDist > 10 ** 2 ? courseTheme.shade : bridge ? (y % 6 === 0 ? '#806248' : '#aa8d66') : courseTheme.path,
      );
      if (!bridge && minDist <= 2 && (vertical ? y : x) % 12 === 0) {
        box(ctx, x, y, 2, 2, '#fff1cf');
      }
    }
  }

  for (const barrier of course.barriers) {
    courseTheme.paintBarrier(ctx, barrier.x, barrier.y);
  }

  const entrance = course.approach[0];
  const scores = stationPosition(course, 'scores');
  const tracks = stationPosition(course, 'tracks');
  for (const [left, right] of [[scores.x - 7, entrance.x - 13], [entrance.x + 13, tracks.x + 7]]) {
    const top = entrance.y - STATION_WALKWAY_HALF_WIDTH;
    box(ctx, left, top, right - left, 2 * STATION_WALKWAY_HALF_WIDTH + 1, '#705946');
    for (let x = left; x < right; x += 6) box(ctx, x, top + 1, Math.min(5, right - x), 14, '#ad9069');
  }
  for (const [spot, name] of [[scores, 'HIGH SCORES'], [tracks, 'TRACKS']] as const) {
    box(ctx, spot.x - 11, spot.y - 6, 23, 12, '#293842');
    box(ctx, spot.x - 10, spot.y + 5, 21, 2, accent);
    paintBadge(ctx, name, spot.x, spot.y - 9, accent);
  }
  box(ctx, entrance.x - 18, entrance.y - 9, 36, 5, '#192832');
  box(ctx, entrance.x - 17, entrance.y - 6, 4, 15, accent);
  box(ctx, entrance.x + 13, entrance.y - 6, 4, 15, accent);
  paintBadge(ctx, 'ENTRY ↓', entrance.x + 34, entrance.y + 9, accent);

  box(ctx, stand.x - 78, stand.y - 10, 156, 29, '#27303c');
  for (let row = 0; row < 3; row++) {
    box(ctx, stand.x - 74, stand.y - 7 + 8 * row, 148, 5, courseTheme.stand);
    box(ctx, stand.x - 74, stand.y - 8 + 8 * row, 148, 1, '#efe1ca');
  }
  paintBadge(ctx, course.name.toUpperCase(), stand.x, stand.y - 14, accent);

  const finishGate = course.gates[course.gates.length - 1];
  const stripe = gateRoadSpan(course, course.gates.length - 1);
  for (let y = stripe.min; y <= stripe.max; y += 5) {
    for (let col = 0; col < 2; col++) {
      box(
        ctx,
        finishGate.x - 5 + col * 5,
        finishGate.y + y,
        5,
        Math.min(5, stripe.max - y + 1),
        (Math.floor((y - stripe.min) / 5) + col) % 2 ? '#fcf3db' : '#273342',
      );
    }
  }
  for (const lane of gridPositions(course)) {
    box(ctx, lane.x - 9, lane.y - 6, 17, 1, '#e3e0bf');
    box(ctx, lane.x + 8, lane.y - 6, 1, 12, accent);
  }
  paintBadge(ctx, 'GRID / START →', course.grid.x, course.grid.y - 40, accent);

  for (const boostPad of course.boosts) {
    ctx.save();
    ctx.translate(boostPad.x, boostPad.y);
    if (boostPad.angle !== 0) ctx.scale(-1, 1);
    box(ctx, -boostPad.w / 2, -boostPad.h / 2, boostPad.w, boostPad.h, '#25585a');
    box(ctx, -boostPad.w / 2, -boostPad.h / 2, 2, boostPad.h, '#7cdbca');
    for (const shift of [-9, 0, 9]) {
      for (let step = 0; step < 5; step++) {
        box(ctx, shift + step, -5 + step, 2, 2, '#adffe1');
        box(ctx, shift + step, 4 - step, 2, 2, '#adffe1');
      }
    }
    ctx.restore();
  }

  for (const { takeoff, landingX, halfWidth } of course.ramps ?? []) {
    const top = takeoff.y - halfWidth;
    const height = halfWidth * 2;
    box(ctx, takeoff.x - 4, top, 13, height, '#64455c');
    box(ctx, takeoff.x - 3, top + 2, 11, height - 4, '#f09a59');
    box(ctx, takeoff.x - 3, top + 2, 3, height - 4, '#ffdf86');
    for (let dy = -6; dy <= 6; dy++) {
      box(ctx, takeoff.x + 1 + Math.floor(Math.abs(dy) / 2), takeoff.y + dy, 3, 1, '#7d3f4f');
    }
    box(ctx, landingX - 7, top + 2, 11, height - 4, '#226f75');
    box(ctx, landingX + 2, top + 2, 2, height - 4, '#9bffe5');
    paintBadge(ctx, 'JUMP', takeoff.x - 2, takeoff.y - 37, '#ffda88');
  }

  for (const cone of course.cones) {
    box(ctx, cone.x - 5, cone.y + 3, 12, 4, '#342a40');
    box(ctx, cone.x - 4, cone.y - 2, 8, 7, '#e96d4c');
    box(ctx, cone.x - 2, cone.y - 5, 4, 4, '#ff9953');
    box(ctx, cone.x - 3, cone.y, 6, 2, '#ffe0ae');
  }

  const podium = course.podium;
  box(ctx, podium.x - 32, podium.y - 16, 64, 30, '#1f303a');
  box(ctx, podium.x - 28, podium.y - 12, 56, 22, '#344451');
  box(ctx, podium.x - 9, podium.y - 8, 18, 17, accent);
  box(ctx, podium.x - 27, podium.y - 2, 17, 11, '#91a4b4');
  box(ctx, podium.x + 10, podium.y + 1, 17, 8, '#ae8b64');
  label(ctx, '1', podium.x, podium.y + 5, '#1b2931', 9, 'center');
  label(ctx, '2', podium.x - 18, podium.y + 6, '#182431', 8, 'center');
  label(ctx, '3', podium.x + 18, podium.y + 8, '#182431', 8, 'center');
  paintBadge(ctx, 'PODIUM', podium.x, podium.y - 40, accent);

}
