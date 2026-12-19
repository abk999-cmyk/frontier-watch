import { Fragment, lazy, Suspense, useEffect, useRef } from 'react';
import { Page, Tag } from '../components/ne/index.ts';
import { ErrorBoundary } from '../components/ui/basic.tsx';
import { load } from '../lib/data.ts';
import { LOW_POWER } from '../lib/perf.ts';
import CapabilityChart from './charts/CapabilityChart.tsx';
import { ChartSkeleton } from './charts/common.tsx';
import { ChartFiltersProvider } from './charts/filters.tsx';
import { sectionHref, TREND_SECTIONS, useTrendsSection, type TrendsSectionId } from './charts/nav.ts';

// One chart per sub-section. Capability (the default) ships with this chunk, so opening Trends
// is a single round trip (prefetched on hover); every other section is its own chunk.
const SECTIONS: Record<TrendsSectionId, (() => React.JSX.Element) | React.LazyExoticComponent<() => React.JSX.Element>> = {
  capability: CapabilityChart,
  cost: lazy(() => import('./charts/CostPanel.tsx')),
  spending: lazy(() => import('./charts/SpendingPanel.tsx')),
  science: lazy(() => import('./charts/BreakthroughsPanel.tsx')),
  longevity: lazy(() => import('./charts/LevPanel.tsx')),
  explore: lazy(() => import('./charts/ExplorePanel.tsx')),
};

/** Sections that read charts.json (cost, capex, LEV). Science reads breakthroughs.json. */
const NEEDS_CHARTS = new Set<TrendsSectionId>(['cost', 'spending', 'longevity']);

/**
 * Trends: "How fast is it moving?" A section index on the left (a jump menu on phones and
 * tablets), then one chart per section. Sub-sections are hash routes (`#trends?s=cost`).
 */
export default function ChartsTab() {
  const section = useTrendsSection();
  const Section = SECTIONS[section];

  // A new sub-section starts at the top (Back keeps the browser's own scroll restoration).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [section]);

  // After the first chart paints, warm the next likely needs during idle time.
  useEffect(() => {
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const warm = () => {
      if (!NEEDS_CHARTS.has(section)) void import('./charts/CostPanel.tsx');
      // charts.json (cost, capex, LEV) is ~200 KB raw: prefetch it only on capable devices;
      // phones fetch it when they open one of those sections.
      if (!LOW_POWER) void load('charts').catch(() => {});
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(warm, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = setTimeout(warm, 2500);
    return () => clearTimeout(id);
  }, [section]);

  return (
    <Page>
      <ChartFiltersProvider>
        <div className="flex flex-wrap items-start gap-x-12 gap-y-6">
          <SectionIndex current={section} />
          <div className="min-w-0 flex-[999_1_640px]">
            <ErrorBoundary key={section} label={TREND_SECTIONS.find((s) => s.id === section)!.label}>
              <Suspense fallback={<SectionSkeleton />}>
                <Section />
              </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </ChartFiltersProvider>
    </Page>
  );
}

function SectionSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-2">
        <div className="shimmer h-[34px] w-2/3 max-w-[420px] rounded-[8px] bg-surface sm:h-[42px]" />
        <div className="shimmer h-6 w-full max-w-[640px] rounded-[8px] bg-surface" />
      </div>
      <div className="shimmer h-9 w-full max-w-[520px] rounded-[8px] bg-surface" />
      <ChartSkeleton h={440} />
    </div>
  );
}

/** Desktop (lg+): a sticky index on the left. Phones and tablets: a jump menu that scrolls sideways inside itself. */
function SectionIndex({ current }: { current: TrendsSectionId }) {
  // Keep the current chip in view in the phone jump menu (without scrolling the page).
  const jump = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = jump.current;
    const chip = nav?.querySelector<HTMLElement>('a[aria-current]');
    if (nav && chip) nav.scrollLeft = Math.max(0, chip.offsetLeft - (nav.clientWidth - chip.offsetWidth) / 2);
  }, [current]);
  return (
    <>
      <nav aria-label="Trends sections" className="sticky top-[calc(var(--hdr,64px)+24px)] flex max-w-[220px] flex-[1_1_200px] flex-col gap-0.5 max-lg:hidden">
        <span className="t-small px-3 pb-2 text-ink-3">Trends</span>
        {TREND_SECTIONS.map((s) => {
          const on = s.id === current;
          return (
            <Fragment key={s.id}>
              {s.id === 'explore' && <span aria-hidden className="mx-3 my-2.5 h-px bg-line" />}
              <a
                href={sectionHref(s.id)}
                aria-current={on ? 'page' : undefined}
                className={`t-body flex items-center justify-between gap-2 rounded-[8px] px-3 py-2 transition-colors duration-150 ${on ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-[var(--hover)] hover:text-ink'}`}
              >
                {s.label}
                {s.id === 'explore' && <Tag>on tap</Tag>}
              </a>
            </Fragment>
          );
        })}
      </nav>
      <nav ref={jump} aria-label="Trends sections" className="relative -mx-5 w-[calc(100%+40px)] overflow-x-auto px-5 md:-mx-6 md:w-[calc(100%+48px)] md:px-6 lg:hidden [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
        <div className="flex w-max gap-2 pb-1">
          {TREND_SECTIONS.map((s) => {
            const on = s.id === current;
            return (
              <a
                key={s.id}
                href={sectionHref(s.id)}
                aria-current={on ? 'page' : undefined}
                className={`t-small inline-flex h-11 items-center whitespace-nowrap rounded-full border px-4 transition-colors duration-150 md:h-9 ${on ? 'border-ink font-medium text-ink' : 'border-line-2 text-ink-2 hover:text-ink'}`}
              >
                {s.short}
              </a>
            );
          })}
        </div>
      </nav>
    </>
  );
}
