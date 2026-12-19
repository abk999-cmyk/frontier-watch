import { useCallback, useMemo, useState } from 'react';
import { ChartFrame, DataTableNE, EmptyState, PageHeader, SegmentedControl, sourcesHref } from '../../components/ne/index.ts';
import { useCharts } from '../../lib/data.ts';
import { dayMonthYear } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { latestPerForecaster, medianAge, parseLev, parseSurvival, type CohortCurve, type SurvivalEra } from './cbData.ts';
import { alpha, Callout, Callouts, Chart, signed, tipNote, tipRow, useNarrow } from './common.tsx';

type View = 'cohort' | 'survival';

/** Neutral ordinal ramp, faint → strong (eras and cohorts aren't labs, so no lab colours). */
const ramp = (t: Tokens, n: number) => {
  const stops = [t.ink3, t.ink2, t.ink];
  if (n <= 1) return [t.ink];
  return Array.from({ length: n }, (_, i) => (n <= 3 ? stops[3 - n + i] : i === n - 1 ? t.ink : i >= n - 2 ? t.ink2 : alpha(t.ink3, 0.55 + (0.45 * i) / (n - 2))));
};
const year = (x: number) => String(Math.round(x));

/**
 * Trends › Longevity: how far longevity escape velocity (LEV) is. Two views of the same question:
 * de Grey's "top-to-bottom" curve with real data (remaining life expectancy of fixed cohorts,
 * against no progress since the base year) and survival curves by era.
 */
