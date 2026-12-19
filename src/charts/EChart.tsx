import type { ECharts, EChartsOption } from 'echarts';
import { useEffect, useRef, useState } from 'react';
import { LOW_POWER } from '../lib/perf.ts';
import { useTokens, type Tokens } from '../lib/tokens.ts';

type Option = EChartsOption;

// The ECharts runtime is fetched once, on first need, as its own chunk.
let corePromise: Promise<typeof import('./echartsCore.ts')> | null = null;
const loadCore = () => (corePromise ??= import('./echartsCore.ts'));
// Warm it during idle time so the first chart on screen doesn't wait for the download. Not on
// Data Saver or low-power devices (LOW_POWER covers both): they fetch it when a chart nears the viewport.
if (typeof window !== 'undefined' && !LOW_POWER) {
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1200));
  ric(() => void loadCore());
}

/**
 * Touch-first screens (no hover): a tooltip opens on tap instead of following the pointer, and
 * closes on a tap outside the chart or on scroll. Without this a tapped tooltip stays up.
 */
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none), (pointer: coarse)').matches;
/** Phones get a smaller tooltip card (the shortest charts are 220px tall). */
const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 767px)').matches;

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
    let unbindTouch: (() => void) | null = null;
    const start = async () => {
      const { echarts } = await loadCore();
      if (disposed || !el.current) return;
      const c = echarts.init(el.current, undefined, { renderer: 'canvas', devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
      chart.current = c;
      if (TOUCH) unbindTouch = bindTouchDismiss(c, el.current);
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
      unbindTouch?.();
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
      // On unmount the chart is already disposed (the init effect cleans up first).
      if (!c.isDisposed()) for (const [ev] of entries) c.off(ev);
    };
  }, [onEvents, ready]);

  // ECharts owns (and clears) its container's DOM, so the placeholder must be a sibling, never a child.
  return (
    <div className={`relative ${className}`} style={{ height, width: '100%' }}>
      <div ref={el} role="img" aria-label={ariaLabel} className="absolute inset-0" />
      {!ready && <div aria-hidden className="shimmer pointer-events-none absolute inset-0 rounded-[8px] opacity-40" />}
    </div>
  );
}

/** Touch: close an open tooltip (and its axis pointer) on a tap outside the chart or on any scroll. */
function bindTouchDismiss(c: ECharts, node: HTMLElement): () => void {
  let open = false;
  c.on('showTip', () => (open = true));
  c.on('hideTip', () => (open = false));
  const hide = () => {
    if (!open || c.isDisposed()) return;
    open = false;
    c.dispatchAction({ type: 'hideTip' });
    c.dispatchAction({ type: 'updateAxisPointer', currTrigger: 'leave' });
  };
  const onDown = (e: Event) => {
    if (!node.contains(e.target as Node)) hide();
  };
  // Capture, so taps on elements that stop propagation and scrolls of inner containers count too.
  document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  window.addEventListener('scroll', hide, { capture: true, passive: true });
  return () => {
    document.removeEventListener('pointerdown', onDown, { capture: true });
    window.removeEventListener('scroll', hide, { capture: true });
  };
}

/**
 * Night Edition chart chrome: hairline axes, a recessive grid, Geist Mono 12 ticks, a flat
 * surface-2 tooltip card (no shadow, no glow) and short (< 200ms) animations. Tooltips stay
 * inside the chart (`confine`), open on tap on touch screens, and are smaller on phones.
 * Options only need to set what is specific to the chart; anything they set wins over these
 * defaults.
 */
function withBase(o: Option, t: Tokens): Option {
  const phone = isPhone();
  const axis = (a: any) =>
    a && {
      axisLine: { lineStyle: { color: t.axis, width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: t.ink3, fontFamily: t.mono, fontSize: t.size.tick },
      splitLine: { lineStyle: { color: t.grid, width: 1 } },
      nameTextStyle: { color: t.ink3, fontFamily: t.mono, fontSize: t.size.tick },
      ...a,
    };
  const mapAxis = (a: any) => (Array.isArray(a) ? a.map(axis) : axis(a));
  return {
    backgroundColor: 'transparent',
    animationDuration: 180,
    animationDurationUpdate: 180,
    animationEasing: 'cubicOut',
    textStyle: { fontFamily: t.font, color: t.ink2 },
    grid: { left: 48, right: 16, top: 16, bottom: 32, containLabel: false, ...(o.grid as object) },
    ...o,
    xAxis: mapAxis(o.xAxis),
    yAxis: mapAxis(o.yAxis),
    tooltip: o.tooltip && {
      confine: true,
      ...(TOUCH ? { triggerOn: 'click' } : {}),
      backgroundColor: t.surface2,
      borderColor: t.line2,
      borderWidth: 1,
      padding: phone ? [8, 10] : [12, 14],
      textStyle: { color: t.ink, fontFamily: t.font, fontSize: phone ? 12 : t.size.label, lineHeight: phone ? 16 : 20 },
      extraCssText: `border-radius:8px;box-shadow:none;${phone ? 'max-width:min(280px,calc(100vw - 48px));white-space:normal;' : ''}`,
      axisPointer: { lineStyle: { color: t.line2, width: 1 }, crossStyle: { color: t.line2 } },
      ...(o.tooltip as object),
    },
    legend: o.legend && {
      textStyle: { color: t.ink2, fontFamily: t.font, fontSize: t.size.label },
      inactiveColor: t.ink3,
      itemWidth: 10,
      itemHeight: 10,
      icon: 'circle',
      ...(o.legend as object),
    },
  } as Option;
}
