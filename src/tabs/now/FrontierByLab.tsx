import { useCallback, useMemo } from 'react';
import type { LabGroup, OverviewData } from '../../../shared/types.ts';
import { EChart } from '../../charts/EChart.tsx';
import { Aka, ChartFrame, DataTableNE, EmptyState, LabMark, sourcesHref, type ColumnNE } from '../../components/ne/index.ts';
import { dayMonthYear, fixed1 } from '../../lib/format.ts';
import { leadChanges, leadWindow } from '../../lib/frontierStats.ts';
import { LAB_GROUPS, LAB_META, LAB_PATH } from '../../lib/labs.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { openModel } from '../../lib/ui-state.ts';
import { monthName, when } from './copy.ts';
import { allSteps, frontierReached, monthsBetween, niceRange, overallFrontier, spreadLabels, stepAt, type LabStep } from './frontier.ts';
import { PHONE, useMedia } from './useMedia.ts';

/** Chart geometry, fixed per layout so the end labels can be placed in pixels. */
const GEOM = {
  desk: { height: 330, grid: { left: 40, right: 152, top: 28, bottom: 28 }, gap: 17 },
  phone: { height: 220, grid: { left: 32, right: 58, top: 24, bottom: 24 }, gap: 16 },
};
const FROM = '2024-01-01';

/** "The frontier, by lab": step lines (lab colour + shape at the line end) beside the lab leaders. */
export function FrontierByLab({ o }: { o: OverviewData }) {
  const steps = useMemo(() => allSteps(o.frontierByLab), [o]);
  if (!steps.length) return <EmptyState title="No ECI data in overview.json">Run `npm run build:data` to rebuild it.</EmptyState>;
  return (
    <div className="flex flex-wrap items-start gap-12">
      <div className="min-w-0 flex-[999_1_640px]">
        <FrontierChart o={o} steps={steps} />
      </div>
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5 max-md:hidden">
        <Leaders o={o} />
        <Insights o={o} steps={steps} />
      </div>
    </div>
  );
}

