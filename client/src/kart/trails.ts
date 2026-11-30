import { drivingSurface, type Course, type OffroadSurface } from '@pixelhub/shared';
import type { KartPose } from './ghost';

type MovingKart = KartPose & { readonly id: string };
type TrailHead = { readonly pose: KartPose; readonly lastMark: KartPose; readonly airborne: boolean };
type Mark = Readonly<{
  x: number; y: number; dx: number; dy: number; color: string;
  born: number; life: number; kind: 'tire' | 'spray';
}>;

const PAINT: Record<OffroadSurface, readonly [string, string]> = {
  grass: ['#34513a', '#b2cf73'],
  ash: ['#4a414a', '#c2afb2'],
  sand: ['#ac8150', '#ffe1a0'],
};

export class KartTrails {
  private heads = new Map<string, TrailHead>();
  private marks: Mark[] = [];

  clear(): void {
    this.heads.clear();
    this.marks = [];
  }

  update(course: Course, karts: readonly MovingKart[], now: number): void {
    const heads = new Map<string, TrailHead>();
    for (const kart of karts) {
      const previous = this.heads.get(kart.id);
      const airborne = kart.lift > 1;
      let lastMark: KartPose = kart;
      // A grid or podium teleport starts a fresh trail.
      if (previous && Math.hypot(kart.x - previous.pose.x, kart.y - previous.pose.y) < 32) {
        if (airborne !== previous.airborne && course.ramps?.length) {
          this.spray(kart, now, '#a4ecfa', 9);
        } else if (!airborne) {
          const distance = Math.hypot(kart.x - previous.lastMark.x, kart.y - previous.lastMark.y);
          if (distance < 3) lastMark = previous.lastMark;
          else {
            const surface = drivingSurface(course, kart.x, kart.y);
            if (surface !== 'blocked' && surface !== 'asphalt') {
              const [tire, dust] = PAINT[surface];
              const dx = Math.cos(kart.angle);
              const dy = Math.sin(kart.angle);
              for (const side of [-3, 3]) {
                this.marks.push({
                  kind: 'tire', x: kart.x - dx * 4 - side * dy, y: kart.y - dy * 4 + side * dx,
                  dx: -dx * Math.min(distance, 6), dy: -dy * Math.min(distance, 6),
                  born: now, life: 1900, color: tire,
                });
              }
              this.spray(kart, now, dust, 2);
            }
          }
        }
      }
      heads.set(kart.id, { pose: kart, lastMark, airborne });
    }
    this.heads = heads;
    this.marks = this.marks.filter((mark) => now - mark.born < mark.life).slice(-640);
  }

  private spray(kart: KartPose, now: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = kart.angle + Math.PI + (i / (count - 1) - 0.5) * 2.6;
      const speed = count > 2 ? 19 + i % 3 * 8 : 16;
      this.marks.push({
        kind: 'spray', x: kart.x - Math.cos(kart.angle) * 5, y: kart.y - Math.sin(kart.angle) * 5,
        dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed - 16, color,
        born: now, life: count > 2 ? 440 : 260,
      });
    }
  }

  paint(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.save();
    for (const mark of this.marks) {
      const ms = now - mark.born;
      ctx.globalAlpha = 0.8 * (1 - ms / mark.life);
      if (mark.kind === 'tire') {
        ctx.strokeStyle = mark.color;
        ctx.beginPath();
        ctx.moveTo(mark.x, mark.y);
        ctx.lineTo(mark.x + mark.dx, mark.y + mark.dy);
        ctx.stroke();
      } else {
        const t = ms / 1000;
        ctx.fillStyle = mark.color;
        ctx.fillRect(Math.round(mark.x + mark.dx * t), Math.round(mark.y + mark.dy * t + 55 * t * t), 2, 2);
      }
    }
    ctx.restore();
  }
}
