/**
 * Frontier statistics that more than one view states, computed one way so the site gives one
 * number for each: lead changes over the last six months (Now's "frontier, by lab" and Trends ›
 * Capability) and a frontier's doubling time since 2024 (Now's METR vital, built into
 * overview.json, and Trends' METR callout). Pure: no React, no DOM; the overview builder
 * (scripts/lib/first-paint.ts) imports it.
 */
import type { LabGroup } from '../../shared/types.ts';
import { fitPoints } from './fit.ts';
import { dayMonth, dayMonthYear, toTime, yearFrac } from './format.ts';
import { LAB_GROUPS } from './labs.ts';

/** Lead changes are counted over this many calendar months, ending at the data's date. */
export const LEAD_WINDOW_MONTHS = 6;

/** The same calendar day `n` months before `iso`, clamped to the month's length: 2026-12-18 → 2026-06-18. */
export function monthsBefore(iso: string, n: number): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7)) - 1 - n;
  const d = Number(iso.slice(8, 10)) || 1;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

export interface LeadWindow {
  /** First day counted (ISO). */
  since: string;
  /** "in the last 6 months (since 18 Jun)"; "in the 6 months to 3 Oct 2025 (since 3 Apr 2025)" when it ends before `asOf`. */
  text: string;
}

/** The lead-change window ending at `end` (the data's date, or an earlier date-filter bound). */
export function leadWindow(end: string, asOf: string, months = LEAD_WINDOW_MONTHS): LeadWindow {
  const since = monthsBefore(end, months);
  const d = (iso: string) => (iso.slice(0, 4) === asOf.slice(0, 4) ? dayMonth(iso) : dayMonthYear(iso));
  return { since, text: end >= asOf ? `in the last ${months} months (since ${d(since)})` : `in the ${months} months to ${d(end)} (since ${d(since)})` };
}

export interface LeadChanges<T> {
  /** Frontier steps on or after `since` that took the lead from another lab, oldest first. */
  changes: T[];
  /** Labs on either side of those changes, in lab order. */
  labs: LabGroup[];
  /** The step where the current leader took the lead (the first of its latest run of steps). */
  holder: T | undefined;
}

/**
 * Changes of the overall lead on or after `since`. `front` is the overall best-so-far frontier,
 * oldest first (one entry each time the best score rises); a step counts when its lab differs
 * from the step before it. Ties keep the incumbent, because a tie never makes a new step.
 */
export function leadChanges<T extends { date: string; g: LabGroup }>(front: T[], since: string): LeadChanges<T> {
  const from = toTime(since);
  const changes: T[] = [];
  const labs = new Set<LabGroup>();
  for (let i = 1; i < front.length; i++) {
    const s = front[i];
    if (toTime(s.date) < from || s.g === front[i - 1].g) continue;
    changes.push(s);
    labs.add(s.g).add(front[i - 1].g);
  }
  let k = front.length - 1;
  while (k > 0 && front[k - 1].g === front[k].g) k--;
  return { changes, labs: [...LAB_GROUPS, 'other' as const].filter((g) => labs.has(g)), holder: front[k] };
}

/** Start of the doubling-time fit (METR's own "2024 on" trend). Now and Trends both fit from here. */
export const DOUBLING_FROM = '2024-01-01';

/**
 * A frontier's doubling time in months: an exponential least-squares fit (x in fractional
 * years) to its steps on or after `from`. Null with fewer than three steps or no growth.
 */
export function frontierDoubling<T extends { date: string }>(front: T[], y: (p: T) => number, from = DOUBLING_FROM): { months: number; used: T[] } | null {
  const start = toTime(from);
  const used = front.filter((p) => toTime(p.date) >= start && y(p) > 0);
  const fit = fitPoints(
    used.map((p) => ({ x: yearFrac(p.date), y: y(p) })),
    'exponential',
  );
  if (!fit || fit.kind !== 'exponential' || !(fit.rate > 0)) return null;
  return { months: fit.doublingTime * 12, used };
}
