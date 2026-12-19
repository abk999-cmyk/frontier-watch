import { describe, expect, it } from 'vitest';
import { summarizeLag } from './lag.ts';
import { evidenceUrl, gradeCounts, headline, lagBar, lagPct, lagSpan, lagTicks, nextTest, scoreRows } from './scorecard.ts';
import { fmtLagShort, proxyLabel, shortTitle } from './text.ts';
import type { Milestone, Proxy } from './types.ts';

describe('headline', () => {
  it('says ahead / behind / on schedule from the weighted median', () => {
    expect(headline({ months: -1.05, atLeast: false })).toBe('Reality is running 1.1 months ahead of AI 2027.');
    expect(headline({ months: 2.04, atLeast: true })).toBe('Reality is running at least 2.0 months behind AI 2027.');
    expect(headline({ months: -0.6, atLeast: true })).toBe('Reality is running up to 0.6 months ahead of AI 2027.');
    expect(headline({ months: 0.04, atLeast: false })).toBe('Reality is running on AI 2027’s schedule.');
    expect(headline({ months: 1, atLeast: false })).toBe('Reality is running 1.0 month behind AI 2027.');
    expect(headline({ months: null, atLeast: false })).toMatch(/Not enough evidence/);
  });
});

const ms = (id: string, date: string, status: Milestone['status']): Milestone => ({ id, date, branch: 'shared', status, title: id });

describe('gradeCounts', () => {
  it('counts graded milestones by status, out of all of them', () => {
    const c = gradeCounts([ms('a', '2025-08-01', 'hit'), ms('b', '2025-12-01', 'partial'), ms('c', '2027-01-01', 'partial'), ms('d', '2026-08-01', 'not-yet'), ms('e', '2027-05-01', 'n/a')], '2026-12-18');
    expect(c).toEqual({ total: 5, graded: 4, hit: 1, partial: 2, notYet: 1, missed: 0 });
  });
});

const proxy = (id: string, extra: Partial<Proxy>): Proxy => ({ id, name: id, scenarioDate: '2026-01-01', status: 'reached', realityDate: '2026-01-01', weight: 1, ...extra });

describe('proxy rows', () => {
  const now = '2026-12-18';
  const proxies = [
    proxy('behind', { scenarioDate: '2025-12-01', realityDate: '2026-09-03' }),
    proxy('ahead', { name: 'Global AI datacenter spending (annualized)', scenarioDate: '2027-08-08', realityDate: '2026-08-07', weight: 0.5, sources: ['https://docs.google.com/x', 'https://blog.aifutures.org/p/y'] }),
    proxy('sc', { status: 'not-yet', realityDate: null, scenarioDate: '2027-03-01', projectedDate: '2027-03-16' }),
    proxy('later', { status: 'not-yet', realityDate: null, scenarioDate: '2027-06-01', projectedDate: '2027-09-01' }),
  ];
  const lags = summarizeLag(proxies, now).lags;

  it('sorts most ahead first and marks half-weight proxies', () => {
    const rows = scoreRows(proxies, lags);
    expect(rows.map((r) => r.p.id)).toEqual(['ahead', 'sc', 'later', 'behind']);
    expect(rows[0].half).toBe(true);
    expect(rows[0].label).toBe('Global AI datacenter spending');
  });

  it('links evidence, skipping the scenario site and working spreadsheets', () => {
    expect(evidenceUrl(proxies[1])).toBe('https://blog.aifutures.org/p/y');
    expect(evidenceUrl({ sources: ['https://ai-2027.com', 'https://epoch.ai/data'] })).toBe('https://epoch.ai/data');
    expect(evidenceUrl({ sources: ['https://docs.google.com/only'] })).toBe('https://docs.google.com/only');
    expect(evidenceUrl({ sources: null })).toBeNull();
  });

  it('finds the soonest still-future projection', () => {
    expect(nextTest(proxies, lags, now)).toMatchObject({ id: 'sc', date: '2027-03-16', scenarioDate: '2027-03-01' });
    expect(nextTest(proxies, lags, '2027-04-01')).toMatchObject({ id: 'later' });
  });
});

describe('lag strip geometry', () => {
  it('uses a symmetric span of at least ±12 months plus headroom', () => {
    expect(lagSpan([-12, 12.4, null])).toBe(14);
    expect(lagSpan([1, -2])).toBe(13);
  });
  it('draws bars from zero, either side', () => {
    expect(lagPct(0, 13)).toBe(50);
    expect(lagBar(-6.5, 13)).toEqual({ left: 25, width: 25 });
    expect(lagBar(13, 13)).toEqual({ left: 50, width: 50 });
    expect(lagBar(99, 13)).toEqual({ left: 50, width: 50 });
  });
  it('ticks every six months', () => {
    expect(lagTicks(13)).toEqual([-12, -6, 0, 6, 12]);
  });
});

describe('text', () => {
  it('cleans proxy names for display', () => {
    expect(proxyLabel('First ~10^27 FLOP training run')).toBe('First ~10²⁷ FLOP training run');
    expect(proxyLabel('AI-attributable acceleration of AI progress (leading lab) reaches 2x')).toBe('AI-attributable acceleration of AI progress reaches 2×');
  });
  it('drops the date prefix from scenario chapter titles', () => {
    expect(shortTitle('Late 2025: The World’s Most Expensive AI')).toBe('The World’s Most Expensive AI');
    expect(shortTitle('March 2027: Algorithmic Breakthroughs')).toBe('Algorithmic Breakthroughs');
    expect(shortTitle('Superhuman coder (SC) reached internally')).toBe('Superhuman coder (SC) reached internally');
  });
  it('formats short signed lags', () => {
    expect(fmtLagShort(-12.04)).toBe('−12.0');
    expect(fmtLagShort(4.6, true)).toBe('≥ +4.6');
    expect(fmtLagShort(null)).toBe('–');
  });
});
