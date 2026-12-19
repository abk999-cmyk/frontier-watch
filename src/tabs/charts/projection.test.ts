import { describe, expect, it } from 'vitest';
import { autoKind, project, projectionByYear, resolveKind, windowStart } from './projection.ts';

const linear = [2023, 2023.5, 2024, 2024.5, 2025, 2025.5, 2026].map((x) => ({ x, y: 100 + 10 * (x - 2023) }));
const exp = [2023, 2023.5, 2024, 2024.5, 2025].map((x) => ({ x, y: 2 ** ((x - 2023) * 2) }));

describe('projection', () => {
  it('picks linear for indices, logistic with a ceiling, exponential otherwise', () => {
    expect(autoKind('index', null)).toBe('linear');
    expect(autoKind('pct', 100)).toBe('logistic');
    expect(autoKind('minutes', null)).toBe('exponential');
    // A logistic pick without a ceiling falls back to auto.
    expect(resolveKind('logistic', 'minutes', null)).toBe('exponential');
    expect(resolveKind('linear', 'minutes', null)).toBe('linear');
  });

  it('windows the fit from 2024 or the last 24 months', () => {
    expect(windowStart('all', 2026.9)).toBe(-Infinity);
    expect(windowStart('2024', 2026.9)).toBe(2024);
    expect(windowStart('24m', 2026.9)).toBeCloseTo(2024.9, 9);
  });

  it('extends a linear frontier and solves for the target inside its band', () => {
    const p = project({ front: linear, unit: 'index', ceiling: null, higherIsBetter: true, fit: 'auto', window: 'all', now: 2026.9, horizonEnd: 2030.99, target: 150 })!;
    expect(p.kind).toBe('linear');
    expect(p.fromX).toBe(2026);
    expect(p.eff.predict(2028)).toBeCloseTo(150, 6);
    expect(p.result?.status).toBe('ok');
    if (p.result?.status === 'ok') {
      expect(p.result.x).toBeCloseTo(2028, 6);
      expect(p.result.lo).toBeLessThanOrEqual(p.result.x);
      expect(p.result.hi).toBeGreaterThanOrEqual(p.result.x);
    }
    expect(p.band[0].x).toBe(2026);
    expect(p.band.at(-1)!.x).toBeCloseTo(2030.99, 6);
  });

  it('reports a target the data already reached', () => {
    const p = project({ front: linear, unit: 'index', ceiling: null, higherIsBetter: true, fit: 'auto', window: 'all', now: 2026.9, horizonEnd: 2030, target: 120 })!;
    expect(p.result).toEqual({ status: 'reached' });
  });

  it('overrides an exponential growth rate with a what-if doubling time', () => {
    const base = { front: exp, unit: 'minutes', ceiling: null, higherIsBetter: true, fit: 'auto' as const, window: 'all' as const, now: 2026, horizonEnd: 2028, target: null };
    const fitted = project(base)!;
    const slow = project({ ...base, whatIfMonths: 12 })!;
    // Fitted: doubles every 6 months. What-if: every 12 months from the same anchor.
    expect(fitted.eff.predict(2026) / fitted.eff.predict(2025)).toBeCloseTo(4, 3);
    expect(slow.eff.predict(2026) / slow.eff.predict(2025)).toBeCloseTo(2, 3);
  });

  it('needs three frontier steps in the window', () => {
    expect(project({ front: linear, unit: 'index', ceiling: null, higherIsBetter: true, fit: 'auto', window: '24m', now: 2026.2, horizonEnd: 2030, target: null })?.used.length).toBe(4);
    expect(project({ front: linear.slice(0, 2), unit: 'index', ceiling: null, higherIsBetter: true, fit: 'auto', window: 'all', now: 2026, horizonEnd: 2030, target: null })).toBeNull();
  });

  it('tabulates the projection by year', () => {
    const p = project({ front: linear, unit: 'index', ceiling: null, higherIsBetter: true, fit: 'linear', window: 'all', now: 2026.9, horizonEnd: 2028.99, target: null })!;
    const rows = projectionByYear(p, 2028);
    expect(rows.map((r) => r.year)).toEqual([2026, 2027, 2028, 2029]);
    expect(rows[1].mid).toBeCloseTo(140, 6);
  });
});
