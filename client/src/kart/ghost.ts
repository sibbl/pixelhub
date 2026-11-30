import type { CourseId, KartDriveState } from '@pixelhub/shared';

export type KartPose = Pick<KartDriveState, 'x' | 'y' | 'angle' | 'lift'>;
export type GhostSample = Readonly<KartPose & { time: number }>;
export type GhostRun = Readonly<{ seconds: number; samples: readonly GhostSample[] }>;

const MAX_SAMPLES = 2048;
const keyFor = (course: CourseId, name: string): string =>
  `pixelhub.${course}.ghost.v1.${name.trim()}`;

export function readGhost(course: CourseId, name: string): GhostRun | undefined {
  try {
    const run = JSON.parse(localStorage.getItem(keyFor(course, name)) ?? 'null') as GhostRun | null;
    if (!run || !Number.isFinite(run.seconds) || run.seconds <= 0 || !Array.isArray(run.samples)) return;
    const samples = run.samples;
    if (samples.length < 2 || samples.length > MAX_SAMPLES + 1 ||
        samples[0]?.time !== 0 || samples[samples.length - 1]?.time !== run.seconds) return;
    if (samples.every((p, index) => p && [p.x, p.y, p.angle, p.lift, p.time].every(Number.isFinite) &&
        (index === 0 || p.time > samples[index - 1].time))) return run;
  } catch {
    /* Ignore a missing or damaged recording. */
  }
  return undefined;
}

export function saveGhost(course: CourseId, name: string, run: GhostRun): GhostRun {
  const existing = readGhost(course, name);
  if (existing && existing.seconds <= run.seconds) return existing;
  try {
    localStorage.setItem(keyFor(course, name), JSON.stringify(run));
  } catch {
    /* Keep the replay for this session if browser storage is full. */
  }
  return run;
}

function sample(time: number, pose: KartPose): GhostSample {
  return { time, x: pose.x, y: pose.y, angle: pose.angle, lift: pose.lift };
}

export class GhostRecorder {
  private samples: GhostSample[];
  private interval = 1 / 15;

  constructor(start: KartPose) {
    this.samples = [sample(0, start)];
  }

  record(time: number, pose: KartPose): void {
    if (time - this.samples[this.samples.length - 1].time < this.interval) return;
    if (this.samples.length === MAX_SAMPLES) {
      // Long attempts keep the entire route at a lower sampling frequency.
      this.samples = this.samples.filter((_, index) => index % 2 === 0);
      this.interval *= 2;
    }
    this.samples.push(sample(time, pose));
  }

  finish(seconds: number, pose: KartPose): GhostRun {
    return { seconds, samples: [...this.samples.filter((p) => p.time < seconds), sample(seconds, pose)] };
  }
}

export function ghostAt(run: GhostRun, time: number): KartPose | undefined {
  if (time < 0 || time > run.seconds) return;
  let left = 0;
  let right = run.samples.length - 1;
  while (right - left > 1) {
    const mid = (left + right) >>> 1;
    if (run.samples[mid].time <= time) left = mid;
    else right = mid;
  }
  const a = run.samples[left];
  const b = run.samples[right];
  const t = (time - a.time) / (b.time - a.time);
  const turn = Math.atan2(Math.sin(b.angle - a.angle), Math.cos(b.angle - a.angle));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + turn * t,
    lift: a.lift + (b.lift - a.lift) * t,
  };
}
