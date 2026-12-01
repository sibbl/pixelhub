import { boostTiles, insideRoad, type BoostTile } from './rules';

export type CourseId = 'harbor' | 'castle' | 'seaside';
export const KART_COURSE_IDS: readonly CourseId[] = ['harbor', 'castle', 'seaside'] as const;

export type Point = Readonly<{ x: number; y: number }>;
export const TRACK_HEIGHT = 400;
const WALKWAY_HALF_WIDTH = 13;
const STATION_OFFSET = 78;
export const STATION_WALKWAY_HALF_WIDTH = 8;
const CHECKPOINT_SHOULDER = 8;
// Assign the center lanes first. The six karts all face east at the same x.
const GRID_LANES = [-6, 6, -18, 18, -30, 30] as const;
export const KART_MAX_RACERS = GRID_LANES.length;
export const gridPositions = (course: Course): readonly Point[] =>
  GRID_LANES.map((offset) => ({ x: course.grid.x, y: course.grid.y + offset }));
export type Gate = Readonly<Point & { direction: 'east' | 'south' | 'west' | 'north' }>;
export type KartRamp = Readonly<{ takeoff: Point; landingX: number; halfWidth: number }>;
export type BlockedRect = Readonly<{ minX: number; maxX: number; minY: number; maxY: number }>;
export type OffroadSurface = 'grass' | 'ash' | 'sand';
export type Surface = 'asphalt' | OffroadSurface | 'blocked';

export type CourseTrackGeometry =
  | Readonly<{ kind: 'oval' }>
  | Readonly<{ kind: 'polyline'; points: readonly Point[] }>;

export type Course = Readonly<{
  id: CourseId;
  name: string;
  theme: string;
  accent: string;
  offroadSurface: OffroadSurface;
  track: CourseTrackGeometry;
  halfWidth: number;
  grid: Point;
  gates: readonly Gate[];
  boosts: readonly BoostTile[];
  ramps?: readonly KartRamp[];
  cones: readonly Point[];
  approach: readonly Point[];
  stand: Point;
  barriers: readonly Point[];
  braziers?: readonly Point[];
  blockedRects?: readonly BlockedRect[];
  podium: Point;
}>;

export type RaceGateStep = Readonly<{ next: number; lap: boolean }>;
export type TrackStation = 'scores' | 'tracks';

export function stationPosition(course: Course, station: TrackStation): Point {
  const entry = course.approach[0];
  return { x: entry.x + (station === 'scores' ? -STATION_OFFSET : STATION_OFFSET), y: entry.y };
}

export function trackStationAt(course: Course, position: Point): TrackStation | undefined {
  const entry = course.approach[0];
  const dx = position.x - entry.x;
  if (Math.abs(position.y - entry.y) <= STATION_WALKWAY_HALF_WIDTH && Math.abs(Math.abs(dx) - STATION_OFFSET) <= 10) {
    return dx < 0 ? 'scores' : 'tracks';
  }
}

const pt = (x: number, y: number): Point => ({ x, y });

export const CASTLE_BRAZIERS: readonly Point[] = [
  pt(174, 113),
  pt(234, 193),
  pt(404, 193),
  pt(234, 277),
  pt(407, 277),
  pt(515, 193),
  pt(119, 266),
];

