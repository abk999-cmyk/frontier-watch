// The Log section's merged feed (pure, no React).
//
// One chronological stream, newest first, built from four sources:
//   - Alan's AGI countdown log (agi.log): countdown readings ("moves") and notes
//   - Alan's ASI evidence log (asi.log)
//   - the curated breakthroughs file (breakthroughs.json), graded for significance,
//     verification and autonomy
//   - Alan's AI discoveries table (asi.discoveries), already folded into the curated rows
//     that reference it (`alanRef`, see discoveriesModel.ts)
//
// De-duplication: an ASI evidence entry that reports the same event as a curated
// breakthrough (same source URL, within a month, and a one-to-one match) is folded into the
// breakthrough row, which then carries both kinds, the indicator changes and Alan's wording.
// Countdown entries are never folded: a countdown move is its own event.
//
// Everything a filter needs is precomputed once per entry (facet values, a lower-cased search
// haystack), so filtering ~550 entries is a linear scan of cheap checks.

import type { AgiData, AsiData, LabGroup } from '../../../shared/types.ts';
import { addMonths, inRange, isDateActive, isRangeActive, matchAny, matchDate, textMatch, type DateFilterValue, type RangeValue } from '../../lib/filters.ts';
import { dayMonth, dayMonthYear, monthYear } from '../../lib/format.ts';
import { buildDiscoveries, facetValues, TIER_NAMES, type Discovery } from './discoveriesModel.ts';
import { buildFeed, LAB_BY_KEY, normHost, type FeedEntry, type FeedLink, type IndicatorRef } from './feedModel.ts';

/* ───────────────────────────── kinds + sources ───────────────────────────── */

export type LogKind = 'countdown' | 'note' | 'asi' | 'breakthrough';
export const KIND_ORDER: LogKind[] = ['countdown', 'note', 'asi', 'breakthrough'];
export const KIND_LABEL: Record<LogKind, string> = { countdown: 'Countdown', note: 'Countdown note', asi: 'ASI evidence', breakthrough: 'Breakthrough' };
/** Within one date: countdown readings first, then ASI evidence, breakthroughs, notes. */
const KIND_RANK: Record<LogKind, number> = { countdown: 0, asi: 1, breakthrough: 2, note: 3 };

export type LogSource = 'agi' | 'asi' | 'curated' | 'alan-disc';
export const SOURCE_ORDER: LogSource[] = ['agi', 'asi', 'curated', 'alan-disc'];
export const SOURCE_LABEL: Record<LogSource, string> = {
  agi: 'Alan’s countdown log',
  asi: 'Alan’s ASI evidence log',
  curated: 'Curated breakthroughs',
  'alan-disc': 'Alan’s discoveries list',
};

/* ───────────────────────────── entries ───────────────────────────── */

/** Facets whose values are precomputed per entry (one entry can carry several values). */
export const LIST_KEYS = ['kinds', 'labs', 'domains', 'fields', 'verifs', 'autonomies', 'orgs', 'models', 'tags', 'problems', 'hosts', 'sources'] as const;
export type ListKey = (typeof LIST_KEYS)[number];
/** Indicator-level facets: all of them must hold for the SAME indicator of an entry. */
export const IND_KEYS = ['indicators', 'phases', 'statuses', 'itypes'] as const;
export type IndKey = (typeof IND_KEYS)[number];

