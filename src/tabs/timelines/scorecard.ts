// Pure model for the AI 2027 scorecard: the headline sentence, the four vitals and the
// proxy-by-proxy rows. No React, no DOM. Tested in scorecard.test.ts.
import { effectiveStatus } from './filters.ts';
import type { LagSummary, ProxyLag } from './lag.ts';
import { hostOf, proxyLabel } from './text.ts';
import type { Milestone, Proxy } from './types.ts';

/** One decimal, as the vitals show it; |x| < 0.05 rounds to zero ("on schedule"). */
const tenth = (m: number) => Math.round(Math.abs(m) * 10) / 10;

/**
 * The page headline, from the weighted median. Lower-bound proxies can only push the median up
 * (later), so "≥" reads as "at least … behind" or "up to … ahead".
 */
export function headline(s: Pick<LagSummary, 'months' | 'atLeast'>): string {
  if (s.months == null) return 'Not enough evidence yet to grade AI 2027.';
  const r = tenth(s.months);
  if (r === 0) return s.atLeast ? 'Reality is at least on AI 2027’s schedule.' : 'Reality is running on AI 2027’s schedule.';
  const n = `${r.toFixed(1)} ${r === 1 ? 'month' : 'months'}`;
  if (s.months < 0) return `Reality is running ${s.atLeast ? 'up to ' : ''}${n} ahead of AI 2027.`;
  return `Reality is running ${s.atLeast ? 'at least ' : ''}${n} behind AI 2027.`;
}

export interface GradeCounts {
  total: number;
  graded: number;
  hit: number;
  partial: number;
  notYet: number;
  missed: number;
}

/** Milestones the authors (or we) have graded against reality, out of every milestone. */
export function gradeCounts(milestones: Milestone[], now: string): GradeCounts {
  const c: GradeCounts = { total: milestones.length, graded: 0, hit: 0, partial: 0, notYet: 0, missed: 0 };
  for (const m of milestones) {
    const s = effectiveStatus(m, now);
    if (s === 'hit') c.hit++;
    else if (s === 'partial') c.partial++;
    else if (s === 'not-yet') c.notYet++;
    else if (s === 'missed') c.missed++;
    else continue;
    c.graded++;
  }
  return c;
}

export interface NextTest {
  id: string;
  label: string;
  /** Projected date. */
  date: string;
  scenarioDate: string;
}

/** The soonest proxy whose projected date is still ahead: the next thing reality is expected to hit. */
export function nextTest(proxies: Proxy[], lags: ProxyLag[], now: string): NextTest | null {
  let best: NextTest | null = null;
  proxies.forEach((p, i) => {
    const l = lags[i];
    if (!l || l.kind !== 'projected' || !l.endDate || l.endDate < now) return;
    if (!best || l.endDate < best.date) best = { id: p.id, label: proxyLabel(p.name), date: l.endDate, scenarioDate: p.scenarioDate };
  });
  return best;
}

export interface ScoreRow {
  p: Proxy;
  l: ProxyLag;
  label: string;
  /** Where reality's date comes from (the first source that isn't the scenario itself). */
  evidence: string | null;
  /** Counts half in the median. */
  half: boolean;
}

const NOT_EVIDENCE = /(^|\.)ai-2027\.com$|^docs\.google\.com$/;

/** The source to link from the reality date: the first one that isn't AI 2027 or a working spreadsheet. */
export function evidenceUrl(p: Pick<Proxy, 'sources'>): string | null {
  const s = (p.sources ?? []).filter(Boolean);
  return s.find((u) => !NOT_EVIDENCE.test(hostOf(u))) ?? s[0] ?? null;
}

/** Proxies paired with their lags, most ahead first; uncountable ones last. */
export function scoreRows(proxies: Proxy[], lags: ProxyLag[]): ScoreRow[] {
  return proxies
    .map((p, i) => ({ p, l: lags[i], label: proxyLabel(p.name), evidence: evidenceUrl(p), half: p.weight < 1 }))
    .filter((r): r is ScoreRow => !!r.l)
    .sort((a, b) => (a.l.months ?? Infinity) - (b.l.months ?? Infinity) || a.label.localeCompare(b.label));
}

/** Symmetric bar domain in months: at least ±12, one month of headroom past the largest lag. */
export function lagSpan(lags: (number | null)[]): number {
  const m = Math.max(12, ...lags.filter((v): v is number => v != null && Number.isFinite(v)).map((v) => Math.abs(v)));
  return Math.ceil(m) + 1;
}

/** Position of `months` on a −span…+span strip, as a percentage from the left. */
export const lagPct = (months: number, span: number) => 50 + (Math.max(-span, Math.min(span, months)) / span) * 50;

/** A bar from 0 to `months`, as left/width percentages of the strip. */
export function lagBar(months: number, span: number): { left: number; width: number } {
  const x = lagPct(months, span);
  return { left: Math.min(50, x), width: Math.abs(x - 50) };
}

/** Axis ticks for the strip: every 6 months inside the span, plus the zero line. */
export function lagTicks(span: number): number[] {
  const out: number[] = [];
  for (let v = -Math.floor(span / 6) * 6; v <= span; v += 6) out.push(v);
  return out;
}