const markSvg = (g: LabGroup, color: string) =>
  `<svg width="10" height="10" viewBox="0 0 10 10" style="display:inline-block;vertical-align:-1px;margin-right:8px"><path d="${LAB_PATH[g]}" fill="${color}"/></svg>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function FrontierChart({ o, steps }: { o: OverviewData; steps: LabStep[] }) {
  const phone = useMedia(PHONE);
  const geo = phone ? GEOM.phone : GEOM.desk;
  const groups = useMemo(() => LAB_GROUPS.filter((g) => o.frontierByLab[g]?.length), [o]);

  const option = useCallback(
    (t: Tokens) => {
      // The range covers every plotted step (each lab's line starts at its 2024 level), not just the overall frontier.
      const ecis = steps.map((s) => s.eci);
      const [yMin, yMax] = niceRange(Math.min(...ecis), Math.max(...ecis));
      // Direct labels at the line ends: ideal pixel y per lab, pushed apart, mapped back to data.
      const plotH = geo.height - geo.grid.top - geo.grid.bottom;
      const toPx = (v: number) => geo.grid.top + ((yMax - v) / (yMax - yMin)) * plotH;
      const toVal = (px: number) => yMax - ((px - geo.grid.top) / plotH) * (yMax - yMin);
      const ends = groups.map((g) => o.frontierByLab[g]!.at(-1)!);
      const ys = spreadLabels(
        ends.map((e) => toPx(e[1])),
        geo.gap,
        geo.grid.top - 6,
        geo.height - geo.grid.bottom,
      );
      return {
        grid: geo.grid,
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'line' },
          confine: true,
          formatter: (ps: { axisValue: number }[]) => {
            const iso = new Date(ps[0]?.axisValue ?? Date.parse(o.asOf)).toISOString().slice(0, 10);
            const rows = groups
              .map((g) => ({ g, s: stepAt(o.frontierByLab[g], iso) }))
              .filter((r) => r.s)
              .sort((a, b) => b.s![1] - a.s![1])
              .map(
                ({ g, s }) =>
                  `<div style="display:flex;justify-content:space-between;gap:${phone ? 12 : 20}px"><span>${markSvg(g, t.lab[g])}${esc(s![2])}</span><b style="font-weight:600">${fixed1(s![1])}</b></div>`,
              );
            // Phones: no sub-heading, so the card stays well inside the 220px plot.
            const sub = phone ? '' : `<div style="color:${t.ink2};margin-bottom:4px">Best ECI so far, per lab</div>`;
            return `<div style="font-weight:600;margin-bottom:${phone ? 2 : 4}px">${dayMonthYear(iso)}</div>${sub}${rows.join('')}`;
          },
        },
        xAxis: {
          type: 'time',
          min: FROM,
          max: o.asOf,
          minInterval: 365 * 864e5,
          splitLine: { show: false },
          axisLabel: { formatter: '{yyyy}', hideOverlap: true },
        },
        yAxis: { type: 'value', min: yMin, max: yMax, interval: 20 },
        series: [
          ...groups.map((g, i) => {
            const pts = o.frontierByLab[g]!;
            const last = pts.at(-1)!;
            return {
              name: LAB_META[g].label,
              type: 'line',
              step: 'end',
              data: [...pts.map((p) => [p[0], p[1]]), [o.asOf, last[1]]],
              color: t.lab[g],
              lineStyle: { width: phone ? 1.75 : 2, join: 'round' },
              showSymbol: false,
              symbol: LAB_META[g].symbol,
              symbolSize: 8,
              emphasis: { disabled: true },
              z: 2,
              // Today's marker: the one place the chart uses the signal colour.
              ...(i === 0
                ? {
                    markLine: {
                      silent: true,
                      symbol: ['none', 'none'],
                      animation: false,
                      data: [{ xAxis: o.asOf }],
                      lineStyle: { color: t.signal, type: [2, 3], width: 1 },
                      label: { formatter: 'now', position: 'end', color: t.signal, fontFamily: t.mono, fontSize: 12, distance: 4 },
                    },
                  }
                : {}),
            };
          }),
          {
            name: 'labels',
            type: 'scatter',
            silent: true,
            clip: false,
            z: 3,
            tooltip: { show: false },
            animation: false,
            data: groups.map((g, i) => ({
              value: [o.asOf, toVal(ys[i])],
              symbol: LAB_META[g].symbol,
              symbolSize: 9,
              symbolOffset: [14, 0],
              itemStyle: { color: t.lab[g] },
              label: {
                show: true,
                position: 'right',
                distance: 8,
                formatter: phone ? `{v|${fixed1(ends[i][1])}}` : `{v|${fixed1(ends[i][1])}} {l|${LAB_META[g].label}}`,
                rich: {
                  v: { color: t.ink, fontFamily: t.font, fontSize: phone ? 12 : 13, fontWeight: 600 },
                  l: { color: t.ink2, fontFamily: t.font, fontSize: 13 },
                },
              },
            })),
          },
        ],
      };
    },
    [o, steps, groups, geo, phone],
  );

  const rows = useMemo(() => [...steps].reverse(), [steps]);
  const cols: ColumnNE<LabStep>[] = [
    { key: 'lab', label: 'Lab', render: (r) => <LabMark group={r.g} label />, sort: (r) => LAB_META[r.g].label },
    { key: 'model', label: 'Model', rowHeader: true, render: (r) => r.name, sort: (r) => r.name },
    { key: 'date', label: 'Date', numeric: true, render: (r) => dayMonthYear(r.date), sort: (r) => r.date },
    { key: 'eci', label: 'ECI', numeric: true, render: (r) => fixed1(r.eci), sort: (r) => r.eci },
  ];

  return (
    <ChartFrame
      source={phone ? 'Epoch AI (CC-BY)' : 'Epoch AI Benchmarking Hub (CC-BY) · ECI with 90% intervals in the model sheet · 2024 to today'}
      sourceHref={sourcesHref({ host: 'epoch.ai' })}
      table={() => (
        <DataTableNE columns={cols} rows={rows} rowKey={(r) => `${r.g}-${r.date}-${r.name}`} caption="Best ECI so far per lab, each step" initialSort={{ key: 'date', dir: 'desc' }} maxHeight={geo.height} dense />
      )}
    >
      <EChart option={option} height={geo.height} ariaLabel={`Best Epoch Capabilities Index per lab as step lines, ${monthName(FROM, o.asOf)} to today. Use the Table view for the values.`} />
      <p className="t-small m-0 mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-ink-2 md:hidden">
        {[...groups]
          .sort((a, b) => o.frontierByLab[b]!.at(-1)![1] - o.frontierByLab[a]!.at(-1)![1])
          .map((g) => (
            <LabMark key={g} group={g} label />
          ))}
      </p>
    </ChartFrame>
  );
}

function Leaders({ o }: { o: OverviewData }) {
  const cols: ColumnNE<OverviewData['leaders'][number]>[] = [
    {
      key: 'model',
      label: 'Lab leader',
      rowHeader: true,
      width: '60%',
      render: (r) => (
        <span className="flex items-center gap-2.5">
          <LabMark group={r.labGroup} />
          <span className="flex min-w-0 flex-col">
            <span>
              {r.name}
              <Aka list={r.aka} className="ml-1.5" />
            </span>
            <span className="text-[12px] font-normal leading-4 text-ink-3">
              {LAB_META[r.labGroup].label}
              {r.open ? ' · open weights' : ''}
            </span>
          </span>
        </span>
      ),
    },
    { key: 'eci', label: 'ECI', numeric: true, width: '18%', render: (r) => <span className="font-semibold">{fixed1(r.eci)}</span> },
    { key: 'date', label: 'Released', numeric: true, render: (r) => <span className="text-ink-2">{when(r.date, o.asOf)}</span> },
  ];
  return <DataTableNE columns={cols} rows={o.leaders} rowKey={(r) => r.labGroup} caption="Current best ECI model per lab" dense onRowClick={(r) => r.modelId && openModel(r.modelId)} />;
}

/**
 * Two computed sentences under the leaders: who traded the lead lately, and how far China trails.
 * The lead count uses the same window and function as Trends › Capability's callout.
 */
function Insights({ o, steps }: { o: OverviewData; steps: LabStep[] }) {
  const win = leadWindow(o.asOf, o.asOf);
  const lead = leadChanges(overallFrontier(steps), win.since);
  const count = lead.changes.length;
  const names = lead.labs.map((g) => LAB_META[g].label);
  const china = o.leaders.find((l) => l.labGroup === 'china');
  const caught = china && frontierReached(steps, china.eci);
  const trail = china && caught ? monthsBetween(caught.date, china.date) : null;
  return (
    <div className="t-body flex flex-col gap-2.5 border-t border-line pt-4 text-ink-2">
      {count > 0 ? (
        <p className="m-0">
          The lead has changed hands <span className="text-ink">{count === 1 ? 'once' : `${count} times`}</span> {win.text}
          {names.length === 2 ? `, always between ${names[0]} and ${names[1]}` : names.length > 2 ? `, among ${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : ''}.
        </p>
      ) : (
        lead.holder && (
          <p className="m-0">
            {LAB_META[lead.holder.g].label} has held the lead <span className="text-ink">since {dayMonthYear(lead.holder.date)}</span>.
          </p>
        )
      )}
      {china && caught && trail != null && trail >= 1 && (
        <p className="m-0">
          Chinese labs trail by <span className="text-ink">about {Math.round(trail)} month{Math.round(trail) === 1 ? '' : 's'}</span>: {china.name} ({when(china.date, o.asOf)}) matches where the
          frontier was on {when(caught.date, o.asOf)}.
        </p>
      )}
    </div>
  );
}