export interface LogEntry {
  id: string;
  /** The row's kind (its mark and label). */
  kind: LogKind;
  /** Every kind the row stands for (a folded breakthrough is also ASI evidence). */
  kinds: LogKind[];
  sources: LogSource[];
  /** ISO YYYY-MM-DD, or '' when the source has no usable date (sorted last). */
  date: string;
  /** Alan logs by month; the curated file is mostly day-precise. */
  precision: 'day' | 'month' | 'year';
  /** YYYY-MM, or '' when undated. */
  month: string;
  title: string;
  summary: string;
  links: FeedLink[];
  /** Lab/company keys (feedModel LAB_DEFS) mentioned or credited. */
  labs: string[];
  /** The five lab groups among `labs`, for the row's colour + shape marks. */
  groups: LabGroup[];
  /** Countdown readings only. */
  pct: number | null;
  prevPct: number | null;
  delta: number | null;
  /** ASI evidence (own or folded). */
  indicators: IndicatorRef[];
  asiChange: 'status' | 'evidence' | null;
  /** Countdown rose, or an ASI indicator changed status (first evidence / achieved). */
  moved: boolean;
  /** Breakthrough rows: the graded record. */
  disc: Discovery | null;
  /** Breakthrough rows that absorbed an ASI evidence entry: Alan's wording of it. */
  alanLog: { date: string; title: string; summary: string } | null;
  /** Facet values. */
  fv: Record<ListKey, string[]>;
  /** Lower-cased haystack for search. */
  search: string;
  /** 0 = newest. */
  rank: number;
}

const uniq = <T>(xs: T[]) => [...new Set(xs)];

/** The five lab groups behind a set of lab keys (in LAB_DEFS order; "other" dropped). */
export function groupsOf(labs: string[]): LabGroup[] {
  return uniq(labs.map((k) => LAB_BY_KEY.get(k)?.group).filter((g): g is LabGroup => !!g && g !== 'other'));
}

/* ───────────────────────────── de-duplication ───────────────────────────── */

const DROP_PARAM = /^(utm_\w+|ref|ref_src|s|t|si|source)$/i;

/**
 * Identity of a link for de-duplication: host without www (mirrors merged), the exact path
 * without a trailing slash, and the query minus tracking parameters. A bare homepage
 * identifies nothing, so it returns null.
 */
