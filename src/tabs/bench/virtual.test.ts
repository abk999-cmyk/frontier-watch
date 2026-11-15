import { describe, expect, it } from 'vitest';
import { colRange, offsets, rowRange } from './virtual.ts';

describe('colRange', () => {
  it('covers the visible data columns plus overscan, clamped', () => {
    // viewport 1000px, sticky first col 236px → 764px of data ≈ 10.3 cols of 74px
    expect(colRange(0, 1000, 236, 74, 100, 0)).toEqual([0, 11]);
    expect(colRange(0, 1000, 236, 74, 100, 4)).toEqual([0, 15]);
    expect(colRange(740, 1000, 236, 74, 100, 0)).toEqual([10, 21]);
    expect(colRange(7000, 1000, 236, 74, 100, 4)).toEqual([90, 99]);
  });
  it('handles empty and tiny viewports', () => {
    expect(colRange(0, 1000, 236, 74, 0)).toEqual([0, -1]);
    expect(colRange(0, 100, 236, 74, 10, 0)).toEqual([0, 1]);
  });
});

describe('rows', () => {
  const offs = offsets([25, 48, 48, 48, 25, 48, 48]);
  it('builds cumulative offsets', () => {
    expect(offs).toEqual([0, 25, 73, 121, 169, 194, 242, 290]);
  });
  it('finds the visible range with overscan', () => {
    expect(rowRange(offs, 0, 100, 0)).toEqual([0, 2]);
    expect(rowRange(offs, 130, 200, 0)).toEqual([3, 5]); // row 2 ends at 121, above the viewport
    expect(rowRange(offs, 0, 10_000, 0)).toEqual([0, 6]);
    expect(rowRange(offs, 280, 400, 0)).toEqual([6, 6]);
  });
  it('clamps when the table is above or below the viewport', () => {
    expect(rowRange(offs, -5000, -4000, 0)).toEqual([0, 0]);
    expect(rowRange(offs, 9000, 9500, 0)).toEqual([6, 6]);
    expect(rowRange(offsets([]), 0, 100)).toEqual([0, -1]);
  });
});
