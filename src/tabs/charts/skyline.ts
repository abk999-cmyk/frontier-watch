// Pure data shaping for the 3D benchmark skyline in Trends › Explore 3D (no React, no three.js).
// One bar per (model, benchmark) cell: height is the score's position inside the benchmark's
// observed range; `sota` marks a model that set a new best on release. Tested in skyline.test.ts.

import type { BenchGroup, Benchmark, Model } from '../../../shared/types.ts';
import { BENCH_GROUP_ORDER } from '../../../shared/types.ts';
import { bestRecord, type ScoreIndex } from '../../lib/scores.ts';

export interface SkyCol {
  key: string;
  group: BenchGroup;
  bench: Benchmark;
  sub?: string;
}
export interface SkyCell {
  value: number;
  /** 0..1 within the column (1 = best). */
  shade: number;
  sota: boolean;
}
export interface Skyline {
  models: Model[];
  cols: SkyCol[];
  cells: Map<string, SkyCell>;
}

export interface SkylineFilter {
  group: 'all' | BenchGroup;
  /** Only models released on or after this ISO date (inclusive); null = all. */
  since: string | null;
  /** Keep a model only if it passes the page-level filters (labs, weights…). */
  keep?: (m: Model) => boolean;
}

/** Benchmark groups that hold at least one benchmark, in the app's order (the IRT indices are left out). */
export const skylineGroups = (benchmarks: Benchmark[]): BenchGroup[] => BENCH_GROUP_ORDER.filter((g) => g !== 'index' && benchmarks.some((b) => b.group === g));

/**
 * Flagship models (release order) × benchmarks with at least two scored models. Unbounded units
 * (minutes, dollars) are shaded on a log scale so one outlier doesn't flatten the rest.
 */
export function buildSkyline(models: Model[], benchmarks: Benchmark[], idx: ScoreIndex, f: SkylineFilter): Skyline {
  const ms = models
    .filter((m) => m.tier === 'flagship' && m.released && (!f.since || m.released >= f.since) && (!f.keep || f.keep(m)))
    .sort((a, b) => a.released.localeCompare(b.released) || a.name.localeCompare(b.name));
  const cols: SkyCol[] = [];
  const cells = new Map<string, SkyCell>();
  for (const g of BENCH_GROUP_ORDER) {
    if (g === 'index' || (f.group !== 'all' && f.group !== g)) continue;
    for (const b of benchmarks.filter((x) => x.group === g)) {
      const vals: [Model, number][] = [];
      for (const m of ms) {
        const r = bestRecord(idx.get(m.id)?.get(b.id), b);
        if (r && Number.isFinite(r.v)) vals.push([m, r.v]);
      }
      if (vals.length < 2) continue;
      const log = b.unit === 'minutes' || b.unit === 'usd';
      const tf = (v: number) => (log ? Math.log10(Math.max(v, 1e-3)) : v);
      const lo = Math.min(...vals.map(([, v]) => tf(v)));
      const hi = Math.max(...vals.map(([, v]) => tf(v)));
      const key = b.id;
      cols.push({ key, group: g, bench: b });
      let best = b.higherIsBetter ? -Infinity : Infinity;
      let i = 0;
      while (i < vals.length) {
        // Models released the same day compete together.
        const day = vals[i][0].released;
        let j = i;
        while (j < vals.length && vals[j][0].released === day) j++;
        const prior = best;
        for (let k = i; k < j; k++) {
          const [m, v] = vals[k];
          const s = hi > lo ? (tf(v) - lo) / (hi - lo) : 1;
          cells.set(`${m.id}|${key}`, { value: v, shade: b.higherIsBetter ? s : 1 - s, sota: b.higherIsBetter ? v > prior : v < prior });
          best = b.higherIsBetter ? Math.max(best, v) : Math.min(best, v);
        }
        i = j;
      }
    }
  }
  // Drop models with no cell left (e.g. a group they were never scored on).
  const withCells = ms.filter((m) => cols.some((c) => cells.has(`${m.id}|${c.key}`)));
  return { models: withCells, cols, cells };
}

/** Mean shade per model: the 2D silhouette drawn before the 3D view loads. */
export function silhouette(s: Skyline): { model: Model; h: number }[] {
  return s.models.map((m) => {
    const hs = s.cols.map((c) => s.cells.get(`${m.id}|${c.key}`)?.shade).filter((v): v is number => v != null);
    return { model: m, h: hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : 0 };
  });
}