export function urlKey(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const path = u.pathname.replace(/\/+$/, '');
  if (!path) return null;
  const params = [...u.searchParams].filter(([k]) => !DROP_PARAM.test(k));
  return `${normHost(url)}${path}${params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}` : ''}`;
}

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
/** How far apart (in months) an ASI log entry and a breakthrough may be and still be one event. */
export const MERGE_WINDOW_MONTHS = 1;

/**
 * Which ASI evidence entries report the same event as a curated breakthrough. Returns
 * ASI entry id → discovery id. Deliberately conservative:
 *  - the breakthrough's source URL must be one of the entry's links (exact path),
 *  - the dates must be within MERGE_WINDOW_MONTHS (Alan logs by month, sometimes late),
 *  - the entry's first link that matches anything must match exactly one breakthrough
 *    (a roundup citing several results is not one event),
 *  - and no other ASI entry may claim the same breakthrough.
 */
export function matchAsiToDiscoveries(asi: Pick<FeedEntry, 'id' | 'date' | 'links'>[], discs: Pick<Discovery, 'id' | 'date' | 'url'>[]): Map<string, string> {
  const byUrl = new Map<string, Pick<Discovery, 'id' | 'date' | 'url'>[]>();
  for (const d of discs) {
    const k = urlKey(d.url);
    if (!k || !d.date) continue;
    const list = byUrl.get(k);
    if (list) list.push(d);
    else byUrl.set(k, [d]);
  }
  const claims = new Map<string, string>();
  const claimed = new Map<string, number>();
  for (const e of asi) {
    if (!/^\d{4}-\d{2}/.test(e.date ?? '')) continue;
    for (const l of e.links ?? []) {
      const k = urlKey(l.url);
      if (!k) continue;
      const near = (byUrl.get(k) ?? []).filter((d) => Math.abs(monthIndex(d.date!) - monthIndex(e.date)) <= MERGE_WINDOW_MONTHS);
      if (!near.length) continue;
      if (near.length === 1) {
        claims.set(e.id, near[0].id);
        claimed.set(near[0].id, (claimed.get(near[0].id) ?? 0) + 1);
      }
      break;
    }
  }
  for (const [a, d] of claims) if ((claimed.get(d) ?? 0) > 1) claims.delete(a);
  return claims;
}

/* ───────────────────────────── build ───────────────────────────── */

type Draft = Omit<LogEntry, 'rank'> & { seq: number };

const NO_FV = (): Record<ListKey, string[]> => ({ kinds: [], labs: [], domains: [], fields: [], verifs: [], autonomies: [], orgs: [], models: [], tags: [], problems: [], hosts: [], sources: [] });

function fromFeed(e: FeedEntry): Draft {
  const kind: LogKind = e.source === 'agi' ? (e.type === 'agi-pct' ? 'countdown' : 'note') : 'asi';
  const fv = NO_FV();
  fv.kinds = [kind];
  fv.labs = e.labs;
  fv.hosts = e.hosts;
  fv.sources = [e.source];
  return {
    id: e.id,
    kind,
    kinds: [kind],
    sources: [e.source],
    date: e.date,
    precision: 'month',
    month: e.month,
    title: e.title,
    summary: e.summary,
    links: e.links,
    labs: e.labs,
    groups: groupsOf(e.labs),
    pct: e.pct,
    prevPct: e.prevPct,
    delta: e.delta,
    indicators: e.indicators,
    asiChange: e.asiChange,
    moved: e.moved,
    disc: null,
    alanLog: null,
    fv,
    search: `${e.search} ${KIND_LABEL[kind].toLowerCase()}`,
    seq: e.order,
  };
}

function fromDiscovery(d: Discovery, m: FeedEntry | null, i: number): Draft {
  const links: FeedLink[] = [];
  const seen = new Set<string>();
  const add = (label: string, url: string | null | undefined) => {
    if (!url) return;
    const k = urlKey(url) ?? url;
    if (seen.has(k)) return;
    seen.add(k);
    links.push({ label, url, host: normHost(url) });
  };
  add('Source', d.url);
  for (const r of d.alan) add(`Alan’s list #${r.n}`, r.url);
  for (const l of m?.links ?? []) add(l.label, l.url);

  const kinds: LogKind[] = m ? ['breakthrough', 'asi'] : ['breakthrough'];
  const sources: LogSource[] = [...(d.source !== 'alan' ? (['curated'] as const) : []), ...(d.source !== 'curated' ? (['alan-disc'] as const) : []), ...(m ? (['asi'] as const) : [])];
  const labs = uniq([...d.labs, ...(m?.labs ?? [])]);
  const fv = NO_FV();
  fv.kinds = kinds;
  fv.labs = labs;
  fv.hosts = uniq(links.map((l) => l.host).filter(Boolean));
  fv.sources = sources;
  for (const k of ['domains', 'fields', 'verifs', 'autonomies', 'orgs', 'models', 'tags', 'problems'] as const) fv[k] = uniq(facetValues(d, k));
  const sig = d.significance === null ? '' : `significance ${d.significance} ${TIER_NAMES[Math.round(d.significance)]}`;
  return {
    id: `bt-${d.id}`,
    kind: 'breakthrough',
    kinds,
    sources,
    date: d.date ?? '',
    precision: d.precision,
    month: d.date ? d.date.slice(0, 7) : '',
    title: d.title,
    summary: d.summary ?? '',
    links,
    labs,
    groups: groupsOf(labs),
    pct: null,
    prevPct: null,
    delta: null,
    indicators: m?.indicators ?? [],
    asiChange: m?.asiChange ?? null,
    moved: m?.moved ?? false,
    disc: d,
    alanLog: m ? { date: m.date, title: m.title, summary: m.summary } : null,
    fv,
    search: [d.search, m?.search ?? '', 'breakthrough', d.verification ?? '', d.autonomy ?? '', sig].join(' ').toLowerCase(),
    seq: -i,
  };
}

/**
 * The merged feed, newest first. Same date: countdown readings, then ASI evidence,
 * breakthroughs and notes; within one source, the source's own order. Undated rows go last.
 */
