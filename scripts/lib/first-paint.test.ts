import { describe, expect, it } from 'vitest';
import type { Benchmark, EciPoint, Model, ScoreRecord } from '../../shared/types.ts';
import { buildLeaderboard, buildOverview, clip, guessLab, topBreakthroughs } from './first-paint.ts';

const model = (id: string, released: string, extra: Partial<Model> = {}): Model => ({ id, name: id.toUpperCase(), lab: 'openai', labGroup: 'openai', released, tier: 'flagship', status: 'released', ...extra });
const bench = (id: string, extra: Partial<Benchmark> = {}): Benchmark => ({ id, name: id, short: id, group: 'index', unit: 'pct', higherIsBetter: true, ceiling: 100, ...extra });
const eci = (name: string, date: string, v: number, labGroup: EciPoint['labGroup'] = 'openai', modelId?: string): EciPoint => ({ name, modelId, org: '', labGroup, date, eci: v, low: v - 2, high: v + 2, open: false });

describe('clip / guessLab', () => {
  it('keeps the first sentence and cuts long text at a word', () => {
    expect(clip('The first sentence is long enough. And more.')).toBe('The first sentence is long enough.');
    expect(clip('Dr. Alan D. Thompson moves the countdown.')).toBe('Dr. Alan D. Thompson moves the countdown.');
    expect(clip('word '.repeat(60), 40).endsWith('…')).toBe(true);
    expect(clip('word '.repeat(60), 40).length).toBeLessThanOrEqual(41);
  });
  it('guesses the lab from free text', () => {
    expect(guessLab('Claude Fable 5.2 finds…')).toBe('anthropic');
    expect(guessLab('GPT-6.3 Astra proposes…')).toBe('openai');
    expect(guessLab('Kimi K3 open weights')).toBe('china');
    expect(guessLab('A university lab')).toBeUndefined();
  });
});

describe('buildOverview', () => {
  const base = {
    generatedAt: '2026-12-18T00:00:00Z',
    asOf: '2026-12-18',
    models: [model('a', '2026-12-10'), model('b', '2026-06-01'), model('c', '2026-11-01'), model('d', '2026-10-01'), model('v', '2026-12-12', { tier: 'variant' })],
    eci: [eci('A', '2026-12-10', 170, 'openai', 'a'), eci('B', '2025-12-01', 150), eci('Old', '2023-06-01', 120), eci('X', '2026-01-01', 140, 'anthropic')],
    metr: [],
    breakthroughs: [],
    proxies: [{ id: 'p', name: 'Proxy', scenarioDate: '2026-01-01', status: 'reached' as const, realityDate: '2025-12-01', weight: 1 }],
    updates: [],
  };
  it('computes the frontier vital with its 12-month change', () => {
    const o = buildOverview(base);
    expect(o.vitals.eci).toMatchObject({ value: 170, model: 'A', delta12m: 20, before: { value: 150 } });
    expect(o.vitals.lag).toMatchObject({ counted: 1, reached: 1 });
    expect(o.vitals.lag!.months).toBeLessThan(0);
  });
  it('carries the pre-window best into the frontier-by-lab window', () => {
    const o = buildOverview(base);
    expect(o.frontierByLab.openai![0]).toEqual(['2024-01-01', 120, 'Old']);
    expect(o.leaders[0]).toMatchObject({ labGroup: 'openai', eci: 170 });
  });
  it('caps releases at three, flagships only, newest first', () => {
    const o = buildOverview(base);
    const rel = o.changes.filter((c) => c.kind === 'release');
    expect(rel.map((c) => c.modelId)).toEqual(['a', 'c', 'd']);
    expect(rel[0].summary).toBe('Takes the ECI lead at 170.');
  });
});

describe('buildLeaderboard', () => {
  it('picks the best record per cell, flags lab-reported, honours the tools filter', () => {
    const models = [model('a', '2026-01-01'), model('b', '2026-02-01'), model('v', '2026-03-01', { tier: 'variant' })];
    const benchmarks = [bench('eci', { unit: 'index' }), bench('hle')];
    const records: ScoreRecord[] = [
      { m: 'a', b: 'eci', v: 150.04, prov: 'independent', src: 'epoch' },
      { m: 'a', b: 'hle', v: 40, prov: 'lab', src: 'curated', tools: false },
      { m: 'a', b: 'hle', v: 60, prov: 'lab', src: 'curated', tools: true },
      { m: 'b', b: 'hle', v: 30, prov: 'independent', src: 'epoch', tools: false },
    ];
    const lb = buildLeaderboard('t', models, benchmarks, records);
    expect(lb.benchmarks.map((b) => b.id)).toEqual(['eci', 'hle']);
    // Every model, variants included, newest first.
    expect(lb.models.map((m) => [m.id, m.tier])).toEqual([['v', 'variant'], ['b', 'flagship'], ['a', 'flagship']]);
    const a = lb.models[2];
    // ★ needs a comparison: a column with one result marks nothing.
    expect(a.scores).toEqual([{ v: 150 }, { v: 40, lab: true, sota: true }]);
    expect(lb.models[1].scores).toEqual([null, { v: 30 }]);
    expect(lb.models[0].scores).toEqual([null, null]);
    expect(lb.totals).toMatchObject({ models: 3, benchmarks: 2, results: 4, independentShare: 0.5 });
  });

  it('marks a new state of the art at release and the scaling-vector models', () => {
    const models = [model('a', '2026-01-01'), model('b', '2026-02-01', { scalingVector: 'x' }), model('c', '2026-03-01'), model('d', '2026-03-01')];
    const benchmarks = [bench('eci', { unit: 'index' })];
    const records: ScoreRecord[] = [
      { m: 'a', b: 'eci', v: 140, prov: 'independent', src: 'epoch' },
      { m: 'b', b: 'eci', v: 150, prov: 'independent', src: 'epoch' },
      { m: 'c', b: 'eci', v: 149, prov: 'independent', src: 'epoch' },
      { m: 'd', b: 'eci', v: 155, prov: 'independent', src: 'epoch' },
    ];
    const lb = buildLeaderboard('t', models, benchmarks, records);
    const by = Object.fromEntries(lb.models.map((m) => [m.id, m]));
    expect(by.b.scores[0]).toEqual({ v: 150, sota: true });
    expect(by.c.scores[0]).toEqual({ v: 149 });
    expect(by.d.scores[0]).toEqual({ v: 155, sota: true });
    expect(by.b.vector).toBe(true);
    expect('vector' in by.a).toBe(false);
  });
});

describe('topBreakthroughs', () => {
  const b = (id: string, date: string, significance: number, verification: string) => ({ id, date, significance, verification });
  const all = [
    b('old-landmark', '2026-10-01', 5, 'formal-proof'),
    b('landmark', '2026-12-19', 5, 'formal-proof'),
    b('claimed-landmark', '2026-12-29', 5, 'claimed'),
    b('solid', '2026-12-30', 3, 'formal-proof'),
    b('minor', '2026-12-31', 2, 'formal-proof'),
  ];
  it('puts checked landmarks of the last 30 days before newer claims and smaller results', () => {
    expect(topBreakthroughs(all, '2026-12-31', 3).map((x) => x.id)).toEqual(['landmark', 'claimed-landmark', 'solid']);
  });
  it('falls back to the newest major result when the last 30 days are empty', () => {
    expect(topBreakthroughs(all.slice(0, 1), '2026-12-31', 2).map((x) => x.id)).toEqual(['old-landmark']);
  });
});
