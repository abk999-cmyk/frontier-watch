import { lazy, useMemo, useState } from 'react';
import type { EciPoint, LabGroup } from '../../../shared/types.ts';
import type { SpaceAxis, SpacePoint } from '../../components/three/CapabilitySpace.tsx';
import { Lazy3D } from '../../components/three/Lazy3D.tsx';
import { Button, ChartFrame, DataTableNE, EmptyState, LabMark, SegmentedControl, sourcesHref } from '../../components/ne/index.ts';
import { ErrorBoundary } from '../../components/ui/basic.tsx';
import { useCore, useTrends } from '../../lib/data.ts';
import { frontier } from '../../lib/fit.ts';
import { dayMonthYear, fixed1, fmtFlop, yearFrac } from '../../lib/format.ts';
import { LAB_META, LAB_PATH } from '../../lib/labs.ts';
import { useTokens } from '../../lib/tokens.ts';
import { openModel } from '../../lib/ui-state.ts';
import { fmtHorizon, useNarrow, useReducedMotion } from './common.tsx';
import { ALL_GROUPS, useChartFilters, useModelScope } from './filters.tsx';

// three.js and the scene download only after a tap (this import is reached from the 3D branch only).
const CapabilitySpace = lazy(() => import('../../components/three/CapabilitySpace.tsx'));

type ZMode = 'compute' | 'metr' | 'lanes';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HORIZON_TICKS = [0.1, 1, 10, 60, 480, 2400, 10080, 43200];

/** Year ticks, or quarter ticks when the window is short. */
function timeTicks(lo: number, hi: number): SpaceAxis['ticks'] {
  const years: SpaceAxis['ticks'] = [];
  for (let y = Math.ceil(lo); y <= hi; y++) years.push({ v: y, label: String(y) });
  if (years.length >= 3) return years.length > 7 ? years.filter((_, i) => i % 2 === 0) : years;
  const out: SpaceAxis['ticks'] = [];
  for (let q = Math.ceil(lo * 4) / 4; q <= hi; q += 0.25) {
    const y = Math.floor(q + 1e-9);
    out.push({ v: q, label: `${MON[Math.round((q - y) * 12)]} ${String(y).slice(2)}` });
  }
  return out;
}

function niceTicks(lo: number, hi: number, max = 6): number[] {
  const span = hi - lo;
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => span / s <= max) ?? 100;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

/**
 * Explore 3D › Capability space: release date × ECI × (training compute, METR horizon or lab lane).
 * First paint is a flat SVG of the same points (also the low-power version); the WebGL scene
 * mounts only after "Load 3D view", and only one 3D scene is mounted on the page at a time.
 */
