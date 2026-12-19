import { BENCH_GROUP_ORDER, type Benchmark, type BenchGroup, type Model } from '../../../shared/types.ts';
import { bestRecord, type CellFilter, type ScoreIndex } from '../../lib/scores.ts';

export interface Column {
  key: string;
  bench: Benchmark;
  label: string;
  sub?: string;
  group: BenchGroup;
  filter: CellFilter;
}

/** Benchmarks → table columns in Abhinav's order. HLE splits into three provenance/tools columns. */
export function buildColumns(benchmarks: Benchmark[]): Column[] {
  const cols: Column[] = [];
  for (const g of BENCH_GROUP_ORDER) {
    for (const b of benchmarks.filter((x) => x.group === g)) {
      if (b.id === 'hle') {
        cols.push({ key: 'hle:ind', bench: b, label: 'HLE', sub: 'independent', group: g, filter: { prov: 'independent' } });
        cols.push({ key: 'hle:lab', bench: b, label: 'HLE', sub: 'lab · no tools', group: g, filter: { prov: 'lab', tools: false } });
        cols.push({ key: 'hle:labt', bench: b, label: 'HLE', sub: 'lab · tools', group: g, filter: { prov: 'lab', tools: true } });
      } else {
        cols.push({ key: b.id, bench: b, label: b.short, sub: b.version && !b.short.includes(String(b.version)) ? `v${b.version}` : undefined, group: g, filter: {} });
      }
    }
  }
  return cols;
}

/** How many of the newest models the default column order looks at. */
export const RECENT_MODELS = 12;

/**
 * The matrix's default column order, so its first screen opens on the benchmarks the newest
 * models actually report: groups by how well their best-covered columns (top three) cover the
 * `newest` models, then columns within a group by that coverage. Ties keep the standard order
 * (BENCH_GROUP_ORDER, then the registry's). `newest` is a fixed list (the newest registry
 * models, not the rows in view), so the order doesn't jump while filters change.
 */
export function orderByRecentData(cols: Column[], newest: string[], has: (modelId: string, colKey: string) => boolean): Column[] {
  const score = new Map(cols.map((c) => [c.key, newest.reduce((n, id) => n + (has(id, c.key) ? 1 : 0), 0)]));
  const groupScore = new Map<BenchGroup, number>();
  for (const g of BENCH_GROUP_ORDER) {
    const top = cols
      .filter((c) => c.group === g)
      .map((c) => score.get(c.key)!)
      .sort((a, b) => b - a)
      .slice(0, 3);
    if (top.length) groupScore.set(g, top.reduce((a, b) => a + b, 0) / top.length);
  }
  const pos = new Map(cols.map((c, i) => [c.key, i]));
  const gi = (g: BenchGroup) => BENCH_GROUP_ORDER.indexOf(g);
  return [...cols].sort(
    (a, b) => groupScore.get(b.group)! - groupScore.get(a.group)! || gi(a.group) - gi(b.group) || score.get(b.key)! - score.get(a.key)! || pos.get(a.key)! - pos.get(b.key)!,
  );
}

/** Distinct benchmarks behind a set of columns (HLE's three columns count once). */
export const benchCount = (cols: Column[]) => new Set(cols.map((c) => c.bench.id)).size;

export interface CellInfo {
  value: number;
  rec: ReturnType<typeof bestRecord> & object;
  sota: boolean;
  shade: number; // 0..1 within column
  n: number;
}

/**
 * Resolve every visible cell once: best record under the global filters, the
 * column's shading range, and whether the model set a new state of the art
 * (best among all models released on or before it) in that column.
 */
export function resolveCells(models: Model[], cols: Column[], idx: ScoreIndex, global: CellFilter) {
  const byRelease = [...models].sort((a, b) => a.released.localeCompare(b.released));
  const cells = new Map<string, CellInfo>();
  const colHasData = new Map<string, boolean>();
  for (const c of cols) {
    const f: CellFilter = { ...global, ...c.filter, prov: c.filter.prov ?? global.prov };
    let lo = Infinity;
    let hi = -Infinity;
    const vals: [Model, NonNullable<ReturnType<typeof bestRecord>>, number][] = [];
    for (const m of byRelease) {
      const recs = idx.get(m.id)?.get(c.bench.id);
      const r = bestRecord(recs, c.bench, f);
      if (!r) continue;
      vals.push([m, r, recs!.length]);
      lo = Math.min(lo, r.v);
      hi = Math.max(hi, r.v);
    }
    colHasData.set(c.key, vals.length > 0);
    // Use a log scale for unbounded units so a 17-hour horizon doesn't flatten everything else.
    const logScale = c.bench.unit === 'minutes' || c.bench.unit === 'usd';
    const tf = (v: number) => (logScale ? Math.log10(Math.max(v, 1e-3)) : v);
    const tlo = tf(lo);
    const thi = tf(hi);
    let best = c.bench.higherIsBetter ? -Infinity : Infinity;
    let i = 0;
    while (i < vals.length) {
      // Models released the same day compete together.
      const day = vals[i][0].released;
      const same = vals.filter(([m]) => m.released === day);
      const priorBest = best;
      for (const [m, r, n] of same) {
        const sota = c.bench.higherIsBetter ? r.v > priorBest : r.v < priorBest;
        const shade = thi > tlo ? (tf(r.v) - tlo) / (thi - tlo) : 1;
        cells.set(`${m.id}|${c.key}`, { value: r.v, rec: r, sota: sota && vals.length > 1, shade: c.bench.higherIsBetter ? shade : 1 - shade, n });
        best = c.bench.higherIsBetter ? Math.max(best, r.v) : Math.min(best, r.v);
      }
      i += same.length;
    }
  }
  return { cells, colHasData };
}
