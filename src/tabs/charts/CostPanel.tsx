import { useCallback, useMemo, useState } from 'react';
import { ChartFrame, DataTableNE, EmptyState, PageHeader, SegmentedControl, sourcesHref } from '../../components/ne/index.ts';
import { useCharts, useSummary } from '../../lib/data.ts';
import { dayMonthYear, monthYear, toTime } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { Callout, Callouts, Chart, esc, timeAxis, tipLine, tipNote, tipStrong, tipTitle, useNarrow } from './common.tsx';

/**
 * Trends › Cost to capability: Epoch AI's "cheapest model that reaches X% on benchmark B" record
 * staircases, and how fast that price falls. Source: https://epoch.ai/publications/the-plunging-price-of-thought
 * (fetched by scripts/fetch/inference-cost.ts).
 */

interface CostRecord {
  bench: string;
  benchmark: string;
  level: number;
  model: string;
  acc: number;
  date: string;
  cost: number;
}
interface InferenceCost {
  fetchedAt?: string;
  records?: CostRecord[];
  declines?: { benchmark: string; declinePctPerQuarter: number }[];
}

// Benchmarks aren't labs, so they don't get lab colours: neutral inks, one marker shape each, direct labels.
const SYMBOLS = ['circle', 'diamond', 'triangle', 'rect'];
const inkOf = (t: Tokens, i: number) => [t.ink, t.ink2, t.ink3, t.ink2][i % 4];
const dashOf = (i: number): 'solid' | number[] => (i === 3 ? [4, 3] : 'solid');

const perYear = (pctPerQuarter: number) => 1 / (1 - pctPerQuarter / 100) ** 4;
const usd = (v: number) => (v >= 1 ? `$${v.toFixed(2)}` : v >= 0.01 ? `$${v.toFixed(3)}` : `$${v.toPrecision(2)}`);
const usdAxis = (v: number) => (v >= 1 ? `$${v}` : `$${+v.toPrecision(1)}`);
const times = (x: number) => (x >= 100 ? `${Math.round(x).toLocaleString('en-US')}×` : `${x.toFixed(x >= 10 ? 0 : 1)}×`);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};