export default function CapabilitySpacePanel({ live, onLoad }: { live: boolean; onLoad: () => void }) {
  const core = useCore();
  const trends = useTrends();
  const t = useTokens();
  const narrow = useNarrow();
  const reduced = useReducedMotion();
  const { activeCount, clearAll } = useChartFilters();
  const { keep, picked, anyPicked } = useModelScope();

  const modelById = useMemo(() => new Map(core.models.map((m) => [m.id, m])), [core.models]);
  const metrLookup = useMemo(() => {
    const byId = new Map<string, number>();
    const byName = new Map<string, number>();
    for (const p of trends.metr) {
      if (p.modelId) byId.set(p.modelId, Math.max(byId.get(p.modelId) ?? 0, p.p50));
      byName.set(norm(p.name), Math.max(byName.get(norm(p.name)) ?? 0, p.p50));
    }
    return { byId, byName };
  }, [trends.metr]);

  // Base points with every candidate depth value resolved once. The 3D scene can't dim points, so a
  // model pick limits it in either pick mode.
  const base = useMemo(
    () =>
      trends.eci
        .filter((p) => Number.isFinite(p.eci) && keep({ ...p, g: p.labGroup }) && (!anyPicked || picked(p)))
        .map((p, i) => {
          const flop = (p as EciPoint & { flop?: number | null }).flop ?? (p.modelId ? modelById.get(p.modelId)?.trainingFlop : null) ?? null;
          const metr = (p.modelId ? metrLookup.byId.get(p.modelId) : undefined) ?? metrLookup.byName.get(norm(p.name)) ?? null;
          return { key: `${p.name}|${p.date}|${i}`, p, flop: flop && flop > 0 ? flop : null, metr: metr && metr > 0 ? metr : null };
        }),
    [trends.eci, keep, picked, anyPicked, modelById, metrLookup],
  );

  const counts = useMemo(() => ({ compute: base.filter((b) => b.flop).length, metr: base.filter((b) => b.metr).length, total: base.length }), [base]);
  const [zMode, setZMode] = useState<ZMode | null>(null);
  const mode: ZMode = zMode ?? (counts.compute >= 10 ? 'compute' : 'lanes');
  const [autoRotate, setAutoRotate] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const lanes = useMemo(() => ALL_GROUPS.filter((g) => base.some((b) => b.p.labGroup === g)), [base]);

  const { points, xAxis, yAxis, zAxis, zLabel } = useMemo(() => {
    const frontKeys = new Set(
      frontier(
        base,
        (b) => yearFrac(b.p.date),
        (b) => b.p.eci,
      ).map((b) => b.key),
    );
    const zOf = (b: (typeof base)[number]): { z: number | null; zText?: string } => {
      if (mode === 'compute') return b.flop ? { z: Math.log10(b.flop), zText: `${fmtFlop(b.flop)} FLOP` } : { z: null };
      if (mode === 'metr') return b.metr ? { z: Math.log10(b.metr), zText: fmtHorizon(b.metr) } : { z: null };
      return { z: lanes.indexOf(b.p.labGroup), zText: LAB_META[b.p.labGroup].label };
    };
    const pts: SpacePoint[] = base.map((b) => ({
      key: b.key,
      name: b.p.name,
      modelId: b.p.modelId,
      g: b.p.labGroup,
      date: b.p.date,
      x: yearFrac(b.p.date),
      eci: b.p.eci,
      eciLo: b.p.low,
      eciHi: b.p.high,
      frontier: frontKeys.has(b.key),
      flopText: b.flop ? `${fmtFlop(b.flop)} FLOP` : undefined,
      ...zOf(b),
    }));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.eci);
    const xLo = xs.length ? Math.min(...xs) - 0.08 : 2023;
    const xHi = xs.length ? Math.max(...xs) + 0.08 : 2027;
    const yLo = ys.length ? Math.floor((Math.min(...ys) - 2) / 10) * 10 : 0;
    const yHi = ys.length ? Math.ceil((Math.max(...ys) + 2) / 10) * 10 : 200;
    let z: SpaceAxis;
    let zLabel: string;
    if (mode === 'lanes') {
      z = { domain: [-0.6, Math.max(0.6, lanes.length - 0.4)], ticks: lanes.map((g, i) => ({ v: i, label: LAB_META[g].label })), title: 'Lab' };
      zLabel = 'Lab';
    } else {
      const zs = pts.map((p) => p.z).filter((v): v is number => v != null);
      const lo = zs.length ? Math.floor(Math.min(...zs) - 0.15) : mode === 'compute' ? 23 : 0;
      const hi = zs.length ? Math.ceil(Math.max(...zs) + 0.15) : mode === 'compute' ? 27 : 3;
      if (mode === 'compute') {
        const all: number[] = [];
        for (let v = lo; v <= hi; v++) all.push(v);
        z = { domain: [lo, hi], ticks: (all.length > 6 ? all.filter((_, i) => i % 2 === 0) : all).map((v) => ({ v, label: `1e${v}` })), title: 'Training FLOP (log)' };
        zLabel = 'Training compute';
      } else {
        const ticks = HORIZON_TICKS.map((m) => Math.log10(m))
          .filter((v) => v >= lo && v <= hi)
          .map((v) => ({ v, label: fmtHorizon(10 ** v) }));
        z = { domain: [lo, hi], ticks, title: 'METR 50% horizon (log)' };
        zLabel = 'METR 50% horizon';
      }
    }
    return {
      points: pts,
      xAxis: { domain: [xLo, xHi] as [number, number], ticks: timeTicks(xLo, xHi), title: 'Release date' },
      yAxis: { domain: [yLo, yHi] as [number, number], ticks: niceTicks(yLo, yHi).map((v) => ({ v, label: String(v) })), title: 'ECI' },
      zAxis: z,
      zLabel,
    };
  }, [base, mode, lanes]);

  const known = mode === 'compute' ? counts.compute : mode === 'metr' ? counts.metr : counts.total;
  const tableRows = useMemo(() => [...points].sort((a, b) => b.eci - a.eci), [points]);
  const h = narrow ? 380 : 520;
  const preview = <SpacePreview points={points} xAxis={xAxis} yAxis={yAxis} narrow={narrow} />;

  return (
    <ChartFrame
      actions={
        <SegmentedControl<ZMode>
          label="Depth axis"
          value={mode}
          onChange={setZMode}
          options={[
            { value: 'compute', label: 'Compute', title: `${counts.compute} of ${counts.total} models have a training-compute estimate` },
            { value: 'metr', label: 'METR horizon', title: `${counts.metr} of ${counts.total} models have a METR horizon` },
            { value: 'lanes', label: 'Lab lanes', title: 'One depth lane per lab' },
          ]}
        />
      }
      table={() => (
        <DataTableNE
          caption="Models in the capability space"
          rows={tableRows}
          rowKey={(r) => r.key}
          dense
          searchable
          maxHeight={480}
          minWidth={640}
          columns={[
            {
              key: 'n',
              label: 'Model',
              rowHeader: true,
              sort: (r) => r.name,
              render: (r) =>
                r.modelId ? (
                  <button type="button" className="text-left text-ink underline decoration-line-2 underline-offset-2 hover:decoration-ink" onClick={() => openModel(r.modelId!)}>
                    {r.name}
                  </button>
                ) : (
                  r.name
                ),
            },
            { key: 'g', label: 'Lab', sort: (r) => LAB_META[r.g].label, render: (r) => <LabMark group={r.g} label /> },
            { key: 'd', label: 'Released', sort: (r) => r.x, text: (r) => dayMonthYear(r.date), render: (r) => dayMonthYear(r.date) },
            { key: 'e', label: 'ECI', numeric: true, sort: (r) => r.eci, render: (r) => fixed1(r.eci) },
            { key: 'z', label: zLabel, numeric: true, sort: (r) => r.z, render: (r) => r.zText ?? '—' },
          ]}
        />
      )}
      source={
        <>
          Epoch AI Benchmarking Hub (CC-BY): every model Epoch rates{anyPicked ? ', limited to the picked models' : ''}.{' '}
          {mode !== 'lanes' && `${mode === 'compute' ? 'Training compute' : 'METR horizon'} known for ${known} of ${counts.total}; the rest sit on the back wall.`}
        </>
      }
      sourceHref={sourcesHref({ host: 'epoch.ai' })}
    >
      {!points.length ? (
        <EmptyState
          title="No models match these filters"
          action={
            activeCount > 0 && (
              <Button size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            )
          }
        />
      ) : !live ? (
        <div className="relative" style={{ height: h }}>
          {preview}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <Button variant="primary" onClick={onLoad}>
              Load 3D view
            </Button>
            <span className="t-small rounded-[6px] bg-ground px-2 text-ink-3">Loads three.js (about 300 KB) · drag to orbit</span>
          </div>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-[12px] border border-line">
          <ErrorBoundary label="3D view">
            <Lazy3D height={h} fallback={preview}>
              {(visible) => (
                <div className="relative h-full">
                  <CapabilitySpace points={points} xAxis={xAxis} yAxis={yAxis} zAxis={zAxis} zLabel={zLabel} tokens={t} active={visible} reducedMotion={reduced} autoRotate={autoRotate} resetSignal={resetSignal} />
                </div>
              )}
            </Lazy3D>
          </ErrorBoundary>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-end gap-2 p-3">
            {!reduced && (
              <Button size="sm" className="pointer-events-auto" aria-pressed={autoRotate} onClick={() => setAutoRotate((v) => !v)}>
                {autoRotate ? 'Pause' : 'Rotate'}
              </Button>
            )}
            <Button size="sm" className="pointer-events-auto" onClick={() => setResetSignal((n) => n + 1)}>
              Reset view
            </Button>
          </div>
          <p className="t-small pointer-events-none absolute bottom-0 left-0 m-0 p-3 text-ink-3">Drag to orbit · click, then scroll to zoom</p>
        </div>
      )}
    </ChartFrame>
  );
}

