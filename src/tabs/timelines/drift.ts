// Pure model + ECharts option for the forecast-drift chart (x = published, y = median date).
// One milestone at a time; forecasters are told apart by ink tone, line style and marker shape
// (the five lab colours stay reserved for labs). No React, no DOM.
import type { EChartsOption } from 'echarts';
import { dayMonthYear, monthYear, toTime } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { forecasterMarks, MILESTONE_KEYS, MILESTONE_META, milestoneKey, type ForecasterMark, type MilestoneKey } from './forecasts.ts';
import type { ForecastUpdate } from './types.ts';

export const YEAR_MS = 365.2425 * 864e5;

export type DriftRow = ForecastUpdate & { key: MilestoneKey | null };
export interface DriftModel {
  rows: DriftRow[];
  charted: (DriftRow & { key: MilestoneKey })[];
  keys: MilestoneKey[];
  forecasters: string[];
  marks: Map<string, ForecasterMark>;
}

export function buildDriftModel(updates: ForecastUpdate[]): DriftModel {
  const rows = updates
    .map((u) => ({ ...u, key: milestoneKey(u.milestone) }))
    .sort((a, b) => (a.key ?? 'z').localeCompare(b.key ?? 'z') || a.forecaster.localeCompare(b.forecaster) || a.published.localeCompare(b.published));
  const charted = rows.filter((r): r is DriftRow & { key: MilestoneKey } => r.key !== null);
  const marks = forecasterMarks(charted.map((r) => r.forecaster));
  return { rows, charted, keys: MILESTONE_KEYS.filter((k) => charted.some((r) => r.key === k)), forecasters: [...marks.keys()], marks };
}

export const yearsOut = (r: ForecastUpdate) => (toTime(r.median) - toTime(r.published)) / YEAR_MS;

/** "Daniel Kokotajlo" → "Kokotajlo"; aggregates keep their first word ("FutureSearch"). */
export const shortName = (name: string) => {
  const base = name.replace(/\s*\(.*\)\s*$/, '').trim();
  const parts = base.split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : base;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * The drift chart for one milestone: one line per forecaster, labelled at its end. On narrow
 * screens (`narrow`) the end labels can't clear the lines, so a legend below names them
 * instead, and the time axis shows years only.
 */
export function driftOption(m: DriftModel, key: MilestoneKey, t: Tokens, now: string, narrow = false): EChartsOption {
  const pts = m.charted.filter((r) => r.key === key);
  const names: string[] = [];
  const tone = (mk: ForecasterMark) => (mk.line === 'solid' ? t.ink : mk.line === 'dashed' ? t.ink2 : t.ink3);
  const series: any[] = [];
  for (const f of m.forecasters) {
    const mine = pts.filter((r) => r.forecaster === f);
    if (!mine.length) continue;
    const mk = m.marks.get(f)!;
    const c = tone(mk);
    names.push(f);
    series.push({
      name: f,
      type: 'line',
      data: mine.map((r) => ({ value: [toTime(r.published), toTime(r.median)], row: r })),
      symbol: mk.symbol,
      symbolSize: 9,
      lineStyle: { color: c, width: 2, type: mk.line },
      itemStyle: { color: c, borderColor: t.ground, borderWidth: 1.5 },
      // A forecaster with a single point is labelled above it: an end label sits to its right,
      // where another forecaster's line often starts (Jurkovic on Kokotajlo's).
      endLabel: { show: !narrow && mine.length > 1, formatter: shortName(f), color: t.ink2, fontFamily: t.font, fontSize: 12, distance: 8 },
      label: { show: !narrow && mine.length === 1, position: 'top', distance: 6, formatter: shortName(f), color: t.ink2, fontFamily: t.font, fontSize: 12 },
      // Labels that would still collide after shifting are hidden (the legend-free desktop
      // chart keeps the tooltip and the Table view for them).
      labelLayout: { moveOverlap: 'shiftY', hideOverlap: true },
      emphasis: { focus: 'series', lineStyle: { width: 3 } },
      z: 3,
    });
  }
  const nowT = toTime(now);
  const xs = pts.map((r) => toTime(r.published));
  const ys = pts.map((r) => toTime(r.median));
  const x0 = Math.min(...xs, nowT) - 0.12 * YEAR_MS;
  const x1 = nowT + 0.12 * YEAR_MS;
  const y0 = Math.min(Math.min(...ys), x0) - 0.15 * YEAR_MS;
  const y1 = Math.max(...ys) + 0.3 * YEAR_MS;
  const ref = { color: t.ink3, fontFamily: t.mono, fontSize: 12 };
  const tick = { color: t.ink3, fontFamily: t.mono, fontSize: t.size.tick, hideOverlap: true };
  series.push({
    name: 'reference',
    type: 'line',
    data: [],
    silent: true,
    z: 1,
    markLine: {
      silent: true,
      symbol: 'none',
      data: [
        // y = x: "the forecast date is today". Height above it = how far out the forecast sits.
        [{ coord: [x0, x0], lineStyle: { color: t.ink3, width: 1, type: 'dotted' }, label: { ...ref, formatter: 'median = date published', position: 'insideEndTop' } }, { coord: [x1, x1] }],
        { xAxis: nowT, lineStyle: { color: t.signal, width: 1, type: 'solid' }, label: { ...ref, color: t.ink2, formatter: 'Now', position: 'end' } },
      ],
    },
  });
  return {
    grid: narrow ? { left: 44, right: 12, top: 24, bottom: 40 + 22 * Math.ceil(names.length / 3) } : { left: 56, right: 96, top: 24, bottom: 40 },
    legend: narrow
      ? {
          show: true,
          bottom: 0,
          left: 0,
          itemGap: 14,
          data: names.map((n) => ({ name: n, icon: m.marks.get(n)!.symbol })),
          formatter: (n: string) => shortName(n),
          selectedMode: false,
        }
      : { show: false },
    tooltip: {
      trigger: 'item',
      formatter: (p: any) => {
        const r: DriftRow | undefined = p.data?.row;
        if (!r?.key) return '';
        return `<div style="max-width:300px;white-space:normal"><div style="font-weight:600">${esc(r.forecaster)}</div>
          <div>${dayMonthYear(r.published)} · median <b>${monthYear(r.median)}</b> <span style="color:${t.ink3}">(${yearsOut(r).toFixed(1)} yr out)</span></div>
          ${r.note ? `<div style="color:${t.ink3};margin-top:6px">${esc(r.note.length > 220 ? `${r.note.slice(0, 219)}…` : r.note)}</div>` : ''}</div>`;
      },
    },
    // Narrow: one tick a year ("2026", "2027"), never "AprJulOct2026…" run together.
    xAxis: { type: 'time', min: x0, max: x1, name: 'published', nameLocation: 'middle', nameGap: 28, splitLine: { show: false }, ...(narrow ? { minInterval: YEAR_MS, splitNumber: 2 } : {}), axisLabel: narrow ? { ...tick, formatter: '{yyyy}' } : tick },
    yAxis: { type: 'time', min: y0, max: y1, name: `${MILESTONE_META[key].short} median`, nameLocation: 'middle', nameGap: narrow ? 36 : 42, axisLabel: { ...tick, formatter: '{yyyy}' } },
    series,
  };
}
