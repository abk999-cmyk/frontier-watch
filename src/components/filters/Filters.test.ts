import { describe, expect, it } from 'vitest';
import { parseDay } from './Filters.tsx';

describe('parseDay (typed dates in the site style)', () => {
  it('reads "18 Dec 2026", long month names, US order and ISO', () => {
    expect(parseDay('18 Dec 2026')).toBe('2026-12-18');
    expect(parseDay(' 3 september 2025 ')).toBe('2025-09-03');
    expect(parseDay('Dec 18, 2026')).toBe('2026-12-18');
    expect(parseDay('2026-1-5')).toBe('2026-01-05');
  });
  it('rejects impossible or unreadable dates', () => {
    expect(parseDay('31 Feb 2026')).toBeNull();
    expect(parseDay('12/18/2026')).toBeNull();
    expect(parseDay('soon')).toBeNull();
  });
});
