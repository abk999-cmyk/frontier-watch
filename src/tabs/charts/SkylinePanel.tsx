import { lazy, use, useMemo, useState } from 'react';
import type { BenchGroup, Model, ScoresData } from '../../../shared/types.ts';
import { Lazy3D } from '../../components/three/Lazy3D.tsx';
import { Button, ChartFrame, DataTableNE, EmptyState, LabMark, SegmentedControl, sourcesHref } from '../../components/ne/index.ts';
import { ErrorBoundary } from '../../components/ui/basic.tsx';
import { GROUP_SHORT } from '../../lib/benchGroups.ts';
import { load, useCore, useSummary } from '../../lib/data.ts';
import { addMonths } from '../../lib/filters.ts';
import { dayMonthYear, fmtBench } from '../../lib/format.ts';
import { indexScores, type ScoreIndex } from '../../lib/scores.ts';
import { useNarrow } from './common.tsx';
import { useModelScope } from './filters.tsx';
import { buildSkyline, silhouette, skylineGroups } from './skyline.ts';

// three.js and the scene download only after a tap.
const BenchSkyline = lazy(() => import('../../components/three/BenchSkyline.tsx'));

type Since = '12m' | '2025' | 'all';

const indexCache = new WeakMap<object, ScoreIndex>();
const scoreIndex = (s: ScoresData) => {
  let i = indexCache.get(s.records);
  if (!i) indexCache.set(s.records, (i = indexScores(s.records)));
  return i;
};

/**
 * Explore 3D › Benchmark skyline (moved here from Models): one bar per flagship model and
 * benchmark, height = where the score sits in that benchmark's range. Its own small filter state
 * (benchmark group, release window) on top of the page's lab / weights filters. Flat silhouette
 * first; WebGL after "Load 3D view".
 */
export default function SkylinePanel({ live, onLoad }: { live: boolean; onLoad: () => void }) {
  const core = useCore();
  const summary = useSummary();
  const scores = use(load<ScoresData>('scores'));
  const narrow = useNarrow();
  const { keep } = useModelScope();
  const groups = useMemo(() => skylineGroups(core.benchmarks), [core.benchmarks]);
  const [group, setGroup] = useState<'all' | BenchGroup>('all');
  const [since, setSince] = useState<Since>('2025');

  const sinceIso = since === 'all' ? null : since === '2025' ? '2025-01-01' : addMonths(summary.asOf, -12);
  const sky = useMemo(
    () =>
      buildSkyline(core.models, core.benchmarks, scoreIndex(scores), {
        group,
        since: sinceIso,
        keep: (m: Model) => keep({ modelId: m.id, name: m.name, open: m.openWeights ?? undefined, g: m.labGroup, date: m.released }),
      }),
    [core.models, core.benchmarks, scores, group, sinceIso, keep],
  );
  const sil = useMemo(() => silhouette(sky), [sky]);
  const h = narrow ? 380 : 520;
  const cellCount = sky.cells.size;

  const preview = (
    <svg viewBox={`0 0 ${Math.max(1, sil.length) * 10} 100`} preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-3/5 w-full opacity-60" role="img" aria-label="Flat preview: each model's average height across the skyline">
      {sil.map((s, i) => (
        <rect key={s.model.id} x={i * 10 + 1.5} width={7} y={100 - (8 + s.h * 92)} height={8 + s.h * 92} fill={`var(--lab-${s.model.labGroup})`} opacity={0.75} />
      ))}
    </svg>
  );

  return (
    <div className="flex flex-col gap-3">
      <ChartFrame
        actions={
          <>
            <SegmentedControl<'all' | BenchGroup> size="sm" label="Benchmark group" value={group} onChange={setGroup} options={[{ value: 'all', label: 'All' }, ...groups.map((g) => ({ value: g, label: GROUP_SHORT[g] }))]} />
            <SegmentedControl<Since>
              size="sm"
              label="Released"
              value={since}
              onChange={setSince}
              options={[
                { value: '12m', label: 'Last 12 months' },
                { value: '2025', label: 'Since 2025' },
                { value: 'all', label: 'All' },
              ]}
            />
          </>
        }
        table={() => (
          <DataTableNE
            caption="Benchmark skyline: scores by model"
            rows={[...sky.models].reverse()}
            rowKey={(m) => m.id}
            dense
            searchable
            maxHeight={480}
            minWidth={Math.max(640, 200 + sky.cols.length * 96)}
            columns={[
              { key: 'm', label: 'Model', rowHeader: true, sort: (m) => m.name, render: (m) => <LabMark group={m.labGroup} label={m.name} /> },
              { key: 'd', label: 'Released', sort: (m) => m.released, text: (m) => dayMonthYear(m.released), render: (m) => dayMonthYear(m.released) },
              ...sky.cols.map((c) => ({
                key: c.key,
                label: c.bench.short,
                numeric: true,
                sort: (m: Model) => sky.cells.get(`${m.id}|${c.key}`)?.value ?? null,
                render: (m: Model) => {
                  const cell = sky.cells.get(`${m.id}|${c.key}`);
                  return cell ? <span className={cell.sota ? 'font-semibold text-ink' : ''}>{fmtBench(cell.value, c.bench)}</span> : <span className="text-ink-3">—</span>;
                },
              })),
            ]}
          />
        )}
        source={
          <>
            Registry scores: {sky.models.length} flagship models × {sky.cols.length} benchmarks, {cellCount} results. Bar height is the score’s place in that benchmark’s range; bold in the table set a new best on release.
          </>
        }
        sourceHref={sourcesHref({ host: 'epoch.ai' })}
      >
        {!cellCount ? (
          <EmptyState title="No scores in this selection">Widen the release window or pick another benchmark group.</EmptyState>
        ) : !live ? (
          <div className="relative" style={{ height: h }}>
            {preview}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
              <Button variant="primary" onClick={onLoad}>
                Load 3D view
              </Button>
              <span className="t-small rounded-[6px] bg-ground px-2 text-ink-3">
                {sky.models.length} models × {sky.cols.length} benchmarks · drag to orbit
              </span>
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-[12px] border border-line">
            <ErrorBoundary label="3D skyline">
              <Lazy3D height={h} fallback={<div className="relative h-full">{preview}</div>}>
                {(visible) => <BenchSkyline models={sky.models} cols={sky.cols} cells={sky.cells} active={visible} />}
              </Lazy3D>
            </ErrorBoundary>
            <p className="t-small pointer-events-none absolute bottom-0 left-0 m-0 p-3 text-ink-3">x: models in release order · depth: benchmarks · drag to orbit, hover a bar</p>
          </div>
        )}
      </ChartFrame>
    </div>
  );
}
