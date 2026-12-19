import { describe, expect, it } from 'vitest';
import { yearTicks } from './axes.ts';

const y = (n: number) => Date.UTC(n, 0, 1);

describe('yearTicks', () => {
  it('ticks every 1 January inside the range, including a range that starts on one', () => {
    expect(yearTicks(Date.UTC(2024, 8, 1), Date.UTC(2026, 11, 18), 9)).toEqual([y(2025), y(2026)]);
    expect(yearTicks(y(2023), Date.UTC(2026, 11, 18), 9)).toEqual([y(2023), y(2024), y(2025), y(2026)]);
  });

  it('thins to every other year, keeping the latest, when crowded', () => {
    expect(yearTicks(y(2019), Date.UTC(2026, 11, 18), 5)).toEqual([y(2020), y(2022), y(2024), y(2026)]);
  });
});