export function buildLog(agi: Pick<AgiData, 'log'> | null | undefined, asi: Pick<AsiData, 'log' | 'events' | 'items' | 'discoveries'> | null | undefined, rawBreakthroughs: unknown): LogEntry[] {
  return composeLog(alanFeed(agi, asi), buildDiscoveries(rawBreakthroughs, asi?.discoveries));
}

/**
 * buildLog in three steps with a yield to the main thread between them, so the first visit's
 * one-off build (regex lab detection over ~550 texts) never blocks input or paint for long.
 */
export async function buildLogAsync(
  agi: Pick<AgiData, 'log'> | null | undefined,
  asi: Pick<AsiData, 'log' | 'events' | 'items' | 'discoveries'> | null | undefined,
  rawBreakthroughs: unknown,
  pause: () => Promise<void> = () => new Promise((r) => setTimeout(r, 0)),
): Promise<LogEntry[]> {
  const feed = alanFeed(agi, asi);
  await pause();
  const discs = buildDiscoveries(rawBreakthroughs, asi?.discoveries);
  await pause();
  return composeLog(feed, discs);
}

const alanFeed = (agi: Pick<AgiData, 'log'> | null | undefined, asi: Pick<AsiData, 'log' | 'events' | 'items'> | null | undefined) =>
  buildFeed({ log: agi?.log ?? [] }, { log: asi?.log ?? [], events: asi?.events ?? [], items: asi?.items ?? [] });

function composeLog(feed: FeedEntry[], discs: Discovery[]): LogEntry[] {
  const asiEntries = feed.filter((e) => e.source === 'asi');
  const merges = matchAsiToDiscoveries(asiEntries, discs);
  const folded = new Map<string, FeedEntry>();
  for (const e of asiEntries) {
    const d = merges.get(e.id);
    if (d) folded.set(d, e);
  }
  const out: Draft[] = [];
  for (const e of feed) if (!merges.has(e.id)) out.push(fromFeed(e));
  discs.forEach((d, i) => out.push(fromDiscovery(d, folded.get(d.id) ?? null, i)));
  out.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1) || KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.seq - a.seq);
  return out.map(({ seq: _seq, ...e }, rank) => ({ ...e, rank }));
}

/* ───────────────────────────── filters ───────────────────────────── */

export interface LogFilters {
  q: string;
  date: DateFilterValue;
  kinds: string[];
  moved: boolean;
  labs: string[];
  /* breakthroughs */
  domains: string[];
  fields: string[];
  sig: RangeValue;
  verifs: string[];
  autonomies: string[];
  orgs: string[];
  models: string[];
  tags: string[];
  problems: string[];
  hasProblem: boolean;
  /* ASI evidence */
  indicators: string[];
  phases: string[];
  statuses: string[];
  itypes: string[];
  /* countdown */
  pct: RangeValue;
  /* provenance */
  sources: string[];
  hosts: string[];
  hasLinks: boolean;
}

export const EMPTY_LOG_FILTERS: LogFilters = {
  q: '',
  date: { mode: 'any' },
  kinds: [],
  moved: false,
  labs: [],
  domains: [],
  fields: [],
  sig: {},
  verifs: [],
  autonomies: [],
  orgs: [],
  models: [],
  tags: [],
  problems: [],
  hasProblem: false,
  indicators: [],
  phases: [],
  statuses: [],
  itypes: [],
  pct: {},
  sources: [],
  hosts: [],
  hasLinks: false,
};

export type LogFilterKey = keyof LogFilters;

export function indicatorValue(i: IndicatorRef, key: IndKey): string {
  if (key === 'indicators') return String(i.id);
  if (key === 'phases') return i.phase === null ? '' : String(i.phase);
  if (key === 'statuses') return i.status;
  return i.type ?? '';
}

