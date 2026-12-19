import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { AsiStatus, OverviewData } from '../../../shared/types.ts';
import { CENTER, nearestDot, orbitAngle, orbitLayout, ORBITS, PHASE_LABEL, PHASES, RING_R, rotated, STATUS_LABEL, tickDash, TICK_R0, VIEW, type Dot, type Phase } from './orbit.ts';
import { PHONE, REDUCE_MOTION, useMedia } from './useMedia.ts';

/**
 * The Now hero: Alan D. Thompson's AGI countdown as a ring, with his 50 ASI indicators as dots
 * on three orbits (one per phase). Plain SVG, so it is the first paint on every device.
 *
 * Motion: each orbit is its own <svg> layer turned by a Web Animation on `transform`, so the
 * compositor moves it without repainting. The orbits only turn while the ring is on screen and
 * nothing is selected, and never under prefers-reduced-motion.
 *
 * Reading it: hover (or tap, or focus + arrow keys) shows the nearest indicator's name, status
 * and phase. Status has two cues: colour and form (achieved = large lime disc, partial = grey
 * disc, not yet = hollow ring).
 */
export function AgiRing({ value, updated, items, counts }: { value: number; updated?: string; items: OverviewData['asi']; counts: OverviewData['vitals']['asi'] }) {
  const phone = useMedia(PHONE);
  const reduce = useMedia(REDUCE_MOTION);
  // The phone ring is ~0.6× the desktop one: dots and strokes go up a notch to stay legible.
  const k = phone ? 1.25 : 1;
  const dots = useMemo(() => orbitLayout(items), [items]);
  const box = useRef<HTMLDivElement>(null);
  const layers = useRef<Partial<Record<Phase, SVGSVGElement | null>>>({});
  const anims = useRef<Partial<Record<Phase, Animation>>>({});
  const flags = useRef({ visible: false, held: false });
  const [active, setActive] = useState<{ d: Dot; x: number; y: number } | null>(null);

  const sync = useCallback(() => {
    const run = flags.current.visible && !flags.current.held;
    for (const a of Object.values(anims.current)) {
      if (run) a.play();
      else a.pause();
    }
  }, []);

  useEffect(() => {
    const el = box.current;
    if (reduce || !el || typeof el.animate !== 'function') return;
    for (const p of PHASES) {
      const layer = layers.current[p];
      if (!layer) continue;
      const { period, dir } = ORBITS[p];
      const a = layer.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${dir * 360}deg)` }], { duration: period * 1000, iterations: Infinity });
      a.pause();
      anims.current[p] = a;
    }
    const io = new IntersectionObserver(([e]) => {
      flags.current.visible = e.isIntersecting;
      sync();
    });
    io.observe(el);
    return () => {
      io.disconnect();
      for (const a of Object.values(anims.current)) a.cancel();
      anims.current = {};
    };
  }, [reduce, sync]);

  /** Each orbit's current rotation, read from its animation clock. */
  const turn = (): Record<Phase, number> => {
    const r: Record<Phase, number> = { 1: 0, 2: 0, 3: 0 };
    for (const p of PHASES) {
      const t = anims.current[p]?.currentTime;
      if (typeof t === 'number') r[p] = orbitAngle(p, t);
    }
    return r;
  };

  const select = (d: Dot | null) => {
    flags.current.held = d != null;
    sync();
    if (!d) return setActive(null);
    if (active?.d.id === d.id) return;
    setActive({ d, ...rotated(d, turn()[d.phase]) });
  };

  const pick = (e: PointerEvent, radiusPx: number) => {
    const rect = box.current!.getBoundingClientRect();
    const s = VIEW / rect.width;
    return nearestDot(dots, turn(), (e.clientX - rect.left) * s, (e.clientY - rect.top) * s, radiusPx * s);
  };

  const onKey = (e: KeyboardEvent) => {
    const i = active ? dots.findIndex((d) => d.id === active.d.id) : -1;
    const n = dots.length;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (e.key === 'Escape' && active) {
      e.stopPropagation();
      return select(null);
    }
    if (next == null || !n) return;
    e.preventDefault();
    select(dots[next]);
  };

  const circ = 2 * Math.PI * RING_R;
  const minor = tickDash(TICK_R0 + 2, 100);
  const major = tickDash(TICK_R0 + 4, 4);
  const done = value >= 100;
  const describe = (d: Dot) => `${d.label}: ${STATUS_LABEL[d.status].toLowerCase()}, phase ${d.phase} (${PHASE_LABEL[d.phase].toLowerCase()})`;

  return (
    <figure className="m-0 flex w-full min-w-0 flex-col items-center gap-2 md:gap-4">
      <div
        ref={box}
        tabIndex={0}
        aria-label={`AGI countdown at ${value} percent. Around it, Alan D. Thompson’s ${counts.total} ASI indicators: ${counts.achieved} achieved, ${counts.partial} partial, ${counts.none} not yet. Use the arrow keys to read each one.`}
        className="relative aspect-square w-full max-w-[288px] touch-manipulation md:max-w-[460px]"
        // Inline so it beats the theme's :focus-visible radius: the keyboard focus ring is a circle.
        style={{ borderRadius: '50%' }}
        onPointerMove={(e) => e.pointerType !== 'touch' && select(pick(e, 18))}
        onPointerLeave={(e) => e.pointerType !== 'touch' && select(null)}
        onPointerUp={(e) => {
          if (e.pointerType !== 'touch') return;
          const d = pick(e, 30);
          select(d && d.id !== active?.d.id ? d : null);
        }}
        onKeyDown={onKey}
        onBlur={() => select(null)}
      >
        <svg viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
          {PHASES.map((p) => (
            <circle key={p} cx={CENTER} cy={CENTER} r={ORBITS[p].r} fill="none" stroke="var(--line)" vectorEffect="non-scaling-stroke" />
          ))}
          <g transform={`rotate(-90 ${CENTER} ${CENTER})`} fill="none" stroke="var(--ink-3)" strokeOpacity={0.45}>
            <circle cx={CENTER} cy={CENTER} r={TICK_R0 + 2} strokeWidth={4} strokeDasharray={minor.dasharray} strokeDashoffset={minor.dashoffset} />
            <circle cx={CENTER} cy={CENTER} r={TICK_R0 + 4} strokeWidth={8} strokeDasharray={major.dasharray} strokeDashoffset={major.dashoffset} />
          </g>
          <circle cx={CENTER} cy={CENTER} r={RING_R} fill="var(--surface)" stroke={done ? 'var(--signal)' : 'var(--line)'} strokeWidth={3 * k} />
          {!done && value > 0 && (
            <circle
              cx={CENTER}
              cy={CENTER}
              r={RING_R}
              fill="none"
              stroke="var(--signal)"
              strokeWidth={3 * k}
              strokeDasharray={`${(circ * value) / 100} ${circ}`}
              transform={`rotate(-90 ${CENTER} ${CENTER})`}
            />
          )}
        </svg>
        {PHASES.map((p) => (
          <svg
            key={p}
            ref={(el) => {
              layers.current[p] = el;
            }}
            viewBox={`0 0 ${VIEW} ${VIEW}`}
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={reduce ? undefined : { willChange: 'transform' }}
          >
            {dots.map((d) => (d.phase === p ? <DotMark key={d.id} d={d} k={k} /> : null))}
            {active?.d.phase === p && <circle cx={active.d.x} cy={active.d.y} r={(active.d.status === 'achieved' ? 11 : 9.5) * k} fill="none" stroke="var(--ink)" strokeWidth={1.25 * k} />}
          </svg>
        ))}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[44px] leading-[44px] font-semibold tracking-[-0.05em] md:text-[72px] md:leading-[72px]">{value}%</span>
          <span className="t-small mt-1 text-ink-2 md:mt-1.5">
            AGI countdown
            {updated && <span className="max-md:hidden"> · {updated}</span>}
          </span>
        </div>
        {active && <Tip x={active.x} y={active.y} d={active.d} centred={phone} />}
        <span className="sr-only" aria-live="polite">
          {active ? describe(active.d) : ''}
        </span>
      </div>
      <figcaption className="t-small flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-ink-2 max-md:gap-x-4">
        <Key status="achieved">{counts.achieved} achieved</Key>
        <Key status="partial">{counts.partial} partial</Key>
        <Key status="none">{counts.none} not yet</Key>
        <span className="text-ink-3 max-md:hidden">{counts.total} ASI indicators, three rings by phase</span>
      </figcaption>
    </figure>
  );
}

/** Status as colour and form: lime disc (large), grey disc, hollow ring. */
function DotMark({ d, k }: { d: Dot; k: number }) {
  if (d.status === 'achieved') return <circle cx={d.x} cy={d.y} r={6.5 * k} fill="var(--signal)" />;
  if (d.status === 'partial') return <circle cx={d.x} cy={d.y} r={4.5 * k} fill="var(--ink-2)" />;
  return <circle cx={d.x} cy={d.y} r={4 * k} fill="var(--ground)" stroke="var(--ink-3)" strokeWidth={1.5 * k} />;
}

function Swatch({ status }: { status: AsiStatus }) {
  if (status === 'achieved') return <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-signal" />;
  if (status === 'partial') return <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-ink-2" />;
  return <span aria-hidden className="box-border h-2 w-2 shrink-0 rounded-full border-[1.5px] border-ink-3" />;
}

function Key({ status, children }: { status: AsiStatus; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <Swatch status={status} />
      {children}
    </span>
  );
}

/**
 * Flat tooltip card above (or below) the selected dot, flipping sideways to stay inside the
 * ring's box. On phones the ring is barely wider than the card, so it's centred on the ring.
 */
function Tip({ x, y, d, centred }: { x: number; y: number; d: Dot; centred: boolean }) {
  const tx = centred ? '-50%' : x < VIEW * 0.3 ? '-14px' : x > VIEW * 0.7 ? 'calc(-100% + 14px)' : '-50%';
  const ty = y < VIEW * 0.25 ? '16px' : 'calc(-100% - 16px)';
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 flex flex-col rounded-[8px] border border-line-2 bg-surface-2 px-3 py-2"
      style={{ left: centred ? '50%' : `${(x / VIEW) * 100}%`, top: `${(y / VIEW) * 100}%`, transform: `translate(${tx}, ${ty})` }}
    >
      <span className="t-small whitespace-nowrap font-medium text-ink">{d.label}</span>
      <span className="t-small flex items-center gap-1.5 whitespace-nowrap text-ink-2">
        <Swatch status={d.status} />
        {STATUS_LABEL[d.status]} · phase {d.phase}, {PHASE_LABEL[d.phase].toLowerCase()}
      </span>
    </div>
  );
}
