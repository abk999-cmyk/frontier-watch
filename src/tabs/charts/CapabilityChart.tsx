import { use, useCallback, useEffect, useMemo, useState, useTransition, type ReactNode } from 'react';
import type { Benchmark, ScoresData } from '../../../shared/types.ts';
import { BENCH_GROUP_ORDER } from '../../../shared/types.ts';
import { ToggleFilter } from '../../components/filters/Filters.tsx';
import { Button, ChartFrame, DataTableNE, EmptyState, LabMark, PageHeader, SegmentedControl, sourcesHref, Tag, type ChartView, type ColumnNE, type SegmentOption } from '../../components/ne/index.ts';
import { AKA_KIND_LABEL, akaLabel, primaryAka } from '../../lib/aka.ts';
import { GROUP_LABEL } from '../../lib/benchGroups.ts';
import { load, useCore, useSummary, useTrends } from '../../lib/data.ts';
import { frontier } from '../../lib/fit.ts';
import { dayMonth, dayMonthYear, fixed1, fmtValue, fromYearFrac, isoFromTime, monthYear, toTime, yearFrac } from '../../lib/format.ts';
import { frontierDoubling, leadChanges, leadWindow } from '../../lib/frontierStats.ts';
import { LAB_META } from '../../lib/labs.ts';
import { bestRecord, indexScores, type ScoreIndex } from '../../lib/scores.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { openModel } from '../../lib/ui-state.ts';
import { BenchPicker } from './BenchPicker.tsx';
import { frontierChange, joinAnd, labFrontiers, labLag, leadersSince, levelGap, niceScale, railMarkers, spreadPositions, YEAR_MS, type CapPoint, type RailEvent } from './capability.ts';
import { alpha, Callout, Callouts, Chart, esc, fmtHorizon, labMarkImage, labSymbol, signed, timeAxis, tipLine, tipNote, tipStrong, tipTitle, useNarrow } from './common.tsx';
import { TrendsFilterPills, TrendsFilters, useChartFilters, useModelScope } from './filters.tsx';
import { capabilityHref, parseCapability, parseSection } from './nav.ts';
import { project, projectionByYear, resolveKind, type FitChoice, type WindowChoice } from './projection.ts';

type Metric = 'eci' | 'metr' | 'index' | 'bench';

/** The other IRT-style capability indices (ECI has its own button). */
const OTHER_INDICES = ['aeci', 'mci', 'aa-progress-index'] as const;
type IndexId = (typeof OTHER_INDICES)[number];
/** Measures with their own button, so the Benchmark picker leaves them out (the rest of "Indices & reasoning", e.g. ARC-AGI, stays in). */
const INDEX_IDS = new Set<string>(['eci', ...OTHER_INDICES]);

const ECI_LEDE = 'Every model Epoch scores on its Capabilities Index. Faint marks are single models; each line is a lab’s best so far.';
const METR_LEDE = 'The length of task, in human working time, that models finish half the time (METR). Log scale; each line is a lab’s best so far.';
const benchLede = (name: string) => `Each registry model’s best ${name} score. Each line is a lab’s best so far.`;

const INDEX_LEDE: Record<IndexId, string> = {
  aeci: "Anthropic's own fit of the ECI method (Kaplan, Dec 2026). Claude values are Anthropic-reported; the scale isn't comparable with Epoch's ECI.",
  mci: "METR's index over its own agentic task suites, anchored at GPT-4o = 0.",
  'aa-progress-index': "Artificial Analysis's cross-era IRT scale over all of its evaluations.",
};

// scores.json is ~1 MB: it loads only when Index or Benchmark is picked, and is indexed once.
const indexCache = new WeakMap<object, ScoreIndex>();
const scoreIndex = (s: ScoresData) => {
  let i = indexCache.get(s.records);
  if (!i) indexCache.set(s.records, (i = indexScores(s.records)));
  return i;
};
const warmScores = () => void load('scores').catch(() => {});

const HORIZONS = [2027, 2028, 2030, 2035];
const GRID_TOP = 28;
/** METR horizon ticks, in minutes: 10 s, 1 min, 10 min, 1 h, 8 h, 1 day, 1 week, 1 month, 1 year. */
const HORIZON_TICKS = [1 / 6, 1, 10, 60, 480, 1440, 10080, 43200, 525960];
/** Axis label for a horizon tick: "10 s", "1 min", "8 h", "1 wk". */
const tickHorizon = (v: number) => {
  const r = (x: number) => +x.toPrecision(2);
  if (v < 1) return `${r(v * 60)} s`;
  if (v < 60) return `${r(v)} min`;
  if (v < 1440) return `${r(v / 60)} h`;
  if (v < 10080) return `${r(v / 1440)} d`;
  if (v < 43200) return `${r(v / 10080)} wk`;
  if (v < 525960) return `${r(v / 43200)} mo`;
  return `${r(v / 525960)} yr`;
};
const lagMonths = (m: number) => {
  const n = Math.max(1, Math.round(m));
  return `${n} month${n === 1 ? '' : 's'}`;
};
/** Vertical room per direct label (13px text). */
const LABEL_GAP = 18;
const WHAT_IF = ['fitted', '4', '7', '12'] as const;

interface ProjSettings {
  fit: FitChoice;
  window: WindowChoice;
  horizon: number;
  whatIf: (typeof WHAT_IF)[number];
  /** Target per measure key. */
  targets: Record<string, number>;
}

/**
 * Trends › Capability: every scored model as a faint mark, each lab's best-so-far as a step line
 * with a direct label at its end, pre-train / scaling-vector events on a rail under the time
 * axis (off by default), and an optional Project mode that fits the frontier and extends it
 * (dashed, with an 80% band).
 */