const indMatch = (i: IndicatorRef, f: LogFilters, skip?: LogFilterKey) => IND_KEYS.every((k) => k === skip || !f[k].length || f[k].includes(indicatorValue(i, k)));
const indActive = (f: LogFilters, skip?: LogFilterKey) => IND_KEYS.some((k) => k !== skip && f[k].length > 0);

/**
 * Does an entry pass the filters? `skip` ignores one filter (for facet counts). A filter on
 * an attribute only some kinds have (significance, verification, countdown %, indicator…)
 * excludes entries without it, so "Significance ≥ 4" means graded breakthroughs.
 */
export function matchLog(e: LogEntry, f: LogFilters, skip?: LogFilterKey): boolean {
  if (skip !== 'date' && f.date.mode !== 'any' && !matchDate(e.date || null, f.date)) return false;
  if (skip !== 'moved' && f.moved && !e.moved) return false;
  if (skip !== 'hasLinks' && f.hasLinks && e.links.length === 0) return false;
  if (skip !== 'hasProblem' && f.hasProblem && !e.disc?.problem) return false;
  if (skip !== 'sig' && isRangeActive(f.sig) && !inRange(e.disc?.significance ?? null, f.sig)) return false;
  if (skip !== 'pct' && isRangeActive(f.pct) && !inRange(e.pct, f.pct)) return false;
  for (const k of LIST_KEYS) if (k !== skip && f[k].length && !matchAny(e.fv[k], f[k])) return false;
  if (indActive(f, skip) && !e.indicators.some((i) => indMatch(i, f, skip))) return false;
  if (skip !== 'q' && f.q && !textMatch(e.search, f.q)) return false;
  return true;
}

export const filterLog = (entries: LogEntry[], f: LogFilters, skip?: LogFilterKey) => entries.filter((e) => matchLog(e, f, skip));

export type LogFacets = Record<ListKey | IndKey, Map<string, number>> & { moved: number; hasLinks: number; hasProblem: number };

/** Facet counts: for each facet, how many entries carry each value given every OTHER active filter. */
export function logFacets(entries: LogEntry[], f: LogFilters): LogFacets {
  const out = {} as LogFacets;
  for (const k of LIST_KEYS) {
    const m = new Map<string, number>();
    for (const e of filterLog(entries, f, k)) for (const v of e.fv[k]) m.set(v, (m.get(v) ?? 0) + 1);
    out[k] = m;
  }
  for (const k of IND_KEYS) {
    const m = new Map<string, number>();
    for (const e of filterLog(entries, f, k)) {
      const vals = new Set(e.indicators.filter((i) => indMatch(i, f, k)).map((i) => indicatorValue(i, k)));
      for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    }
    out[k] = m;
  }
  out.moved = filterLog(entries, f, 'moved').filter((e) => e.moved).length;
  out.hasLinks = filterLog(entries, f, 'hasLinks').filter((e) => e.links.length > 0).length;
  out.hasProblem = filterLog(entries, f, 'hasProblem').filter((e) => !!e.disc?.problem).length;
  return out;
}

