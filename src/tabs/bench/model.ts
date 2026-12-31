/**
 * Models section state, pure: the filter object, the three presets, row filtering and sorting,
 * "best in view", the leaderboard's month-aware pagination and the phone ranking. Both views
 * (leaderboard from leaderboard.json, full matrix from core + scores) filter the same rows
 * (leaderboard.json has every model's metadata); only the cell accessor differs.
 */
import type { Effort, LabGroup, LeaderboardData, Unit } from '../../../shared/types.ts';
import { akaSearch } from '../../lib/aka.ts';
import { addMonths, ANY_DATE, inRange, isDateActive, isRangeActive, matchDate, textMatch, type DateFilterValue, type RangeValue } from '../../lib/filters.ts';
import { dayMonthYear } from '../../lib/format.ts';
import { LAB_META, LAB_NAME } from '../../lib/labs.ts';

export type LbRow = LeaderboardData['models'][number];
export type LbBench = LeaderboardData['benchmarks'][number];
export type Sort = 'newest' | 'oldest' | 'eci' | 'coverage' | 'name';
/** What a view shows in one cell: the value, lab-reported, a new state of the art at release. */
export type ViewCell = { v: number; lab?: boolean; sota?: boolean } | null | undefined;
export type CellAt = (r: LbRow, i: number) => ViewCell;

export interface Filters {
  q: string;
  labs: string[];
  models: string[];
  released: DateFilterValue;
  /** "tier:flagship", "status:restricted", "weights:open"…: OR within a prefix, AND across. */
  types: string[];
  /** "pretrain" | "vector" | "sota" (OR). */
  markers: string[];
  /** Results per model among the visible columns. */
  coverage: RangeValue;
  effort: 'max' | Effort;
  prov: 'any' | 'independent' | 'lab';
  /** Fade every cell that wasn't a new state of the art at release. */
  sotaOnly: boolean;
  sort: Sort;
  /** A column header sort (best first); overrides `sort` until cleared. */
  sortCol: string | null;
}

export const DEFAULTS: Filters = {
  q: '',
  labs: [],
  models: [],
  released: ANY_DATE,
  types: [],
  markers: [],
  coverage: {},
  effort: 'max',
  prov: 'any',
  sotaOnly: false,
  sort: 'newest',
  sortCol: null,
};

/** Column choices for the full matrix (its Columns control). */
export interface MatrixCols {
  groups: string[];
  benches: string[];
  hideEmpty: boolean;
  hideSaturated: boolean;
  density: 'comfortable' | 'compact';
  /** 'recent': groups and columns with the most results among the newest models come first
   *  (columns.ts › orderByRecentData); 'standard': the fixed group order. */
  order: 'recent' | 'standard';
}
export const MX_DEFAULTS: MatrixCols = { groups: [], benches: [], hideEmpty: true, hideSaturated: false, density: 'comfortable', order: 'recent' };

/** Cell-level filters the leaderboard file can't answer: they need scores.json. */
export const needsAllScores = (f: Filters) => f.effort !== 'max' || f.prov !== 'any';

// ── Presets ──────────────────────────────────────────────────────────────────
export type PresetId = 'frontier' | 'open' | 'all';
type RowFields = Pick<Filters, 'labs' | 'models' | 'released' | 'types' | 'markers' | 'coverage'>;
const NO_ROWS: RowFields = { labs: [], models: [], released: ANY_DATE, types: [], markers: [], coverage: {} };

/** "Frontier now" starts on the first of the month three months before the data date
 *  (18 Dec 2026 → 1 Sep 2026). */
export function frontierSince(asOf: string): string {
  const [y, m] = asOf.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - 3, 1)).toISOString().slice(0, 10);
}

export function presetRows(id: PresetId, asOf: string): RowFields {
  if (id === 'frontier') return { ...NO_ROWS, types: ['tier:flagship'], released: { mode: 'after', from: frontierSince(asOf) } };
  if (id === 'open') return { ...NO_ROWS, types: ['weights:open'] };
  return NO_ROWS;
}

/** A preset sets which models are in view; search, sort and the cell filters stay. */
export const applyPreset = (f: Filters, id: PresetId, asOf: string): Filters => ({ ...f, ...presetRows(id, asOf) });
export const initialFilters = (asOf: string): Filters => applyPreset(DEFAULTS, 'frontier', asOf);

