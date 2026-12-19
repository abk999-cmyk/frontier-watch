// Pure data shaping for the Log section's breakthrough entries (no React).
// Merges the curated breakthroughs list (breakthroughs.json, built from
// data/curated/breakthroughs.yaml) with Alan's running discoveries table
// (alan.json → asi.discoveries). Every optional field is guarded: the curated file
// is growing and may or may not carry model / modelId / tags / problem / alanRef.
// Filtering and sorting live in logModel.ts, which reads facetValues() from here.

import type { AsiData } from '../../../shared/types.ts';
import { detectLabs, LAB_BY_KEY } from './feedModel.ts';

export type Domain = 'math' | 'science';
export type Verification = 'formal-proof' | 'peer-reviewed' | 'expert-endorsed' | 'claimed' | 'disputed';
export type Autonomy = 'tool' | 'collaborative' | 'autonomous';
export type DiscSource = 'curated' | 'alan' | 'both';
export type AlanDiscovery = AsiData['discoveries'][number];

export const VERIFICATIONS: Verification[] = ['formal-proof', 'peer-reviewed', 'expert-endorsed', 'claimed', 'disputed'];
export const AUTONOMIES: Autonomy[] = ['tool', 'collaborative', 'autonomous'];
export const TIER_NAMES = ['Rediscovery', 'Interesting', 'Solid', 'Major', 'Breakthrough', 'Millennium/Nobel'];
/** Sentinel facet value for a missing domain / verification / autonomy (Alan-only rows). */
export const UNKNOWN = 'unknown';

export interface Discovery {
  id: string;
  /** ISO YYYY-MM-DD, or null when the source date can't be parsed. */
  date: string | null;
  precision: 'day' | 'month' | 'year';
  title: string;
  domain: Domain | null;
  field: string | null;
  system: string | null;
  model: string | null;
  modelId: string | null;
  org: string | null;
  /** Canonical org names for the facet ("Google DeepMind / Isomorphic Labs" → both). */
  orgs: string[];
  /** Labs detected in org + system + model (LAB_DEFS keys). */
  labs: string[];
  /** 0–5, or null when unknown (Alan-only rows). */
  significance: number | null;
  verification: Verification | null;
  autonomy: Autonomy | null;
  tags: string[];
  problem: string | null;
  summary: string | null;
  url: string | null;
  /** Rows of Alan's table merged into this entry (via the curated `alanRef`, or the row itself). */
  alan: AlanDiscovery[];
  source: DiscSource;
  /** Model/system facet values. */
  models: string[];
  search: string;
}

/* ───────────────────────────── guards ───────────────────────────── */

const str = (v: unknown): string | null => (v == null || v === '' ? null : String(v).trim() || null);
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
/** js-yaml turns bare dates into Date objects, which JSON-serialise as full ISO strings. */
export function isoDay(v: unknown): { date: string; precision: Discovery['precision'] } | null {
  const s = str(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { date: s.slice(0, 10), precision: 'day' };
  if (/^\d{4}-\d{2}$/.test(s)) return { date: `${s}-01`, precision: 'month' };
  if (/^\d{4}$/.test(s)) return { date: `${s}-01-01`, precision: 'year' };
  return null;
}
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T | null => (typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : null);
const refs = (v: unknown): number[] => (Array.isArray(v) ? v : v == null ? [] : [v]).map(num).filter((n): n is number => n !== null);

/* ───────────────────────────── orgs ───────────────────────────── */

const ORG_ALIAS: [RegExp, string][] = [
  [/^(?:google\s+)?deepmind$|^gdm$/i, 'Google DeepMind'],
  [/^meta(?: fair| ai)?$|^fair$/i, 'Meta'],
];

/**
 * Canonical org names for the facet. Drops parentheticals ("Anthropic (elicited by …)"),
 * keeps the lead org of "X with Y", splits "A / B", and merges DeepMind spellings.
 */
export function orgParts(org: string | null | undefined): string[] {
  if (!org) return [];
  const base = org
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+with\s+/i)[0]
    .trim();
  const parts = base
    .split(/\s*\/\s*/)
    .map((p) => p.replace(/\s+/g, ' ').replace(/[,;]\s*$/, '').trim())
    .filter(Boolean)
    .map((p) => ORG_ALIAS.find(([re]) => re.test(p))?.[1] ?? p);
  return [...new Set(parts)];
}

/* ───────────────────────────── merge ───────────────────────────── */

