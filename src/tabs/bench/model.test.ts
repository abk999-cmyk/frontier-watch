import { describe, expect, it } from 'vitest';
import {
  activePreset, applyPreset, dateRange, releasedPresets, sameDate, bestInView, chunkLabel, DEFAULTS, filterRows, frontierSince, initialFilters, needsAllScores, nextChunk, niceDomain, orderRows, pillSpecs, ranking,
  type CellAt, type Filters, type LbRow,
} from './model.ts';

const row = (id: string, released: string, extra: Partial<LbRow> = {}): LbRow => ({
  id, name: id, lab: 'openai', labGroup: 'openai', released, tier: 'flagship', status: 'released', pretrain: false, openWeights: false, scores: [], ...extra,
});
const ASOF = '2026-12-18';
const cellOf: CellAt = (r, i) => r.scores[i];
const cols = [
  { key: 'eci', higherIsBetter: true },
  { key: 'cost', higherIsBetter: false },
];

describe('presets', () => {
  it('starts "Frontier now" on the first of the month three months back', () => {
    expect(frontierSince(ASOF)).toBe('2026-09-01');
    expect(frontierSince('2026-02-10')).toBe('2025-11-01');
  });

  it('defaults to Frontier now: flagships released since then, two pills', () => {
    const f = initialFilters(ASOF);
    expect(activePreset(f, ASOF)).toBe('frontier');
    expect(pillSpecs(f).map((p) => p.label)).toEqual(['Flagships', 'Released since 1 Sep 2026']);
  });

  it('knows which preset the filters equal, and keeps search and sort when switching', () => {
    const f: Filters = { ...initialFilters(ASOF), q: 'gpt', sort: 'eci' };
    expect(activePreset({ ...f, types: [] }, ASOF)).toBeNull();
    const open = applyPreset(f, 'open', ASOF);
    expect(activePreset(open, ASOF)).toBe('open');
    expect(open).toMatchObject({ q: 'gpt', sort: 'eci', types: ['weights:open'] });
    expect(activePreset(applyPreset(f, 'all', ASOF), ASOF)).toBe('all');
    expect(activePreset({ ...DEFAULTS, labs: ['xai'] }, ASOF)).toBeNull();
  });

  it('clears a pill with its patch; cell filters need the full scores', () => {
    const f: Filters = { ...DEFAULTS, labs: ['openai', 'xai'], prov: 'lab', models: ['m1'] };
    const specs = pillSpecs(f, (id) => id.toUpperCase());
    expect(specs.map((p) => p.label)).toEqual(['OpenAI', 'xAI', 'M1', 'Lab-reported only']);
    expect({ ...f, ...specs[0].clear }.labs).toEqual(['xai']);
    expect(needsAllScores(f)).toBe(true);
    expect(needsAllScores(DEFAULTS)).toBe(false);
  });
});

describe('release dates', () => {
  it('offers shortcuts relative to the data date and turns From/To into a filter', () => {
    const p = releasedPresets(ASOF);
    expect(p[0]).toEqual({ label: 'Last 3 months', value: { mode: 'after', from: '2026-09-01' } });
    expect(p.find((x) => x.label === '2025')!.value).toEqual({ mode: 'between', from: '2025-01-01', to: '2025-12-31' });
    expect(dateRange('2026-01-01', '')).toEqual({ mode: 'after', from: '2026-01-01' });
    expect(dateRange('', '2025-06-30')).toEqual({ mode: 'before', to: '2025-06-30' });
    expect(dateRange('2026-05-01', '2026-01-01')).toEqual({ mode: 'between', from: '2026-01-01', to: '2026-05-01' });
    expect(sameDate(dateRange('', ''), { mode: 'any' })).toBe(true);
  });
});

describe('filterRows', () => {
  const rows = [
    row('new', '2026-12-11', { scores: [{ v: 170, sota: true }, null] }),
    row('variant', '2026-11-01', { tier: 'variant', scores: [{ v: 160 }, { v: 3 }] }),
    row('old', '2026-06-01', { pretrain: true, openWeights: true, labGroup: 'china', lab: 'zhipu', scores: [null, null] }),
    row('vec', '2026-10-01', { vector: true, scores: [{ v: 150 }, null] }),
  ];
  const ids = (f: Filters) => filterRows(rows, f, 2, cellOf).map((r) => r.id);

  it('applies the Frontier now preset', () => {
    expect(ids(initialFilters(ASOF))).toEqual(['new', 'vec']);
  });
  it('ORs markers, including ★ from the visible cells', () => {
    expect(ids({ ...DEFAULTS, markers: ['pretrain', 'vector'] })).toEqual(['old', 'vec']);
    expect(ids({ ...DEFAULTS, markers: ['sota'] })).toEqual(['new']);
  });
  it('filters by results per model, lab company search and weights', () => {
    expect(ids({ ...DEFAULTS, coverage: { min: 2 } })).toEqual(['variant']);
    expect(ids({ ...DEFAULTS, q: 'zhipu' })).toEqual(['old']);
    expect(ids({ ...DEFAULTS, types: ['weights:open'] })).toEqual(['old']);
  });
});

