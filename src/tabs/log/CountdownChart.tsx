import { useCallback, useMemo } from 'react';
import type { AgiData } from '../../../shared/types.ts';
import { EChart } from '../../charts/EChart.tsx';
import { ChartFrame, DataTableNE, sourcesHref, type ColumnNE } from '../../components/ne/index.ts';
import { isDateActive, type DateFilterValue } from '../../lib/filters.ts';
import { isoFromTime, monthYear, toTime } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';

interface Point {
  date: string;
  value: number;
  summary: string;
  delta: number | null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** One point per month: the highest reading that month, with the change from the month before. */
function monthlySeries(history: AgiData['history'] | null | undefined): Point[] {
  const byMonth = new Map<string, { date: string; value: number; summary: string }>();
  for (const h of history ?? []) {
    if (!h || typeof h.value !== 'number' || !/^\d{4}-\d{2}/.test(h.date ?? '')) continue;
    const k = h.date.slice(0, 7);
    const prev = byMonth.get(k);
    if (!prev || h.value >= prev.value) byMonth.set(k, { date: `${k}-01`, value: h.value, summary: h.summary ?? '' });
  }
  const pts = [...byMonth.values()].sort((a, b) => a.date.localeCompare(b.date));
  return pts.map((p, i) => ({ ...p, delta: i ? p.value - pts[i - 1].value : null }));
}

const COLUMNS: ColumnNE<Point>[] = [
  { key: 'date', label: 'Month', rowHeader: true, width: '110px', render: (r) => monthYear(r.date), sort: (r) => r.date },
  { key: 'value', label: 'Countdown', numeric: true, width: '104px', render: (r) => `${r.value}%`, sort: (r) => r.value },
  { key: 'delta', label: 'Change', numeric: true, width: '84px', render: (r) => (r.delta === null ? '—' : r.delta > 0 ? `+${r.delta}` : String(r.delta)), sort: (r) => r.delta },
  { key: 'summary', label: 'Why it moved', render: (r) => <span className="text-ink-2">{r.summary || '—'}</span>, text: (r) => r.summary },
];

/**
 * The countdown filter's chart: Alan's conservative countdown to AGI, as a step line. The
 * current reading is the one lime ("now") point. Zooms to the date filter when one is set.
 */
export default function CountdownChart({ history, value, date }: { history: AgiData['history']; value: number; date: DateFilterValue }) {
  const series = useMemo(() => monthlySeries(history), [history]);
  const first = series[0];
  const last = series.at(-1);
  const from = isDateActive(date) && date.mode !== 'before' && date.from ? toTime(date.from) : undefined;
  const to = isDateActive(date) && date.mode !== 'after' && date.to ? toTime(date.to) : undefined;
  const span = (to ?? (last ? toTime(last.date) : Date.now())) - (from ?? (first ? toTime(first.date) : 0));
  const years = span > 3 * 365 * 864e5;

  const option = useCallback(
    (t: Tokens) => ({
      grid: { left: 44, right: 24, top: 28, bottom: 28 },
      tooltip: {
        trigger: 'axis',
        formatter: (ps: { dataIndex: number }[]) => {
          const p = series[ps?.[0]?.dataIndex ?? -1];
          if (!p) return '';
          const change = p.delta ? ` (${p.delta > 0 ? '+' : ''}${p.delta})` : '';
          return `<div style="max-width:300px;white-space:normal"><b>AGI countdown</b><br/>${monthYear(p.date)} · <b>${p.value}%</b>${change}${p.summary ? `<div style="color:${t.ink2};margin-top:4px">${esc(p.summary)}</div>` : ''}</div>`;
        },
      },
      // Years on a long span (only January ticks get a label); month + year once the date filter zooms in.
      xAxis: {
        type: 'time',
        min: from,
        max: to,
        splitLine: { show: false },
        axisLabel: { hideOverlap: true, formatter: (v: number) => (years ? (new Date(v).getMonth() === 0 ? String(new Date(v).getFullYear()) : '') : monthYear(isoFromTime(v))) },
      },
      yAxis: { type: 'value', min: 0, max: 100, interval: 25, axisLabel: { formatter: '{value}%' } },
      series: [
        {
          type: 'line',
          step: 'end',
          data: series.map((p) => [p.date, p.value]),
          symbol: 'circle',
          symbolSize: 8,
          lineStyle: { width: 2, color: t.ink2 },
          itemStyle: { color: t.ink2, borderColor: t.ground, borderWidth: 1 },
          markPoint: last
            ? {
                symbol: 'circle',
                symbolSize: 10,
                itemStyle: { color: t.signal },
                label: { show: true, position: 'top', distance: 6, color: t.ink, fontFamily: t.font, fontSize: t.size.label, fontWeight: 600, formatter: `${value}%` },
                data: [{ coord: [last.date, last.value] }],
              }
            : undefined,
        },
      ],
    }),
    [series, last, value, from, to, years],
  );

  if (!series.length) return null;
  return (
    <ChartFrame
      title="Countdown history"
      lede={first && last ? `From ${first.value}% in ${monthYear(first.date)} to ${value}% in ${monthYear(last.date)}. One point per month; today’s reading is highlighted.` : undefined}
      table={() => <DataTableNE columns={COLUMNS} rows={[...series].reverse()} rowKey={(r) => r.date} caption="AGI countdown by month" dense maxHeight={360} />}
      source="Dr Alan D. Thompson, LifeArchitect.ai, conservative countdown to AGI"
      sourceHref={sourcesHref({ host: 'lifearchitect.ai' })}
    >
      <EChart option={option} height={260} ariaLabel={`AGI countdown by month, ${first?.value}% to ${value}%`} />
    </ChartFrame>
  );
}
