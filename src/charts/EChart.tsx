import type { ECharts, EChartsOption } from 'echarts';
import { useEffect, useRef, useState } from 'react';
import { useTokens, type Tokens } from '../lib/tokens.ts';

type Option = EChartsOption;

// The ECharts runtime is fetched once, on first need, as its own chunk.
let corePromise: Promise<typeof import('./echartsCore.ts')> | null = null;
const loadCore = () => (corePromise ??= import('./echartsCore.ts'));
// Warm it during idle time so the first chart on screen doesn't wait for the download.
if (typeof window !== 'undefined') {
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1200));
  ric(() => void loadCore());
}

interface Props {
  /** Build the option from resolved theme tokens so colours follow light/dark. */
  option: (t: Tokens) => Option | Record<string, any>;
  height?: number | string;
  className?: string;
  onEvents?: Record<string, (params: any, chart: ECharts) => void>;
  ariaLabel?: string;
}

/**
 * Thin ECharts wrapper. Charts initialise only when they come within ~400px of the viewport
 * (a page of eight charts no longer pays for all eight up front), cap their pixel ratio on
 * dense screens, and throttle resizes to one per frame.
 */
export function EChart({ option, height = 360, className = '', onEvents, ariaLabel }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const tokens = useTokens();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    let disposed = false;
    let ro: ResizeObserver | null = null;
    let raf = 0;
    const start = async () => {
      const { echarts } = await loadCore();
      if (disposed || !el.current) return;
      const c = echarts.init(el.current, undefined, { renderer: 'canvas', devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
      chart.current = c;
      ro = new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => c.resize());
      });
      ro.observe(el.current);
      setReady(true);
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          void start();
        }
      },
      { rootMargin: '400px 0px' },
    );
    io.observe(node);
    return () => {
      disposed = true;
      io.disconnect();
      ro?.disconnect();
      cancelAnimationFrame(raf);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const c = chart.current;
    if (!c || !ready) return;
    c.setOption(withBase(option(tokens) as Option, tokens), { notMerge: true, lazyUpdate: true });
  }, [option, tokens, ready]);

  useEffect(() => {
    const c = chart.current;
    if (!c || !ready || !onEvents) return;
    const entries = Object.entries(onEvents);
    for (const [ev, fn] of entries) c.on(ev, (p: any) => fn(p, c));
    return () => {
      for (const [ev] of entries) c.off(ev);
    };
  }, [onEvents, ready]);

  // ECharts owns (and clears) its container's DOM, so the placeholder must be a sibling, never a child.
  return (
    <div className={`relative ${className}`} style={{ height, width: '100%' }}>
      <div ref={el} role="img" aria-label={ariaLabel} className="absolute inset-0" />
      {!ready && <div aria-hidden className="shimmer pointer-events-none absolute inset-0 rounded-xl opacity-40" />}
    </div>
  );
}

/** Shared chrome: hairline axes, recessive grid, token-driven tooltip, Geist type. */
function withBase(o: Option, t: Tokens): Option {
  const axis = (a: any) =>
    a && {
      axisLine: { lineStyle: { color: t.axis } },
      axisTick: { show: false },
      axisLabel: { color: t.text3, fontFamily: t.mono, fontSize: 10.5 },
      splitLine: { lineStyle: { color: t.grid, width: 1 } },
      nameTextStyle: { color: t.text3, fontFamily: t.mono, fontSize: 10.5 },
      ...a,
    };
  const mapAxis = (a: any) => (Array.isArray(a) ? a.map(axis) : axis(a));
  return {
    backgroundColor: 'transparent',
    animationDuration: 700,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: t.font, color: t.text2 },
    grid: { left: 52, right: 24, top: 28, bottom: 40, containLabel: false, ...(o.grid as object) },
    ...o,
    xAxis: mapAxis(o.xAxis),
    yAxis: mapAxis(o.yAxis),
    tooltip: o.tooltip && {
      backgroundColor: t.surface2,
      borderColor: t.line2,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: t.text, fontFamily: t.font, fontSize: 12 },
      extraCssText: 'border-radius:12px;box-shadow:0 12px 32px -12px rgba(0,0,0,.5);',
      ...(o.tooltip as object),
    },
    legend: o.legend && {
      textStyle: { color: t.text2, fontFamily: t.font, fontSize: 12 },
      inactiveColor: t.text3,
      itemWidth: 10,
      itemHeight: 10,
      icon: 'circle',
      ...(o.legend as object),
    },
  } as Option;
}
