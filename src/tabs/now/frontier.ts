/**
 * "The frontier, by lab": the overall ECI frontier rebuilt from the per-lab step series, the
 * catch-up sentence, and the end-label layout for the chart. Lead changes are counted by
 * `leadChanges` in src/lib/frontierStats.ts, the same function Trends uses. Pure.
 */
import type { EciStep, LabGroup, OverviewData } from '../../../shared/types.ts';
import { LAB_GROUPS } from '../../lib/labs.ts';

export interface LabStep {
  g: LabGroup;
  date: string;
  eci: number;
  name: string;
}

const DAY = 864e5;
const t = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** Every lab step, oldest first; on the same day the higher score first (as `frontier` in src/lib/fit.ts orders them), then lab order. */
export function allSteps(byLab: OverviewData['frontierByLab']): LabStep[] {
  return LAB_GROUPS.flatMap((g) => (byLab[g] ?? []).map(([date, eci, name]: EciStep) => ({ g, date, eci, name }))).sort(
    (a, b) => a.date.localeCompare(b.date) || b.eci - a.eci || LAB_GROUPS.indexOf(a.g) - LAB_GROUPS.indexOf(b.g),
  );
}

/** The best ECI of any lab so far: one entry each time it rises. */
export function overallFrontier(steps: LabStep[]): LabStep[] {
  const out: LabStep[] = [];
  for (const s of steps) if (!out.length || s.eci > out.at(-1)!.eci) out.push(s);
  return out;
}

/** The first point where the overall frontier reached `value`. */
export function frontierReached(steps: LabStep[], value: number): LabStep | undefined {
  return overallFrontier(steps).find((s) => s.eci >= value);
}

/** Months from `a` to `b` (fractional, 30.44-day months). */
export const monthsBetween = (a: string, b: string) => (t(b) - t(a)) / (30.4375 * DAY);

/** A tidy y range: multiples of `step` around [lo, hi]. */
export function niceRange(lo: number, hi: number, step = 20): [number, number] {
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  return [a, b === a ? a + step : b];
}

/**
 * De-overlap direct labels: given each label's ideal pixel y, push them apart to at least
 * `gap` px, keeping them inside [lo, hi]. Returns positions in the input order.
 */
export function spreadLabels(ys: number[], gap: number, lo: number, hi: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const pos = order.map((o) => o.y);
  for (let k = 0; k < pos.length; k++) pos[k] = Math.max(pos[k], k ? pos[k - 1] + gap : lo);
  const over = pos.length ? pos[pos.length - 1] - hi : 0;
  if (over > 0) {
    pos[pos.length - 1] = hi;
    for (let k = pos.length - 2; k >= 0; k--) pos[k] = Math.min(pos[k], pos[k + 1] - gap);
  }
  const out = new Array<number>(ys.length);
  order.forEach((o, k) => (out[o.i] = Math.max(lo, pos[k])));
  return out;
}

/** Best step of a lab at a date (the last one on or before it). */
export function stepAt(series: EciStep[] | undefined, iso: string): EciStep | undefined {
  if (!series) return undefined;
  let hit: EciStep | undefined;
  for (const s of series) {
    if (s[0] > iso) break;
    hit = s;
  }
  return hit;
}
