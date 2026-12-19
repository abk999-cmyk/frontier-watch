// Trends sub-sections: one chart per page, addressed as `#trends?s=<id>` (Capability is the
// bare `#trends`). The hash query belongs to the Trends section (see docs/DESIGN.md › Routing).

import { useSyncExternalStore } from 'react';

export type TrendsSectionId = 'capability' | 'cost' | 'spending' | 'science' | 'longevity' | 'explore';

export interface TrendsSectionMeta {
  id: TrendsSectionId;
  /** Desktop index label. */
  label: string;
  /** Phone jump-menu label. */
  short: string;
}

export const TREND_SECTIONS: TrendsSectionMeta[] = [
  { id: 'capability', label: 'Capability', short: 'Capability' },
  { id: 'cost', label: 'Cost to capability', short: 'Cost' },
  { id: 'spending', label: 'Compute and spending', short: 'Spending' },
  { id: 'science', label: 'Science breakthroughs', short: 'Science' },
  { id: 'longevity', label: 'Longevity', short: 'Longevity' },
  { id: 'explore', label: 'Explore in 3D', short: '3D' },
];

const IDS = new Set<string>(TREND_SECTIONS.map((s) => s.id));

/** `#trends?s=cost` → 'cost'; anything unknown (or another section's hash) → 'capability'. */
export function parseSection(hash: string): TrendsSectionId {
  const raw = hash.replace(/^#/, '');
  const q = raw.indexOf('?');
  if (q < 0) return 'capability';
  const s = new URLSearchParams(raw.slice(q + 1)).get('s');
  return s && IDS.has(s) ? (s as TrendsSectionId) : 'capability';
}

export const sectionHref = (id: TrendsSectionId) => (id === 'capability' ? '#trends' : `#trends?s=${id}`);

/** Capability's own query: the measure (`m`), the index (`i`) and the benchmark (`b`). Unknown values are the caller's to reject. */
export interface CapabilityQuery {
  m: string | null;
  i: string | null;
  b: string | null;
}

export function parseCapability(hash: string): CapabilityQuery {
  const raw = hash.replace(/^#/, '');
  const q = raw.indexOf('?');
  const p = new URLSearchParams(q < 0 ? '' : raw.slice(q + 1));
  return { m: p.get('m'), i: p.get('i'), b: p.get('b') };
}

/**
 * The URL of a Capability view: `#trends?s=capability&m=metr`, `…&m=index&i=mci`,
 * `…&m=bench&b=arc-agi-2`. ECI, the default, is the bare `#trends`.
 */
export function capabilityHref(m: string, i?: string, b?: string): string {
  if (m === 'eci') return '#trends';
  const p = new URLSearchParams({ s: 'capability', m });
  if (m === 'index' && i) p.set('i', i);
  if (m === 'bench' && b) p.set('b', b);
  return `#trends?${p.toString()}`;
}

// The snapshot is a plain string read straight from the URL, so it is always fresh and stable.
const read = (): TrendsSectionId => (typeof location === 'undefined' ? 'capability' : parseSection(location.hash));
const subscribe = (l: () => void) => {
  window.addEventListener('hashchange', l);
  window.addEventListener('popstate', l);
  return () => {
    window.removeEventListener('hashchange', l);
    window.removeEventListener('popstate', l);
  };
};

/** The Trends sub-section in the URL (live). Links are plain `<a href={sectionHref(id)}>`. */
export const useTrendsSection = () => useSyncExternalStore(subscribe, read, () => 'capability' as TrendsSectionId);
