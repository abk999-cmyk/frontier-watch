import { describe, expect, it } from 'vitest';
import { summarizeLag } from './lag.ts';
import { dodgeOnRail, LABEL_GAP, layoutTrack, NODE_R, placeNowLabel, selectMilestones, spread, yearTicks } from './trackLayout.ts';
import type { Milestone, Proxy } from './types.ts';

const MIN = NODE_R * 2 + 3;

describe('dodgeOnRail', () => {
  it('leaves well-separated nodes at their true x', () => {
    const nodes = [{ ex: 100 }, { ex: 200 }, { ex: 300 }];
    dodgeOnRail(nodes);
    expect(nodes.map((n) => n.ex)).toEqual([100, 200, 300]);
  });

  it('spreads coincident nodes sideways, centred on their mean, keeping the minimum gap', () => {
    const nodes = [{ ex: 500 }, { ex: 501 }, { ex: 502 }];
    dodgeOnRail(nodes);
    const xs = nodes.map((n) => n.ex!).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(MIN - 1e-9);
    expect((xs[0] + xs[2]) / 2).toBeCloseTo(501, 6);
  });

  it('never lets neighbouring clusters overlap', () => {
    const nodes = [{ ex: 100 }, { ex: 101 }, { ex: 112 }, { ex: 113 }];
    dodgeOnRail(nodes);
    const xs = nodes.map((n) => n.ex!).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(MIN - 1e-9);
  });
});

describe('spread', () => {
  it('keeps targets that already fit', () => {
    expect(spread([10, 50, 90], 30, 0, 100)).toEqual([10, 50, 90]);
  });
  it('pushes crowded targets apart around their mean, in order', () => {
    const out = spread([50, 50, 50], 20, 0, 200);
    expect(out).toEqual([30, 50, 70]);
  });
  it('stays inside the bounds', () => {
    const out = spread([0, 5, 10], 20, 15, 200);
    expect(out[0]).toBe(15);
    expect(out[2]).toBe(55);
    const right = spread([190, 195, 200], 20, 0, 180);
    expect(right).toEqual([140, 160, 180]);
  });
});

const ms = (id: string, date: string, status: Milestone['status'], branch: Milestone['branch'] = 'shared'): Milestone => ({ id, date, branch, status, title: id });

describe('selectMilestones', () => {
  const all = [
    ms('a', '2025-08-01', 'hit'),
    ms('b', '2025-12-01', 'partial'),
    ms('c', '2026-08-01', 'n/a'), // behind us, ungraded: still on the track
    ms('d', '2027-01-01', 'partial'), // graded early
    ms('e', '2027-02-01', 'n/a'),
    ms('f', '2027-03-01', 'n/a'),
    ms('g', '2027-03-01', 'n/a'), // same date as the third upcoming one: kept
    ms('h', '2027-06-01', 'n/a'),
    ms('race', '2027-02-01', 'n/a', 'race'),
  ];
  it('keeps graded and past milestones plus the next three ahead, shared timeline only', () => {
    expect(selectMilestones(all, '2026-12-18').map((m) => m.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });
});

describe('NOW label and axis', () => {
  const x = (d: string) => (Number(d.slice(0, 4)) - 2025) * 400 + (Number(d.slice(5, 7)) - 1) * (400 / 12);
  it('sits left of the line and hides a year label it would touch', () => {
    const now = placeNowLabel(x('2026-12-18'), 'Now · 18 Dec', 1000);
    expect(now.side).toBe('left');
    expect(now.right).toBeLessThan(x('2026-12-18'));
    const ticks = yearTicks('2025-07-01', '2027-09-01', x, now);
    expect(ticks.map((t) => t.label)).toEqual(['2026', '2027']);
    // 2027's label starts right of its tick, which is right of NOW: no collision, shown.
    expect(ticks[1].show).toBe(true);
    const crowded = placeNowLabel(x('2026-01-10'), 'Now · 10 Jan', 1000);
    expect(yearTicks('2025-07-01', '2027-09-01', x, crowded)[0].show).toBe(true);
    const onTop = { left: x('2026-01-01') - 10, right: x('2026-01-01') + 60, side: 'left' as const };
    expect(yearTicks('2025-07-01', '2027-09-01', x, onTop)[0].show).toBe(false);
  });
  it('flips to the right of the line near the left edge', () => {
    expect(placeNowLabel(20, 'Now · 18 Dec', 1000).side).toBe('right');
  });
});

describe('layoutTrack', () => {
  const milestones = [
    ms('a', '2025-08-01', 'hit'),
    ms('b', '2025-12-01', 'partial'),
    ms('c', '2026-04-01', 'partial'),
    ms('d', '2026-08-01', 'not-yet'),
    ms('e', '2026-12-01', 'partial'),
    ms('f', '2027-01-01', 'partial'),
    ms('g', '2027-02-01', 'n/a'),
    ms('h', '2027-03-01', 'n/a'),
    ms('i', '2027-03-01', 'n/a'),
    ms('j', '2027-04-01', 'partial'),
  ];
  const proxies: Proxy[] = [
    { id: 'p1', name: 'p1', scenarioDate: '2027-08-08', status: 'reached', realityDate: '2026-08-07', weight: 0.5 },
    { id: 'p2', name: 'p2', scenarioDate: '2026-12-31', status: 'reached', realityDate: '2026-12-18', weight: 1 },
    { id: 'p3', name: 'p3', scenarioDate: '2026-08-01', status: 'not-yet', weight: 0.5 },
    { id: 'p4', name: 'p4', scenarioDate: '2027-03-01', status: 'not-yet', projectedDate: '2027-03-16', weight: 0.5 },
  ];
  const now = '2026-12-18';
  const lags = summarizeLag(proxies, now).lags;

  for (const width of [944, 1200]) {
    const L = layoutTrack({ milestones, proxies, lags, now, width, nowText: 'Now · 18 Dec' });
    it(`never overlaps labels in a tier and keeps them on the canvas (${width}px)`, () => {
      expect(L.stops).toHaveLength(10);
      for (const t of [0, 1]) {
        const row = L.stops.filter((s) => s.tier === t);
        for (let i = 1; i < row.length; i++) expect(row[i].cx - row[i - 1].cx).toBeGreaterThanOrEqual(L.labelW + LABEL_GAP - 1e-6);
      }
      for (const s of L.stops) {
        expect(s.cx - L.labelW / 2).toBeGreaterThanOrEqual(-1e-6);
        expect(s.cx + L.labelW / 2).toBeLessThanOrEqual(width + 1e-6);
      }
    });
    it(`drops every upper-tier leader through a gap in the lower tier (${width}px)`, () => {
      const lower = L.stops.filter((s) => s.tier === 0);
      for (const s of L.stops.filter((x) => x.tier === 1)) {
        for (const o of lower) expect(Math.abs(s.cx - o.cx)).toBeGreaterThanOrEqual(L.labelW / 2 + LABEL_GAP / 2 - 1e-6);
      }
    });
    it(`keeps label order equal to date order, so leaders never cross (${width}px)`, () => {
      for (let i = 1; i < L.stops.length; i++) {
        expect(L.stops[i].x).toBeGreaterThanOrEqual(L.stops[i - 1].x);
        expect(L.stops[i].cx).toBeGreaterThan(L.stops[i - 1].cx);
      }
    });
    it(`puts every reality dot on the rail, a diameter apart (${width}px)`, () => {
      const xs = L.dots.map((d) => d.ex).filter((v): v is number => v != null).sort((a, b) => a - b);
      expect(xs).toHaveLength(4);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(MIN - 1e-9);
    });
  }
});
