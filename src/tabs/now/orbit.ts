/**
 * Geometry for the Now hero: the AGI ring with Alan D. Thompson's 50 ASI indicators on three
 * orbits, one per phase. Pure, so the layout and the hit test are unit-tested.
 *
 * Coordinates are in the SVG's 480×480 viewBox; angles are degrees clockwise from 12 o'clock.
 */
import type { AsiStatus } from '../../../shared/types.ts';

export const VIEW = 480;
export const CENTER = VIEW / 2;
/** The countdown ring and its tick band (between the ring and the first orbit). */
export const RING_R = 118;
export const TICK_R0 = 125;

export type Phase = 1 | 2 | 3;

/**
 * One orbit per phase. Each turns slowly (period in seconds), alternating direction; `offset`
 * staggers the first dot by a fraction of a step so the three rings don't line up at 12 o'clock.
 */
export const ORBITS: Record<Phase, { r: number; period: number; dir: 1 | -1; offset: number }> = {
  1: { r: 150, period: 240, dir: 1, offset: 0 },
  2: { r: 180, period: 320, dir: -1, offset: 0.5 },
  3: { r: 210, period: 400, dir: 1, offset: 0.25 },
};
export const PHASES: Phase[] = [1, 2, 3];

export const PHASE_LABEL: Record<Phase, string> = { 1: 'Discovery & simulation', 2: 'Governance & economy', 3: 'Physical world' };
export const STATUS_LABEL: Record<AsiStatus, string> = { achieved: 'Achieved', partial: 'Partial', none: 'Not yet' };

export interface OrbitItem {
  id: number;
  label: string;
  status: AsiStatus;
  phase: Phase;
}
export interface Dot extends OrbitItem {
  /** Resting position (orbit rotation 0). */
  x: number;
  y: number;
  angle: number;
  r: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const round = (n: number) => Math.round(n * 100) / 100;

/** Place each phase's items evenly around its orbit, in id order, starting near 12 o'clock. */
export function orbitLayout(items: OrbitItem[]): Dot[] {
  const out: Dot[] = [];
  for (const p of PHASES) {
    const ring = items.filter((i) => i.phase === p).sort((a, b) => a.id - b.id);
    const { r, offset } = ORBITS[p];
    ring.forEach((it, j) => {
      const angle = ((j + offset) / ring.length) * 360;
      out.push({ ...it, angle, r, x: round(CENTER + r * Math.sin(rad(angle))), y: round(CENTER - r * Math.cos(rad(angle))) });
    });
  }
  return out;
}

/** Where a dot is once its orbit has turned by `deg` (clockwise). */
export function rotated(d: Dot, deg: number): { x: number; y: number } {
  const a = rad(d.angle + deg);
  return { x: CENTER + d.r * Math.sin(a), y: CENTER - d.r * Math.cos(a) };
}

/** Rotation of a phase's orbit after `ms` of animation (0 when it isn't running). */
export function orbitAngle(phase: Phase, ms: number): number {
  const { period, dir } = ORBITS[phase];
  return dir * 360 * (((ms / 1000) % period) / period);
}

/**
 * The dot nearest to (x, y), if it's within `maxDist` viewBox units. `turn` gives each orbit's
 * current rotation, so hit-testing follows the animation.
 */
export function nearestDot(dots: Dot[], turn: Record<Phase, number>, x: number, y: number, maxDist: number): Dot | null {
  let best: Dot | null = null;
  let bestD = maxDist * maxDist;
  for (const d of dots) {
    const p = rotated(d, turn[d.phase]);
    const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (dd <= bestD) {
      bestD = dd;
      best = d;
    }
  }
  return best;
}

/**
 * Tick marks as a dash pattern on one circle (one DOM node instead of a hundred lines):
 * `count` ticks one unit wide, the first centred on 12 o'clock once the circle is turned −90°.
 */
export function tickDash(r: number, count: number): { dasharray: string; dashoffset: number } {
  const slot = (2 * Math.PI * r) / count;
  return { dasharray: `1 ${round(slot - 1)}`, dashoffset: 0.5 };
}
