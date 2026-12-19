import { describe, expect, it } from 'vitest';
import type { ChangeEvent, OverviewData, WatchItem } from '../../../shared/types.ts';
import { changeSentence, fmtHorizon, fmtLag, headline, lagPhrase, lagStatus, lede, longDate, watchRow, when } from './copy.ts';
import { leadChanges, leadWindow } from '../../lib/frontierStats.ts';
import { allSteps, frontierReached, monthsBetween, niceRange, overallFrontier, spreadLabels, stepAt } from './frontier.ts';
import { CENTER, nearestDot, orbitAngle, orbitLayout, ORBITS, rotated, tickDash, type OrbitItem } from './orbit.ts';

const overview = (patch: Partial<OverviewData> = {}, vitals: Partial<OverviewData['vitals']> = {}): OverviewData => ({
  generatedAt: '2026-12-18T00:00:00Z',
  asOf: '2026-12-18',
  vitals: {
    eci: { value: 174.7, low: 171, high: 178.9, model: 'GPT-6.3 Astra', labGroup: 'openai', date: '2026-12-11', delta12m: 17.3 },
    metr: null,
    lag: { months: -1.05, atLeast: false, counted: 12, total: 12, reached: 10 },
    asi: { achieved: 3, partial: 34, none: 13, total: 50 },
    ...vitals,
  },
  agi: { value: 100, lastUpdate: '2026-12-01', history: [['2026-09-01', 99], ['2026-12-01', 100]] },
  asi: [],
  frontierByLab: {},
  leaders: [],
  changes: [],
  watch: [],
  ...patch,
});

describe('headline and lede', () => {
  it('reads like the mockup when the countdown is done and the frontier still rises', () => {
    const o = overview();
    expect(headline(o)).toBe('The countdown is done. The curve isn’t.');
    expect(lede(o)).toBe(
      'Dr Alan D. Thompson’s conservative AGI countdown reached 100% in December. Since then GPT-6.3 Astra took the lead on Epoch’s Capabilities Index, and reality is running about a month ahead of the AI 2027 scenario.',
    );
  });
  it('only states what the data supports', () => {
    expect(headline(overview({ agi: { value: 96, lastUpdate: '2025-11-01', history: [['2025-11-01', 96]] } }))).toBe('The countdown is at 96%. The curve keeps climbing.');
    const flat = overview({}, { eci: { value: 150, low: 148, high: 152, model: 'M', labGroup: 'google', date: '2026-06-01', delta12m: 0 } });
    expect(headline(flat)).toBe('The countdown is done.');
    expect(lede(flat)).toContain('M leads Epoch’s Capabilities Index at 150.0');
    expect(headline(overview({ agi: null }, { eci: null }))).toBe('Where are we on the road to AGI?');
    expect(lede(overview({ agi: null }, { eci: null }))).toBe('Reality is running about a month ahead of the AI 2027 scenario.');
  });
  it('puts the year on months outside the build year', () => {
    const o = overview({ agi: { value: 100, lastUpdate: '2025-12-01', history: [['2025-12-01', 100]] } });
    expect(lede(o)).toContain('reached 100% in December 2025.');
  });
});

describe('formats', () => {
  it('formats the lag, the horizon and dates the mockup way', () => {
    expect(fmtLag(-1.05)).toBe('−1.1 mo');
    expect(fmtLag(4.6, true)).toBe('≥ +4.6 mo');
    expect(fmtLag(0.01)).toBe('±0.0 mo');
    expect(fmtHorizon(1044.8)).toBe('17 h');
    expect(fmtHorizon(270)).toBe('4.5 h');
    expect(fmtHorizon(45)).toBe('45 min');
    expect(fmtHorizon(60 * 24 * 3.2)).toBe('3.2 d');
    expect(longDate('2026-12-18')).toBe('Friday 18 December 2026');
    expect(when('2026-12-11', '2026-12-18')).toBe('11 Dec');
    expect(when('2025-12-11', '2026-12-18')).toBe('11 Dec 2025');
    expect(when('2026-04-07', '2026-12-18', 'month')).toBe('Apr');
  });
  it('describes the lag in words', () => {
    expect(lagPhrase(-1.05)).toBe('about a month ahead of');
    expect(lagPhrase(3.4)).toBe('about 3 months behind');
    expect(lagPhrase(0.2)).toBe('roughly on pace with');
    expect(lagPhrase(4.6, true)).toBe('at least 5 months behind');
    expect(lagStatus(-1.05)).toEqual({ lead: 'Reality slightly', word: 'ahead' });
    expect(lagStatus(3)).toEqual({ lead: 'Reality', word: 'behind' });
  });
});

