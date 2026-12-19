// Pure text helpers for the Forecasts section (no React, no DOM). Tested in scorecard.test.ts.
import { fmtFlop, fmtUsd, monthYear } from '../../lib/format.ts';

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const DATE_PREFIX = new RegExp(`^((early|mid|late)\\s+)?((${MONTHS})\\s+)?\\d{4}:\\s*`, 'i');

/** "March 2027: Algorithmic Breakthroughs" → "Algorithmic Breakthroughs" (the date is shown separately). */
export function shortTitle(title: string): string {
  return title.replace(DATE_PREFIX, '').trim();
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };

/**
 * Display name for a proxy: drop parenthetical asides (they live in the detail sheet), write
 * exponents as superscripts and multipliers with a real ×.
 * "First ~10^27 FLOP training run" → "First ~10²⁷ FLOP training run".
 */
export function proxyLabel(name: string): string {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\^(-?\d+)/g, (_, d: string) => [...d].map((c) => SUP[c] ?? c).join(''))
    .replace(/(\d)x\b/g, '$1×')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Scenario dates carry a precision; say it the way the scenario does ("Late 2025", "Mar 2027"). */
export function fmtScenarioDate(date: string, precision?: string | null): string {
  const [y, m] = date.split('-').map(Number);
  if (precision === 'year') return String(y);
  if (precision === 'quarter') {
    // Early / Mid / Late windows are dated at their final month (Apr, Aug, Dec).
    const w = m <= 4 ? 'Early' : m <= 8 ? 'Mid' : 'Late';
    return `${w} ${y}`;
  }
  if (precision === 'half') return `${m <= 6 ? 'H1' : 'H2'} ${y}`;
  return monthYear(date);
}

const METRIC_LABEL: Record<string, string> = {
  osworld: 'OSWorld',
  sweBenchVerified: 'SWE-bench Verified',
  revenueAnnualized: 'Annualized revenue',
  revenueAnnual: 'Annual revenue',
  valuation: 'Valuation',
  trainingFlop: 'Training compute',
  rdMultiplier: 'AI R&D multiplier',
  leadMonths: 'Lead over rivals',
  frontierLagMonths: 'China lag',
};
export const metricLabel = (m: string) =>
  METRIC_LABEL[m] ??
  m
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\bai\b/gi, 'AI')
    .replace(/^./, (c) => c.toUpperCase());

/** Formats a scenario claim by what its metric name says it measures. */
export function fmtClaim(metric: string, value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value == null ? '–' : String(value);
  const m = metric.toLowerCase();
  if (/revenue|valuation|capex|cost|spending/.test(m)) return fmtUsd(value);
  if (/flop/.test(m)) return `${fmtFlop(value)} FLOP`;
  if (/multiplier|reduction|advantage|speedmultiple/.test(m)) return `${value.toLocaleString()}×`;
  if (/share|pct|osworld|swebench|mostimportant/.test(m)) return `${value}%`;
  if (/months/.test(m)) return `${value} mo`;
  if (/gw$/.test(m)) return `${value} GW`;
  if (/approval/.test(m)) return `${value > 0 ? '+' : ''}${value} net`;
  return value.toLocaleString();
}

/** "https://www.epoch.ai/data" → "epoch.ai". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Signed lag for table cells and bars: "−12.0", "+0.5", "≥ +4.6" (real minus sign, no unit). */
export function fmtLagShort(months: number | null, atLeast = false): string {
  if (months == null || !Number.isFinite(months)) return '–';
  const r = Number(months.toFixed(1));
  const sign = r > 0 ? '+' : r < 0 ? '−' : '±';
  return `${atLeast ? '≥ ' : ''}${sign}${Math.abs(r).toFixed(1)}`;
}