export const courses: readonly Course[] = [
  {
    id: 'harbor',
    name: 'Harbor Loop',
    theme: '01 · HARBOR',
    accent: '#dfff78',
    offroadSurface: 'grass',
    track: { kind: 'oval' },
    halfWidth: 25,
    grid: pt(324, 341),
    gates: [
      { x: 447, y: 341, direction: 'east' },
      { x: 560, y: 204, direction: 'north' },
      { x: 453, y: 61, direction: 'west' },
      { x: 195, y: 61, direction: 'west' },
      { x: 80, y: 201, direction: 'south' },
      { x: 216, y: 341, direction: 'east' },
      { x: 346, y: 341, direction: 'east' },
    ],
    boosts: boostTiles,
    cones: [pt(387, 60), pt(558, 269), pt(452, 325), pt(194, 351), pt(91, 133)],
    approach: [pt(324, 389), pt(324, 341)],
    stand: pt(310, 142),
    podium: pt(438, 166),
    barriers: [
      pt(149, 217),
      pt(178, 251),
      pt(238, 207),
      pt(238, 272),
      pt(444, 205),
      pt(454, 267),
      pt(481, 231),
      pt(477, 115),
    ],
  },
  {
    id: 'castle',
    name: 'Ember Keep',
    theme: '02 · CASTLE',
    accent: '#ffac72',
    offroadSurface: 'ash',
    track: {
      kind: 'polyline',
      points: [
        pt(94, 119),
        pt(140, 70),
        pt(487, 70),
        pt(557, 120),
        pt(557, 223),
        pt(491, 259),
        pt(518, 303),
        pt(466, 337),
        pt(387, 318),
        pt(330, 350),
        pt(168, 350),
        pt(92, 283),
        pt(92, 190),
        pt(145, 153),
      ],
    },
    halfWidth: 24,
    grid: pt(284, 344),
    gates: [
      { x: 458, y: 335, direction: 'east' },
      { x: 507, y: 287, direction: 'north' },
      { x: 557, y: 168, direction: 'north' },
      { x: 310, y: 70, direction: 'west' },
      { x: 126, y: 156, direction: 'south' },
      { x: 92, y: 249, direction: 'south' },
      { x: 307, y: 350, direction: 'east' },
    ],
    boosts: [
      { x: 447, y: 70, w: 30, h: 24, angle: Math.PI },
      { x: 235, y: 350, w: 34, h: 22, angle: 0 },
    ],
    cones: [pt(385, 81), pt(547, 208), pt(422, 335), pt(349, 367), pt(104, 235)],
    approach: [pt(284, 389), pt(284, 344)],
    stand: pt(300, 151),
    podium: pt(405, 131),
    barriers: [pt(212, 210), pt(212, 251), pt(423, 272), pt(467, 156), pt(518, 171), pt(374, 291)],
    braziers: CASTLE_BRAZIERS,
    blockedRects: [{ minX: 221, maxX: 417, minY: 194, maxY: 278 }],
  },
  {
    id: 'seaside',
    name: 'Seaside Sprint',
    theme: '03 · BEACH',
    accent: '#7aefe5',
    offroadSurface: 'sand',
    track: {
      kind: 'polyline',
      points: [
        pt(102, 115),
        pt(155, 66),
        pt(466, 66),
        pt(537, 107),
        pt(570, 172),
        pt(531, 234),
        pt(553, 291),
        pt(497, 341),
        pt(373, 341),
        pt(323, 301),
        pt(218, 301),
        pt(159, 341),
        pt(106, 341),
        pt(67, 288),
        pt(67, 169),
      ],
    },
    halfWidth: 23,
    grid: pt(452, 341),
    gates: [
      { x: 544, y: 268, direction: 'north' },
      { x: 558, y: 192, direction: 'north' },
      { x: 507, y: 90, direction: 'west' },
      { x: 287, y: 66, direction: 'west' },
      { x: 67, y: 227, direction: 'south' },
      { x: 273, y: 301, direction: 'east' },
      { x: 481, y: 341, direction: 'east' },
    ],
    boosts: [
      { x: 428, y: 66, w: 30, h: 22, angle: Math.PI },
      { x: 394, y: 341, w: 30, h: 22, angle: 0 },
    ],
    ramps: [
      { takeoff: pt(408, 66), landingX: 368, halfWidth: 15 },
      { takeoff: pt(255, 66), landingX: 218, halfWidth: 15 },
    ],
    cones: [pt(357, 83), pt(557, 157), pt(514, 353), pt(255, 309), pt(76, 248)],
    approach: [pt(452, 389), pt(452, 341)],
    stand: pt(292, 143),
    podium: pt(406, 122),
    barriers: [
      pt(121, 158),
      pt(151, 112),
      pt(164, 146),
      pt(155, 205),
      pt(116, 226),
      pt(118, 257),
      pt(201, 241),
      pt(190, 196),
      pt(205, 110),
      pt(240, 173),
      pt(287, 109),
      pt(335, 102),
      pt(381, 147),
      pt(375, 273),
      pt(432, 221),
      pt(443, 192),
      pt(491, 166),
      pt(496, 218),
      pt(504, 263),
      pt(478, 297),
      pt(450, 301),
      pt(135, 296),
    ],
  },
];

