import { describe, expect, it } from 'vitest';
import type { LabGroup } from '../../../shared/types.ts';
import { frontier } from '../../lib/fit.ts';
import { frontierDoubling, leadChanges } from '../../lib/frontierStats.ts';
import { frontierChange, joinAnd, labFrontiers, labLag, leadersSince, levelGap, MONTH_MS, niceScale, railMarkers, spreadPositions, stepAt, YEAR_MS, type CapPoint } from './capability.ts';
import { capabilityHref, parseCapability, parseSection, sectionHref } from './nav.ts';

const T0 = Date.UTC(2025, 0, 1);
const p = (name: string, g: LabGroup, months: number, y: number): CapPoint => ({ key: name, name, g, y, t: T0 + months * MONTH_MS, date: new Date(T0 + months * MONTH_MS).toISOString().slice(0, 10) });

// OpenAI leads, Anthropic overtakes, OpenAI retakes; Chinese labs trail; "other" never gets a line.
const pts: CapPoint[] = [
  p('o1', 'openai', 0, 150),
  p('c1', 'anthropic', 2, 148),
  p('c2', 'anthropic', 6, 160),
  p('k1', 'china', 7, 151),
  p('o2', 'openai', 9, 165),
  p('k2', 'china', 13, 160),
  p('x1', 'other', 10, 170),
  p('o3', 'openai', 14, 172),
];
const named = pts.filter((q) => q.g !== 'other');
const front = frontier(named, (q) => q.t, (q) => q.y);

