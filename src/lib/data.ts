import { use } from 'react';
import type { AlanData, CoreData, ScoresData, TrendsData } from '../../shared/types.ts';

declare const __DATA_VERSION__: string;
/** Changes on every build, so data URLs can be cached hard by browsers and the CDN. */
const VERSION = typeof __DATA_VERSION__ === 'string' ? __DATA_VERSION__ : 'dev';

const cache = new Map<string, Promise<unknown>>();

/** Load a bundle from public/data once; components read it with React's `use()` inside <Suspense>. */
export function load<T>(name: string): Promise<T> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/${name}.json?v=${VERSION}`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${name}.json (HTTP ${r.status}). Run \`npm run refresh\`.`);
      return r.json();
    });
    // A failed request must not be cached forever: let the next render retry.
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p as Promise<T>;
}

export interface SummaryData {
  generatedAt: string;
  ticker: { k: string; v: string; s?: string; date?: string }[];
}

export const useSummary = () => use(load<SummaryData>('summary'));
export const useCore = () => use(load<CoreData>('core'));
export const useScores = () => use(load<ScoresData>('scores'));
export const useTrends = () => use(load<TrendsData>('trends'));
export const useAlan = () => use(load<AlanData>('alan'));
export const useCharts = () => use(load<any>('charts'));
export const useTimelines = () => use(load<any>('timelines'));

/** Data each tab needs on first render: fetched in parallel with the tab's code. */
const TAB_DATA: Record<string, string[]> = {
  alan: ['alan'],
  benchmarks: ['core', 'scores'],
  charts: ['core', 'trends', 'charts', 'scores'],
  timelines: ['timelines'],
  references: ['references'],
};
const TAB_CODE: Record<string, () => Promise<unknown>> = {
  alan: () => import('../tabs/AlanTab.tsx'),
  benchmarks: () => import('../tabs/BenchmarksTab.tsx'),
  charts: () => import('../tabs/ChartsTab.tsx'),
  timelines: () => import('../tabs/TimelinesTab.tsx'),
  references: () => import('../tabs/ReferencesTab.tsx'),
};

const warmed = new Set<string>();
/** Start downloading a tab's code and data (on hover/touch of its button, or at startup). Idempotent. */
export function prefetchTab(tab: string) {
  if (warmed.has(tab)) return;
  warmed.add(tab);
  TAB_CODE[tab]?.().catch(() => warmed.delete(tab));
  for (const d of TAB_DATA[tab] ?? []) load(d).catch(() => {});
}