export default function LevPanel() {
  const charts = useCharts();
  const narrow = useNarrow();
  const lev = useMemo(() => parseLev(charts?.lev), [charts]);
  const eras = useMemo(() => parseSurvival(charts?.survival), [charts]);
  const cohort = lev?.curve?.cohort ?? null;
  const [view, setView] = useState<View>(cohort ? 'cohort' : 'survival');

  const cohortOption = useCallback(
    (t: Tokens) => {
      if (!cohort) return {};
      const colors = ramp(t, cohort.cohorts.length);
      const series: any[] = [];
      cohort.cohorts.forEach((k, i) => {
        const c = colors[i];
        const np = new Map(k.noProgress);
        const band = { type: 'line', showSymbol: false, silent: true, lineStyle: { width: 0 }, tooltip: { show: false }, stack: `b${k.age}`, smooth: 0.2 };
        // Shaded gap = years of remaining life banked by progress since the base year.
        series.push({ ...band, name: `lo${k.age}`, data: k.actual.map(([y]) => [y, np.get(y) ?? null]) });
        series.push({ ...band, name: `hi${k.age}`, areaStyle: { color: alpha(t.ink, 0.06) }, data: k.actual.map(([y, v]) => [y, np.has(y) ? v - np.get(y)! : null]) });
        series.push({
          type: 'line',
          name: `Aged ${k.age} in ${cohort.baseYear}`,
          data: k.actual,
          smooth: 0.2,
          showSymbol: false,
          lineStyle: { width: 2, color: c },
          itemStyle: { color: c },
          endLabel: { show: true, formatter: narrow ? `age ${k.age}` : `aged ${k.age} in ${cohort.baseYear}`, color: t.ink2, fontFamily: t.font, fontSize: t.size.label, distance: 8 },
        });
        series.push({ type: 'line', name: `np${k.age}`, data: k.noProgress, smooth: 0.2, showSymbol: false, silent: true, lineStyle: { width: 1.5, color: c, type: [5, 4], opacity: 0.8 } });
      });
      return {
        grid: { left: 40, right: narrow ? 56 : 128, top: 24, bottom: 28 },
        xAxis: {
          type: 'value',
          min: Math.floor(cohort.baseYear / 10) * 10,
          max: Math.ceil(Math.max(...cohort.cohorts.flatMap((k) => k.actual.map((p) => p[0]))) / 5) * 5,
          interval: narrow ? 20 : 10,
          splitLine: { show: false },
          axisLabel: { formatter: year, showMaxLabel: false },
        },
        yAxis: { type: 'value', min: 0, splitNumber: 4, axisLine: { show: false }, axisLabel: { formatter: (v: number) => (v === 0 ? '0' : `${v} y`) } },
        tooltip: {
          trigger: 'axis',
          confine: true,
          formatter: (ps: any) => {
            const yr = Math.round(Number((Array.isArray(ps) ? ps[0] : ps)?.axisValue));
            let html = `<div style="font-weight:600;color:${t.ink}">${yr}</div><div style="color:${t.ink2};margin-bottom:4px">Remaining life expectancy</div>`;
            cohort.cohorts.forEach((k: CohortCurve, i: number) => {
              const a = k.actual.find((p) => p[0] === yr);
              const n = k.noProgress.find((p) => p[0] === yr);
              if (!a) return;
              html += tipRow(t, colors[i], `aged ${k.age} in ${cohort.baseYear} (now ${k.age + yr - cohort.baseYear})`, `${a[1].toFixed(1)} y`);
              if (n) html += tipRow(t, colors[i], `  with no progress since ${cohort.baseYear}`, `${n[1].toFixed(1)} y`, { dashed: true, muted: true });
            });
            return html;
          },
        },
        series,
      };
    },
    [cohort, narrow],
  );

  const survivalOption = useCallback(
    (t: Tokens) => {
      const real = eras.filter((e) => !e.speculative);
      const colors = ramp(t, real.length);
      const colorOf = (e: SurvivalEra) => (e.speculative ? t.ink2 : colors[real.indexOf(e)]);
      return {
        grid: { left: 44, right: 20, top: 24, bottom: 28 },
        xAxis: { type: 'value', min: 0, max: Math.max(100, ...eras.flatMap((e) => e.points.map((p) => p[0]))), splitLine: { show: false }, axisLabel: { formatter: (v: number) => (v === 0 ? 'age 0' : String(v)) } },
        yAxis: { type: 'value', min: 0, max: 100, interval: 25, axisLine: { show: false }, axisLabel: { formatter: '{value}%' } },
        tooltip: {
          trigger: 'axis',
          confine: true,
          formatter: (ps: any) => {
            const age = Number((Array.isArray(ps) ? ps[0] : ps)?.axisValue);
            let html = `<div style="font-weight:600;color:${t.ink}">Age ${Math.round(age)}</div><div style="color:${t.ink2};margin-bottom:4px">Share of births still alive</div>`;
            for (const e of [...eras].reverse()) {
              const p = e.points.reduce((b, q) => (Math.abs(q[0] - age) < Math.abs(b[0] - age) ? q : b), e.points[0]);
              if (p) html += tipRow(t, colorOf(e), e.speculative ? `${e.era} (speculative)` : e.era, `${p[1].toFixed(1)}%`, { dashed: e.speculative });
            }
            return html + tipNote(t, 'Dots mark the median age at death (50% still alive).');
          },
        },
        series: eras.map((e, i) => {
          const med = medianAge(e.points);
          // Labels sit right of the newest era's dot, then alternate below / above going back in time.
          const k = eras.length - 1 - i;
          const pos = k === 0 ? 'right' : k % 2 ? 'bottom' : 'top';
          return {
            type: 'line',
            name: e.era,
            data: e.points,
            smooth: 0.18,
            showSymbol: false,
            lineStyle: { width: 2, color: colorOf(e), type: e.speculative ? [6, 4] : 'solid' },
            itemStyle: { color: colorOf(e) },
            emphasis: { focus: 'series' },
            // Direct label where each era crosses 50%: the median age at death.
            markPoint:
              med != null
                ? {
                    symbol: 'circle',
                    symbolSize: 8,
                    itemStyle: { color: colorOf(e), borderColor: t.ground, borderWidth: 2 },
                    label: { show: true, position: pos, distance: 6, formatter: `${e.speculative ? 'LEV world' : e.era} · ${Math.round(med)}`, color: t.ink2, fontFamily: t.font, fontSize: t.size.label },
                    data: [{ coord: [med, 50] }],
                  }
                : undefined,
          };
        }),
      };
    },
    [eras],
  );

  const forecasts = useMemo(() => (lev ? latestPerForecaster(lev.forecasts) : []), [lev]);
  const metaculus = forecasts.find((f) => f.source === 'Metaculus' || f.id === 'metaculus') ?? null;
  const e65 = lev?.curve?.e65Slopes ?? [];
  const e65Best = e65.length ? e65.reduce((b, s) => (s.slope > b.slope ? s : b)) : null;
  const record = lev?.recordSlopes.find((s) => s.window.startsWith('1990')) ?? lev?.recordSlopes.at(-1) ?? null;
  const ages = useMemo(() => [...new Set(eras.flatMap((e) => e.points.map((p) => p[0])))].sort((a, b) => a - b), [eras]);

  const table = () => (
    <div className="flex flex-col gap-8">
      {view === 'cohort' && cohort ? (
        <DataTableNE
          caption={`Remaining life expectancy of fixed cohorts, years (${cohort.method?.split(',')[0] ?? 'HMD'})`}
          rows={cohort.cohorts[0].actual.map(([y]) => ({ y }))}
          rowKey={(r) => String(r.y)}
          dense
          columns={[
            { key: 'y', label: 'Year', rowHeader: true, sort: (r) => r.y, render: (r) => r.y },
            ...cohort.cohorts.flatMap((k) => {
              const a = new Map(k.actual);
              const n = new Map(k.noProgress);
              return [
                { key: `a${k.age}`, label: `Aged ${k.age} in ${cohort.baseYear}`, numeric: true, sort: (r: { y: number }) => a.get(r.y) ?? null, render: (r: { y: number }) => (a.has(r.y) ? a.get(r.y)!.toFixed(1) : '—') },
                { key: `n${k.age}`, label: 'No progress', numeric: true, sort: (r: { y: number }) => n.get(r.y) ?? null, render: (r: { y: number }) => (n.has(r.y) ? n.get(r.y)!.toFixed(1) : '—') },
              ];
            }),
          ]}
          minWidth={640}
        />
      ) : (
        <DataTableNE
          caption="Share of births alive at each age, by era"
          rows={ages.map((age) => ({ age }))}
          rowKey={(r) => String(r.age)}
          dense
          maxHeight={440}
          columns={[
            { key: 'age', label: 'Age', rowHeader: true, sort: (r) => r.age, render: (r) => r.age },
            ...eras.map((e) => {
              const m = new Map(e.points);
              return { key: e.era, label: e.speculative ? `${e.era} (speculative)` : e.era, numeric: true, sort: (r: { age: number }) => m.get(r.age) ?? null, render: (r: { age: number }) => (m.has(r.age) ? `${m.get(r.age)!.toFixed(1)}%` : '—') };
            }),
          ]}
          minWidth={560}
        />
      )}
      {forecasts.length > 0 && (
        <DataTableNE
          caption="When LEV arrives, by forecaster (latest statement)"
          rows={forecasts}
          rowKey={(f) => f.id}
          dense
          columns={[
            { key: 's', label: 'Forecaster', rowHeader: true, sort: (f) => f.source, render: (f) => (f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="text-ink underline decoration-line-2 underline-offset-2">{f.source}</a> : f.source) },
            { key: 'y', label: 'LEV by', numeric: true, sort: (f) => f.median ?? f.low, render: (f) => f.label },
            { key: 'r', label: 'Range', numeric: true, render: (f) => (f.low != null && f.high != null ? `${year(f.low)}–${year(f.high)}${f.rangeKind === 'iqr' ? ' (IQR)' : ''}` : '—') },
            { key: 'p', label: 'Stated', sort: (f) => f.published, render: (f) => (f.published ? dayMonthYear(f.published) : '—') },
          ]}
        />
      )}
    </div>
  );

  const head = (
    <PageHeader
      title="Longevity"
      lede="Longevity escape velocity (LEV) is when remaining life expectancy rises by at least a year every year, so medical progress outpaces ageing. Two views of how far away it is."
    />
  );
  if (!lev && !eras.length)
    return (
      <div className="flex flex-col gap-6">
        {head}
        <EmptyState title="No longevity data yet">Curated files missing: data/curated/lev.yaml and data/curated/survival-curves.csv.</EmptyState>
      </div>
    );

  const country = cohort?.method?.split(',')[0] ?? 'Japan';
  return (
    <div className="flex flex-col gap-6">
      {head}
      <ChartFrame
        actions={
          cohort &&
          eras.length > 0 && (
            <SegmentedControl<View>
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: 'cohort', label: 'Top-to-bottom curve', title: 'de Grey’s escape-velocity figure, with real data' },
                { value: 'survival', label: 'Survival curves', title: 'Share of births alive at each age, by era' },
              ]}
            />
          )
        }
        table={table}
        source={
          view === 'cohort' && cohort ? (
            <>Human Mortality Database period life tables via Our World in Data ({country}); after de Grey (2004), “Escape velocity”, PLoS Biology, Fig. 1.</>
          ) : (
            <>Human Mortality Database period life tables via Our World in Data (England and Wales).</>
          )
        }
        sourceHref={sourcesHref({ section: 'trends' })}
      >
        {view === 'cohort' && cohort ? (
          <>
            <Chart option={cohortOption} height={narrow ? 300 : 400} ariaLabel={`Remaining life expectancy of people aged ${cohort.cohorts.map((k) => k.age).join(', ')} in ${cohort.baseYear}, against no progress`} />
            <p className="t-body m-0 mt-3 max-w-[720px] text-ink-2">
              Each solid line follows people of one age in {cohort.baseYear} ({country}): their remaining life expectancy year by year. The dashed line is what it would be with no medical progress since {cohort.baseYear}; the shaded gap is progress already banked. LEV is when a solid line stops falling.
            </p>
          </>
        ) : eras.length ? (
          <>
            <Chart option={survivalOption} height={narrow ? 300 : 400} ariaLabel="Share of a birth cohort surviving to each age, by era" />
            <p className="t-body m-0 mt-3 max-w-[720px] text-ink-2">
              Each curve is the share of people born who are still alive at each age, from that era’s death rates. Over 170 years the curve has squared off: almost everyone now reaches old age, then falls off a cliff. LEV would push the cliff itself to the right.
            </p>
          </>
        ) : (
          <EmptyState title="No survival curves yet">Curated file missing: data/curated/survival-curves.csv.</EmptyState>
        )}
      </ChartFrame>

      <Callouts>
        {e65Best && (
          <Callout value={`${signed(e65Best.slope, 2)} yr/yr`}>
            gained in remaining life expectancy at 65 ({e65Best.country}, {e65Best.window}). LEV needs +1.00, more than ten times faster.
          </Callout>
        )}
        {record && <Callout value={`${signed(record.slope, 2)} yr/yr`}>for record life expectancy at birth ({record.window}): steady, but a quarter of a year per year, not one.</Callout>}
        {metaculus?.median != null && (
          <Callout value={year(metaculus.median)}>
            is the Metaculus median for LEV{metaculus.forecasters ? ` (${metaculus.forecasters} forecasters` : ''}
            {metaculus.low != null && metaculus.high != null ? `, middle half ${year(metaculus.low)}–${year(metaculus.high)})` : metaculus.forecasters ? ')' : ''}.{' '}
            {forecasts
              .filter((f) => f !== metaculus)
              .map((f) => `${f.source}: ${f.label}`)
              .join(' · ')}
          </Callout>
        )}
      </Callouts>
    </div>
  );
}

