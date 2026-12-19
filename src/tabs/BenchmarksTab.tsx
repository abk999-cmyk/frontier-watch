import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { ActivePill } from '../components/filters/Filters.tsx';
import { SearchInput } from '../components/filters/SearchInput.tsx';
import { Button } from '../components/ne/Button.tsx';
import { FiltersButton, FiltersSheet, type FilterPreset } from '../components/ne/Filters.tsx';
import { Page, PageHeader } from '../components/ne/Page.tsx';
import { SegmentedControl } from '../components/ne/SegmentedControl.tsx';
import { TopBarSlot } from '../components/ne/TopBarSlot.tsx';
import { Skeleton } from '../components/ui/basic.tsx';
import { Chip } from '../components/ui/Chip.tsx';
import { load, useLeaderboard, useSummary } from '../lib/data.ts';
import { ColumnsButton, HeadlineColumnsPanel } from './bench/Columns.tsx';
import { useMedia } from './bench/hooks.ts';
import { Leaderboard } from './bench/Leaderboard.tsx';
import { activePreset, applyPreset, DEFAULTS, initialFilters, MX_DEFAULTS, needsAllScores, pillSpecs, type MatrixCols, type PresetId } from './bench/model.ts';

const MatrixView = lazy(() => import('./bench/MatrixView.tsx'));
const MatrixColumnsPanel = lazy(() => import('./bench/MatrixView.tsx').then((m) => ({ default: m.MatrixColumnsPanel })));
const FilterSheetBody = lazy(() => import('./bench/FilterSheetBody.tsx'));

/** Start the full matrix's code and data (on hover/focus/touch of its switch). */
const warmMatrix = () => {
  import('./bench/MatrixView.tsx').catch(() => {});
  load('core').catch(() => {});
  load('scores').catch(() => {});
};
const warmSheet = () => void import('./bench/FilterSheetBody.tsx').catch(() => {});

type View = 'leaderboard' | 'matrix';
const readView = (): View => (/[?&]view=matrix(&|$)/.test(location.hash) ? 'matrix' : 'leaderboard');

/**
 * Models: who leads, on what. Default view is the leaderboard (leaderboard.json only); the full
 * matrix (core + scores, windowed) loads on demand. One Filters button and three presets
 * replace the old wall of controls; active filters show as removable pills.
 */
