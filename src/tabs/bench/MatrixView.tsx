import { useCallback, useEffect, useMemo, type Dispatch, type SetStateAction } from 'react';
import { BENCH_GROUP_ORDER, type BenchGroup } from '../../../shared/types.ts';
import { ActiveFilters, MultiSelectList, ToggleFilter, type ActivePill, type Option } from '../../components/filters/Filters.tsx';
import { Button } from '../../components/ne/Button.tsx';
import { EmptyState } from '../../components/ne/EmptyState.tsx';
import { SourceLine } from '../../components/ne/Page.tsx';
import { SegmentedControl } from '../../components/ne/SegmentedControl.tsx';
import { InfoTip } from '../../components/ui/misc.tsx';
import { useCore, useScores } from '../../lib/data.ts';
import { countBy } from '../../lib/filters.ts';
import { sourcesHref } from '../../lib/ui-state.ts';
import { benchCount, buildColumns, orderByRecentData, RECENT_MODELS, resolveCells } from './columns.ts';
import { GROUP_LABEL, GROUP_SHORT } from '../../lib/benchGroups.ts';
import { HOW_TO_READ } from './help.ts';
import { scoreIndex } from './hooks.ts';
import { Matrix } from './Matrix.tsx';
import { Reveal } from './Reveal.tsx';
import { bestInView, filterRows, matchRow, orderRows, type CellAt, type Filters, type LbRow, type MatrixCols } from './model.ts';

export interface MatrixViewProps {
  rows: LbRow[];
  f: Filters;
  setF: Dispatch<SetStateAction<Filters>>;
  mx: MatrixCols;
  setMx: Dispatch<SetStateAction<MatrixCols>>;
  pills: ActivePill[];
  onClearAll: () => void;
  onStats: (s: { count: number; cols: number; benches: number }) => void;
}

/**
 * Every model × every benchmark, windowed. Loads core + scores (this chunk only loads when the
 * view opens). Rows are filtered with the same logic as the leaderboard; ★ is computed against
 * every registry model (so filtering never changes who set a record).
 */