/** Flat SVG of release date × ECI with lab shapes: the first paint before (and instead of) WebGL. */
function SpacePreview({ points, xAxis, yAxis, narrow }: { points: SpacePoint[]; xAxis: SpaceAxis; yAxis: SpaceAxis; narrow: boolean }) {
  // Roughly the container's aspect, so the preview fills it instead of letterboxing.
  const W = narrow ? 400 : 800;
  const H = narrow ? 450 : 540;
  const P = { l: 40, r: 12, t: 12, b: 28 };
  const sx = (x: number) => P.l + ((x - xAxis.domain[0]) / (xAxis.domain[1] - xAxis.domain[0])) * (W - P.l - P.r);
  const sy = (y: number) => H - P.b - ((y - yAxis.domain[0]) / (yAxis.domain[1] - yAxis.domain[0])) * (H - P.t - P.b);
  const front = points.filter((p) => p.frontier).sort((a, b) => a.x - b.x);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full opacity-50" role="img" aria-label="Flat preview: models by release date and ECI">
      {yAxis.ticks.map((k) => (
        <g key={k.v}>
          <line x1={P.l} x2={W - P.r} y1={sy(k.v)} y2={sy(k.v)} stroke="var(--grid)" vectorEffect="non-scaling-stroke" />
          <text x={P.l - 6} y={sy(k.v) + 4} textAnchor="end" className="t-mono fill-ink-3">
            {k.label}
          </text>
        </g>
      ))}
      {xAxis.ticks.map((k) => (
        <text key={k.v} x={sx(k.v)} y={H - 8} textAnchor="middle" className="t-mono fill-ink-3">
          {k.label}
        </text>
      ))}
      {points.map((p) => (
        <path key={p.key} d={LAB_PATH[p.g as LabGroup]} transform={`translate(${sx(p.x) - 4} ${sy(p.eci) - 4}) scale(0.8)`} fill={`var(--lab-${p.g})`} opacity={p.g === 'other' ? 0.4 : 0.7} />
      ))}
      {front.length > 1 && <polyline points={front.map((p) => `${sx(p.x)},${sy(p.eci)}`).join(' ')} fill="none" stroke="var(--ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