export default function BenchmarksTab() {
  const lb = useLeaderboard();
  const { asOf } = useSummary();
  const wide = useMedia('(min-width: 768px)');

  const [view, setViewState] = useState<View>(readView);
  const [f, setF] = useState(() => initialFilters(asOf));
  const [hidden, setHidden] = useState<string[]>([]);
  const [mx, setMx] = useState<MatrixCols>(MX_DEFAULTS);
  const [rankBy, setRankBy] = useState('eci');
  const [sheet, setSheet] = useState(false);
  const [sheetUsed, setSheetUsed] = useState(false);
  const [stats, setStats] = useState({ count: 0, cols: 0, benches: 0 });
  const onStats = useCallback((s: { count: number; cols: number; benches?: number }) => setStats((p) => (p.count === s.count && p.cols === s.cols && p.benches === (s.benches ?? s.cols) ? p : { ...s, benches: s.benches ?? s.cols })), []);

  const setView = (v: View) => {
    setViewState(v);
    setF((p) => (p.sortCol ? { ...p, sortCol: null } : p));
    history.replaceState(history.state, '', v === 'matrix' ? '#models?view=matrix' : '#models');
  };
  const openSheet = () => {
    setSheetUsed(true);
    setSheet(true);
  };

  // The tables render from deferred copies: React renders them in interruptible slices, so a
  // preset or filter change never blocks input with one long task (the pills update at once).
  const df = useDeferredValue(f);
  const dHidden = useDeferredValue(hidden);
  const dMx = useDeferredValue(mx);
  const dRankBy = useDeferredValue(rankBy);

  const names = useMemo(() => new Map(lb.models.map((m) => [m.id, m.name])), [lb.models]);
  const specs = pillSpecs(f, (id) => names.get(id) ?? id);
  const pills: ActivePill[] = specs.map((s) => ({ key: s.key, label: s.label, onClear: () => setF((p) => ({ ...p, ...s.clear })) }));
  // Phones search inside the Filters sheet, so the query shows as a pill there.
  if (!wide && f.q.trim()) pills.unshift({ key: 'q', label: `“${f.q.trim()}”`, onClear: () => setF((p) => ({ ...p, q: '' })) });
  if (view === 'leaderboard') {
    if (hidden.length) pills.push({ key: 'hidden', label: `Hiding ${hidden.length} column${hidden.length > 1 ? 's' : ''}`, onClear: () => setHidden([]) });
    const col = lb.benchmarks.find((b) => b.id === f.sortCol);
    if (col && wide) pills.push({ key: 'sortCol', label: `Sorted by ${col.name}`, onClear: () => setF((p) => ({ ...p, sortCol: null })) });
  }
  const clearAll = () => {
    setF((p) => ({ ...DEFAULTS, sort: p.sort }));
    setHidden([]);
    setMx((m) => ({ ...MX_DEFAULTS, density: m.density }));
  };

  const presets: (FilterPreset & { id: PresetId })[] = [
    { id: 'frontier', label: 'Frontier now' },
    { id: 'open', label: 'Open weights' },
    { id: 'all', label: `All ${lb.totals.models} models` },
  ];
  const preset = activePreset(f, asOf);
  const onPreset = (id: string) => setF((p) => applyPreset(p, id as PresetId, asOf));
  const presetLabel = preset && !f.q.trim() ? presets.find((p) => p.id === preset)!.label : null;
  // The phone list names the preset in its header row ("Frontier now · 22 scored"), so it skips
  // the pills that preset implies and shows only the extra filters.
  const presetKeys = new Set(presetLabel ? pillSpecs(applyPreset(DEFAULTS, preset!, asOf)).map((p) => p.key) : []);
  const phonePills = pills.filter((p) => !presetKeys.has(p.key));

  // The view lives in the hash (#models?view=matrix); follow it when the hash changes in place.
  useEffect(() => {
    const sync = () => setViewState(readView());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const t = lb.totals;
  const lede = `${t.models} models, ${t.benchmarks} benchmarks, ${t.results.toLocaleString()} published results (${Math.round(t.independentShare * 100)}% independent).${f.sort === 'newest' && !f.sortCol ? ' Newest first.' : ''}`;

  const viewSwitch = (
    <div onPointerEnter={warmMatrix} onFocusCapture={warmMatrix} onTouchStart={warmMatrix}>
      <SegmentedControl
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: 'leaderboard', label: 'Leaderboard' },
          { value: 'matrix', label: `Full matrix · ${t.benchmarks} benchmarks` },
        ]}
      />
    </div>
  );

  return (
    <Page>
      <div className="flex flex-col gap-6 max-md:gap-4">
        <PageHeader className="max-md:sr-only" title="Models" lede={lede} actions={wide ? viewSwitch : undefined} />

        {wide ? (
          <div className="flex flex-wrap items-center gap-3 border-y border-line py-3">
            <SearchInput value={f.q} onChange={(q) => setF((p) => ({ ...p, q }))} placeholder="Search models" className="min-w-[200px] flex-[0_1_280px]" />
            <div role="group" aria-label="Presets" className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
              {presets.map((p) => (
                <Chip key={p.id} active={preset === p.id} onClick={() => onPreset(p.id)}>
                  {p.label}
                </Chip>
              ))}
            </div>
            <div className="ml-auto flex gap-2">
              <span className="contents" onPointerEnter={warmSheet} onFocusCapture={warmSheet}>
                <FiltersButton count={specs.length} onClick={openSheet} expanded={sheet} />
              </span>
              {view === 'leaderboard' ? (
                <ColumnsButton summary={hidden.length ? `${lb.benchmarks.length - hidden.length} of ${lb.benchmarks.length}` : `headline ${lb.benchmarks.length}`}>
                  <HeadlineColumnsPanel benches={lb.benchmarks} hidden={hidden} setHidden={setHidden} />
                </ColumnsButton>
              ) : (
                <ColumnsButton summary={`${stats.benches} of ${t.benchmarks} benchmarks`} width={380}>
                  <Suspense fallback={<Skeleton h={240} />}>
                    <MatrixColumnsPanel mx={mx} setMx={setMx} />
                  </Suspense>
                </ColumnsButton>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* The shell's own magnifier opens Sources; model search lives in the Filters sheet. */}
            <TopBarSlot>
              <span className="contents" onTouchStart={warmSheet}>
                <FiltersButton size="sm" count={specs.length + (f.q.trim() ? 1 : 0)} onClick={openSheet} expanded={sheet} />
              </span>
            </TopBarSlot>
            {view === 'matrix' && viewSwitch}
          </>
        )}

        {view === 'leaderboard' ? (
          <>
            <Leaderboard
              lb={lb}
              asOf={asOf}
              f={df}
              setF={setF}
              hidden={dHidden}
              pills={wide ? pills : phonePills}
              onClearAll={clearAll}
              wide={wide}
              rankBy={dRankBy}
              setRankBy={setRankBy}
              presetLabel={presetLabel}
              onStats={onStats}
            />
            {!wide && (
              <Button onClick={() => setView('matrix')} onPointerEnter={warmMatrix} onTouchStart={warmMatrix} className="w-full">
                Full matrix · all {t.benchmarks} benchmarks
              </Button>
            )}
          </>
        ) : (
          <Suspense
            fallback={
              <div className="flex flex-col gap-3">
                <p className="t-small m-0 text-ink-3">Loading every result…</p>
                <Skeleton h={560} />
              </div>
            }
          >
            <MatrixView rows={lb.models} f={df} setF={setF} mx={dMx} setMx={setMx} pills={pills} onClearAll={clearAll} onStats={onStats} />
          </Suspense>
        )}
      </div>

      {sheetUsed && (
        <FiltersSheet
          open={sheet}
          onClose={() => setSheet(false)}
          presets={presets}
          preset={preset}
          onPreset={onPreset}
          activeCount={pills.length}
          onClearAll={clearAll}
          resultLabel={`Show ${stats.count} model${stats.count === 1 ? '' : 's'}`}
        >
          <Suspense fallback={<Skeleton h={480} />}>
            <FilterSheetBody
              f={f}
              setF={setF}
              asOf={asOf}
              rows={lb.models}
              ncols={stats.cols}
              showSort={wide || view === 'matrix'}
              showSearch={!wide}
              allScoresNote={view === 'leaderboard' && !needsAllScores(f) ? 'loads every result' : undefined}
              columns={
                !wide && view === 'matrix' ? (
                  <Suspense fallback={<Skeleton h={200} />}>
                    <MatrixColumnsPanel mx={mx} setMx={setMx} />
                  </Suspense>
                ) : undefined
              }
            />
          </Suspense>
        </FiltersSheet>
      )}
    </Page>
  );
}
