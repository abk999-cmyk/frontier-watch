import { useSyncExternalStore } from 'react';

/** Tiny global store for cross-section UI state (e.g. "open this model's detail sheet"). */
function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => {
      if (Object.is(v, value)) return;
      value = v;
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
  };
}

const selectedModel = createStore<string | null>(null);
export const openModel = (id: string | null) => selectedModel.set(id);
export const useSelectedModel = () => useSyncExternalStore(selectedModel.subscribe, selectedModel.get, selectedModel.get);

/* ── Sections (hash routes) ─────────────────────────────────────────────────
   Five sections plus the Sources utility page. URLs are `#<id>` with an optional `?query`
   that the section owns (e.g. `#sources?host=arxiv.org`). */

export type SectionId = 'now' | 'models' | 'trends' | 'forecasts' | 'log';
export type TabId = SectionId | 'sources';

export interface SectionMeta {
  id: SectionId;
  label: string;
  /** Keyboard shortcut. */
  key: string;
}

/** The five sections, in nav order. Each answers one question (see docs/DESIGN.md). */
export const SECTIONS: SectionMeta[] = [
  { id: 'now', label: 'Now', key: '1' },
  { id: 'models', label: 'Models', key: '2' },
  { id: 'trends', label: 'Trends', key: '3' },
  { id: 'forecasts', label: 'Forecasts', key: '4' },
  { id: 'log', label: 'Log', key: '5' },
];

export const TAB_LABEL: Record<TabId, string> = { now: 'Now', models: 'Models', trends: 'Trends', forecasts: 'Forecasts', log: 'Log', sources: 'Sources' };

/** Pre-redesign hashes, redirected in place (history.replaceState) so old links keep working. */
export const LEGACY_TABS: Record<string, TabId> = {
  alan: 'now',
  benchmarks: 'models',
  charts: 'trends',
  timelines: 'forecasts',
  references: 'sources',
};

const isTab = (h: string): h is TabId => h === 'sources' || SECTIONS.some((s) => s.id === h);

/** Parse `#id?query`, redirecting legacy ids (keeping the query). Unknown ids fall back to Now. */
export function resolveHash(hash: string): { tab: TabId; query: string; redirect: string | null } {
  const raw = hash.replace(/^#/, '');
  const q = raw.indexOf('?');
  const id = q < 0 ? raw : raw.slice(0, q);
  const query = q < 0 ? '' : raw.slice(q + 1);
  if (isTab(id)) return { tab: id, query, redirect: null };
  const legacy = LEGACY_TABS[id];
  if (legacy) return { tab: legacy, query, redirect: `#${legacy}${query ? `?${query}` : ''}` };
  return { tab: 'now', query: '', redirect: null };
}

const readHash = (): TabId => {
  if (typeof location === 'undefined') return 'now';
  const r = resolveHash(location.hash);
  if (r.redirect) history.replaceState(history.state, '', r.redirect);
  return r.tab;
};

const tab = createStore<TabId>(readHash());
if (typeof window !== 'undefined') {
  const sync = () => {
    const prev = tab.get();
    tab.set(readHash());
    // A plain `<a href="#trends">` (or Back) lands at the top of the new section.
    if (tab.get() !== prev) window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', sync);
  window.addEventListener('popstate', sync);
}

/**
 * Switch section (pushes a history entry, scrolls to top). `query` is appended as `?query`.
 * Re-selecting the current section goes to its root: e.g. the Trends link while on
 * `#trends?s=cost`. pushState fires no event, so a synthetic `hashchange` tells the section's
 * own hash listener to re-read its query.
 */
export const setTab = (id: TabId, query = '') => {
  const next = `#${id}${query ? `?${query}` : ''}`;
  const same = tab.get() === id;
  if (location.hash !== next) {
    history.pushState(null, '', next);
    if (same) window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  tab.set(id);
  window.scrollTo(0, 0);
};
export const useTab = () => useSyncExternalStore(tab.subscribe, tab.get, tab.get);
/** The current section, outside React (e.g. startup prefetch). */
export const getTab = () => tab.get();

/** Link to the Sources page, optionally pre-filtered (`q`, `host`, `section`, `kind`). */
export function sourcesHref(filter: { q?: string; host?: string; section?: string; kind?: string } = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) p.set(k, v);
  const qs = p.toString();
  return `#sources${qs ? `?${qs}` : ''}`;
}

/* ── Phone top-bar slot ────────────────────────────────────────────────────
   The phone top bar has a slot on its right for the current section's main control (e.g.
   the Filters button). The Header registers the element; <TopBarSlot> portals into it. */
const topBarSlot = createStore<HTMLElement | null>(null);
export const setTopBarSlot = (el: HTMLElement | null) => topBarSlot.set(el);
export const useTopBarSlot = () => useSyncExternalStore(topBarSlot.subscribe, topBarSlot.get, topBarSlot.get);