/** Curated breakthroughs + Alan's list → one list, newest first. */
export function buildDiscoveries(rawBreakthroughs: unknown, alanRows: AlanDiscovery[] | null | undefined): Discovery[] {
  const alanList = Array.isArray(alanRows) ? alanRows.filter((r) => r && r.n != null) : [];
  const alanByN = new Map(alanList.map((r) => [Number(r.n), r]));
  const referenced = new Set<number>();
  const out: Discovery[] = [];

  for (const b of Array.isArray(rawBreakthroughs) ? (rawBreakthroughs as any[]) : []) {
    const title = str(b?.title);
    if (!b || !title) continue;
    const d = isoDay(b.date);
    const alan = refs(b.alanRef)
      .map((n) => {
        const row = alanByN.get(n);
        if (row) referenced.add(n);
        return row;
      })
      .filter((r): r is AlanDiscovery => !!r);
    const sig = num(b.significance);
    const org = str(b.org);
    const system = str(b.system);
    const model = str(b.model);
    const precision = oneOf(b.datePrecision, ['day', 'month', 'year'] as const) ?? d?.precision ?? 'day';
    out.push(
      finish({
        id: str(b.id) ?? `curated-${out.length}`,
        date: d?.date ?? null,
        precision,
        title,
        domain: oneOf(b.domain, ['math', 'science'] as const),
        field: str(b.field),
        system,
        model,
        modelId: str(b.modelId),
        org,
        orgs: orgParts(org),
        labs: [],
        significance: sig === null ? null : Math.max(0, Math.min(5, sig)),
        verification: oneOf(b.verification, VERIFICATIONS),
        autonomy: oneOf(b.autonomy, AUTONOMIES),
        tags: Array.isArray(b.tags) ? [...new Set((b.tags as unknown[]).map(str).filter((t): t is string => !!t))] : [],
        problem: str(b.problem),
        summary: str(b.summary),
        url: str(b.url),
        alan,
        source: alan.length ? 'both' : 'curated',
        models: [],
        search: '',
      }),
    );
  }

  for (const r of alanList) {
    if (referenced.has(Number(r.n))) continue;
    const d = isoDay(r.date);
    const org = str(r.org);
    out.push(
      finish({
        id: `alan-${r.n}`,
        date: d?.date ?? null,
        precision: d?.precision === 'day' ? 'month' : (d?.precision ?? 'month'), // Alan's table is month-precision
        title: str(r.discovery) ?? `Discovery #${r.n}`,
        domain: null,
        field: null,
        system: null,
        model: str(r.model),
        modelId: null,
        org,
        orgs: orgParts(org),
        labs: [],
        significance: null,
        verification: null,
        autonomy: null,
        tags: [],
        problem: null,
        summary: null,
        url: str(r.url),
        alan: [r],
        source: 'alan',
        models: [],
        search: '',
      }),
    );
  }

  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title));
}

function finish(d: Discovery): Discovery {
  const alanModels = d.alan.map((r) => str(r.model)).filter((m): m is string => !!m);
  const alanOrgs = d.alan.map((r) => str(r.org)).filter((o): o is string => !!o);
  d.models = [...new Set([d.model, d.system, ...alanModels].filter((m): m is string => !!m))];
  d.labs = detectLabs([d.org, d.system, d.model, ...alanModels, ...alanOrgs].filter(Boolean).join(' · '));
  d.search = [
    d.title,
    d.summary,
    d.field,
    d.domain,
    d.org,
    d.system,
    d.model,
    d.problem,
    ...d.tags,
    ...d.labs.map((k) => LAB_BY_KEY.get(k)?.label ?? k),
    ...d.alan.flatMap((r) => [r.discovery, r.model, r.org, `#${r.n}`]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return d;
}

/* ───────────────────────────── facets ───────────────────────────── */

export type DiscFacetKey = 'domains' | 'fields' | 'verifs' | 'autonomies' | 'orgs' | 'labs' | 'models' | 'tags' | 'problems';

/** The values an entry carries for a facet (null fields → UNKNOWN where that's a meaningful bucket). */
export function facetValues(d: Discovery, key: DiscFacetKey): string[] {
  switch (key) {
    case 'domains':
      return [d.domain ?? UNKNOWN];
    case 'fields':
      return d.field ? [d.field] : [];
    case 'verifs':
      return [d.verification ?? UNKNOWN];
    case 'autonomies':
      return [d.autonomy ?? UNKNOWN];
    case 'orgs':
      return d.orgs;
    case 'labs':
      return d.labs.length ? d.labs : ['none'];
    case 'models':
      return d.models;
    case 'tags':
      return d.tags;
    case 'problems':
      return d.problem ? [d.problem] : [];
  }
}
