import { describe, expect, it } from 'vitest';
import type { Benchmark, BenchGroup } from '../../../shared/types.ts';
import { benchCount, buildColumns, orderByRecentData } from './columns.ts';

const b = (id: string, group: BenchGroup): Benchmark => ({ id, name: id, short: id, group, unit: 'pct', higherIsBetter: true, ceiling: 100 });

describe('orderByRecentData', () => {
  const cols = buildColumns([b('hle', 'hle'), b('swe-a', 'swe'), b('swe-b', 'swe'), b('fm', 'math'), b('eci', 'index'), b('arc', 'index')]);
  const newest = ['m1', 'm2', 'm3'];
  const data: Record<string, string[]> = { eci: ['m1', 'm2', 'm3'], arc: ['m1', 'm2'], fm: ['m1'], 'swe-b': ['m3'] };
  const has = (m: string, k: string) => !!data[k]?.includes(m);

  it('puts the groups and columns the newest models report first', () => {
    expect(orderByRecentData(cols, newest, has).map((c) => c.key)).toEqual(['eci', 'arc', 'fm', 'swe-b', 'swe-a', 'hle:ind', 'hle:lab', 'hle:labt']);
  });
  it('keeps the standard order on ties (nothing reported)', () => {
    expect(orderByRecentData(cols, newest, () => false).map((c) => c.key)).toEqual(cols.map((c) => c.key));
  });
  it('counts HLE’s three columns as one benchmark', () => {
    expect(cols.length).toBe(8);
    expect(benchCount(cols)).toBe(6);
  });
});
