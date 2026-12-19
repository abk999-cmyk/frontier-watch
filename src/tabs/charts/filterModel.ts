// Pure filter logic for Trends (no React): the page-level model scope (labs, release date,
// open weights, picked models) and its pill labels. Tested in filterModel.test.ts.

import type { EciPoint, LabGroup, MetrPoint, Model } from '../../../shared/types.ts';
import { isDateActive, matchDate, summarizeDate, type DateFilterValue } from '../../lib/filters.ts';
import { isoFromTime } from '../../lib/format.ts';
import { LAB_GROUPS } from '../../lib/labs.ts';

const GROUP_ORDER: LabGroup[] = [...LAB_GROUPS, 'other'];

/** Case/punctuation-insensitive model name, so "GPT-5.1" and "gpt 5.1" meet. */
export const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// ── Global model scope ──────────────────────────────────────────────────────
export type Weights = 'all' | 'open' | 'closed';
export type ModelMode = 'highlight' | 'only';

/** Anything that names a model: registry id when known, display name always, open-weights flag when the source carries one. */
export interface ModelRef {
  modelId?: string | null;
  name: string;
  open?: boolean | null;
}

export interface ModelOption {
  /** registry id, or `n:<normalised name>` for models Epoch/METR rate that aren't in the registry */
  key: string;
  modelId?: string;
  label: string;
  g: LabGroup;
  date: string | null;
  open: boolean | null;
}

export interface ModelIndex {
  options: ModelOption[];
  openById: Map<string, boolean | null>;
  openByName: Map<string, boolean>;
  /** registry id → normalised registry name */
  nameById: Map<string, string>;
}

/** One searchable list of every model the lab's charts can show (registry ∪ ECI ∪ METR), plus open-weights lookups. */
export function buildModelIndex(models: Model[], eci: EciPoint[], metr: MetrPoint[]): ModelIndex {
  const opts = new Map<string, ModelOption>();
  const openById = new Map<string, boolean | null>();
  const openByName = new Map<string, boolean>();
  const nameById = new Map<string, string>();
  const idByName = new Map<string, string>();
  for (const m of models) {
    const n = normName(m.name);
    nameById.set(m.id, n);
    idByName.set(n, m.id);
    openById.set(m.id, m.openWeights ?? null);
    if (m.openWeights != null) openByName.set(n, m.openWeights);
    opts.set(m.id, { key: m.id, modelId: m.id, label: m.name, g: m.labGroup, date: m.released ?? null, open: m.openWeights ?? null });
  }
  const addLoose = (p: { name: string; modelId?: string; labGroup: LabGroup; date: string }, open: boolean | null) => {
    const n = normName(p.name);
    if (open != null && !openByName.has(n)) openByName.set(n, open);
    const id = p.modelId ?? idByName.get(n);
    if (id && opts.has(id)) {
      // The registry doesn't always say; Epoch does.
      if (open != null && openById.get(id) == null) {
        openById.set(id, open);
        opts.get(id)!.open = open;
      }
      return;
    }
    const key = `n:${n}`;
    if (!opts.has(key)) opts.set(key, { key, label: p.name, g: p.labGroup, date: p.date, open });
  };
  for (const p of eci) addLoose(p, p.open);
  for (const p of metr) addLoose(p, null);
  const options = [...opts.values()].sort(
    (a, b) => GROUP_ORDER.indexOf(a.g) - GROUP_ORDER.indexOf(b.g) || (b.date ?? '').localeCompare(a.date ?? '') || a.label.localeCompare(b.label),
  );
  return { options, openById, openByName, nameById };
}

/** true = open weights, false = closed, null = unknown. Registry beats the source's own flag beats a name match. */
export function resolveOpen(ref: ModelRef, idx: ModelIndex): boolean | null {
  const byId = ref.modelId ? idx.openById.get(ref.modelId) : undefined;
  if (byId != null) return byId;
  if (typeof ref.open === 'boolean') return ref.open;
  return idx.openByName.get(normName(ref.name)) ?? null;
}

/** Unknown openness never passes an open/closed filter: we don't guess. */
export const matchWeights = (open: boolean | null, w: Weights) => w === 'all' || (open !== null && open === (w === 'open'));

export interface Selection {
  ids: Set<string>;
  names: Set<string>;
  size: number;
}

export function selectionOf(keys: string[], idx: ModelIndex): Selection {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const k of keys) {
    if (k.startsWith('n:')) names.add(k.slice(2));
    else {
      ids.add(k);
      const n = idx.nameById.get(k);
      if (n) names.add(n);
    }
  }
  return { ids, names, size: keys.length };
}

export const isSelected = (ref: ModelRef, sel: Selection) => sel.size > 0 && ((!!ref.modelId && sel.ids.has(ref.modelId)) || sel.names.has(normName(ref.name)));

/** Inclusive date test for ISO strings or epoch ms; undated items survive only when the filter is off. */
export function inDate(d: string | number | null | undefined, f: DateFilterValue): boolean {
  if (!isDateActive(f)) return true;
  if (d == null || d === '') return false;
  if (typeof d === 'number') return Number.isFinite(d) && matchDate(isoFromTime(d), f);
  return matchDate(d, f);
}

export interface ScopeState {
  labs: ReadonlySet<LabGroup>;
  date: DateFilterValue;
  weights: Weights;
  mode: ModelMode;
  sel: Selection;
}

/** Does a model-bearing point pass every global filter? (Highlight mode never removes points.) */
export function inScope(p: ModelRef & { g: LabGroup; date?: string | number | null }, s: ScopeState, idx: ModelIndex): boolean {
  return s.labs.has(p.g) && inDate(p.date, s.date) && matchWeights(resolveOpen(p, idx), s.weights) && (s.mode !== 'only' || !s.sel.size || isSelected(p, s.sel));
}

export const optionRef = (o: ModelOption) => ({ modelId: o.modelId, name: o.label, open: o.open, g: o.g, date: o.date });

// ── Active-filter pill labels ───────────────────────────────────────────────
export interface Pill {
  key: string;
  label: string;
  onClear: () => void;
}

export function listSummary(values: string[], nameOf: (v: string) => string, max = 2): string {
  const names = values.map(nameOf);
  return names.length > max ? `${names.slice(0, max).join(', ')} +${names.length - max}` : names.join(', ');
}

export const datePill = (key: string, label: string, v: DateFilterValue, onClear: () => void): Pill | null => (isDateActive(v) ? { key, label: `${label}: ${summarizeDate(v)}`, onClear } : null);
export const compact = (xs: (Pill | null | false | undefined)[]): Pill[] => xs.filter((x): x is Pill => !!x);