/** Every value each list facet takes across the whole feed, most common first (stable option order). */
export function facetTotals(entries: LogEntry[]): Record<ListKey, [string, number][]> {
  const out = {} as Record<ListKey, [string, number][]>;
  for (const k of LIST_KEYS) {
    const m = new Map<string, number>();
    for (const e of entries) for (const v of e.fv[k]) m.set(v, (m.get(v) ?? 0) + 1);
    out[k] = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  return out;
}

/** Active filters (for the Filters button badge). Search is not counted. */
export function activeLogFilterCount(f: LogFilters): number {
  let n = 0;
  if (isDateActive(f.date)) n++;
  for (const k of ['moved', 'hasProblem', 'hasLinks'] as const) if (f[k]) n++;
  for (const k of ['sig', 'pct'] as const) if (isRangeActive(f[k])) n++;
  for (const k of [...LIST_KEYS, ...IND_KEYS]) if (f[k].length) n++;
  return n;
}

/** The countdown history chart belongs to the countdown filter: shown when only countdown kinds are selected. */
export const isCountdownView = (f: Pick<LogFilters, 'kinds'>) => f.kinds.length > 0 && f.kinds.every((k) => k === 'countdown' || k === 'note');

/** Upper end of the date filter, if any: the ASI checklist shows statuses as of this day. */
export function dateCeiling(d: DateFilterValue): string | null {
  if (!isDateActive(d) || d.mode === 'after') return null;
  return d.to ?? null;
}

/* ───────────────────────────── presets ───────────────────────────── */

export interface LogPreset {
  id: string;
  label: string;
  apply: (today: string) => Partial<LogFilters>;
}

export const LOG_PRESETS: LogPreset[] = [
  { id: 'countdown', label: 'Countdown moves', apply: () => ({ kinds: ['countdown'], moved: true }) },
  { id: 'breakthroughs', label: 'Breakthroughs ≥ 4', apply: () => ({ kinds: ['breakthrough'], sig: { min: 4 } }) },
  { id: 'month', label: 'This month', apply: (t) => ({ date: { mode: 'after', from: `${t.slice(0, 7)}-01` } }) },
  { id: 'moved', label: 'Moved the needle', apply: () => ({ moved: true }) },
  { id: 'asi-status', label: 'ASI status changes', apply: () => ({ kinds: ['asi'], moved: true }) },
  { id: 'verified', label: 'Verified results', apply: () => ({ kinds: ['breakthrough'], verifs: ['formal-proof', 'peer-reviewed'] }) },
  { id: 'year', label: 'Last 12 months', apply: (t) => ({ date: { mode: 'after', from: addMonths(t, -12) } }) },
];
/** The three presets shown next to the search box. */
export const VISIBLE_PRESETS = ['countdown', 'breakthroughs', 'month'];
/** The presets the filters sheet offers (at most four; the others stay reachable by deep link). */
export const SHEET_PRESETS = ['countdown', 'breakthroughs', 'asi-status', 'month'];

/** A preset's filters on top of a clean slate, keeping the current search. */
export function presetFilters(id: string, today: string, q = ''): LogFilters {
  const p = LOG_PRESETS.find((x) => x.id === id);
  return { ...EMPTY_LOG_FILTERS, ...(p?.apply(today) ?? {}), q };
}

/** A canonical string for a filter state (search excluded): arrays sorted, empty ranges dropped. */
function filtersKey(f: LogFilters): string {
  const parts: string[] = [];
  for (const k of Object.keys(f).sort()) {
    if (k === 'q') continue;
    const v = f[k as LogFilterKey];
    if (Array.isArray(v)) parts.push(`${k}=${[...v].sort().join('|')}`);
    else if (k === 'date') {
      const d = v as DateFilterValue;
      parts.push(`${k}=${isDateActive(d) ? `${d.mode}:${d.mode === 'before' ? '' : (d.from ?? '')}:${d.mode === 'after' ? '' : (d.to ?? '')}` : 'any'}`);
    } else if (typeof v === 'object' && v) parts.push(`${k}=${(v as RangeValue).min ?? ''}:${(v as RangeValue).max ?? ''}`);
    else parts.push(`${k}=${String(v)}`);
  }
  return parts.join('&');
}

/** The preset the current filters equal, if any. */
export function activePreset(f: LogFilters, today: string): string | null {
  const key = filtersKey(f);
  return LOG_PRESETS.find((p) => filtersKey(presetFilters(p.id, today)) === key)?.id ?? null;
}

/**
 * Deep links into Log (`#log?preset=countdown`, `#log?type=countdown,asi`, `#log?indicator=6`,
 * `#log?q=riemann`, `#log?lab=anthropic`). Unknown values are ignored.
 */
export function filtersFromQuery(query: string, today: string): LogFilters {
  const p = new URLSearchParams(query);
  const preset = p.get('preset');
  const f: LogFilters = preset && LOG_PRESETS.some((x) => x.id === preset) ? presetFilters(preset, today) : { ...EMPTY_LOG_FILTERS };
  const list = (k: string) => (p.get(k) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const kinds = list('type').filter((k) => (KIND_ORDER as string[]).includes(k));
  if (kinds.length) f.kinds = kinds;
  const ind = list('indicator').filter((v) => /^\d+$/.test(v));
  if (ind.length) f.indicators = ind;
  const labs = list('lab').filter((k) => LAB_BY_KEY.has(k));
  if (labs.length) f.labs = labs;
  const q = p.get('q');
  if (q) f.q = q;
  return f;
}

/**
 * The URL form of the filters (the inverse of filtersFromQuery, for `#log?…`): the preset by
 * name when the filters equal one, else the type, indicator and lab filters; plus the search.
 * Other filters (dates, grades…) live only in the page, as the deep links never carried them.
 */
export function filtersToQuery(f: LogFilters, today: string): string {
  const p = new URLSearchParams();
  const preset = activePreset(f, today);
  if (preset) p.set('preset', preset);
  else {
    if (f.kinds.length) p.set('type', f.kinds.join(','));
    if (f.indicators.length) p.set('indicator', f.indicators.join(','));
    if (f.labs.length) p.set('lab', f.labs.join(','));
  }
  if (f.q.trim()) p.set('q', f.q.trim());
  return p.toString().replace(/%2C/gi, ',');
}

/* ───────────────────────────── sorting + grouping ───────────────────────────── */

export type LogSort = 'newest' | 'oldest' | 'delta' | 'significance';

/** Entries come in newest-first order from buildLog; the other sorts keep newest first on ties. */
export function sortLog(entries: LogEntry[], sort: LogSort): LogEntry[] {
  if (sort === 'newest') return entries;
  if (sort === 'oldest') return [...entries].reverse();
  const key =
    sort === 'significance'
      ? (e: LogEntry) => (e.disc?.significance ?? -1)
      : (e: LogEntry) => {
          // Countdown rises by points, then ASI status changes by how many indicators changed.
          if (e.delta !== null && e.delta !== 0) return e.delta > 0 ? 1000 + e.delta : e.delta;
          const changed = e.indicators.filter((i) => i.change).length;
          return changed ? 100 + changed : 0;
        };
  return [...entries].sort((a, b) => key(b) - key(a) || a.rank - b.rank);
}

/** Month header counts for the filtered list. */
export function monthCounts(entries: LogEntry[]): Map<string, { n: number; moved: number }> {
  const m = new Map<string, { n: number; moved: number }>();
  for (const e of entries) {
    const c = m.get(e.month) ?? { n: 0, moved: 0 };
    c.n++;
    if (e.moved) c.moved++;
    m.set(e.month, c);
  }
  return m;
}

/** How many entries carry each indicator as evidence. */
export function evidenceCounts(entries: LogEntry[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const e of entries) for (const i of e.indicators) m.set(i.id, (m.get(i.id) ?? 0) + 1);
  return m;
}

/* ───────────────────────────── display ───────────────────────────── */

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December 2026" for a month header ('' → "Undated"). */
export const monthLong = (key: string) => (key ? `${MONTHS_LONG[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` : 'Undated');

/** Row date, honest to the source's precision: "18 Dec" / "Dec" under a month header, "18 Dec 2026" / "Dec 2026" otherwise. */
export function logDate(e: Pick<LogEntry, 'date' | 'precision'>, withYear: boolean): string {
  if (!e.date) return 'Undated';
  if (e.precision === 'year') return e.date.slice(0, 4);
  if (e.precision === 'month') return withYear ? monthYear(e.date) : monthYear(e.date).slice(0, 3);
  return withYear ? dayMonthYear(e.date) : dayMonth(e.date);
}
