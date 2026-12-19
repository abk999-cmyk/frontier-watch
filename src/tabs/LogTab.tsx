import { lazy, startTransition, Suspense, use, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { AlanData, BreakthroughsData } from '../../shared/types.ts';
import { ActiveFilters } from '../components/filters/Filters.tsx';
import { SearchInput } from '../components/filters/SearchInput.tsx';
import { Button, Chip, EmptyState, FiltersButton, Page, PageHeader, Section, SourceLine, sourcesHref, TopBarSlot } from '../components/ne/index.ts';
import { load } from '../lib/data.ts';
import { todayIso } from '../lib/filters.ts';
import { AsiChecklist, IndicatorNote } from './log/AsiChecklist.tsx';
import { statusesAt } from './log/asiStatus.ts';
import { LogFeed, type OnFilter } from './log/LogFeed.tsx';
import { filterPills, LogFiltersSheet } from './log/LogFiltersSheet.tsx';
import {
  activeLogFilterCount,
  activePreset,
  buildLogAsync,
  dateCeiling,
  EMPTY_LOG_FILTERS,
  evidenceCounts,
  filterLog,
  filtersFromQuery,
  filtersToQuery,
  isCountdownView,
  LOG_PRESETS,
  monthCounts,
  presetFilters,
  SHEET_PRESETS,
  sortLog,
  VISIBLE_PRESETS,
  type LogEntry,
  type LogFilters,
  type LogSort,
} from './log/logModel.ts';

// The countdown chart (and with it ECharts) loads only when the countdown filter is on.
const CountdownChart = lazy(() => import('./log/CountdownChart.tsx'));

const readHashQuery = () => (typeof location === 'undefined' ? '' : (location.hash.split('?')[1] ?? ''));

/** First rows rendered; "Show more" adds a page at a time. Phones get a shorter first page. */
const pageSize = () => (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches ? 20 : 30);

/* Both bundles start downloading before either suspends (no waterfall). If breakthroughs.json
   fails, the feed still shows Alan's logs. */
let btP: Promise<BreakthroughsData | null> | null = null;
const loadBreakthroughs = () => (btP ??= load<BreakthroughsData>('breakthroughs').catch(() => null));

/* The merged feed is built once per data load (not per visit), in yielding steps behind the
   skeleton, so the first visit never blocks the main thread for long. */
let built: { alan: AlanData; bt: BreakthroughsData | null; log: Promise<LogEntry[]> } | null = null;
function useLogData() {
  const alan$ = load<AlanData>('alan');
  const bt$ = loadBreakthroughs();
  const alan = use(alan$);
  const bt = use(bt$);
  if (!built || built.alan !== alan || built.bt !== bt) built = { alan, bt, log: buildLogAsync(alan?.agi, alan?.asi, bt?.breakthroughs) };
  return { alan, log: use(built.log), btMissing: !bt };
}

export default function LogTab() {
  return (
    <Page>
      <div className="flex flex-col gap-6">
        <PageHeader title="Log" lede="What happened, with evidence: Alan Thompson’s countdown moves and ASI evidence, and graded AI discoveries in math and science. Newest first." />
        <Suspense fallback={<FeedSkeleton />}>
          <LogBody />
        </Suspense>
      </div>
    </Page>
  );
}

function LogBody() {
  const { alan, log, btMissing } = useLogData();
  const today = todayIso();
  const items = useMemo(() => alan?.asi?.items ?? [], [alan]);
  const events = useMemo(() => alan?.asi?.events ?? [], [alan]);

  const [f, setF] = useState<LogFilters>(() => filtersFromQuery(readHashQuery(), today));
  const [sort, setSort] = useState<LogSort>('newest');
  const [PAGE] = useState(pageSize); // fixed per visit
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState(false);
  const feedRef = useRef<HTMLElement>(null);

  const patch = useCallback((p: Partial<LogFilters>) => {
    setF((prev) => ({ ...prev, ...p }));
    setLimit(PAGE);
  }, [PAGE]);
  const toggle = useCallback<OnFilter>((k, v) => {
    setF((prev) => ({ ...prev, [k]: prev[k].includes(v) ? prev[k].filter((x) => x !== v) : [...prev[k], v] }));
    setLimit(PAGE);
  }, [PAGE]);
  const clearAll = useCallback(() => {
    setF(EMPTY_LOG_FILTERS);
    setLimit(PAGE);
  }, [PAGE]);
  const onSort = useCallback((s: LogSort) => {
    setSort(s);
    setLimit(PAGE);
  }, [PAGE]);

  // Filtering runs on deferred copies so typing and taps stay responsive.
  const df = useDeferredValue(f);
  const dsort = useDeferredValue(sort);
  const filtered = useMemo(() => sortLog(filterLog(log, df), dsort), [log, df, dsort]);
  const counts = useMemo(() => monthCounts(filtered), [filtered]);
  const evidence = useMemo(() => evidenceCounts(log), [log]);
  const asOf = dateCeiling(df.date);
  const statuses = useMemo(() => statusesAt(items, events, asOf), [items, events, asOf]);
  const pctDomain = useMemo<[number, number]>(() => {
    const p = log.flatMap((e) => (e.pct === null ? [] : [e.pct]));
    return p.length ? [Math.min(...p), Math.max(...p)] : [0, 100];
  }, [log]);
  // Today's reading: the newest countdown entry, if it matches the live gauge.
  const nowId = useMemo(() => log.find((e) => e.kind === 'countdown' && e.pct === alan?.agi?.value)?.id ?? null, [log, alan]);

  const preset = activePreset(f, today);
  const onPreset = useCallback(
    (id: string) => {
      setF((prev) => (activePreset(prev, today) === id ? { ...EMPTY_LOG_FILTERS, q: prev.q } : presetFilters(id, today, prev.q)));
      setLimit(PAGE);
    },
    [today, PAGE],
  );
  const presets = useMemo(() => LOG_PRESETS.filter((p) => SHEET_PRESETS.includes(p.id)).map(({ id, label }) => ({ id, label })), []);

  // The search and the preset (or type / indicator / lab) live in the URL, as on Sources:
  // #log?preset=countdown&q=gemini survives a reload and can be shared.
  useEffect(() => {
    if (!location.hash.startsWith('#log')) return;
    const qs = filtersToQuery(f, today);
    const next = `#log${qs ? `?${qs}` : ''}`;
    if (location.hash !== next) history.replaceState(history.state, '', next);
  }, [f, today]);
  // Back/Forward, an edited hash, or the Log link while already here: read the URL again.
  const current = useRef(f);
  current.current = f;
  useEffect(() => {
    const onNav = () => {
      if (!location.hash.startsWith('#log')) return;
      const next = filtersFromQuery(readHashQuery(), today);
      if (filtersToQuery(next, today) === filtersToQuery(current.current, today)) return;
      setF(next);
      setLimit(PAGE);
    };
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => {
      window.removeEventListener('popstate', onNav);
      window.removeEventListener('hashchange', onNav);
    };
  }, [today, PAGE]);
  const activeCount = activeLogFilterCount(f);
  const pills = filterPills(f, patch, toggle, items, pctDomain);

  // A filter set from inside the list or the checklist brings the top of the feed back into view.
  const revealFeed = useCallback(() => {
    const el = feedRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
  }, []);
  const onRowFilter = useCallback<OnFilter>(
    (k, v) => {
      toggle(k, v);
      revealFeed();
    },
    [toggle, revealFeed],
  );
  // A checklist tap shows that indicator's evidence (tap again to clear).
  const onPickIndicator = useCallback(
    (id: string) => {
      setF((prev) => ({ ...prev, indicators: prev.indicators.length === 1 && prev.indicators[0] === id ? [] : [id] }));
      setLimit(PAGE);
      revealFeed();
    },
    [PAGE, revealFeed],
  );

  const jumpToChecklist = useCallback(() => document.getElementById('asi-checklist')?.scrollIntoView({ block: 'start' }), []);
  const asiCounts = useMemo(() => {
    let achieved = 0;
    for (const s of statuses.values()) if (s === 'achieved') achieved++;
    return { achieved };
  }, [statuses]);

  const shown = filtered.slice(0, limit);
  const oneIndicator = df.indicators.length === 1 ? items.find((i) => String(i.id) === df.indicators[0]) : undefined;
  const stale = df !== f || dsort !== sort;

  const filtersButton = (size: 'md' | 'sm') => <FiltersButton size={size} count={activeCount} onClick={() => setSheet(true)} expanded={sheet} />;

  return (
    <>
      <TopBarSlot>{filtersButton('sm')}</TopBarSlot>
      <div className="flex flex-wrap items-start gap-12">
        <section ref={feedRef} id="log-feed" aria-label="Log entries" className="flex min-w-0 flex-[999_1_640px] flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-3">
            <SearchInput value={f.q} onChange={(q) => patch({ q })} placeholder="Search the log…" className="min-w-0 flex-[1_1_240px] md:max-w-[320px]" />
            <div role="group" aria-label="Presets" className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
              {VISIBLE_PRESETS.map((id) => (
                <Chip key={id} active={preset === id} onClick={() => onPreset(id)}>
                  {LOG_PRESETS.find((p) => p.id === id)!.label}
                </Chip>
              ))}
            </div>
            {/* Phones: the checklist sits below the feed, so a jump to it comes first. */}
            <Button size="sm" variant="ghost" onClick={jumpToChecklist} className="px-0! md:hidden" aria-controls="asi-checklist">
              ASI checklist · {asiCounts.achieved} of {items.length} achieved ↓
            </Button>
            <div className="ml-auto max-md:hidden">{filtersButton('md')}</div>
          </div>
          <ActiveFilters pills={pills} onClearAll={clearAll} count={filtered.length} total={log.length} noun={filtered.length === 1 ? 'entry' : 'entries'} />

          {isCountdownView(df) && (
            <div className="pt-4">
              <Suspense fallback={<div aria-hidden className="shimmer h-[340px] rounded-[8px] bg-surface" />}>
                <CountdownChart history={alan?.agi?.history ?? []} value={alan?.agi?.value ?? 0} date={df.date} />
              </Suspense>
            </div>
          )}
          {oneIndicator && <IndicatorNote item={oneIndicator} status={statuses.get(oneIndicator.id) ?? oneIndicator.status} count={evidence.get(oneIndicator.id) ?? 0} />}

          <div className={`pt-4 transition-opacity duration-150 ${stale ? 'opacity-60' : ''}`}>
            {filtered.length === 0 ? (
              <EmptyState
                title="No entries match these filters"
                action={
                  <Button size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                }
              >
                Widen the date range or drop a filter. Grades (significance, verification) only exist on breakthroughs; the countdown reading only on countdown entries.
              </EmptyState>
            ) : (
              <LogFeed entries={shown} grouped={dsort === 'newest' || dsort === 'oldest'} q={df.q} counts={counts} nowId={nowId} onFilter={onRowFilter} />
            )}
          </div>

          {filtered.length > limit && (
            <div className="flex flex-wrap items-center gap-3">
              {/* Transitions: rendering a long page of rows yields to input instead of blocking it. */}
              <Button size="sm" onClick={() => startTransition(() => setLimit((l) => l + PAGE))}>
                Show {Math.min(PAGE, filtered.length - limit)} more
              </Button>
              <Button size="sm" variant="ghost" onClick={() => startTransition(() => setLimit(Number.POSITIVE_INFINITY))}>
                Show all {filtered.length.toLocaleString()}
              </Button>
              <span className="t-small text-ink-3 tnum">
                {limit} of {filtered.length.toLocaleString()}
              </span>
            </div>
          )}
          {btMissing && <p className="t-small m-0 text-ink-3">Breakthroughs couldn’t load (breakthroughs.json). Showing Alan’s logs only.</p>}
          <SourceLine href={sourcesHref({ host: 'lifearchitect.ai' })}>Dr Alan D. Thompson, LifeArchitect.ai (countdown, ASI evidence, discoveries); curated breakthroughs file</SourceLine>
        </section>

        <Section id="asi-checklist" level={3} title="ASI checklist" lede="Alan’s 50 indicators of superintelligence, by phase. Tap one for its evidence." className="flex-[1_1_320px]">
          <AsiChecklist items={items} statuses={statuses} asOf={asOf} selected={f.indicators} onPick={onPickIndicator} evidence={evidence} />
          <SourceLine href={sourcesHref({ host: 'lifearchitect.ai' })}>Dr Alan D. Thompson, LifeArchitect.ai ASI checklist</SourceLine>
        </Section>
      </div>

      <LogFiltersSheet
        open={sheet}
        onClose={() => setSheet(false)}
        entries={log}
        items={items}
        f={f}
        patch={patch}
        sort={sort}
        onSort={onSort}
        presets={presets}
        preset={preset}
        onPreset={onPreset}
        activeCount={activeCount}
        onClearAll={clearAll}
        resultCount={filtered.length}
        pctDomain={pctDomain}
      />
    </>
  );
}

function FeedSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4">
      <div className="shimmer h-10 max-w-[560px] rounded-[8px] bg-surface" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 border-t border-line py-4">
          <div className="shimmer h-4 w-2/3 rounded-[4px] bg-surface" />
          <div className="shimmer h-3 w-1/2 rounded-[4px] bg-surface" />
        </div>
      ))}
    </div>
  );
}
