import { describe, expect, it } from 'vitest';
import { medianMatrix, moveText, paceEstimate } from './medians.ts';
import type { ForecastUpdate } from './types.ts';

const u = (forecaster: string, milestone: string, published: string, median: string, url?: string): ForecastUpdate => ({ forecaster, milestone, published, median, url });

const UPDATES = [
  u('Daniel Kokotajlo', 'superhuman-ai-researcher', '2026-08-16', '2028-12-01'),
  u('Daniel Kokotajlo', 'superhuman-ai-researcher', '2026-11-10', '2027-05-01', 'nov'),
  u('Daniel Kokotajlo', 'superhuman-ai-researcher', '2026-12-09', '2027-05-01', 'dec'), // restated
  u('Daniel Kokotajlo', 'automated-coder', '2026-08-16', '2027-11-01'),
  u('Eli Lifland', 'superhuman-ai-researcher', '2026-11-10', '2027-08-01'),
  u('Thomas Larsen', 'ted-ai', '2026-11-10', '2028-04-01'),
  u('Thomas Larsen', 'superhuman-ai-researcher', '2026-11-10', '2027-11-01'),
  u('FutureSearch (aggregate of 3 forecasters)', 'automated-coder', '2025-04-03', '2033-07-01'),
  u('Eli Lifland', 'agi', '2025-11-22', '2035-07-01'), // not a charted milestone
];

describe('medianMatrix', () => {
  const m = medianMatrix(UPDATES, '2026-12-18');

  it('keeps the four charted milestones that have data, in canonical order', () => {
    expect(m.keys).toEqual(['ac', 'sar', 'tedai']);
  });

  it('puts the principal authors first and drops forecasters with nothing recent', () => {
    expect(m.rows.map((r) => r.forecaster)).toEqual(['Daniel Kokotajlo', 'Eli Lifland', 'Thomas Larsen']);
    expect(m.stale).toEqual(['FutureSearch (aggregate of 3 forecasters)']);
  });

  it('reports the move since the previous different median, ignoring restatements', () => {
    const sar = m.rows[0].cells.sar!;
    expect(sar.median).toBe('2027-05-01');
    expect(sar.since).toBe('2026-11-10');
    expect(sar.published).toBe('2026-12-09');
    expect(sar.prev).toBe('2028-12-01');
    expect(Math.round(sar.delta!)).toBe(-19);
    expect(sar.url).toBe('dec');
    expect(m.rows[1].cells.sar!.prev).toBeNull();
  });

  it('dates each column by its latest forecast round', () => {
    expect(m.round.sar).toBe('2026-11-10');
    expect(m.round.ac).toBe('2026-08-16');
  });
});

describe('moveText', () => {
  it('says which way and how far, in whole months', () => {
    expect(moveText(-19.2)).toBe('19 mo sooner');
    expect(moveText(6.4)).toBe('6 mo later');
    expect(moveText(0.2)).toBe('unchanged');
    expect(moveText(null)).toBeNull();
  });
});

describe('paceEstimate', () => {
  it('takes the latest entry with a percentage and keeps newer notes', () => {
    const p = paceEstimate([
      { published: '2026-02-12', pacePct: 65, note: 'a' },
      { published: '2026-08-16', pacePct: 75, note: 'b', url: 'u' },
      { published: '2026-11-10', pacePct: null, note: 'c' },
    ]);
    expect(p?.latest).toMatchObject({ pacePct: 75, url: 'u' });
    expect(p?.newer.map((x) => x.note)).toEqual(['c']);
    expect(paceEstimate(null)).toBeNull();
    expect(paceEstimate([{ published: '2026-01-01', pacePct: null }])).toBeNull();
  });
});