export const surfacePace: Readonly<Record<Surface, number>> = {
  asphalt: 1,
  grass: 0.46,
  ash: 0.55,
  sand: 0.36,
  blocked: 0,
};

const waterDetectors: Readonly<Record<CourseId, (course: Course, x: number, y: number) => boolean>> = {
  harbor: (_course, x, y) =>
    x >= 590 || y >= 380 || (x - 342) ** 2 / 96 ** 2 + (y - 250) ** 2 / 43 ** 2 <= 1,
  castle: (_course, x, y) =>
    x > 584 || x < 56 || y < 32 || y > 376 || (x - 445) ** 2 / 7600 + (y - 215) ** 2 / 3400 < 1,
  seaside: (course, x, y) => {
    const lagoon =
      (x - 313) ** 2 / 111 ** 2 + (y - 226) ** 2 / 54 ** 2 < 1 ||
      (x - 355) ** 2 / 47 ** 2 + (y - 194) ** 2 / 45 ** 2 < 1;
    const lagoonIslet = (x - 288) ** 2 / 22 ** 2 + (y - 215) ** 2 / 13 ** 2 < 1;
    const offshoreIslet =
      (x - 613) ** 2 / 14 ** 2 + (y - 246) ** 2 / 25 ** 2 < 1 ||
      (x - 24) ** 2 / 12 ** 2 + (y - 276) ** 2 / 17 ** 2 < 1;
    const sea =
      !offshoreIslet &&
      (x > 590 - (((y / 20) | 0) % 3) * 5 ||
        y > 370 + (((x / 38) | 0) % 3) * 4 ||
        x < 43 ||
        y < 19 + (((x / 24) | 0) % 3) * 4);
    return isRampChannel(course, x, y) || ((sea || (lagoon && !lagoonIslet)) && !isRoad(course, x, y));
  },
};

export function segmentDistanceSquared(x: number, y: number, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const projection = Math.min(1, Math.max(0, ((x - start.x) * dx + (y - start.y) * dy) / (dx * dx + dy * dy || 1)));
  return (x - start.x - dx * projection) ** 2 + (y - start.y - dy * projection) ** 2;
}

function isRampChannel(course: Course, x: number, y: number): boolean {
  // The road has a real break: only a launch over the marked channel crosses it.
  return (
    course.ramps?.some(
      ({ takeoff, landingX }) =>
        x >= landingX + 4 && x < takeoff.x - 4 && y >= takeoff.y - 37 && y <= takeoff.y + 49,
    ) ?? false
  );
}

export function isRoad(course: Course, x: number, y: number, pad = 0): boolean {
  // Widen the start straight, then taper the apron into the regular circuit.
  const pastApron = Math.max(course.grid.x - 12 - x, x - course.grid.x - 36, 0);
  if (pastApron <= 20 + pad && Math.abs(y - course.grid.y) <= 36 + pad - pastApron * 0.6) return true;
  if (course.track.kind === 'oval') return insideRoad(x, y, pad);
  if (isRampChannel(course, x, y)) return false;
  const { points } = course.track;
  return points.some(
    (start, index) =>
      segmentDistanceSquared(x, y, start, points[(index + 1) % points.length]) <=
      (course.halfWidth + pad) ** 2,
  );
}

export function isWater(course: Course, x: number, y: number): boolean {
  return waterDetectors[course.id](course, x, y);
}

// The first three finishers stand on the steps. The other three gather in front.
const podiumOffsets = [[0, -14], [-18, -8], [18, -5], [-18, 12], [0, 12], [18, 12]] as const;

export function podiumPosition(course: Course, place: number): Point {
  const [dx, dy] = podiumOffsets[place - 1];
  return { x: course.podium.x + dx, y: course.podium.y + dy };
}

export function onPodium(course: Course, x: number, y: number): boolean {
  const podium = course.podium;
  return Math.abs(x - podium.x) < 32 && y > podium.y - 16 && y < podium.y + 14;
}