describe('orderRows', () => {
  const rows = [
    row('a', '2026-01-01', { scores: [{ v: 150 }, { v: 5 }] }),
    row('c', '2026-03-01', { scores: [null, { v: 2 }] }),
    row('b', '2026-02-01', { scores: [{ v: 160 }, null] }),
  ];
  const order = (f: Partial<Filters>) => orderRows(rows, { ...DEFAULTS, ...f }, cols, cellOf, (r) => r.scores[0]?.v).map((r) => r.id);

  it('defaults to newest first', () => {
    expect(order({})).toEqual(['c', 'b', 'a']);
    expect(order({ sort: 'oldest' })).toEqual(['a', 'b', 'c']);
  });
  it('sorts by ECI and coverage, blanks last', () => {
    expect(order({ sort: 'eci' })).toEqual(['b', 'a', 'c']);
    expect(order({ sort: 'coverage' })).toEqual(['a', 'c', 'b']);
  });
  it('sorts a clicked column best first, ascending for lower-is-better, blanks last', () => {
    expect(order({ sortCol: 'eci' })).toEqual(['b', 'a', 'c']);
    expect(order({ sortCol: 'cost' })).toEqual(['c', 'a', 'b']);
    expect(order({ sortCol: 'gone' })).toEqual(['c', 'b', 'a']);
  });
  it('finds the best value in view per column', () => {
    expect(bestInView(rows, cols, cellOf)).toEqual([160, 2]);
  });
});

describe('pagination', () => {
  const dates = (spec: [string, number][]) => spec.flatMap(([m, n]) => Array.from({ length: n }, (_, i) => ({ released: `${m}-${String(28 - i).padStart(2, '0')}` })));

  it('shows the rest when under a page and a half (the mockup: 7 more from September)', () => {
    const rows = dates([['2026-12', 4], ['2026-11', 8], ['2026-10', 2], ['2026-09', 9]]);
    const c = nextChunk(rows, 16, true)!;
    expect(c).toEqual({ count: 7, first: '2026-09', last: '2026-09' });
    expect(chunkLabel(c, 'newest', ASOF)).toBe('Show 7 more from September');
  });

  it('extends a page to the end of its month when sorted by date', () => {
    const rows = dates([['2026-12', 10], ['2026-11', 10], ['2026-10', 10], ['2026-09', 10], ['2026-08', 10]]);
    const c = nextChunk(rows, 16, true)!;
    expect(c).toEqual({ count: 24, first: '2026-11', last: '2026-09' });
    expect(chunkLabel(c, 'newest', ASOF)).toBe('Show 24 more, back to September');
    expect(nextChunk(rows, 16, false)!.count).toBe(16);
    expect(chunkLabel(nextChunk(rows, 16, false)!, 'eci', ASOF)).toBe('Show 16 more');
    expect(chunkLabel({ count: 3, first: '2025-04', last: '2025-04' }, 'newest', ASOF)).toBe('Show 3 more from April 2025');
    expect(nextChunk(rows, 50, true)).toBeNull();
  });
});

describe('phone ranking', () => {
  it('ranks scored rows best first and rounds the track', () => {
    const rows = [row('a', '2026-01-01', { scores: [{ v: 157.2 }] }), row('b', '2026-02-01', { scores: [null] }), row('c', '2026-03-01', { scores: [{ v: 174.7 }] })];
    expect(ranking(rows, 0, true, cellOf).map((x) => x.r.id)).toEqual(['c', 'a']);
    expect(niceDomain([157.2, 174.7], 'index')).toEqual([155, 175]);
    expect(niceDomain([41.5, 100], 'pct')).toEqual([40, 100]);
    expect(niceDomain([100], 'pct')).toEqual([90, 100]);
  });
});
