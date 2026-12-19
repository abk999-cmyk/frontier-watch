// Pure projection maths for Capability's "Project" mode (the old Projection workbench, folded
// in): fit the frontier inside a window, bootstrap an 80% band, extend it to a horizon and
// solve for a target. No React. Tested in projection.test.ts.

import { bootstrapFits, expWithDoubling, fitPoints, predictionBand, quantiles, timeToTarget, type BandPoint, type Fit, type FitKind, type TargetResult } from '../../lib/fit.ts';

export const BOOTS = 200;
export const SEED = 20260924;

export type FitChoice = 'auto' | FitKind;
export type WindowChoice = 'all' | '2024' | '24m';

export interface ProjectionInput {
  /** Frontier steps, x in fractional years. */
  front: { x: number; y: number }[];
  unit: 'index' | 'minutes' | 'pct' | string;
  /** Finite ceiling (percent benchmarks) enables the logistic fit. */
  ceiling: number | null;
  higherIsBetter: boolean;
  fit: FitChoice;
  window: WindowChoice;
  /** Fractional year of "now"; the 24-month window is measured back from it. */
  now: number;
  /** Last fractional year drawn (e.g. 2031 − ε for "through 2030"). */
  horizonEnd: number;
  target: number | null;
  /** Replace an exponential fit's growth rate with this doubling time (months), anchored at the last fitted level. */
  whatIfMonths?: number | null;
}

export interface Projection {
  kind: FitKind;
  /** Points inside the fit window. */
  used: { x: number; y: number }[];
  /** The fitted curve (what the window says). */
  fit: Fit;
  /** The curve that is extended forward (the fit, or the what-if override). */
  eff: Fit;
  boots: Fit[];
  /** x where the projection starts (the last fitted point). */
  fromX: number;
  band: BandPoint[];
  result: TargetResult | null;
}

/** Linear for IRT indices (Epoch reports ECI as points per year), logistic when the score has a ceiling, exponential otherwise. */
export function autoKind(unit: string, ceiling: number | null): FitKind {
  if (ceiling != null) return 'logistic';
  return unit === 'index' ? 'linear' : 'exponential';
}

export function resolveKind(choice: FitChoice, unit: string, ceiling: number | null): FitKind {
  if (choice === 'auto') return autoKind(unit, ceiling);
  if (choice === 'logistic' && ceiling == null) return autoKind(unit, ceiling);
  return choice;
}

export function windowStart(w: WindowChoice, now: number): number {
  return w === '2024' ? 2024 : w === '24m' ? now - 2 : -Infinity;
}

/** Fit + band + time-to-target, or null when the window holds fewer than three frontier steps. */
export function project(inp: ProjectionInput, samples = 90): Projection | null {
  const kind = resolveKind(inp.fit, inp.unit, inp.ceiling);
  const from = windowStart(inp.window, inp.now);
  const used = inp.front.filter((p) => p.x >= from && Number.isFinite(p.y) && (kind === 'linear' || p.y > 0));
  const opts = { ceiling: inp.ceiling };
  const fit = fitPoints(used, kind, opts);
  if (!fit) return null;
  const boots = bootstrapFits(used, kind, BOOTS, SEED, opts);
  const fromX = used[used.length - 1].x;
  let eff: Fit = fit;
  let effBoots = boots;
  if (kind === 'exponential' && inp.whatIfMonths && inp.whatIfMonths > 0) {
    const dt = inp.whatIfMonths / 12;
    const main = expWithDoubling(fromX, fit.predict(fromX), dt);
    if (main) {
      eff = main;
      // Level uncertainty only: each resample keeps its own level at the anchor, with the what-if rate.
      effBoots = boots.map((b) => expWithDoubling(fromX, b.predict(fromX), dt)).filter((b): b is NonNullable<typeof b> => !!b);
    }
  }
  const end = Math.max(inp.horizonEnd, fromX + 1 / 12);
  const xs = Array.from({ length: samples }, (_, i) => fromX + ((end - fromX) * i) / (samples - 1));
  const band = predictionBand(effBoots, xs);
  const best = inp.front.length ? inp.front.reduce((b, p) => (inp.higherIsBetter ? (p.y > b ? p.y : b) : p.y < b ? p.y : b), inp.front[0].y) : null;
  const result = inp.target != null && Number.isFinite(inp.target) && inp.target > 0 ? timeToTarget(eff, effBoots, inp.target, { observedBest: best, higherIsBetter: inp.higherIsBetter }) : null;
  return { kind, used, fit, eff, boots: effBoots, fromX, band, result };
}

/** Projection by calendar year (Jan 1) from the first whole year after the data to the horizon. */
export function projectionByYear(p: Projection, horizonYear: number): { year: number; mid: number; lo: number; hi: number }[] {
  const out: { year: number; mid: number; lo: number; hi: number }[] = [];
  for (let y = Math.ceil(p.fromX); y <= horizonYear + 1; y++) {
    const [lo, hi] = quantiles(
      p.boots.map((b) => b.predict(y)),
      [0.1, 0.9],
    );
    out.push({ year: y, mid: p.eff.predict(y), lo, hi });
  }
  return out;
}
