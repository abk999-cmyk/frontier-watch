import { describe, expect, it } from 'vitest';
import type { Benchmark, Model, ScoreRecord } from '../../../shared/types.ts';
import { indexScores } from '../../lib/scores.ts';
import { buildSkyline, silhouette, skylineGroups } from './skyline.ts';

const model = (id: string, released: string, tier: Model['tier'] = 'flagship'): Model => ({ id, name: id.toUpperCase(), lab: 'openai', labGroup: 'openai', released, tier, status: 'released' });
const bench = (id: string, group: Benchmark['group'], unit: Benchmark['unit'] = 'pct', higherIsBetter = true): Benchmark => ({ id, name: id, short: id, group, unit, higherIsBetter, ceiling: unit === 'pct' ? 100 : null });
const rec = (m: string, b: string, v: number): ScoreRecord => ({ m, b, v, prov: 'independent', src: 'epoch' });

const models = [model('a', '2024-01-01'), model('b', '2025-01-01'), model('c', '2025-01-01'), model('v', '2025-06-01', 'variant'), model('d', '2026-01-01')];
const benches = [bench('gpqa', 'science'), bench('swe', 'swe'), bench('metr', 'agentic', 'minutes'), bench('eci', 'index', 'index'), bench('lone', 'math')];
const idx = indexScores([
  rec('a', 'gpqa', 50),
  rec('b', 'gpqa', 70),
  rec('c', 'gpqa', 60),
  rec('d', 'gpqa', 65),
  rec('v', 'gpqa', 99),
  rec('a', 'swe', 10),
  rec('d', 'swe', 30),
  rec('a', 'metr', 1),
  rec('d', 'metr', 100),
  rec('b', 'eci', 150),
  rec('c', 'eci', 151),
  rec('d', 'lone', 40),
]);

describe('skyline', () => {
  const s = buildSkyline(models, benches, idx, { group: 'all', since: null });

  it('keeps flagships in release order and benchmarks with two or more scores, never the indices', () => {
    expect(s.models.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(s.cols.map((c) => c.key)).toEqual(['swe', 'metr', 'gpqa']);
  });

  it('shades within each column and marks new bests, with same-day releases competing together', () => {
    expect(s.cells.get('a|gpqa')).toEqual({ value: 50, shade: 0, sota: true });
    expect(s.cells.get('b|gpqa')).toMatchObject({ shade: 1, sota: true });
    // c ships the same day as b with a lower score: not a new best, but not beaten by b either.
    expect(s.cells.get('c|gpqa')).toMatchObject({ sota: true });
    expect(s.cells.get('d|gpqa')).toMatchObject({ sota: false });
    // Minutes are shaded on a log scale: 1 → 0, 100 → 1.
    expect(s.cells.get('a|metr')!.shade).toBe(0);
    expect(s.cells.get('d|metr')!.shade).toBe(1);
  });

  it('filters by group, release date and the page scope', () => {
    expect(buildSkyline(models, benches, idx, { group: 'swe', since: null }).models.map((m) => m.id)).toEqual(['a', 'd']);
    expect(buildSkyline(models, benches, idx, { group: 'all', since: '2025-01-01' }).cols.map((c) => c.key)).toEqual(['gpqa']);
    expect(buildSkyline(models, benches, idx, { group: 'all', since: null, keep: (m) => m.id !== 'a' }).cols.map((c) => c.key)).toEqual(['gpqa']);
  });

  it('lists the groups that have benchmarks and averages shades for the 2D silhouette', () => {
    expect(skylineGroups(benches)).toEqual(['swe', 'agentic', 'science', 'math']);
    const sil = silhouette(s);
    expect(sil.find((x) => x.model.id === 'd')!.h).toBeGreaterThan(0.5);
  });
});
