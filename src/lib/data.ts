import { use } from 'react';
import type { TabId } from './ui-state.ts';
import type { BreakthroughsData, CoreData, LeaderboardData, OverviewData, ScoresData, SummaryData, TrendsData } from '../../shared/types.ts';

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

/** Shell only: the header's "Data as of". Tiny; never load the big bundles from the shell. */
export const useSummary = () => use(load<SummaryData>('summary'));
/** Now page first paint (< 12 KB): vitals, countdown, ASI items, frontier by lab, changes, watch next. */
export const useOverview = () => use(load<OverviewData>('overview'));
/** Models leaderboard first paint: flagships × headline benchmarks, without scores.json. */
export const useLeaderboard = () => use(load<LeaderboardData>('leaderboard'));
/** Curated breakthroughs, lean (Log's feed, Trends › Science). Not in charts.json. */
export const useBreakthroughs = () => use(load<BreakthroughsData>('breakthroughs'));
export const useCore = () => use(load<CoreData>('core'));
export const useScores = () => use(load<ScoresData>('scores'));
export const useTrends = () => use(load<TrendsData>('trends'));
/** Trends' cost, spending and longevity panels (capex, commitments, LEV, survival, inference cost). */
export const useCharts = () => use(load<any>('charts'));
export const useTimelines = () => use(load<any>('timelines'));

/**
 * Data each section needs on first render: fetched in parallel with the section's code.
 * Section owners: keep this in step with what your page reads before its first paint
 * (e.g. Models switches to ['leaderboard'] once the leaderboard is the default view).
 */
const TAB_DATA: Record<TabId, string[]> = {
  now: ['overview'],
  models: ['leaderboard'],
  trends: ['core', 'trends'],
  forecasts: ['timelines'],
  log: ['alan', 'breakthroughs'],
  sources: ['references'],
};
/** Section code chunks. Must match the lazy imports in src/App.tsx. */
export const TAB_CODE: Record<TabId, () => Promise<{ default: () => React.JSX.Element }>> = {
  now: () => import('../tabs/NowTab.tsx'),
  models: () => import('../tabs/BenchmarksTab.tsx'),
  trends: () => import('../tabs/ChartsTab.tsx'),
  forecasts: () => import('../tabs/TimelinesTab.tsx'),
  log: () => import('../tabs/LogTab.tsx'),
  sources: () => import('../tabs/ReferencesTab.tsx'),
};

const warmed = new Set<TabId>();
/** Start downloading a section's code and data (on hover/touch/focus of its link, or at startup). Idempotent. */
export function prefetchTab(tab: TabId) {
  if (warmed.has(tab)) return;
  warmed.add(tab);
  TAB_CODE[tab]().catch(() => warmed.delete(tab));
  for (const d of TAB_DATA[tab]) load(d).catch(() => {});
}