function isBlockedScenery(course: Course, x: number, y: number): boolean {
  const { stand } = course;
  if (Math.abs(x - stand.x) < 78 && y > stand.y - 10 && y < stand.y + 19) return true;
  if (onPodium(course, x, y)) return true;
  if (course.cones.some((cone) => (x - cone.x) ** 2 + (y - cone.y) ** 2 < 10 ** 2)) return true;
  if (course.barriers.some((barrier) => (x - barrier.x) ** 2 + (y - barrier.y) ** 2 < 10 ** 2)) return true;
  if (course.braziers?.some((brazier) => Math.abs(x - brazier.x) < 9 && Math.abs(y - brazier.y) < 6)) return true;
  if (
    course.blockedRects?.some(
      (rect) => x > rect.minX && x < rect.maxX && y > rect.minY && y < rect.maxY,
    )
  ) {
    return true;
  }
  return false;
}

export function drivingSurface(course: Course, x: number, y: number): Surface {
  // The painted entry bridge crosses the shoreline on the way back to the office.
  if (y > course.grid.y && isWalkway(course, x, y)) return 'asphalt';
  if (x < 13 || x > 627 || y < 22 || y > 378 || isBlockedScenery(course, x, y)) {
    return 'blocked';
  }
  if (isRoad(course, x, y, -3)) return 'asphalt';
  if (isWater(course, x, y)) return 'blocked';
  return course.offroadSurface;
}

export function isWalkway(course: Course, x: number, y: number): boolean {
  const entry = course.approach[0];
  if (Math.abs(y - entry.y) <= STATION_WALKWAY_HALF_WIDTH && Math.abs(x - entry.x) <= STATION_OFFSET + 7) return true;
  if (y >= entry.y) return y <= TRACK_HEIGHT && Math.abs(x - entry.x) <= WALKWAY_HALF_WIDTH;
  return course.approach
    .slice(1)
    .some((end, index) => segmentDistanceSquared(x, y, course.approach[index], end) <= WALKWAY_HALF_WIDTH ** 2);
}

type GateSpan = Readonly<{ min: number; max: number }>;
const gateSpans = new WeakMap<Course, readonly GateSpan[]>();

/** Contiguous cross-section of this stretch, including bends and the widened start apron. */
export function gateRoadSpan(course: Course, index: number): GateSpan {
  let spans = gateSpans.get(course);
  if (!spans) {
    spans = course.gates.map((gate) => {
      const eastWest = gate.direction === 'east' || gate.direction === 'west';
      const onRoad = (offset: number) => eastWest
        ? isRoad(course, gate.x, gate.y + offset)
        : isRoad(course, gate.x + offset, gate.y);
      let min = 0;
      let max = 0;
      while (onRoad(min - 1)) min--;
      while (onRoad(max + 1)) max++;
      return { min, max };
    });
    gateSpans.set(course, spans);
  }
  return spans[index];
}

export function atOfficeExit(course: Course, position: Point): boolean {
  return position.y >= TRACK_HEIGHT && Math.abs(position.x - course.approach[0].x) <= WALKWAY_HALF_WIDTH;
}

export function atGrid(course: Course, x: number, y: number): boolean {
  return Math.abs(x - course.grid.x) <= 18 && Math.abs(y - course.grid.y) <= 34;
}

export function nextRaceGate(course: Course, index: number, from: Point, to: Point): RaceGateStep {
  const gate = course.gates[index];
  const horizontal = gate.direction === 'east' || gate.direction === 'west';
  const dir = gate.direction === 'east' || gate.direction === 'south' ? 1 : -1;
  const start = horizontal ? from.x : from.y;
  const end = horizontal ? to.x : to.y;
  const axis = horizontal ? gate.x : gate.y;
  if ((start - axis) * dir >= 0 || (end - axis) * dir < 0) return { next: index, lap: false };
  const fraction = (axis - start) / (end - start);
  const transverse = horizontal
    ? from.y + (to.y - from.y) * fraction - gate.y
    : from.x + (to.x - from.x) * fraction - gate.x;
  const span = gateRoadSpan(course, index);
  if (transverse < span.min - CHECKPOINT_SHOULDER || transverse > span.max + CHECKPOINT_SHOULDER) {
    return { next: index, lap: false };
  }
  return { next: (index + 1) % course.gates.length, lap: index === course.gates.length - 1 };
}