describe('changeSentence', () => {
  const ev = (kind: ChangeEvent['kind'], title: string, summary?: string, extra: Partial<ChangeEvent> = {}): ChangeEvent => ({ date: '2026-12-11', precision: 'day', kind, title, summary, ...extra });
  it('turns release summaries into sentence tails', () => {
    expect(changeSentence(ev('release', 'GPT-6.3 Astra', 'Takes the ECI lead at 174.7.'))).toEqual({ bold: 'GPT-6.3 Astra', post: ' takes the ECI lead at 174.7.' });
    expect(changeSentence(ev('release', 'Gemini 4 Neon', 'ECI 170.5, Google’s best so far.'))).toEqual({ bold: 'Gemini 4 Neon', post: ' reaches ECI 170.5, Google’s best so far.' });
    expect(changeSentence(ev('release', 'Grok 5', 'ECI 160.2.'))).toEqual({ bold: 'Grok 5', post: ' lands at ECI 160.2.' });
    expect(changeSentence(ev('release', 'Gemini Helium', 'No ECI score yet.', { labGroup: 'google' }))).toEqual({ pre: 'Google ships ', bold: 'Gemini Helium', post: '. No ECI score yet.' });
    expect(changeSentence(ev('release', 'Kimi K4', 'No ECI score yet.', { labGroup: 'china' }))).toEqual({ bold: 'Kimi K4', post: ' ships. No ECI score yet.' });
  });
  it('words countdown, proxy, evidence and unknown shapes', () => {
    expect(changeSentence(ev('countdown', 'AGI countdown 100%', 'Frontier models.'))).toEqual({ pre: 'Alan moves the AGI countdown to ', bold: '100%', post: '.', detail: 'Frontier models.' });
    expect(changeSentence(ev('forecast', 'Leading AI company valuation', 'AI 2027 proxy reached 0.4 months ahead of the scenario.'))).toEqual({
      pre: 'AI 2027 proxy ',
      bold: 'Leading AI company valuation',
      post: ' reached 0.4 months ahead of the scenario.',
    });
    expect(changeSentence(ev('breakthrough', 'A long headline', 'Biology.'))).toEqual({ main: 'A long headline', post: '.', detail: 'Biology.' });
    expect(changeSentence(ev('asi', 'Cut headline…', 'ASI checklist: New discovery.')).post).toBe('');
    expect(changeSentence(ev('release', 'X', 'Something new.'))).toEqual({ bold: 'X', post: '.', detail: 'Something new.' });
  });
});

describe('watchRow', () => {
  const w = (x: Partial<WatchItem>): WatchItem => ({ id: 'x', kind: 'projected', label: 'L', source: 'AI 2027', ...x });
  it('matches the mockup lines', () => {
    expect(watchRow(w({ label: 'Superhuman coder', date: '2027-03-16', scenarioDate: '2027-03-01', lagMonths: 0.5 }))).toEqual({
      label: 'Superhuman coder · AI 2027',
      head: 'Projected 16 Mar 2027',
      note: 'Scenario says Mar 2027, so +0.5 mo behind',
    });
    expect(watchRow(w({ kind: 'medians', label: 'Automated coder', source: 'Authors’ medians', from: '2027-11-01', to: '2030-01-01', forecasters: ['Daniel Kokotajlo', 'Eli Lifland'], published: '2026-08-16' }))).toEqual({
      label: 'Automated coder · authors’ medians',
      head: 'Nov 2027 to Jan 2030',
      note: 'Kokotajlo to Lifland, as of 16 Aug 2026',
    });
    expect(watchRow(w({ kind: 'overdue', label: 'China wakes up (CCP centralizes AI labs and compute)', scenarioDate: '2026-08-01', lagMonths: 4.6, atLeast: true }))).toEqual({
      label: 'China wakes up · AI 2027, Aug 2026',
      head: 'Not yet',
      note: 'At least 4.6 months late',
    });
    expect(watchRow(w({ kind: 'forecast', label: 'Longevity escape velocity', source: 'Metaculus', date: '2053-04-17', from: '2038-10-30', to: '2091-11-25', forecasters: 149 }))).toEqual({
      label: 'Longevity escape velocity · Metaculus',
      head: 'Median Apr 2053',
      note: '149 forecasters · middle half Oct 2038 to Nov 2091',
    });
  });
});