export default function CapabilityChart() {
  const core = useCore();
  const trends = useTrends();
  const summary = useSummary();
  const filters = useChartFilters();
  const { keep, picked, highlight } = useModelScope();
  const narrow = useNarrow();
  const [pending, startTransition] = useTransition();

  const benchChoices = useMemo(
    () =>
      core.benchmarks
        .filter((b) => !INDEX_IDS.has(b.id) && (trends.frontierByBenchmark[b.id]?.length ?? 0) > 0)
        .sort((a, b) => BENCH_GROUP_ORDER.indexOf(a.group) - BENCH_GROUP_ORDER.indexOf(b.group) || a.name.localeCompare(b.name)),
    [core.benchmarks, trends.frontierByBenchmark],
  );
  const indexOptions = useMemo(
    () => OTHER_INDICES.filter((id) => (trends.frontierByBenchmark[id]?.length ?? 0) > 0).map((id) => ({ value: id, label: core.benchmarks.find((b) => b.id === id)?.short ?? id })),
    [core.benchmarks, trends.frontierByBenchmark],
  );

  // The measure, index and benchmark live in the URL (`#trends?s=capability&m=bench&b=arc-agi-2`),
  // so a view can be linked and Back/Forward step through measures. Unknown values fall back.
  const defaultBench = benchChoices.find((b) => b.id === 'hle')?.id ?? benchChoices[0]?.id ?? '';
  const fromUrl = useCallback(
    (hash: string): { m: Metric; i: IndexId; b: string } => {
      const q = parseCapability(hash);
      const i = indexOptions.find((o) => o.value === q.i)?.value ?? indexOptions[0]?.value ?? 'aeci';
      const b = benchChoices.find((x) => x.id === q.b)?.id ?? defaultBench;
      const m: Metric = q.m === 'metr' || q.m === 'bench' || (q.m === 'index' && indexOptions.length) ? (q.m as Metric) : 'eci';
      return { m, i, b };
    },
    [indexOptions, benchChoices, defaultBench],
  );
  const [initial] = useState(() => fromUrl(typeof location === 'undefined' ? '' : location.hash));
  const [metric, setMetricNow] = useState<Metric>(initial.m);
  const [indexId, setIndexIdNow] = useState<IndexId>(initial.i);
  const [benchId, setBenchIdNow] = useState<string>(initial.b);
  // Switching measure may suspend on scores.json; a transition keeps the current chart up meanwhile.
  const apply = useCallback((v: { m: Metric; i: IndexId; b: string }) => {
    startTransition(() => {
      setMetricNow(v.m);
      setIndexIdNow(v.i);
      setBenchIdNow(v.b);
    });
  }, []);
  const go = (v: { m: Metric; i: IndexId; b: string }) => {
    const href = capabilityHref(v.m, v.i, v.b);
    if (location.hash !== href) history.pushState(history.state, '', href);
    apply(v);
  };
  const setMetric = (m: Metric) => go({ m, i: indexId, b: benchId });
  const setIndexId = (i: IndexId) => go({ m: metric, i, b: benchId });
  const setBenchId = (b: string) => go({ m: metric, i: indexId, b });
  // Back/Forward (and the Capability link, which is the bare `#trends`) re-read the URL.
  useEffect(() => {
    const sync = () => {
      if (!location.hash.startsWith('#trends') || parseSection(location.hash) !== 'capability') return;
      apply(fromUrl(location.hash));
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, [apply, fromUrl]);

  const [events, setEvents] = useState(false);
  const [projectOn, setProjectOn] = useState(false);
  const [ps, setPs] = useState<ProjSettings>({ fit: 'auto', window: 'all', horizon: 2030, whatIf: 'fitted', targets: {} });
  const [view, setView] = useState<ChartView>('chart');

  const needsScores = metric === 'index' || metric === 'bench';
  const scores = needsScores ? use(load<ScoresData>('scores')) : null;
  const idx = scores ? scoreIndex(scores) : null;
  const bench: Benchmark | undefined = metric === 'index' ? core.benchmarks.find((b) => b.id === indexId) : metric === 'bench' ? benchChoices.find((b) => b.id === benchId) : undefined;

  // ── Points ────────────────────────────────────────────────────────────────
  const all = useMemo<CapPoint[]>(() => {
    if (metric === 'eci')
      return trends.eci.map((p, i) => ({ key: `e${i}`, t: toTime(p.date), y: p.eci, lo: p.low, hi: p.high, name: p.name, modelId: p.modelId, g: p.labGroup, date: p.date, org: p.org, open: p.open }));
    if (metric === 'metr') return trends.metr.map((p, i) => ({ key: `m${i}`, t: toTime(p.date), y: p.p50, lo: p.p50Low, hi: p.p50High, name: p.name, modelId: p.modelId, g: p.labGroup, date: p.date }));
    if (!bench || !idx) return [];
    const out: CapPoint[] = [];
    for (const m of core.models) {
      const r = bestRecord(idx.get(m.id)?.get(bench.id), bench);
      if (r) out.push({ key: m.id, t: toTime(m.released), y: r.v, lo: r.x?.ciLow, hi: r.x?.ciHigh, name: m.name, modelId: m.id, g: m.labGroup, date: m.released });
    }
    return out;
  }, [metric, bench, idx, trends, core.models]);

  const unit = metric === 'eci' ? 'index' : metric === 'metr' ? 'minutes' : (bench?.unit ?? 'pct');
  const hib = metric === 'eci' || metric === 'metr' ? true : (bench?.higherIsBetter ?? true);
  const logY = unit === 'minutes' || unit === 'usd';
  const metricName = metric === 'eci' ? 'ECI' : metric === 'metr' ? '50% horizon' : (bench?.short ?? 'Score');
  const fmtY = useCallback((v: number) => (unit === 'minutes' ? fmtHorizon(v) : unit === 'index' ? fixed1(v) : fmtValue(v, unit)), [unit]);
  const fmtTarget = useCallback((v: number) => (unit === 'index' && Number.isInteger(v) ? String(v) : unit === 'minutes' ? fmtHorizon(v) : fmtY(v)), [unit, fmtY]);
  const axisY = useCallback((v: number) => (unit === 'minutes' ? tickHorizon(v) : unit === 'pct' ? `${v}%` : String(v)), [unit]);

  const pts = useMemo(() => all.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.y) && (!logY || p.y > 0) && keep({ modelId: p.modelId, name: p.name, open: p.open, g: p.g, date: p.t })), [all, keep, logY]);
  const pickedKeys = useMemo(() => (highlight ? new Set(pts.filter((p) => picked(p)).map((p) => p.key)) : null), [pts, picked, highlight]);
  const labFronts = useMemo(() => labFrontiers(pts, hib), [pts, hib]);
  const front = useMemo(
    () =>
      frontier(
        pts,
        (p) => p.t,
        (p) => p.y,
        hib,
      ),
    [pts, hib],
  );
  const frontKeys = useMemo(() => new Set(front.map((p) => p.key)), [front]);
  const labFrontKeys = useMemo(() => new Set([...labFronts.values()].flat().map((p) => p.key)), [labFronts]);

  // "Now" is the data's build date; lines stop at the date filter's upper bound if it is earlier.
  const nowT = toTime(summary.asOf) || Date.now();
  const upper = filters.date.mode === 'before' || filters.date.mode === 'between' ? filters.date.to : undefined;
  const endT = upper ? Math.min(nowT, toTime(upper)) : nowT;
  const minT = pts.length ? Math.min(...pts.map((p) => p.t)) : nowT - 3 * YEAR_MS;
  const xMin = Date.UTC(new Date(minT).getUTCFullYear(), 0, 1);

  // ── Events rail ───────────────────────────────────────────────────────────
  const railEvents = useMemo<RailEvent[]>(
    () => [
      ...core.models
        .filter((m) => m.pretrain === true && keep({ modelId: m.id, name: m.name, open: m.openWeights ?? undefined, g: m.labGroup, date: m.released }))
        .map((m) => ({ t: toTime(m.released), kind: 'pretrain' as const, name: m.name, detail: m.pretrainNote ?? undefined })),
      ...core.scalingVectors
        .filter((v) => filters.inRange(v.date))
        .map((v) => ({ t: toTime(v.date), kind: 'vector' as const, name: v.name, detail: core.models.find((m) => m.id === v.introducedBy)?.name ?? v.introducedBy })),
    ],
    [core.models, core.scalingVectors, keep, filters],
  );
  const rail = useMemo(() => (events ? railMarkers(railEvents, (endT - xMin) / (narrow ? 40 : 90)) : []), [events, railEvents, endT, xMin, narrow]);

  // ── Projection ────────────────────────────────────────────────────────────
  const measureKey = metric === 'index' ? indexId : metric === 'bench' ? `b:${benchId}` : metric;
  const best = front.at(-1);
  const ceiling = metric === 'index' || metric === 'bench' ? (bench?.ceiling ?? null) : null;
  const targetChips = useMemo<SegmentOption<string>[]>(() => {
    if (metric === 'metr')
      return [
        { value: '480', label: '8 h' },
        { value: '2400', label: '40 h' },
        { value: '10080', label: '1 week' },
        { value: '43200', label: '1 month' },
      ];
    if (metric === 'eci') return [180, 200, 250].map((v) => ({ value: String(v), label: `ECI ${v}` }));
    if (ceiling != null) return [80, 90, 95].filter((v) => v < ceiling).map((v) => ({ value: String(v), label: `${v}%` }));
    if (!best) return [];
    if (unit === 'index') return [5, 20, 50].map((d) => Math.ceil((best.y + d) / 5) * 5).map((v) => ({ value: String(v), label: String(v) }));
    return [2, 5, 10].map((k) => best.y * k).map((v) => ({ value: String(+v.toPrecision(2)), label: fmtY(+v.toPrecision(2)) }));
  }, [metric, ceiling, best, unit, fmtY]);
  const target = ps.targets[measureKey] ?? (metric === 'metr' ? 10080 : metric === 'eci' ? 200 : Number(targetChips[Math.min(1, targetChips.length - 1)]?.value ?? NaN));
  const kind = resolveKind(ps.fit, unit, ceiling);
  const projection = useMemo(() => {
    if (!projectOn || front.length < 3) return null;
    return project({
      front: front.map((p) => ({ x: yearFrac(p.t), y: p.y })),
      unit,
      ceiling,
      higherIsBetter: hib,
      fit: ps.fit,
      window: ps.window,
      now: yearFrac(nowT),
      horizonEnd: ps.horizon + 1 - 1 / 365,
      target: Number.isFinite(target) ? target : null,
      whatIfMonths: ps.whatIf === 'fitted' ? null : Number(ps.whatIf),
    });
  }, [projectOn, front, unit, ceiling, hib, ps.fit, ps.window, ps.horizon, ps.whatIf, nowT, target]);
  const xMax = projectOn ? fromYearFrac(ps.horizon + 1) - 864e5 : endT;

  // ── Chart ─────────────────────────────────────────────────────────────────
  const groups = useMemo(() => [...new Set(pts.map((p) => p.g))], [pts]);
  const chartH = narrow ? 340 : 460;
  // An explicit y scale lets the direct labels at the line ends be laid out in pixels. In
  // Project mode it also spans the projection's 80% band.
  const yScale = useMemo(() => {
    if (!pts.length) return null;
    const data = pts.map((p) => p.y);
    const band = projection ? projection.band.flatMap((b) => [b.lo, b.hi]).filter((v) => Number.isFinite(v) && (!logY || v > 0)) : [];
    const lo = Math.min(...data, ...band);
    const hi = Math.max(...data, ...band);
    if (logY) {
      // Horizons: snap the ends to the human-duration ticks when they can, so no space is wasted.
      const below = unit === 'minutes' ? [...HORIZON_TICKS].reverse().find((v) => v <= lo) : undefined;
      const above = unit === 'minutes' ? HORIZON_TICKS.find((v) => v >= hi) : undefined;
      return { min: below ?? 10 ** Math.floor(Math.log10(lo)), max: above ?? 10 ** Math.ceil(Math.log10(hi)), step: 0 };
    }
    const s = niceScale(lo, hi, 5);
    if (unit !== 'pct') return s;
    // Percentages stay within 0–100 (a projection's band is clipped to the plot).
    return { ...s, min: Math.min(...data) >= 0 ? Math.max(0, s.min) : s.min, max: Math.max(...data) <= 100 ? Math.min(100, s.max) : s.max };
  }, [pts, projection, logY, unit]);
  const option = useCallback(
    (t: Tokens) => {
      const bottom = rail.length ? 68 : 28;
      const series: any[] = [];
      for (const g of groups) {
        series.push({
          type: 'scatter',
          name: LAB_META[g].label,
          symbol: labSymbol(g),
          symbolSize: 8,
          cursor: 'pointer',
          z: 2,
          itemStyle: { color: t.lab[g], opacity: g === 'other' ? 0.32 : 0.42 },
          emphasis: { scale: 1.5, itemStyle: { opacity: 1 } },
          data: pts
            .filter((p) => p.g === g)
            .map((p) => {
              if (!pickedKeys) return { value: [p.t, p.y], p };
              // Highlight mode: picked models stay bright and named; everything else recedes.
              return pickedKeys.has(p.key)
                ? { value: [p.t, p.y], p, symbolSize: 11, itemStyle: { opacity: 1 }, label: { show: true, position: 'right', distance: 6, formatter: p.name, color: t.ink, fontSize: t.size.label, fontFamily: t.font } }
                : { value: [p.t, p.y], p, itemStyle: { opacity: 0.12 } };
            }),
        });
      }
      let first = true;
      for (const [g, f] of labFronts) {
        const last = f[f.length - 1];
        series.push({
          type: 'line',
          name: `${LAB_META[g].label} best`,
          step: 'end',
          silent: true,
          symbol: 'none',
          z: 3,
          lineStyle: { color: t.lab[g], width: 2 },
          data: [...f.map((p) => [p.t, p.y]), ...(endT > last.t ? [[endT, last.y]] : [])],
          // The "now" marker rides on the first line series: today is the only lime in the chart.
          markLine:
            first && nowT >= xMin && nowT <= xMax
              ? {
                  silent: true,
                  symbol: 'none',
                  animation: false,
                  lineStyle: { color: t.signal, width: 1, type: [2, 3] },
                  label: { formatter: 'now', position: 'end', color: t.signal, fontFamily: t.mono, fontSize: t.size.tick, distance: 4 },
                  data: [{ xAxis: nowT }],
                }
              : undefined,
        });
        first = false;
      }
      if (labFronts.size && yScale) {
        // Direct labels at the line ends, spread apart (in pixels) where they would collide; the
        // lab's shape travels inside the label so colour is never the only cue. In Project mode
        // the ends sit inside the plot, so the labels get a ground backing over the projection.
        const rich: Record<string, object> = { v: { color: t.ink, fontWeight: 600, fontFamily: t.font, fontSize: t.size.label }, n: { color: t.ink2, fontFamily: t.font, fontSize: t.size.label } };
        for (const g of labFronts.keys()) rich[`m${g}`] = { width: 9, height: 9, backgroundColor: { image: labMarkImage(g, t.lab[g]) } };
        const ends = [...labFronts];
        const plotH = chartH - GRID_TOP - bottom;
        const frac = (v: number) => (logY ? (Math.log10(v) - Math.log10(yScale.min)) / (Math.log10(yScale.max) - Math.log10(yScale.min)) : (v - yScale.min) / (yScale.max - yScale.min));
        const toPx = (v: number) => GRID_TOP + (1 - frac(v)) * plotH;
        const fromPx = (px: number) => {
          const f = 1 - (px - GRID_TOP) / plotH;
          return logY ? 10 ** (Math.log10(yScale.min) + f * (Math.log10(yScale.max) - Math.log10(yScale.min))) : yScale.min + f * (yScale.max - yScale.min);
        };
        const spread = spreadPositions(
          ends.map(([, f]) => toPx(f[f.length - 1].y)),
          LABEL_GAP,
          GRID_TOP + LABEL_GAP / 2,
          GRID_TOP + plotH - LABEL_GAP / 2,
        );
        series.push({
          type: 'scatter',
          name: 'Line ends',
          silent: true,
          z: 6,
          symbolSize: 1,
          itemStyle: { color: 'transparent' },
          tooltip: { show: false },
          data: ends.map(([g, f], i) => ({
            value: [endT, fromPx(spread[i])],
            label: {
              show: true,
              position: 'right',
              distance: narrow ? 6 : 10,
              formatter: narrow ? `{m${g}|} {v|${fmtY(f[f.length - 1].y)}}` : `{m${g}|} {v|${fmtY(f[f.length - 1].y)}} {n|${LAB_META[g].label}}`,
              rich,
              ...(projectOn ? { backgroundColor: t.ground, padding: [1, 4], borderRadius: 4 } : {}),
            },
          })),
        });
      }
      if (projection) {
        const p = projection;
        const ms = (x: number) => fromYearFrac(x);
        series.push({
          type: 'custom',
          name: '80% band',
          silent: true,
          clip: true,
          z: 1,
          encode: { x: 0, y: [1, 2] },
          data: p.band.map((b) => [ms(b.x), b.lo, b.hi]),
          renderItem: (prm: any, api: any) => {
            if (prm.dataIndex !== 0 || p.band.length < 2) return null;
            const top = p.band.map((b) => api.coord([ms(b.x), b.hi]));
            const bot = p.band.map((b) => api.coord([ms(b.x), b.lo])).reverse();
            return { type: 'polygon', shape: { points: [...top, ...bot] }, style: { fill: alpha(t.ink, t.theme === 'dark' ? 0.07 : 0.06) } };
          },
          tooltip: { show: false },
        });
        const reached = p.result?.status === 'ok' && p.result.x <= ps.horizon + 1 ? p.result : null;
        series.push({
          type: 'line',
          name: 'Projection',
          silent: true,
          symbol: 'none',
          z: 4,
          lineStyle: { color: t.ink2, width: 2, type: [6, 5] },
          endLabel: { show: true, formatter: 'projection', color: t.ink2, fontFamily: t.font, fontSize: t.size.label, distance: 6 },
          data: p.band.map((b) => [ms(b.x), p.eff.predict(b.x)]),
          markLine: {
            silent: true,
            symbol: 'none',
            animation: false,
            label: { color: t.ink3, fontFamily: t.mono, fontSize: t.size.tick },
            data: [
              ...(Number.isFinite(target) ? [{ yAxis: target, lineStyle: { color: t.ink3, type: [3, 3], width: 1 }, label: { formatter: `target ${fmtTarget(target)}`, position: 'insideStartTop' } }] : []),
              ...(reached ? [{ xAxis: ms(reached.x), lineStyle: { color: t.ink3, type: 'solid', width: 1 }, label: { formatter: `~${monthYear(isoFromTime(ms(reached.x)))}`, position: 'end', color: t.ink2 } }] : []),
            ],
          },
          markArea: reached
            ? { silent: true, itemStyle: { color: alpha(t.ink, 0.04) }, data: [[{ xAxis: ms(Math.max(reached.lo, p.fromX)) }, { xAxis: ms(Math.min(reached.hi, ps.horizon + 1)) }]] }
            : undefined,
        });
      }
      if (rail.length) {
        series.push({
          type: 'scatter',
          name: 'Events',
          xAxisIndex: 1,
          yAxisIndex: 1,
          cursor: 'default',
          z: 2,
          data: rail.map((m) => ({
            value: [m.t, m.kind],
            m,
            symbol: m.kind === 'pretrain' ? 'diamond' : 'path://M6 0L1 9h4l-1 7 6-10H6l1-6z',
            symbolSize: m.kind === 'pretrain' ? Math.min(14, 8 + 2 * (m.items.length - 1)) : [8, 12],
            itemStyle: { color: m.kind === 'pretrain' ? t.ink3 : t.ink2 },
          })),
        });
      }

      const yPad = { left: unit === 'minutes' ? 60 : unit === 'pct' ? 48 : 44 };
      // Room on the right for the line-end labels, or (Project mode, where the line ends sit inside
      // the plot) for the projection's end label.
      const right = projectOn ? (narrow ? 72 : 96) : narrow ? 60 : 156;
      return {
        grid: [{ ...yPad, right, top: GRID_TOP, bottom }, ...(rail.length ? [{ ...yPad, right, height: 26, bottom: 4 }] : [])],
        tooltip: {
          trigger: 'item',
          confine: true,
          formatter: (prm: any) => {
            const m = prm.data?.m;
            if (m) {
              const head = m.kind === 'pretrain' ? 'New pre-train' : 'New scaling vector';
              return (
                `<div style="font-weight:600;color:${t.ink}">${head}${m.items.length > 1 ? `s (${m.items.length})` : ''}</div>` +
                m.items.map((e: RailEvent) => tipLine(t, `${esc(dayMonthYear(isoFromTime(e.t)))} · ${tipStrong(t, e.name)}${e.detail ? ` <span style="color:${t.ink3}">${esc(e.kind === 'vector' ? `by ${e.detail}` : e.detail)}</span>` : ''}`)).join('')
              );
            }
            const p: CapPoint | undefined = prm.data?.p;
            if (!p) return '';
            const ci = p.lo != null && p.hi != null ? ` (${esc(fmtY(p.lo))}–${esc(fmtY(p.hi))})` : '';
            const status = frontKeys.has(p.key) ? 'Frontier: best of any lab on release' : labFrontKeys.has(p.key) ? `${LAB_META[p.g].label}'s best so far` : '';
            const who = p.g === 'other' ? p.org || 'Other lab' : LAB_META[p.g].label;
            const aka = primaryAka(core.models.find((m) => m.id === p.modelId)?.aka);
            return (
              tipTitle(t, p.name, p.g) +
              (aka ? tipNote(t, `${AKA_KIND_LABEL[aka.kind]}: ${akaLabel(aka)}`) : '') +
              tipLine(t, `${esc(dayMonthYear(p.date))} · ${esc(metricName)} ${tipStrong(t, fmtY(p.y))}${ci}`) +
              tipNote(t, [who, status, p.modelId ? 'click for details' : ''].filter(Boolean).join(' · '))
            );
          },
        },
        xAxis: [timeAxis(narrow, [xMin, xMax]), ...(rail.length ? [{ type: 'time', gridIndex: 1, min: xMin, max: xMax, show: false }] : [])],
        yAxis: [
          logY
            ? {
                type: 'log',
                ...(yScale ? { min: yScale.min, max: yScale.max } : {}),
                // Horizons tick at human durations (1 min, 1 h, 8 h, 1 week…) rather than powers of ten.
                ...(unit === 'minutes' ? { axisLabel: { formatter: axisY, customValues: HORIZON_TICKS }, axisTick: { show: false, customValues: HORIZON_TICKS } } : { axisLabel: { formatter: axisY } }),
                axisLine: { show: false },
              }
            : yScale
              ? { type: 'value', min: yScale.min, max: yScale.max, interval: yScale.step, axisLabel: { formatter: axisY }, axisLine: { show: false } }
              : { type: 'value', scale: true, splitNumber: narrow ? 4 : 5, max: unit === 'pct' ? (v: { max: number }) => Math.min(100, Math.ceil((v.max + 4) / 10) * 10) : undefined, axisLabel: { formatter: axisY }, axisLine: { show: false } },
          ...(rail.length
            ? [
                {
                  type: 'category',
                  gridIndex: 1,
                  data: ['pretrain', 'vector'],
                  axisLine: { show: false },
                  splitLine: { show: false },
                  axisLabel: { interval: 0, formatter: (v: string) => (v === 'pretrain' ? '◆' : '⚡'), color: t.ink3, fontSize: 10 },
                },
              ]
            : []),
        ],
        series,
      };
    },
    [groups, pts, pickedKeys, labFronts, endT, nowT, xMin, xMax, yScale, chartH, narrow, fmtY, fmtTarget, axisY, projection, target, ps.horizon, rail, unit, logY, projectOn, frontKeys, labFrontKeys, metricName],
  );

  const onEvents = useMemo(
    () => ({
      click: (prm: any) => {
        const id = prm?.data?.p?.modelId;
        if (id) openModel(id);
      },
    }),
    [],
  );

  // ── What moved (callouts) ───────────────────────────────────────────────────
  // Windows end at "now", or at the date filter's upper bound when that is earlier.
  const nowYear = new Date(endT).getUTCFullYear();
  const lastYear = endT < nowT ? `in the 12 months to ${dayMonthYear(isoFromTime(endT))}` : 'in the last 12 months';
  const when = useCallback((d: string) => (d.startsWith(String(nowYear)) ? dayMonth(d) : dayMonthYear(d)), [nowYear]);
  const callouts = useMemo(() => {
    const out: { value: string; text: string }[] = [];
    if (!front.length) return out;
    if (logY) {
      // The same fit as Now's METR vital (src/lib/frontierStats.ts): the frontier's steps since
      // 2024, or all of them when the filters leave fewer than three.
      const fit = frontierDoubling(front, (p) => p.y) ?? frontierDoubling(front, (p) => p.y, front[0].date);
      if (fit) {
        const a = fit.used[0];
        const b = fit.used[fit.used.length - 1];
        const m = fit.months;
        out.push({
          value: `${m < 10 ? fixed1(m) : Math.round(m)} months`,
          text: `to double the frontier ${metricName.toLowerCase()}, fitted to its ${fit.used.length} steps since ${monthYear(a.date)}: from ${fmtY(a.y)} (${a.name}) to ${fmtY(b.y)} (${b.name}, ${when(b.date)}).`,
        });
      }
    } else {
      const ch = frontierChange(front, endT);
      if (ch) {
        const d = ch.to.y - ch.from.y;
        const u = unit === 'pct' ? ' pts' : ` ${metricName}`;
        out.push(
          ch.from === ch.to
            ? { value: `${signed(0)}${u}`, text: `${lastYear}. The frontier has stood at ${fmtY(ch.to.y)} since ${when(ch.to.date)} (${ch.to.name}).` }
            : { value: `${signed(hib ? d : -d)}${u}`, text: `${lastYear}. The frontier went from ${fmtY(ch.from.y)} (${ch.from.name}, ${when(ch.from.date)}) to ${fmtY(ch.to.y)} (${ch.to.name}).` },
        );
      }
    }
    // Lead changes: the same window and count as Now's "frontier, by lab" (src/lib/frontierStats.ts).
    const win = leadWindow(isoFromTime(endT), summary.asOf);
    const lead = leadChanges(front, win.since);
    const n = lead.changes.length;
    const yearStart = Date.UTC(nowYear, 0, 1);
    const held = leadersSince(front, yearStart, endT).map((g) => LAB_META[g].label);
    const heldText = held.length === 1 ? `Only ${held[0]} has held the lead in ${nowYear}.` : held.length === 2 ? `Only ${joinAnd(held)} have held the lead in ${nowYear}.` : `${joinAnd(held)} have all held the lead in ${nowYear}.`;
    const holder = lead.holder ?? front[front.length - 1];
    out.push(
      n
        ? { value: `${n} lead change${n > 1 ? 's' : ''}`, text: `${win.text}: ${lead.changes.map((p) => p.name).join(', ')}. ${held.length ? heldText : ''}` }
        : { value: '0 lead changes', text: `${win.text}. ${holder.g === 'other' ? holder.org || 'Another lab' : LAB_META[holder.g].label} has led since ${when(holder.date)} (${holder.name}).` },
    );
    const lag = labLag(front, pts, 'china', hib);
    if (lag) {
      if (lag.reachedBy) out.push({ value: `~${lagMonths(lag.months)}`, text: `behind for Chinese labs. The frontier first passed ${fmtY(lag.best.y)} on ${when(lag.reachedBy.date)}; ${lag.best.name} got there on ${when(lag.best.date)}.` });
      else {
        // Chinese labs got to their best level first (or at the same time), but the frontier may
        // have moved on since: "at the frontier" only within a small tolerance.
        const lv = levelGap(front, lag.best, { higherIsBetter: hib, log: logY });
        const gapText = (g: number) => (logY ? `${fixed1(g)}×` : unit === 'pct' ? `${fixed1(g)} pts` : `${fixed1(g)} ${metricName}`);
        if (lv && !lv.level)
          out.push({
            value: gapText(lv.gap),
            text: `behind for Chinese labs. ${lag.best.name} reached the frontier at ${fmtY(lag.best.y)} on ${when(lag.best.date)}; the frontier has since moved to ${fmtY(lv.leader.y)} (${lv.leader.name}).`,
          });
        else
          out.push({
            value: 'Level',
            text: `Chinese labs are at the frontier: ${lag.best.name} at ${fmtY(lag.best.y)} (${when(lag.best.date)})${lv && lv.leader.g !== 'china' && lv.gap > (logY ? 1 : 0) ? `, within ${gapText(lv.gap)} of ${lv.leader.name}` : ''}.`,
          });
      }
    }
    return out;
  }, [front, pts, endT, nowYear, lastYear, logY, unit, hib, metricName, fmtY, when, summary.asOf]);

  // ── Table twin ──────────────────────────────────────────────────────────────
  const rows = useMemo(() => [...pts].sort((a, b) => b.t - a.t || b.y - a.y), [pts]);
  const columns = useMemo<ColumnNE<CapPoint>[]>(
    () => [
      {
        key: 'name',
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
      { key: 'lab', label: 'Lab', sort: (r) => r.org || LAB_META[r.g].label, render: (r) => <LabMark group={r.g} label={r.org || LAB_META[r.g].label} /> },
      { key: 'date', label: 'Released', sort: (r) => r.t, text: (r) => dayMonthYear(r.date), render: (r) => dayMonthYear(r.date) },
      { key: 'v', label: metricName, numeric: true, sort: (r) => r.y, render: (r) => fmtY(r.y) },
      { key: 'ci', label: 'Interval', numeric: true, sort: (r) => (r.lo != null && r.hi != null ? r.hi - r.lo : null), render: (r) => (r.lo != null && r.hi != null ? `${fmtY(r.lo)}–${fmtY(r.hi)}` : '—') },
      { key: 'f', label: 'Frontier', sort: (r) => (frontKeys.has(r.key) ? 2 : labFrontKeys.has(r.key) ? 1 : 0), render: (r) => (frontKeys.has(r.key) ? <Tag>frontier</Tag> : labFrontKeys.has(r.key) ? <span className="t-small text-ink-3">lab best</span> : '') },
    ],
    [metricName, fmtY, frontKeys, labFrontKeys],
  );
  const projRows = useMemo(() => (projection ? projectionByYear(projection, ps.horizon) : []), [projection, ps.horizon]);

  // ── Copy ──────────────────────────────────────────────────────────────────
  const lede = metric === 'eci' ? ECI_LEDE : metric === 'metr' ? METR_LEDE : metric === 'index' ? INDEX_LEDE[indexId] : benchLede(bench?.name ?? 'benchmark');
  // Every lede a measure can show: the header reserves the tallest, so the controls under it never move.
  const allLedes = useMemo(() => {
    const longest = benchChoices.reduce((a, b) => (b.name.length > a.length ? b.name : a), 'benchmark');
    return [ECI_LEDE, METR_LEDE, ...indexOptions.map((o) => INDEX_LEDE[o.value]), benchLede(longest)];
  }, [benchChoices, indexOptions]);
  const firstDate = all.length ? all.reduce((a, p) => (p.date < a ? p.date : a), all[0].date) : null;
  const source =
    metric === 'eci'
      ? `Epoch AI Benchmarking Hub (CC-BY), ${trends.eci.length} scores since ${firstDate ? monthYear(firstDate) : '2023'}.`
      : metric === 'metr'
        ? `METR time-horizon measurements via Epoch AI, ${trends.metr.length} models.`
        : `${bench?.name ?? 'Benchmark'} results in the registry (best score per model, any effort).`;
  const sourceHref = metric === 'eci' ? sourcesHref({ host: 'epoch.ai' }) : metric === 'metr' ? sourcesHref({ host: 'metr.org' }) : sourcesHref({ q: bench?.short });

  const benchOptions = useMemo(() => benchChoices.map((b) => ({ value: b.id, label: b.name.length > 34 ? b.short : b.name, group: GROUP_LABEL[b.group], hint: b.short })), [benchChoices]);
  const measureOptions: SegmentOption<Metric>[] = [
    { value: 'eci', label: 'ECI', title: 'Epoch Capabilities Index' },
    { value: 'metr', label: 'METR horizon', title: 'METR 50% time horizon' },
    ...(indexOptions.length ? [{ value: 'index' as const, label: 'Index', title: 'Other capability indices: AECI, MCI, AA Progress' }] : []),
    { value: 'bench', label: 'Benchmark', title: 'Any benchmark in the registry' },
  ];

  const projSentence = useMemo(() => {
    if (!projectOn) return null;
    if (front.length < 3) return `Project needs at least three frontier steps; this view has ${front.length}.`;
    if (!projection) return `Not enough frontier steps in this window to fit a ${kind} curve. Widen the window.`;
    const p = projection;
    const f = p.eff;
    // A fitted pace says which window it was fitted to (the METR callout's doubling time is "since 2024").
    const fitted = `fitted to ${ps.window === 'all' ? 'all frontier steps' : ps.window === '2024' ? 'the frontier since 2024' : 'the last 2 years'}`;
    const pace =
      f.kind === 'exponential'
        ? ps.whatIf === 'fitted'
          ? `doubling time of ${fixed1(f.doublingTime * 12)} months (${fitted})`
          : `what-if doubling time of ${fixed1(f.doublingTime * 12)} months`
        : f.kind === 'linear'
          ? `pace of ${signed(f.slope)}${unit === 'pct' ? ' pts' : ` ${metricName}`} a year (${fitted})`
          : `S-curve’s pace (midpoint ${monthYear(isoFromTime(fromYearFrac(f.midpoint)))}, ${fitted})`;
    const label = metric === 'metr' ? `a ${fmtHorizon(target)} horizon` : unit === 'pct' ? `${target}% on ${metricName}` : `${metricName} ${fmtTarget(target)}`;
    const d = (x: number) => (x > 2100 ? 'after 2100' : monthYear(isoFromTime(fromYearFrac(x))));
    const r = p.result;
    if (!r) return `At the ${pace}.`;
    if (r.status === 'reached') return `${label[0].toUpperCase()}${label.slice(1)} is already reached: ${best?.name} at ${best ? fmtY(best.y) : ''}.`;
    if (r.status === 'unreachable') return r.reason === 'ceiling' ? `An S-curve never reaches its ${ceiling}% ceiling; pick a lower target.` : `On this fit the trend isn't rising, so ${label} is never reached.`;
    const hi = r.hi === Infinity ? `never on ${Math.round(r.neverShare * 100)}% of resamples` : d(r.hi);
    return `At the ${pace}, ${label} arrives around ${d(r.x)} (80%: ${d(r.lo)} to ${hi}). Extrapolation, not prediction: the band covers fit uncertainty only.`;
  }, [projectOn, front.length, projection, kind, ps.whatIf, unit, metricName, metric, target, fmtY, fmtTarget, best, ceiling]);

  const empty = !pts.length;
  // Filter pills and the projection settings sit between the controls row and the plot, in both views.
  const body = (v: ChartView) => (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 empty:hidden">
        <TrendsFilterPills />
        {projectOn && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-3">
            <Labelled label="Fit">
              <SegmentedControl<FitChoice>
                size="sm"
                label="Fit"
                value={ps.fit === 'logistic' && ceiling == null ? 'auto' : ps.fit}
                onChange={(fit) => setPs((s) => ({ ...s, fit }))}
                options={[
                  { value: 'auto', label: `Auto · ${resolveKind('auto', unit, ceiling)}` },
                  { value: 'linear', label: 'Linear' },
                  { value: 'exponential', label: 'Exponential' },
                  ...(ceiling != null ? [{ value: 'logistic' as const, label: 'S-curve' }] : []),
                ]}
              />
            </Labelled>
            <Labelled label="From">
              <SegmentedControl<WindowChoice>
                size="sm"
                label="Fit window"
                value={ps.window}
                onChange={(window) => setPs((s) => ({ ...s, window }))}
                options={[
                  { value: 'all', label: 'All data' },
                  { value: '2024', label: 'Since 2024' },
                  { value: '24m', label: 'Last 2 years' },
                ]}
              />
            </Labelled>
            <Labelled label="Through">
              <SegmentedControl<string> size="sm" label="Horizon" value={String(ps.horizon)} onChange={(h) => setPs((s) => ({ ...s, horizon: Number(h) }))} options={HORIZONS.map((h) => ({ value: String(h), label: String(h) }))} />
            </Labelled>
            {targetChips.length > 0 && (
              <Labelled label="Target">
                <SegmentedControl<string>
                  size="sm"
                  label="Target"
                  value={String(target)}
                  onChange={(v) => setPs((s) => ({ ...s, targets: { ...s.targets, [measureKey]: Number(v) } }))}
                  options={targetChips}
                />
              </Labelled>
            )}
            {kind === 'exponential' && (
              <Labelled label="Doubling">
                <SegmentedControl<(typeof WHAT_IF)[number]>
                  size="sm"
                  label="What-if doubling time"
                  value={ps.whatIf}
                  onChange={(whatIf) => setPs((s) => ({ ...s, whatIf }))}
                  options={WHAT_IF.map((w) => ({ value: w, label: w === 'fitted' ? 'Fitted' : `${w} mo`, title: w === 'fitted' ? 'Use the fitted growth rate' : `What if it doubles every ${w} months` }))}
                />
              </Labelled>
            )}
            {projSentence && (
              <p className="t-body m-0 basis-full text-ink-2" aria-live="polite">
                {projSentence}
              </p>
            )}
          </div>
        )}
      </div>
      <div className={`transition-opacity duration-150 ${pending ? 'opacity-60' : ''}`}>
        {empty ? (
          <EmptyState
            title={metric === 'bench' ? `No registry model has a ${bench?.short ?? ''} score in these filters` : 'No models match these filters'}
            action={
              filters.activeCount > 0 && (
                <Button size="sm" onClick={filters.clearAll}>
                  Clear filters
                </Button>
              )
            }
            minHeight={320}
          >
            Widen the labs, release date, models or weights in Filters.
          </EmptyState>
        ) : v === 'chart' ? (
          <>
            <Chart option={option} height={chartH} onEvents={onEvents} ariaLabel={`${metricName} over time: each lab's best-so-far as a step line, every model as a point`} />
            {projectOn && <p className="t-small m-0 mt-2 text-ink-3">Dashed: projection with its 80% band.</p>}
            {/* Events are off by default and never cross the plot: they sit on a rail under the time axis. */}
            <div className="t-small mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-ink-3">
              <ToggleFilter label="Pre-trains and scaling vectors" value={events} onChange={setEvents} title="Show pre-train releases (◆) and new scaling vectors (⚡) as markers under the time axis" />
              {events && (
                <span>
                  ◆ {railEvents.filter((e) => e.kind === 'pretrain').length} new pre-trains · ⚡ {railEvents.filter((e) => e.kind === 'vector').length} new scaling vectors. Hover a marker for names.
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-8">
            <DataTableNE caption={`${metricName} by model`} rows={rows} rowKey={(r) => r.key} columns={columns} searchable dense maxHeight={520} minWidth={640} />
            {projRows.length > 0 && (
              <DataTableNE
                caption="Projection by year"
                rows={projRows}
                rowKey={(r) => String(r.year)}
                dense
                columns={[
                  { key: 'y', label: '1 Jan', rowHeader: true, sort: (r) => r.year, render: (r) => r.year },
                  { key: 'm', label: 'Projection', numeric: true, render: (r) => fmtY(r.mid) },
                  { key: 'lo', label: '80% low', numeric: true, render: (r) => fmtY(r.lo) },
                  { key: 'hi', label: '80% high', numeric: true, render: (r) => fmtY(r.hi) },
                ]}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Capability over time" lede={<StableText text={lede} reserve={allLedes} />} />

      {/* One controls row, as in the mockup: the measure on the left (ChartFrame `lead`), display
          options on the right. Filter pills and the projection settings sit under it in both views. */}
      <ChartFrame
        lead={
          <>
            <span onPointerEnter={warmScores} onFocus={warmScores} onTouchStart={warmScores} className="contents">
              <SegmentedControl<Metric> label="Measure" value={metric} onChange={setMetric} options={measureOptions} />
            </span>
            {metric === 'index' && <SegmentedControl<IndexId> size="sm" label="Index" value={indexId} onChange={setIndexId} options={indexOptions} />}
            {metric === 'bench' && <BenchPicker label="Benchmark" value={benchId} onChange={setBenchId} options={benchOptions} />}
          </>
        }
        actions={
          <>
            <TrendsFilters />
            <ToggleFilter label="Project" value={projectOn} onChange={setProjectOn} title="Fit the frontier and extend it forward, with an 80% band" />
          </>
        }
        table={() => body('table')}
        view={view}
        onViewChange={setView}
        source={source}
        sourceHref={sourceHref}
      >
        {body('chart')}
      </ChartFrame>

      {!empty && callouts.length > 0 && (
        <Callouts>
          {callouts.map((c) => (
            <Callout key={c.value + c.text.slice(0, 12)} value={c.value}>
              {c.text}
            </Callout>
          ))}
        </Callouts>
      )}
    </div>
  );
}

/**
 * Text that always takes the height of the tallest of `reserve`, at any width: every candidate
 * sits in the same grid cell and only `text` is visible (the rest are hidden from assistive tech).
 */
function StableText({ text, reserve }: { text: string; reserve: string[] }) {
  return (
    <span className="grid">
      <span className="[grid-area:1/1]">{text}</span>
      {reserve.map((r, i) => (
        <span key={i} aria-hidden className="invisible [grid-area:1/1]">
          {r}
        </span>
      ))}
    </span>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="t-small text-ink-3">{label}</span>
      {children}
    </div>
  );
}