export default function CostPanel() {
  const charts = useCharts();
  const summary = useSummary();
  const narrow = useNarrow();
  const data = (charts?.inferenceCost ?? null) as InferenceCost | null;
  const records = useMemo(() => (data?.records ?? []).filter((r) => r && r.date && Number.isFinite(r.cost) && r.cost > 0), [data]);
  const declines = useMemo(() => (data?.declines ?? []).filter((d) => d && Number.isFinite(d.declinePctPerQuarter) && d.declinePctPerQuarter > 0 && d.declinePctPerQuarter < 100), [data]);

  const levels = useMemo(() => [...new Set(records.map((r) => r.level))].sort((a, b) => a - b), [records]);
  const [level, setLevel] = useState<number>(() => (levels.includes(0.75) ? 0.75 : (levels[0] ?? 0.75)));

  // One staircase per benchmark at the chosen score bar.
  const series = useMemo(() => {
    const by = new Map<string, CostRecord[]>();
    for (const r of records) if (r.level === level) by.set(r.benchmark, [...(by.get(r.benchmark) ?? []), r]);
    return [...by.entries()]
      .map(([name, rs]) => ({ name, rs: rs.sort((a, b) => a.date.localeCompare(b.date)) }))
      .filter((s) => s.rs.length > 0)
      .sort((a, b) => b.rs.length - a.rs.length)
      .slice(0, 4);
  }, [records, level]);

  const headline = median(declines.map((d) => perYear(d.declinePctPerQuarter)));
  // A concrete example: the benchmark with the biggest first→latest drop at this bar.
  const example = useMemo(() => {
    let best: { name: string; first: CostRecord; last: CostRecord; factor: number } | null = null;
    for (const s of series) {
      if (s.rs.length < 2) continue;
      const first = s.rs[0];
      const last = s.rs[s.rs.length - 1];
      const factor = first.cost / last.cost;
      if (!best || factor > best.factor) best = { name: s.name, first, last, factor };
    }
    return best;
  }, [series]);
  const declineRows = useMemo(() => declines.map((d) => ({ name: d.benchmark, q: d.declinePctPerQuarter, x: perYear(d.declinePctPerQuarter) })).sort((a, b) => b.x - a.x), [declines]);

  const nowT = toTime(summary.asOf) || Date.now();
  const firstT = series.length ? Math.min(...series.map((x) => toTime(x.rs[0].date))) : nowT - 2 * 365 * 864e5;
  const bar = `${Math.round(level * 100)}%`;
  const option = useCallback(
    (t: Tokens) => ({
      grid: { left: 52, right: narrow ? 16 : 168, top: 20, bottom: 28 },
      tooltip: {
        trigger: 'item',
        confine: true,
        formatter: (p: { seriesName: string; data: { r?: CostRecord } }) => {
          const r = p.data?.r;
          if (!r) return '';
          return tipTitle(t, r.model) + tipLine(t, `${esc(dayMonthYear(r.date))} · ${esc(p.seriesName)} ${tipStrong(t, usd(r.cost))} per task`) + tipNote(t, `Scored ${(r.acc * 100).toFixed(0)}%, the cheapest to clear the ${bar} bar then`);
        },
      },
      xAxis: timeAxis(narrow, [firstT - 30 * 864e5, nowT]),
      yAxis: { type: 'log', axisLine: { show: false }, axisLabel: { formatter: usdAxis } },
      series: series.map((s, i) => {
        const last = s.rs[s.rs.length - 1];
        return {
          name: s.name,
          type: 'line',
          step: 'end',
          symbol: SYMBOLS[i % SYMBOLS.length],
          symbolSize: 8,
          showAllSymbol: true,
          lineStyle: { width: 2, color: inkOf(t, i), type: dashOf(i) },
          itemStyle: { color: inkOf(t, i) },
          emphasis: { focus: 'series' },
          // Direct label at the line end (desktop); phones read the names from the legend line below.
          endLabel: { show: !narrow, formatter: s.name, color: t.ink2, fontFamily: t.font, fontSize: t.size.label, distance: 8 },
          labelLayout: { moveOverlap: 'shiftY' },
          data: [...s.rs.map((r) => ({ value: [toTime(r.date), r.cost], r })), ...(nowT > toTime(last.date) ? [{ value: [nowT, last.cost], symbol: 'none' }] : [])],
        };
      }),
    }),
    [series, bar, narrow, nowT, firstT],
  );

  const tableRows = useMemo(() => series.flatMap((s) => s.rs.map((r) => ({ ...r, key: `${s.name}|${r.date}|${r.model}` }))).sort((a, b) => b.date.localeCompare(a.date)), [series]);

  const head = <PageHeader title="Cost to capability" lede="What it costs to reach the same score. Each line steps down when a newer model clears the bar for less, at API prices per task." />;
  if (!records.length)
    return (
      <div className="flex flex-col gap-6">
        {head}
        <EmptyState title="No inference-cost data yet">Run npm run refresh to fetch Epoch AI’s cost records.</EmptyState>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {head}
      <ChartFrame
        actions={
          levels.length > 1 && <SegmentedControl<string> label="Score bar" value={String(level)} onChange={(v) => setLevel(Number(v))} options={levels.map((l) => ({ value: String(l), label: `${Math.round(l * 100)}% bar` }))} />
        }
        table={() => (
          <div className="flex flex-col gap-8">
            <DataTableNE
              caption={`Cheapest model to reach ${bar}, by benchmark`}
              rows={tableRows}
              rowKey={(r) => r.key}
              dense
              searchable
              maxHeight={440}
              minWidth={560}
              columns={[
                { key: 'b', label: 'Benchmark', sort: (r) => r.benchmark, render: (r) => r.benchmark },
                { key: 'd', label: 'Date', sort: (r) => r.date, text: (r) => dayMonthYear(r.date), render: (r) => dayMonthYear(r.date) },
                { key: 'm', label: 'Cheapest model', rowHeader: true, sort: (r) => r.model, render: (r) => r.model },
                { key: 'a', label: 'Score', numeric: true, sort: (r) => r.acc, render: (r) => `${(r.acc * 100).toFixed(0)}%` },
                { key: 'c', label: '$ per task', numeric: true, sort: (r) => r.cost, render: (r) => usd(r.cost) },
              ]}
            />
            {declineRows.length > 0 && (
              <DataTableNE
                caption="How fast the price of a fixed score falls"
                rows={declineRows}
                rowKey={(r) => r.name}
                dense
                initialSort={{ key: 'y', dir: 'desc' }}
                columns={[
                  { key: 'n', label: 'Benchmark', rowHeader: true, sort: (r) => r.name, render: (r) => r.name },
                  { key: 'q', label: 'Price drop per quarter', numeric: true, sort: (r) => r.q, render: (r) => `${r.q.toFixed(0)}%` },
                  { key: 'y', label: 'Cheaper per year', numeric: true, sort: (r) => r.x, render: (r) => times(r.x) },
                ]}
              />
            )}
          </div>
        )}
        source={<>Epoch AI, “The Plunging Price of Thought” (CC-BY); {records.length} records.</>}
        sourceHref={sourcesHref({ host: 'epoch.ai' })}
      >
        {series.length ? (
          <>
            <Chart option={option} height={narrow ? 320 : 420} ariaLabel={`Cheapest cost per task to reach ${bar} on ${series.length} benchmarks, over time`} />
            {narrow && (
              <p className="t-small m-0 mt-2 text-ink-3">
                {series.map((s, i) => (
                  <span key={s.name} className="mr-4 inline-block">
                    {['●', '◆', '▲', '■'][i]} {s.name}
                  </span>
                ))}
              </p>
            )}
          </>
        ) : (
          <EmptyState title={`No records at the ${bar} bar`} />
        )}
      </ChartFrame>

      <Callouts>
        {Number.isFinite(headline) && <Callout value={`~${times(headline)}`}>cheaper per year to reach the same score: the median across {declines.length} Epoch benchmarks.</Callout>}
        {example && (
          <Callout value={times(example.factor)}>
            cheaper to reach {bar} on {example.name}: {usd(example.first.cost)} per task with {example.first.model} ({monthYear(example.first.date)}), {usd(example.last.cost)} with {example.last.model} ({monthYear(example.last.date)}).
          </Callout>
        )}
        {declineRows.length > 1 && (
          <Callout value={`${declineRows.at(-1)!.q.toFixed(0)}–${declineRows[0].q.toFixed(0)}%`}>
            price drop per quarter, from {declineRows.at(-1)!.name} (slowest) to {declineRows[0].name} (fastest).
          </Callout>
        )}
      </Callouts>
    </div>
  );
}
