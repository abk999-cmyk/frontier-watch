import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EciPoint, MetrPoint, OverviewData } from '../../shared/types.ts';
import { allSteps, overallFrontier } from '../tabs/now/frontier.ts';
import { frontier } from './fit.ts';
import { fixed1, round1, toTime } from './format.ts';
import { DOUBLING_FROM, frontierDoubling, leadChanges, leadWindow, monthsBefore } from './frontierStats.ts';

describe('round1 / fixed1', () => {
  it('rounds half away from zero on the decimal digits', () => {
    expect((178.85).toFixed(1)).toBe('178.8'); // why this helper exists
    expect(fixed1(178.85)).toBe('178.9');
    expect(round1(171.04)).toBe(171);
    expect(fixed1(172)).toBe('172.0');
    expect(fixed1(0.05)).toBe('0.1');
    expect(fixed1(1.45)).toBe('1.5');
    expect(round1(-1.05)).toBe(-1.1);
    expect(round1(1e-9)).toBe(0);
    expect(round1(Infinity)).toBe(Infinity);
  });
});

describe('lead-change window', () => {
  it('goes back the same calendar day, clamped to the month', () => {
    expect(monthsBefore('2026-12-18', 6)).toBe('2026-06-18');
    expect(monthsBefore('2026-08-31', 6)).toBe('2026-02-28');
    expect(monthsBefore('2026-03-15', 6)).toBe('2025-09-15');
  });
  it('words the window the same way everywhere', () => {
    expect(leadWindow('2026-12-18', '2026-12-18').text).toBe('in the last 6 months (since 18 Jun)');
    expect(leadWindow('2026-03-15', '2026-03-15').text).toBe('in the last 6 months (since 15 Sep 2025)');
    // An earlier end (a date filter in Trends) says so.
    expect(leadWindow('2025-10-03', '2026-12-18').text).toBe('in the 6 months to 3 Oct 2025 (since 3 Apr 2025)');
  });
  it('counts changes of lab on the frontier, and names who took the lead', () => {
    const f = [
      { date: '2026-01-10', g: 'openai' as const },
      { date: '2026-03-01', g: 'openai' as const },
      { date: '2026-06-20', g: 'anthropic' as const },
      { date: '2026-09-01', g: 'openai' as const },
      { date: '2026-10-01', g: 'openai' as const },
    ];
    const l = leadChanges(f, '2026-06-18');
    expect(l.changes.map((s) => s.date)).toEqual(['2026-06-20', '2026-09-01']);
    expect(l.labs).toEqual(['openai', 'anthropic']);
    // The holder is where the current leader took over, not its latest step.
    expect(l.holder?.date).toBe('2026-09-01');
    expect(leadChanges(f, '2026-09-02').changes).toEqual([]);
    expect(leadChanges([], '2026-01-01').holder).toBeUndefined();
  });
});

describe('frontier doubling', () => {
  it('fits only the steps since 2024 by default', () => {
    const pts = [
      { date: '2020-01-01', y: 1 },
      { date: '2024-01-01', y: 10 },
      { date: '2024-07-01', y: 20 },
      { date: '2025-01-01', y: 40 },
    ];
    const d = frontierDoubling(pts, (p) => p.y)!;
    expect(d.used).toHaveLength(3);
    expect(d.months).toBeCloseTo(6, 1);
    expect(frontierDoubling(pts, (p) => p.y, pts[0].date)!.used).toHaveLength(4);
    expect(frontierDoubling(pts.slice(0, 3), (p) => p.y)).toBeNull();
    expect(DOUBLING_FROM).toBe('2024-01-01');
  });
});

// The shipped data: Now (overview.json) and Trends › Capability (trends.json, no filters) must
// state the same lead-change count and the same METR doubling time.
describe('Now and Trends agree on the shipped data', () => {
  const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../../public/data/${f}`, import.meta.url), 'utf8'));
  const o = read<OverviewData>('overview.json');
  const trends = read<{ eci: EciPoint[]; metr: MetrPoint[] }>('trends.json');

  it('counts the same lead changes over the same window', () => {
    const win = leadWindow(o.asOf, o.asOf);
    const now = leadChanges(overallFrontier(allSteps(o.frontierByLab)), win.since);
    const front = frontier(
      trends.eci.map((p) => ({ date: p.date, g: p.labGroup, y: p.eci, name: p.name })),
      (p) => toTime(p.date),
      (p) => p.y,
    );
    const tr = leadChanges(front, win.since);
    expect(now.changes.map((s) => s.name)).toEqual(tr.changes.map((s) => s.name));
    expect(now.holder?.name).toBe(tr.holder?.name);
  });

  it('states one METR doubling time', () => {
    const front = frontier(trends.metr, (p) => toTime(p.date), (p) => p.p50);
    const d = frontierDoubling(front, (p) => p.p50);
    expect(o.vitals.metr?.doublingMonths).toBe(d ? round1(d.months) : null);
    expect(o.vitals.metr?.fitPoints).toBe(d?.used.length ?? 0);
  });
});
