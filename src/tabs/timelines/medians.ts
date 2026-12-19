// Pure model for "Authors' own medians": the latest median per forecaster and milestone, and how
// it moved since their previous one. No React, no DOM. Tested in medians.test.ts.
import { isPrincipal, milestoneKey, type MilestoneKey } from './forecasts.ts';
import { monthsBetween } from './lag.ts';
import type { ForecastUpdate } from './types.ts';

/** Columns in takeoff order: automated coder → SAR → TED-AI → ASI. */
export const MEDIAN_ORDER: MilestoneKey[] = ['ac', 'sar', 'tedai', 'asi'];

export interface MedianCell {
  median: string;
  /** When this median was first published (restatements of the same date don't reset it). */
  since: string;
  /** The latest publication that states it. */
  published: string;
  /** The forecaster's previous, different median for the same milestone. */
  prev: string | null;
  /** Signed months from `prev` to `median` (negative = sooner). */
  delta: number | null;
  url: string | null;
  note: string | null;
}

export interface MedianRow {
  forecaster: string;
  cells: Partial<Record<MilestoneKey, MedianCell>>;
  /** Latest publication date across the row. */
  latest: string;
}

export interface MedianMatrix {
  keys: MilestoneKey[];
  rows: MedianRow[];
  /** Per column: the date most of its current medians date from (the latest forecast round). */
  round: Partial<Record<MilestoneKey, string>>;
  /** Forecasters left out because nothing of theirs is recent (see `staleMonths`). */
  stale: string[];
}

function cellOf(history: ForecastUpdate[]): MedianCell {
  const h = [...history].sort((a, b) => a.published.localeCompare(b.published));
  const last = h[h.length - 1];
  // Walk back over restatements of the same median to find when it was first published.
  let i = h.length - 1;
  while (i > 0 && h[i - 1].median === last.median) i--;
  const prev = i > 0 ? h[i - 1].median : null;
  return {
    median: last.median,
    since: h[i].published,
    published: last.published,
    prev,
    delta: prev ? monthsBetween(prev, last.median) : null,
    url: last.url ?? h[i].url ?? null,
    note: last.note ?? null,
  };
}

/** Most common value; ties go to the latest. */
function mode(xs: string[]): string | undefined {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0];
}

/**
 * Forecaster × milestone matrix of current medians. Only the four charted milestones count
 * (automated coder, SAR, TED-AI, ASI). Forecasters with nothing published in the last
 * `staleMonths` are listed in `stale` instead of getting a row.
 */
export function medianMatrix(updates: ForecastUpdate[], now: string, staleMonths = 12): MedianMatrix {
  const by = new Map<string, Map<MilestoneKey, ForecastUpdate[]>>();
  for (const u of updates) {
    const k = milestoneKey(u.milestone);
    if (!k) continue;
    const m = by.get(u.forecaster) ?? by.set(u.forecaster, new Map()).get(u.forecaster)!;
    (m.get(k) ?? m.set(k, []).get(k)!).push(u);
  }
  const rows: MedianRow[] = [];
  const stale: string[] = [];
  for (const [forecaster, hist] of by) {
    const cells: MedianRow['cells'] = {};
    for (const [k, h] of hist) cells[k] = cellOf(h);
    const latest = Object.values(cells).reduce((a, c) => (c!.published > a ? c!.published : a), '');
    if (monthsBetween(latest, now) > staleMonths) stale.push(forecaster);
    else rows.push({ forecaster, cells, latest });
  }
  rows.sort((a, b) => Number(isPrincipal(b.forecaster)) - Number(isPrincipal(a.forecaster)) || b.latest.localeCompare(a.latest) || a.forecaster.localeCompare(b.forecaster));
  const keys = MEDIAN_ORDER.filter((k) => rows.some((r) => r.cells[k]));
  const round: MedianMatrix['round'] = {};
  for (const k of keys) round[k] = mode(rows.flatMap((r) => (r.cells[k] ? [r.cells[k]!.since] : [])));
  return { keys, rows, round, stale: stale.sort() };
}

/** "19 mo sooner" / "6 mo later" / "unchanged"; null when there's nothing to compare. */
export function moveText(delta: number | null): string | null {
  if (delta == null || !Number.isFinite(delta)) return null;
  const n = Math.round(Math.abs(delta));
  if (n === 0) return 'unchanged';
  return `${n} mo ${delta < 0 ? 'sooner' : 'later'}`;
}

/**
 * The authors' own pace estimate: the latest entry with a percentage, plus anything newer
 * that only adds a note.
 */
export interface PaceEntry {
  published: string;
  pacePct: number | null;
  note: string | null;
  url: string | null;
}
export function paceEstimate(raw: unknown): { latest: PaceEntry; newer: PaceEntry[] } | null {
  if (!Array.isArray(raw)) return null;
  const xs: PaceEntry[] = raw
    .map((r) => {
      const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
      const published = typeof o.published === 'string' ? o.published.slice(0, 10) : null;
      if (!published) return null;
      return {
        published,
        pacePct: typeof o.pacePct === 'number' && Number.isFinite(o.pacePct) ? o.pacePct : null,
        note: typeof o.note === 'string' && o.note.trim() ? o.note.trim() : null,
        url: typeof o.url === 'string' && o.url.trim() ? o.url.trim() : null,
      };
    })
    .filter((x): x is PaceEntry => x !== null)
    .sort((a, b) => a.published.localeCompare(b.published));
  const withPct = xs.filter((x) => x.pacePct != null);
  const latest = withPct[withPct.length - 1];
  if (!latest) return null;
  return { latest, newer: xs.filter((x) => x.published > latest.published) };
}