describe('capability frontiers', () => {
  it('builds one best-so-far step series per named lab, never for "other"', () => {
    const f = labFrontiers(pts);
    expect([...f.keys()].sort()).toEqual(['anthropic', 'china', 'openai']);
    expect(f.get('openai')!.map((q) => q.name)).toEqual(['o1', 'o2', 'o3']);
    expect(f.get('anthropic')!.map((q) => q.name)).toEqual(['c1', 'c2']);
  });

  it('reads the step in force at a time', () => {
    expect(stepAt(front, T0 - 1)).toBeNull();
    expect(stepAt(front, T0 + 7 * MONTH_MS)!.name).toBe('c2');
    expect(stepAt(front, T0 + 30 * MONTH_MS)!.name).toBe('o3');
  });

  it('measures the change over the last 12 months against the step in force a year ago', () => {
    const now = T0 + 15 * MONTH_MS;
    const ch = frontierChange(front, now)!;
    expect(ch.from.name).toBe('o1');
    expect(ch.to.name).toBe('o3');
    // Before the data starts, the first step stands in for "a year ago".
    expect(frontierChange(front, T0 + 3 * MONTH_MS)!.from.name).toBe('o1');
  });

  it('counts lead changes and the labs that held the lead in a window', () => {
    const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
    expect(leadChanges(front, iso(T0)).changes.map((q) => q.name)).toEqual(['c2', 'o2']);
    expect(leadChanges(front, iso(T0 + 8 * MONTH_MS)).changes.map((q) => q.name)).toEqual(['o2']);
    expect(leadersSince(front, T0 + 7 * MONTH_MS)).toEqual(['anthropic', 'openai']);
    expect(leadersSince(front, T0 + 10 * MONTH_MS)).toEqual(['openai']);
  });

  it("measures a lab's lag from when the frontier first reached its best score", () => {
    const lag = labLag(front, named, 'china')!;
    expect(lag.best.name).toBe('k2');
    expect(lag.reachedBy!.name).toBe('c2');
    expect(lag.months).toBeCloseTo(7, 5);
    // The leader has no lag.
    expect(labLag(front, named, 'openai')!.months).toBe(0);
    expect(labLag(front, named, 'xai')).toBeNull();
  });

  it('fits a doubling time on a clean exponential', () => {
    const steps = [0, 1, 2, 3].map((i) => ({ date: new Date(T0 + i * 6 * MONTH_MS).toISOString().slice(0, 10), y: 10 * 2 ** i }));
    expect(frontierDoubling(steps, (q) => q.y)!.months).toBeCloseTo(6, 1);
    expect(frontierDoubling(steps.slice(0, 2), (q) => q.y)).toBeNull();
  });

  it('calls a lab level only within a small tolerance of the current frontier', () => {
    const k = (y: number) => p('k', 'china', 13, y);
    // 4.2 points behind is not "at the frontier" (the HLE case).
    expect(levelGap(front, k(167.8))).toMatchObject({ level: false, leader: { name: 'o3' } });
    expect(levelGap(front, k(167.8))!.gap).toBeCloseTo(4.2, 9);
    expect(levelGap(front, k(171.5))).toMatchObject({ level: true });
    expect(levelGap(front, k(172))).toMatchObject({ level: true, gap: 0 });
    // Lower is better: the gap is still measured in the "better" direction.
    const low = frontier(named, (q) => q.t, (q) => q.y, false);
    expect(levelGap(low, k(160), { higherIsBetter: false })!.gap).toBe(12);
    // Log scales compare ratios.
    expect(levelGap(front, k(160), { log: true })).toMatchObject({ level: true });
    expect(levelGap(front, k(86), { log: true })).toMatchObject({ level: false, gap: 2 });
  });

  it('joins names in prose', () => {
    expect(joinAnd(['OpenAI'])).toBe('OpenAI');
    expect(joinAnd(['OpenAI', 'Anthropic'])).toBe('OpenAI and Anthropic');
    expect(joinAnd(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('direct labels', () => {
  it('rounds axis bounds to nice steps', () => {
    expect(niceScale(100, 175, 4)).toEqual({ min: 100, max: 180, step: 20 });
    expect(niceScale(48, 176, 5)).toEqual({ min: 0, max: 200, step: 50 });
    expect(niceScale(5, 5)).toMatchObject({ min: 5 });
  });

  it('leaves labels that already fit where they are', () => {
    expect(spreadPositions([200, 100, 300], 16, 0, 400)).toEqual([200, 100, 300]);
  });

  it('spreads a crowded group around its anchors, keeping input order', () => {
    const out = spreadPositions([110, 100, 105], 16, 0, 400);
    expect(out).toEqual([121, 89, 105]);
  });

  it('merges clusters that collide after spreading and stays inside the bounds', () => {
    const out = spreadPositions([100, 104, 120, 124], 16, 0, 400);
    const sorted = [...out].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeCloseTo(16, 9);
    expect(sorted.reduce((a, b) => a + b, 0) / 4).toBeCloseTo(112, 9);
    expect(spreadPositions([2, 5], 16, 0, 100)).toEqual([0, 16]);
    expect(spreadPositions([98, 99], 16, 0, 100)).toEqual([84, 100]);
  });
});

describe('event rail', () => {
  it('merges events that sit closer than the gap on the same lane, keeping lanes apart', () => {
    const ev = [
      { t: T0, kind: 'pretrain' as const, name: 'A' },
      { t: T0 + 5 * 864e5, kind: 'pretrain' as const, name: 'B' },
      { t: T0 + 2 * 864e5, kind: 'vector' as const, name: 'V' },
      { t: T0 + YEAR_MS, kind: 'pretrain' as const, name: 'C' },
    ];
    const m = railMarkers(ev, 14 * 864e5);
    expect(m.filter((x) => x.kind === 'pretrain').map((x) => x.items.map((i) => i.name))).toEqual([['A', 'B'], ['C']]);
    expect(m.filter((x) => x.kind === 'vector')).toHaveLength(1);
    expect(m[0].t).toBe(T0 + 2.5 * 864e5);
  });
});

describe('trends sub-routes', () => {
  it('parses ?s= and falls back to capability', () => {
    expect(parseSection('#trends')).toBe('capability');
    expect(parseSection('#trends?s=cost')).toBe('cost');
    expect(parseSection('#trends?s=explore&x=1')).toBe('explore');
    expect(parseSection('#trends?s=nope')).toBe('capability');
    expect(sectionHref('capability')).toBe('#trends');
    expect(sectionHref('longevity')).toBe('#trends?s=longevity');
  });
  it("round-trips Capability's measure, index and benchmark through the URL", () => {
    expect(capabilityHref('eci', 'aeci', 'hle')).toBe('#trends');
    expect(capabilityHref('metr', 'aeci', 'hle')).toBe('#trends?s=capability&m=metr');
    expect(capabilityHref('index', 'mci', 'hle')).toBe('#trends?s=capability&m=index&i=mci');
    expect(capabilityHref('bench', 'mci', 'arc-agi-2')).toBe('#trends?s=capability&m=bench&b=arc-agi-2');
    expect(parseSection(capabilityHref('bench', 'mci', 'arc-agi-2'))).toBe('capability');
    expect(parseCapability('#trends?s=capability&m=bench&b=terminal-bench-4.1')).toEqual({ m: 'bench', i: null, b: 'terminal-bench-4.1' });
    expect(parseCapability('#trends')).toEqual({ m: null, i: null, b: null });
  });
});