export default function MatrixView({ rows: allRows, f, setF, mx, setMx, pills, onClearAll, onStats }: MatrixViewProps) {
  const core = useCore();
  const { records } = useScores();
  const idx = scoreIndex(records);
  const coreById = useMemo(() => new Map(core.models.map((m) => [m.id, m])), [core.models]);
  const allCols = useMemo(() => buildColumns(core.benchmarks), [core.benchmarks]);
  const colsBase = useMemo(
    () => allCols.filter((c) => (!mx.groups.length || mx.groups.includes(c.group)) && (!mx.benches.length || mx.benches.includes(c.bench.id)) && (!mx.hideSaturated || !c.bench.saturatedOn)),
    [allCols, mx.groups, mx.benches, mx.hideSaturated],
  );
  const { cells } = useMemo(() => resolveCells(core.models, colsBase, idx, { effort: f.effort, prov: f.prov }), [core.models, colsBase, idx, f.effort, f.prov]);
  // Default order: the benchmarks the newest registry models report come first (a fixed set of
  // models, so the order holds still while filters change).
  const newest = useMemo(
    () =>
      core.models
        .filter((m) => m.status !== 'announced')
        .sort((a, b) => b.released.localeCompare(a.released))
        .slice(0, RECENT_MODELS)
        .map((m) => m.id),
    [core.models],
  );
  const colsOrdered = useMemo(() => (mx.order === 'recent' ? orderByRecentData(colsBase, newest, (m, k) => cells.has(`${m}|${k}`)) : colsBase), [mx.order, colsBase, newest, cells]);

  // "Hide empty columns" looks at the models passing the model-level filters.
  const base = useMemo(() => allRows.filter((r) => matchRow(r, f)), [allRows, f]);
  const cols = useMemo(() => (mx.hideEmpty ? colsOrdered.filter((c) => base.some((r) => cells.has(`${r.id}|${c.key}`))) : colsOrdered), [mx.hideEmpty, colsOrdered, base, cells]);
  const nBench = useMemo(() => benchCount(cols), [cols]);
  const cell = useCallback<CellAt>(
    (r, i) => {
      const c = cells.get(`${r.id}|${cols[i].key}`);
      return c && { v: c.value, lab: c.rec.prov === 'lab', sota: c.sota };
    },
    [cells, cols],
  );
  const hib = useMemo(() => cols.map((c) => ({ key: c.key, higherIsBetter: c.bench.higherIsBetter })), [cols]);
  const rows = useMemo(() => filterRows(allRows, f, cols.length, cell), [allRows, f, cols.length, cell]);
  const models = useMemo(
    () => orderRows(rows, f, hib, cell, (r) => coreById.get(r.id)?.eci?.value).flatMap((r) => coreById.get(r.id) ?? []),
    [rows, f, hib, cell, coreById],
  );
  const best = useMemo(() => {
    const b = bestInView(rows, hib, cell);
    return new Map(cols.flatMap((c, i) => (b[i] === undefined ? [] : [[c.key, b[i]!] as const])));
  }, [rows, hib, cell, cols]);
  const filled = useMemo(() => {
    let n = 0;
    for (const r of rows) for (const c of cols) if (cells.has(`${r.id}|${c.key}`)) n++;
    return n;
  }, [rows, cols, cells]);

  useEffect(() => onStats({ count: rows.length, cols: cols.length, benches: nBench }), [onStats, rows.length, cols.length, nBench]);

  const benchName = (id: string) => core.benchmarks.find((b) => b.id === id)?.name ?? id;
  const colPills: ActivePill[] = [
    ...mx.groups.map((g) => ({ key: `g${g}`, label: GROUP_SHORT[g as BenchGroup] ?? g, onClear: () => setMx((p) => ({ ...p, groups: p.groups.filter((x) => x !== g) })) })),
    ...(mx.benches.length ? [{ key: 'benches', label: mx.benches.length === 1 ? benchName(mx.benches[0]) : `${mx.benches.length} benchmarks`, onClear: () => setMx((p) => ({ ...p, benches: [] })) }] : []),
    ...(mx.hideSaturated ? [{ key: 'sat', label: 'Hiding saturated', onClear: () => setMx((p) => ({ ...p, hideSaturated: false })) }] : []),
    ...(!mx.hideEmpty ? [{ key: 'empty', label: 'Showing empty columns', onClear: () => setMx((p) => ({ ...p, hideEmpty: true })) }] : []),
    ...(f.sortCol ? [{ key: 'sortCol', label: `Sorted by ${allCols.find((c) => c.key === f.sortCol)?.label ?? f.sortCol}`, onClear: () => setF((p) => ({ ...p, sortCol: null })) }] : []),
  ];
  const years = !f.sortCol && (f.sort === 'newest' || f.sort === 'oldest');

  return (
    <>
      <div className="t-small flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* Counts say what they count: benchmarks (HLE's three columns are one benchmark), and
            filled cells (each shows the best of that model's results there), not raw results. */}
        <ActiveFilters
          pills={[...pills, ...colPills]}
          onClearAll={onClearAll}
          count={rows.length}
          total={allRows.length}
          noun={`models · ${nBench === core.benchmarks.length ? `all ${nBench}` : `${nBench} of ${core.benchmarks.length}`} benchmarks · ${filled.toLocaleString()} cells with a score`}
        />
        <span className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-3 max-md:hidden">
          <span>
            <span className="font-semibold text-ink">Bold</span> = best in view
          </span>
          <span>★ = new state of the art at release</span>
          <span>L = lab-reported · t = with tools</span>
          <InfoTip align="right" label="?">
            {HOW_TO_READ} Hover a cell for every source behind it; select a model for its sheet.
          </InfoTip>
        </span>
      </div>
      {models.length && cols.length ? (
        <div className="-mt-2 max-sm:-mx-5 pointer-coarse:mt-1">
          <Matrix
            models={models}
            cols={cols}
            cells={cells}
            idx={idx}
            vectors={core.scalingVectors}
            best={best}
            years={years}
            sortKey={f.sortCol}
            onSort={(k) => setF((p) => ({ ...p, sortCol: p.sortCol === k ? null : k }))}
            density={mx.density}
            sotaOnly={f.sotaOnly}
          />
        </div>
      ) : (
        <EmptyState
          title={models.length ? 'No benchmark columns in view' : 'No models match these filters'}
          action={
            <Button size="sm" onClick={onClearAll}>
              Clear filters
            </Button>
          }
        >
          {models.length ? 'Pick other benchmark groups, or show empty columns.' : 'Try another preset, or remove a filter above.'}
        </EmptyState>
      )}
      <SourceLine href={sourcesHref({ section: 'models' })}>Epoch AI Benchmarking Hub (CC-BY), third-party leaderboards and lab model cards</SourceLine>
    </>
  );
}

/** The matrix's Columns choices: benchmark groups, single benchmarks, empty/saturated, row height. */
export function MatrixColumnsPanel({ mx, setMx }: { mx: MatrixCols; setMx: Dispatch<SetStateAction<MatrixCols>> }) {
  const core = useCore();
  const { records } = useScores();
  const options = useMemo(() => {
    const perGroup = countBy(core.benchmarks, (b) => b.group);
    const filled = countBy(records, (r) => r.b);
    const groups: Option[] = BENCH_GROUP_ORDER.map((g) => ({ value: g, label: GROUP_LABEL[g], count: perGroup.get(g) ?? 0 }));
    const benches: Option[] = BENCH_GROUP_ORDER.flatMap((g) =>
      core.benchmarks.filter((b) => b.group === g).map((b) => ({ value: b.id, label: b.name, group: GROUP_LABEL[g], count: filled.get(b.id) ?? 0, hint: b.saturatedOn ? 'saturated' : undefined })),
    );
    return { groups, benches };
  }, [core.benchmarks, records]);
  return (
    <div className="flex flex-col gap-4">
      <section>
        <h3 className="t-small m-0 mb-2 font-medium text-ink">Benchmark groups</h3>
        <MultiSelectList options={options.groups} value={mx.groups} onChange={(v) => setMx((p) => ({ ...p, groups: v }))} searchable={false} />
      </section>
      <section className="border-t border-line pt-4">
        <h3 className="t-small m-0 mb-2 font-medium text-ink">Benchmarks</h3>
        <Reveal label="Pick single benchmarks…" open={mx.benches.length > 0}>
          <MultiSelectList options={options.benches} value={mx.benches} onChange={(v) => setMx((p) => ({ ...p, benches: v }))} searchable autoFocus={!mx.benches.length} />
        </Reveal>
      </section>
      <section className="flex flex-wrap gap-2 border-t border-line pt-4 pointer-coarse:gap-y-3">
        <ToggleFilter label="Hide empty columns" value={mx.hideEmpty} onChange={(v) => setMx((p) => ({ ...p, hideEmpty: v }))} />
        <ToggleFilter label="Hide saturated" value={mx.hideSaturated} onChange={(v) => setMx((p) => ({ ...p, hideSaturated: v }))} />
      </section>
      <section className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <h3 className="t-small m-0 font-medium text-ink">Column order</h3>
        <SegmentedControl
          size="sm"
          label="Column order"
          value={mx.order}
          onChange={(v) => setMx((p) => ({ ...p, order: v }))}
          options={[
            { value: 'recent', label: 'Newest models’ data first', title: `Groups and benchmarks with the most results among the ${RECENT_MODELS} newest models come first` },
            { value: 'standard', label: 'By group', title: 'HLE, software engineering, agentic, science, math, biology, indices' },
          ]}
        />
      </section>
      <section className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <h3 className="t-small m-0 font-medium text-ink">Rows</h3>
        <SegmentedControl
          size="sm"
          label="Row height"
          value={mx.density}
          onChange={(v) => setMx((p) => ({ ...p, density: v }))}
          options={[
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'compact', label: 'Compact' },
          ]}
        />
      </section>
    </div>
  );
}