describe('orbit layout', () => {
  const items: OrbitItem[] = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, label: `#${i + 1}`, status: i < 3 ? 'achieved' : 'partial', phase: i < 21 ? 1 : i < 32 ? 2 : 3 }));
  const dots = orbitLayout(items);
  it('puts every item on its phase orbit, evenly spaced, first near 12 o’clock', () => {
    expect(dots).toHaveLength(50);
    for (const d of dots) expect(Math.hypot(d.x - CENTER, d.y - CENTER)).toBeCloseTo(ORBITS[d.phase].r, 1);
    expect(dots[0]).toMatchObject({ id: 1, x: 240, y: 90 });
    expect(dots[1].angle).toBeCloseTo(360 / 21);
    const p2 = dots.filter((d) => d.phase === 2);
    expect(p2[0].angle).toBeCloseTo(360 / 11 / 2);
  });
  it('rotates and hit-tests with the orbit turn', () => {
    const still = { 1: 0, 2: 0, 3: 0 } as const;
    expect(nearestDot(dots, still, 241, 92, 20)?.id).toBe(1);
    expect(nearestDot(dots, still, 240, 240, 20)).toBeNull();
    // Turn phase 1 by a quarter: dot 1 moves from 12 to 3 o'clock.
    const p = rotated(dots[0], 90);
    expect(p.x).toBeCloseTo(390);
    expect(p.y).toBeCloseTo(240);
    expect(nearestDot(dots, { 1: 90, 2: 0, 3: 0 }, 388, 241, 12)?.id).toBe(1);
  });
  it('derives each orbit’s angle from the animation clock', () => {
    expect(orbitAngle(1, 0)).toBe(0);
    expect(orbitAngle(1, (ORBITS[1].period * 1000) / 4)).toBeCloseTo(90);
    expect(orbitAngle(2, (ORBITS[2].period * 1000) / 4)).toBeCloseTo(-90);
    expect(orbitAngle(3, ORBITS[3].period * 1000 * 2.5)).toBeCloseTo(180);
  });
  it('draws ticks as a dash pattern', () => {
    const { dasharray } = tickDash(127, 100);
    const [on, off] = dasharray.split(' ').map(Number);
    expect((on + off) * 100).toBeCloseTo(2 * Math.PI * 127, 0);
  });
});

describe('frontier by lab', () => {
  const byLab: OverviewData['frontierByLab'] = {
    openai: [
      ['2026-04-23', 162.8, 'GPT-5.5 Pro'],
      ['2026-09-03', 169.1, 'GPT-6 Astra'],
      ['2026-12-11', 174.7, 'GPT-6.3 Astra'],
    ],
    anthropic: [
      ['2026-06-09', 164, 'Claude Fable 5'],
      ['2026-11-09', 172.5, 'Claude Fable 5.2'],
    ],
    china: [['2026-10-23', 161.1, 'Kimi K3.1 Pro']],
  };
  const steps = allSteps(byLab);
  it('rebuilds the overall frontier and counts changes of hands', () => {
    const front = overallFrontier(steps);
    expect(front.map((s) => s.eci)).toEqual([162.8, 164, 169.1, 172.5, 174.7]);
    // The last 6 months from 18 Dec start on 18 Jun, so Claude Fable 5 (9 Jun) is outside.
    const win = leadWindow('2026-12-18', '2026-12-18');
    expect(win).toEqual({ since: '2026-06-18', text: 'in the last 6 months (since 18 Jun)' });
    const lead = leadChanges(front, win.since);
    expect(lead.changes.map((s) => s.name)).toEqual(['GPT-6 Astra', 'Claude Fable 5.2', 'GPT-6.3 Astra']);
    expect(lead.labs).toEqual(['openai', 'anthropic']);
    expect(lead.holder?.name).toBe('GPT-6.3 Astra');
    expect(leadChanges(front, '2026-06-01').changes).toHaveLength(4);
    expect(leadChanges(front, '2026-12-12').changes).toHaveLength(0);
  });
  it('finds when the frontier first reached a value', () => {
    const hit = frontierReached(steps, 161.1)!;
    expect(hit.date).toBe('2026-04-23');
    expect(Math.round(monthsBetween(hit.date, '2026-10-23'))).toBe(6);
  });
  it('reads a step series at a date', () => {
    expect(stepAt(byLab.openai, '2026-09-02')?.[1]).toBe(162.8);
    expect(stepAt(byLab.openai, '2026-09-03')?.[1]).toBe(169.1);
    expect(stepAt(byLab.china, '2026-01-01')).toBeUndefined();
  });
  it('picks a tidy range and spreads end labels apart', () => {
    expect(niceRange(121.6, 174.7)).toEqual([120, 180]);
    expect(spreadLabels([10, 12, 40], 17, 0, 100)).toEqual([10, 27, 44]);
    expect(spreadLabels([95, 96], 17, 0, 100)).toEqual([83, 100]);
    const ys = spreadLabels([50, 20, 21, 22], 17, 0, 200);
    expect(ys[1]).toBe(20);
    expect([...ys].sort((a, b) => a - b).every((y, i, a) => i === 0 || y - a[i - 1] >= 17)).toBe(true);
  });
});