/** Release-date shortcuts for the Filters sheet, relative to the data date. */
export function releasedPresets(asOf: string): { label: string; value: DateFilterValue }[] {
  const y = Number(asOf.slice(0, 4));
  return [
    { label: 'Last 3 months', value: { mode: 'after', from: addMonths(asOf, -3) } },
    { label: 'Last 6 months', value: { mode: 'after', from: addMonths(asOf, -6) } },
    { label: 'Last 12 months', value: { mode: 'after', from: addMonths(asOf, -12) } },
    ...[y, y - 1, y - 2].map((n) => ({ label: String(n), value: { mode: 'between', from: `${n}-01-01`, to: `${n}-12-31` } as DateFilterValue })),
    { label: 'Since o1 (Sep 2024)', value: { mode: 'after', from: '2024-09-12' } },
  ];
}

/** From/To inputs → a date filter (either end may be empty). */
export function dateRange(from: string, to: string): DateFilterValue {
  if (from && to) return from <= to ? { mode: 'between', from, to } : { mode: 'between', from: to, to: from };
  if (from) return { mode: 'after', from };
  if (to) return { mode: 'before', to };
  return ANY_DATE;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
export const sameDate = (a: DateFilterValue, b: DateFilterValue) =>
  isDateActive(a) === isDateActive(b) && (!isDateActive(a) || (a.mode === b.mode && (a.from ?? '') === (b.from ?? '') && (a.to ?? '') === (b.to ?? '')));

/** The preset the current row filters equal, if any (its chip shows as pressed). */
export function activePreset(f: Filters, asOf: string): PresetId | null {
  for (const id of ['frontier', 'open', 'all'] as PresetId[]) {
    const p = presetRows(id, asOf);
    if (
      sameSet(f.labs, p.labs) &&
      sameSet(f.models, p.models) &&
      sameSet(f.types, p.types) &&
      sameSet(f.markers, p.markers) &&
      sameDate(f.released, p.released) &&
      isRangeActive(f.coverage) === isRangeActive(p.coverage)
    )
      return id;
  }
  return null;
}

// ── Labels and pills ─────────────────────────────────────────────────────────
export const TYPE_LABEL: Record<string, string> = {
  'tier:flagship': 'Flagships',
  'tier:variant': 'Variants (Pro, Heavy, mini…)',
  'status:released': 'Released',
  'status:restricted': 'Restricted access',
  'status:announced': 'Announced, unreleased',
  'weights:open': 'Open weights',
  'weights:closed': 'Closed weights',
};
export const MARKER_LABEL: Record<string, string> = { pretrain: 'New pre-train', vector: 'Introduced a scaling vector', sota: 'Set a state of the art' };
export const SORT_LABEL: Record<Sort, string> = { newest: 'Newest first', oldest: 'Oldest first', eci: 'ECI, highest first', coverage: 'Most results', name: 'Name A–Z' };
export const PROV_LABEL = { any: 'Any source', independent: 'Independent only', lab: 'Lab-reported only' } as const;

/** Lab name for a row's meta line: the group ("Google"), or the company for Chinese labs ("Zhipu (Z.ai)"). */
export const labLine = (r: { lab: LbRow['lab']; labGroup: LabGroup }) => (r.labGroup === 'china' ? LAB_NAME[r.lab] : LAB_META[r.labGroup].label);

export function releasedLabel(d: DateFilterValue): string {
  if (d.mode === 'after' && d.from) return `Released since ${dayMonthYear(d.from)}`;
  if (d.mode === 'before' && d.to) return `Released up to ${dayMonthYear(d.to)}`;
  if (d.from && d.to) return `Released ${dayMonthYear(d.from)} – ${dayMonthYear(d.to)}`;
  if (d.from) return `Released since ${dayMonthYear(d.from)}`;
  return d.to ? `Released up to ${dayMonthYear(d.to)}` : 'Any release date';
}

export interface PillSpec {
  key: string;
  label: string;
  /** Applying this patch removes the filter. */
  clear: Partial<Filters>;
}

/** One removable pill per active filter (search and sort have their own controls). Its length
 *  is the Filters button's badge. */
export function pillSpecs(f: Filters, modelName: (id: string) => string = (id) => id): PillSpec[] {
  const out: PillSpec[] = [];
  for (const v of f.labs) out.push({ key: `lab:${v}`, label: LAB_META[v as LabGroup]?.label ?? v, clear: { labs: f.labs.filter((x) => x !== v) } });
  for (const v of f.types) out.push({ key: `type:${v}`, label: TYPE_LABEL[v] ?? v, clear: { types: f.types.filter((x) => x !== v) } });
  if (isDateActive(f.released)) out.push({ key: 'released', label: releasedLabel(f.released), clear: { released: ANY_DATE } });
  if (f.models.length) out.push({ key: 'models', label: f.models.length === 1 ? modelName(f.models[0]) : `${f.models.length} models`, clear: { models: [] } });
  for (const v of f.markers) out.push({ key: `marker:${v}`, label: MARKER_LABEL[v] ?? v, clear: { markers: f.markers.filter((x) => x !== v) } });
  if (isRangeActive(f.coverage)) out.push({ key: 'coverage', label: `${f.coverage.min ?? 0}${f.coverage.max !== undefined ? `–${f.coverage.max}` : '+'} results per model`, clear: { coverage: {} } });
  if (f.effort !== 'max') out.push({ key: 'effort', label: `Effort: ${f.effort}`, clear: { effort: 'max' } });
  if (f.prov !== 'any') out.push({ key: 'prov', label: PROV_LABEL[f.prov], clear: { prov: 'any' } });
  if (f.sotaOnly) out.push({ key: 'sotaOnly', label: '★ cells only', clear: { sotaOnly: false } });
  return out;
}

// ── Filtering ────────────────────────────────────────────────────────────────
function matchTypes(r: LbRow, types: string[]): boolean {
  if (!types.length) return true;
  const byPrefix = new Map<string, string[]>();
  for (const t of types) {
    const [g, v] = t.split(':');
    byPrefix.set(g, [...(byPrefix.get(g) ?? []), v]);
  }
  for (const [g, vs] of byPrefix) {
    const val = g === 'tier' ? r.tier : g === 'status' ? r.status : r.openWeights ? 'open' : 'closed';
    if (!vs.includes(val)) return false;
  }
  return true;
}

/** Model-level filters (everything that doesn't look at cells). */
export function matchRow(r: LbRow, f: Filters): boolean {
  return (
    (!f.labs.length || f.labs.includes(r.labGroup)) &&
    (!f.models.length || f.models.includes(r.id)) &&
    matchDate(r.released, f.released) &&
    matchTypes(r, f.types) &&
    textMatch(`${r.name} ${akaSearch(r.aka)} ${LAB_NAME[r.lab]} ${LAB_META[r.labGroup].label} ${r.id}`, f.q)
  );
}

/** Rows passing every filter; `ncols` visible columns are read through `cell` for the
 *  coverage range and the "set a state of the art" marker. */
export function filterRows(rows: LbRow[], f: Filters, ncols: number, cell: CellAt): LbRow[] {
  const cov = isRangeActive(f.coverage);
  const wantSota = f.markers.includes('sota');
  const out: LbRow[] = [];
  for (const r of rows) {
    if (!matchRow(r, f)) continue;
    let n = 0;
    let sota = false;
    if (cov || wantSota)
      for (let i = 0; i < ncols; i++) {
        const c = cell(r, i);
        if (c) {
          n++;
          if (c.sota) sota = true;
        }
      }
    if (cov && !inRange(n, f.coverage)) continue;
    if (f.markers.length && !((f.markers.includes('pretrain') && r.pretrain) || (f.markers.includes('vector') && r.vector) || (wantSota && sota))) continue;
    out.push(r);
  }
  return out;
}

// ── Sorting ──────────────────────────────────────────────────────────────────
const newest = (a: LbRow, b: LbRow) => b.released.localeCompare(a.released) || a.name.localeCompare(b.name);

/**
 * Order rows by `f.sort` (newest first by default), then, when a header was clicked, by that
 * column best-first (lower-is-better columns ascending), blanks last, ties in the base order.
 */
export function orderRows(rows: LbRow[], f: Filters, cols: { key: string; higherIsBetter: boolean }[], cell: CellAt, eci: (r: LbRow) => number | undefined): LbRow[] {
  let cmp = newest;
  if (f.sort === 'oldest') cmp = (a, b) => a.released.localeCompare(b.released) || a.name.localeCompare(b.name);
  else if (f.sort === 'name') cmp = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  else if (f.sort === 'eci') cmp = (a, b) => (eci(b) ?? -Infinity) - (eci(a) ?? -Infinity) || newest(a, b);
  else if (f.sort === 'coverage') {
    const n = new Map(rows.map((r) => [r.id, cols.reduce((k, _, i) => k + (cell(r, i) ? 1 : 0), 0)]));
    cmp = (a, b) => n.get(b.id)! - n.get(a.id)! || newest(a, b);
  }
  const out = [...rows].sort(cmp);
  const i = f.sortCol ? cols.findIndex((c) => c.key === f.sortCol) : -1;
  if (i < 0) return out;
  const hib = cols[i].higherIsBetter;
  const pos = new Map(out.map((r, k) => [r.id, k]));
  return out.sort((a, b) => {
    const va = cell(a, i)?.v;
    const vb = cell(b, i)?.v;
    if (va === undefined || vb === undefined) return va === vb ? pos.get(a.id)! - pos.get(b.id)! : va === undefined ? 1 : -1;
    return (hib ? vb - va : va - vb) || pos.get(a.id)! - pos.get(b.id)!;
  });
}

/** Best value per column among the rows in view ("Bold = best in view"). */
export function bestInView(rows: LbRow[], cols: { higherIsBetter: boolean }[], cell: CellAt): (number | undefined)[] {
  return cols.map((c, i) => {
    let best: number | undefined;
    for (const r of rows) {
      const v = cell(r, i)?.v;
      if (v !== undefined && (best === undefined || (c.higherIsBetter ? v > best : v < best))) best = v;
    }
    return best;
  });
}

// ── Pagination ───────────────────────────────────────────────────────────────
/** Rows the leaderboard shows before "Show more". */
export const PAGE = 16;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface Chunk {
  count: number;
  /** YYYY-MM of the first and last row in the chunk. */
  first: string;
  last: string;
}

/**
 * The next batch after `shown` rows: everything left if it's under 1.5 pages, else a page
 * extended to the end of its last month when rows are in date order (so "Show 7 more from
 * September" never splits a month).
 */
export function nextChunk(rows: { released: string }[], shown: number, byDate: boolean, page = PAGE): Chunk | null {
  const rest = rows.length - shown;
  if (rest <= 0) return null;
  let count = rest <= Math.ceil(page * 1.5) ? rest : page;
  if (byDate && count < rest) {
    const m = rows[shown + count - 1].released.slice(0, 7);
    while (shown + count < rows.length && rows[shown + count].released.slice(0, 7) === m) count++;
  }
  return { count, first: rows[shown].released.slice(0, 7), last: rows[shown + count - 1].released.slice(0, 7) };
}

const monthName = (ym: string, asOf: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]}${ym.slice(0, 4) === asOf.slice(0, 4) ? '' : ` ${ym.slice(0, 4)}`}`;

export function chunkLabel(c: Chunk, sort: Sort | null, asOf: string): string {
  if (sort !== 'newest' && sort !== 'oldest') return `Show ${c.count} more`;
  if (c.first === c.last) return `Show ${c.count} more from ${monthName(c.first, asOf)}`;
  return `Show ${c.count} more, ${sort === 'newest' ? 'back' : 'up'} to ${monthName(c.last, asOf)}`;
}

// ── Phone ranking ────────────────────────────────────────────────────────────
/** Rows with a result in column `i`, best first (ties: newer first). */
export function ranking(rows: LbRow[], i: number, higherIsBetter: boolean, cell: CellAt): { r: LbRow; c: NonNullable<ViewCell> }[] {
  const out: { r: LbRow; c: NonNullable<ViewCell> }[] = [];
  for (const r of rows) {
    const c = cell(r, i);
    if (c) out.push({ r, c });
  }
  return out.sort((a, b) => (higherIsBetter ? b.c.v - a.c.v : a.c.v - b.c.v) || newest(a.r, b.r));
}

/** Rounded axis ends for the phone list's value track (ECI 157.2–174.7 → 155–175). */
export function niceDomain(vals: number[], unit: Unit): [number, number] {
  if (!vals.length) return [0, 1];
  const step = unit === 'pct' ? 10 : 5;
  let lo = Math.floor(Math.min(...vals) / step) * step;
  let hi = Math.ceil(Math.max(...vals) / step) * step;
  if (lo === hi) {
    lo -= step;
    hi += step;
  }
  if (unit === 'pct') {
    lo = Math.max(0, lo);
    hi = Math.min(100, hi);
  }
  return [lo, hi];
}
