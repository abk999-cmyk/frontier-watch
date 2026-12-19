import { memo, useEffect, useState, type ReactNode } from 'react';
import type { LabGroup } from '../../../shared/types.ts';
import { EChart } from '../../charts/EChart.tsx';
import { LAB_META, LAB_PATH } from '../../lib/labs.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { YEAR_MS, yearTicks } from './axes.ts';

/**
 * EChart re-applies its option whenever its props change, so a memoised wrapper keeps charts
 * from rebuilding when unrelated parent state changes. Pass a `useCallback` option builder and
 * a `useMemo` onEvents map.
 */
export const Chart = memo(EChart);

// ── Formatting ──────────────────────────────────────────────────────────────

/** Hex (#rgb/#rrggbb) or rgb() colour → rgba() with the given alpha. */
export function alpha(color: string, a: number): string {
  const c = color.trim();
  if (c.startsWith('#')) {
    const h = c.length === 4 ? c.slice(1).replace(/./g, (x) => x + x) : c.slice(1, 7);
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b] = m[1].split(',').map((s) => s.trim());
    return `rgba(${r},${g},${b},${a})`;
  }
  return c;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escape data-derived strings before they go into ECharts' HTML tooltips. */
export const esc = (s: string | number | undefined | null) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);


/** METR-style horizons that can run far past a month when projected. */
export function fmtHorizon(min: number): string {
  if (!Number.isFinite(min)) return '∞';
  const h = min / 60;
  if (h < 48) {
    if (min < 1) return `${Math.round(min * 60)}s`;
    if (min < 60) return `${min < 10 ? min.toFixed(1) : Math.round(min)} min`;
    return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
  }
  const d = h / 24;
  if (d < 7) return `${d.toFixed(1)} d`;
  if (d < 60) return `${+(d / 7).toFixed(1)} wk`;
  const mo = d / 30.44;
  if (mo < 24) return `${mo.toFixed(1)} mo`;
  const y = d / 365.25;
  if (y < 1000) return `${y < 10 ? y.toFixed(1) : Math.round(y)} yr`;
  return `${y.toExponential(0).replace('e+', 'e')} yr`;
}

export const fmtUsdShort = (v: number) => {
  if (v >= 1000) return `$${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  if (v >= 100) return `$${Math.round(v)}`;
  if (v >= 1) return `$${v.toFixed(v >= 10 ? 0 : 1)}`;
  if (v >= 0.01) return `$${v.toFixed(2)}`;
  return `$${v.toPrecision(1)}`;
};

export const fmtTokens = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k` : `${Math.round(v)}`);

/** Signed number with a real minus sign. */
export const signed = (v: number, digits = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;

// ── Lab marks inside canvas charts ──────────────────────────────────────────

/** The lab's shape as inline SVG for HTML tooltips (same path as <LabMark>). */
export const labSvg = (g: LabGroup, color: string, size = 10) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 10 10" aria-hidden="true" style="display:inline-block;vertical-align:-1px"><path d="${LAB_PATH[g]}" fill="${color}"/></svg>`;

const markCache = new Map<string, string>();
/** Data-URL image of a lab mark, for ECharts rich-text labels (so the shape travels with a direct label). */
export function labMarkImage(g: LabGroup, color: string): string {
  const k = `${g}|${color}`;
  let u = markCache.get(k);
  if (!u) markCache.set(k, (u = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 10 10"><path d="${LAB_PATH[g]}" fill="${color}"/></svg>`)}`));
  return u;
}

/** ECharts symbol for a lab: colour plus shape (the ⬟ pentagon is a path). */
export const labSymbol = (g: LabGroup) => LAB_META[g].symbol;

// ── Tooltips (DESIGN: bold first line = the model or series; second = date · metric value) ──

export const tipTitle = (t: Tokens, title: string, g?: LabGroup | null) => `<div style="font-weight:600;color:${t.ink}">${esc(title)}${g ? ` ${labSvg(g, t.lab[g])}` : ''}</div>`;
/** A plain ink-2 line; `html` must already be escaped. */
export const tipLine = (t: Tokens, html: string) => `<div style="color:${t.ink2}">${html}</div>`;
export const tipStrong = (t: Tokens, v: string) => `<span style="color:${t.ink};font-weight:600">${esc(v)}</span>`;
export const tipNote = (t: Tokens, s: string) => `<div style="color:${t.ink3}">${esc(s)}</div>`;
/** Swatch row for multi-series tooltips: a small square (or dashed bar), the label, the value right-aligned. */
export function tipRow(t: Tokens, color: string, label: string, value: string, opts: { dashed?: boolean; muted?: boolean } = {}) {
  const sw = opts.dashed ? `border-top:2px dashed ${color};height:0;width:10px` : `background:${color};height:8px;width:8px;border-radius:2px`;
  return `<div style="display:flex;align-items:center;gap:8px;color:${opts.muted ? t.ink3 : t.ink2}"><span style="${sw};flex:none"></span><span style="flex:1">${esc(label)}</span><span style="color:${opts.muted ? t.ink3 : t.ink};font-family:${t.mono};font-size:12px;margin-left:16px">${esc(value)}</span></div>`;
}

// ── Axes ────────────────────────────────────────────────────────────────────


/**
 * Time axis over [min, max] (epoch ms). Spans of a couple of years or more get one label per
 * year at 1 January ("2023 2024 2025", as in the mockups; every other year when crowded on
 * phones); shorter spans let ECharts pick months.
 */
export function timeAxis(narrow: boolean, [min, max]: [number, number], extra: Record<string, unknown> = {}) {
  const span = max - min;
  const yearly = span >= (narrow ? 1.5 : 2.5) * YEAR_MS;
  const base = { type: 'time' as const, min, max, splitLine: { show: false }, ...extra };
  if (!yearly) return { ...base, splitNumber: narrow ? 3 : 6, axisLabel: { hideOverlap: true, formatter: { year: '{yyyy}', month: '{MMM}', day: '{d} {MMM}' } } };
  const ticks = yearTicks(min, max, narrow ? 5 : 9);
  return { ...base, axisLabel: { customValues: ticks, formatter: (v: number) => String(new Date(v).getUTCFullYear()) }, axisTick: { show: false, customValues: ticks } };
}

// ── Layout pieces ───────────────────────────────────────────────────────────

/** Live `(max-width: 640px)` media query. */
export function useNarrow(query = '(max-width: 640px)') {
  const [m, setM] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

/** Tracks whether the user prefers reduced motion (live). */
export function useReducedMotion() {
  return useNarrow('(prefers-reduced-motion: reduce)');
}

/**
 * The "what moved" row under a chart: a few Heading-size figures, each with one sentence.
 * Hairline on top, no boxes (mockup: Trends › Capability).
 */
export function Callouts({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-x-8 gap-y-6 border-t border-line pt-6">{children}</div>;
}

export function Callout({ value, children }: { value: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="t-heading text-ink">{value}</span>
      <p className="t-body m-0 text-ink-2">{children}</p>
    </div>
  );
}

/** Placeholder with the chart's footprint while its data or code loads. */
export function ChartSkeleton({ h = 440 }: { h?: number }) {
  return <div aria-hidden className="shimmer rounded-[8px] bg-surface opacity-60" style={{ height: h }} />;
}

/** A small text link in sentence case ("Full feed in Log →"). */
export function TextLink({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  return (
    <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} className="text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
      {children}
    </a>
  );
}
