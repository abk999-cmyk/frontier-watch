import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Model, ScalingVector } from '../../../shared/types.ts';
import { Aka } from '../../components/ne/Aka.tsx';
import { LabMark } from '../../components/ne/LabMark.tsx';
import { akaTitle } from '../../lib/aka.ts';
import { dayMonthYear, fmtBench, monthYear } from '../../lib/format.ts';
import type { ScoreIndex } from '../../lib/scores.ts';
import { openModel } from '../../lib/ui-state.ts';
import type { CellInfo, Column } from './columns.ts';
import { GROUP_LABEL } from '../../lib/benchGroups.ts';
import { colRange, offsets, rowRange } from './virtual.ts';

// ── Hover store: the tooltip re-renders on hover, the thousands of cells never do. ──
type Hover = { m: string; c: string; x: number; y: number } | null;
let hover: Hover = null;
const subs = new Set<() => void>();
const setHover = (h: Hover) => {
  hover = h;
  subs.forEach((f) => f());
};
const useHover = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => hover);

interface Props {
  models: Model[];
  cols: Column[];
  cells: Map<string, CellInfo>;
  idx: ScoreIndex;
  vectors: ScalingVector[];
  /** Best value per column key among the rows in view (shown bold). */
  best: Map<string, number>;
  sortKey: string | null;
  onSort: (key: string) => void;
  /** Year divider rows (only when the rows are in date order). */
  years: boolean;
  /** CSS `top` for the pinned column header (the page scrolls; it sticks under the site header). */
  stickyTop?: string;
  density?: 'comfortable' | 'compact';
  /** Fade every cell that wasn't a new state of the art at release. */
  sotaOnly?: boolean;
}

const COL_W = 74;
const ROW_H = { comfortable: 48, compact: 32 } as const;
const YEAR_H = 28;

type Item = { kind: 'year'; y: string } | { kind: 'model'; m: Model; r: number };

/**
 * The full benchmark matrix: every model × every benchmark column, in the page flow (the page
 * scrolls; no inner scroll box). Only the rows and columns on screen (plus overscan) render,
 * with spacer rows/columns keeping the geometry (src/tabs/bench/virtual.ts). Hairlines, ink
 * text; bold = best in view, ★ = new state of the art at release, L = lab-reported.
 */
export const Matrix = memo(function Matrix({ models, cols, cells, idx, vectors, best, sortKey, onSort, years, stickyTop = 'var(--hdr, 64px)', density = 'comfortable', sotaOnly = false }: Props) {
  const styleRef = useRef<HTMLStyleElement>(null);
  // The body scrolls sideways; the pinned header and a pinned bottom scrollbar mirror its scrollLeft.
  const headRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);

  // Phones get a slim name column (about a third of a 375px screen) so data stays visible.
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  // On phones the matrix runs edge to edge, so the sticky column insets its text by the page's 20px.
  const FIRST_W = narrow ? 140 : 248;
  const inset = narrow ? 'pl-5' : '';
  const totalW = FIRST_W + cols.length * COL_W;
  const rowH = ROW_H[density];

  // ── Row list (year dividers interleaved) and offsets ──
  const items = useMemo(() => {
    const out: Item[] = [];
    let lastYear = '';
    models.forEach((m, r) => {
      const y = m.released.slice(0, 4);
      if (y !== lastYear && years) out.push({ kind: 'year', y });
      lastYear = y;
      out.push({ kind: 'model', m, r });
    });
    return out;
  }, [models, years]);
  const offs = useMemo(() => offsets(items.map((it) => (it.kind === 'year' ? YEAR_H : rowH))), [items, rowH]);

  // ── Viewport tracking (rAF-throttled; state only changes when the window moves) ──
  const [win, setWin] = useState<{ c: [number, number]; r: [number, number] }>({ c: [0, Math.min(cols.length - 1, 20)], r: [0, Math.min(items.length - 1, 30)] });
  const measure = useCallback(() => {
    const b = bodyRef.current;
    if (!b) return;
    const rect = b.getBoundingClientRect();
    const c = colRange(b.scrollLeft, b.clientWidth, FIRST_W, COL_W, cols.length);
    const r = rowRange(offs, -rect.top, -rect.top + window.innerHeight, 320);
    setWin((w) => (w.c[0] === c[0] && w.c[1] === c[1] && w.r[0] === r[0] && w.r[1] === r[1] ? w : { c, r }));
  }, [FIRST_W, cols.length, offs]);
  const rafRef = useRef(0);
  const schedule = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(measure);
  }, [measure]);
  useLayoutEffect(() => {
    measure();
  }, [measure]);
  useEffect(() => {
    const onResize = () => {
      setNarrow(window.innerWidth < 640);
      schedule();
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafRef.current);
    };
  }, [schedule]);

  const syncFrom = (src: HTMLDivElement | null) => {
    if (!src) return;
    if (!syncing.current) {
      syncing.current = true;
      for (const el of [headRef.current, bodyRef.current, barRef.current]) if (el && el !== src) el.scrollLeft = src.scrollLeft;
      requestAnimationFrame(() => (syncing.current = false));
    }
    schedule();
  };
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setOverflowing(el.scrollWidth > el.clientWidth + 1);
      schedule();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [totalW, schedule]);

  const [c0, c1] = win.c[1] >= cols.length ? [win.c[0], cols.length - 1] : win.c;
  const visCols = useMemo(() => cols.slice(c0, c1 + 1), [cols, c0, c1]);
  const padL = c0 * COL_W;
  const padR = Math.max(0, (cols.length - 1 - c1) * COL_W);
  const colgroup = (
    <colgroup>
      <col style={{ width: FIRST_W }} />
      <col style={{ width: padL }} />
      {visCols.map((c) => (
        <col key={c.key} style={{ width: COL_W }} />
      ))}
      <col style={{ width: padR }} />
    </colgroup>
  );
  const vecById = useMemo(() => new Map(vectors.map((v) => [v.id, v])), [vectors]);

  // Group header spans over the visible window.
  const groups: { g: Column['group']; span: number }[] = [];
  for (const c of visCols) {
    const last = groups.at(-1);
    if (last && last.g === c.group) last.span++;
    else groups.push({ g: c.group, span: 1 });
  }
  const groupStart = useMemo(() => new Set(cols.flatMap((c, i) => (i === 0 || cols[i - 1].group !== c.group ? [i] : []))), [cols]);

  // Crosshair via a single <style> rule (no React re-render on hover).
  const onOver = (e: React.MouseEvent) => {
    const td = (e.target as HTMLElement).closest('[data-c]') as HTMLElement | null;
    if (!td) return;
    const r = td.dataset.r!;
    const c = td.dataset.c!;
    if (styleRef.current)
      styleRef.current.textContent = `.mx [data-r="${r}"]{background-color:var(--hover)}.mx [data-c="${c}"]{box-shadow:inset 1px 0 0 var(--line-2),inset -1px 0 0 var(--line-2)}.mx th[data-c="${c}"]{color:var(--ink)}.mx td[data-r="${r}"][data-c="${c}"]{outline:1px solid var(--ink-3);outline-offset:-1px}`;
    const rect = td.getBoundingClientRect();
    const key = cols[Number(c)]?.key;
    if (key && td.dataset.m && cells.has(`${td.dataset.m}|${key}`)) setHover({ m: td.dataset.m, c: key, x: rect.left + rect.width / 2, y: rect.top });
    else setHover(null);
  };
  const onLeave = () => {
    if (styleRef.current) styleRef.current.textContent = '';
    setHover(null);
  };

  const [r0, r1] = win.r[1] >= items.length ? [win.r[0], items.length - 1] : win.r;
  const padTop = offs[Math.max(0, r0)] ?? 0;
  const padBottom = Math.max(0, (offs[items.length] ?? 0) - (offs[r1 + 1] ?? 0));
  const span = visCols.length + 3;

  return (
    <div className="relative">
      <style ref={styleRef} />
      <div className="mx isolate" onMouseOver={onOver} onMouseLeave={onLeave}>
        {/* Pinned column header: solid ground (nothing ghosts through), under the site header. */}
        <div
          ref={headRef}
          className="no-scrollbar sticky z-20 overflow-hidden border-b border-line-2 bg-ground"
          style={{ top: stickyTop }}
          onWheel={(e) => {
            const b = bodyRef.current;
            if (b && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) b.scrollLeft += e.deltaX || e.deltaY;
          }}
        >
          <table className="border-separate border-spacing-0" style={{ width: totalW, tableLayout: 'fixed' }}>
            {colgroup}
            <thead>
              {!narrow && (
                <tr>
                  <th className="mx-sticky sticky left-0 z-30 bg-ground" />
                  <th aria-hidden />
                  {groups.map((g, i) => (
                    <th key={i} colSpan={g.span} className="h-8 border-l border-line px-2 text-left align-middle font-normal">
                      <span className="t-small sticky inline-block whitespace-nowrap text-ink-2" style={{ left: FIRST_W + 8 }}>
                        {GROUP_LABEL[g.g]}
                      </span>
                    </th>
                  ))}
                  <th aria-hidden />
                </tr>
              )}
              <tr>
                <th scope="col" className="mx-sticky t-small sticky left-0 z-30 bg-ground pb-2 pr-3 text-left align-bottom font-medium text-ink-2">
                  <span className={inset}>{narrow ? 'Model' : 'Model · released'}</span>
                </th>
                <th aria-hidden />
                {visCols.map((c, k) => {
                  const i = c0 + k;
                  const sat = c.bench.saturatedOn;
                  const on = sortKey === c.key;
                  return (
                    <th
                      key={c.key}
                      data-c={i}
                      scope="col"
                      aria-sort={on ? 'descending' : 'none'}
                      title={`${c.bench.name}${c.sub ? ` (${c.sub})` : ''}\n${c.bench.description ?? ''}${sat ? `\nSaturated since ${monthYear(sat)}` : ''}\n${on ? 'Click for the default order' : 'Click to sort, best first'}`}
                      className={`h-[60px] px-1.5 pb-2 text-left align-bottom font-normal ${groupStart.has(i) ? 'border-l border-line' : ''}`}
                    >
                      <button type="button" onClick={() => onSort(c.key)} className={`block w-full text-left pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:flex-col pointer-coarse:justify-end ${on ? 'text-ink' : 'text-ink-2 hover:text-ink'}`}>
                        <span className="line-clamp-2 text-[12px] font-medium leading-4">
                          {on && <span aria-hidden>↓ </span>}
                          {c.label}
                        </span>
                        {(c.sub || sat) && <span className="block truncate text-[12px] leading-4 text-ink-3">{[c.sub, sat ? 'saturated' : ''].filter(Boolean).join(' · ')}</span>}
                      </button>
                    </th>
                  );
                })}
                <th aria-hidden />
              </tr>
            </thead>
          </table>
        </div>

        {/* Body: part of the page. Vertical scrolling is the page's; horizontal is synced. */}
        <div ref={bodyRef} className="no-scrollbar relative overflow-x-auto overflow-y-hidden" onScroll={(e) => syncFrom(e.currentTarget)}>
          <table className="border-separate border-spacing-0" style={{ width: totalW, tableLayout: 'fixed' }}>
            {colgroup}
            <tbody>
              {padTop > 0 && (
                <tr aria-hidden style={{ height: padTop }}>
                  <td colSpan={span} />
                </tr>
              )}
              {items.slice(r0, r1 + 1).map((it) => {
                if (it.kind === 'year')
                  return (
                    <tr key={`y${it.y}`} style={{ height: YEAR_H }}>
                      <td colSpan={span} className="t-small border-b border-line bg-ground align-bottom text-ink-3">
                        <span className={`sticky left-0 inline-block pb-1 ${inset}`}>{it.y}</span>
                      </td>
                    </tr>
                  );
                return (
                  <MatrixRow
                    key={it.m.id}
                    m={it.m}
                    r={it.r}
                    vec={it.m.scalingVector ? vecById.get(it.m.scalingVector) : undefined}
                    visCols={visCols}
                    c0={c0}
                    cells={cells}
                    best={best}
                    groupStart={groupStart}
                    rowH={rowH}
                    density={density}
                    sotaOnly={sotaOnly}
                    inset={inset}
                    narrow={narrow}
                  />
                );
              })}
              {padBottom > 0 && (
                <tr aria-hidden style={{ height: padBottom }}>
                  <td colSpan={span} />
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Desktop: a horizontal scrollbar pinned to the bottom of the screen, so you never hunt for it. */}
        {overflowing && (
          <div ref={barRef} className="sticky bottom-0 z-20 overflow-x-auto border-t border-line bg-ground max-md:hidden" onScroll={(e) => syncFrom(e.currentTarget)}>
            <div style={{ width: totalW, height: 10 }} />
          </div>
        )}
      </div>
      <CellTooltip cols={cols} cells={cells} idx={idx} models={models} />
    </div>
  );
});

/** One model row, memoised: a filter change re-renders only rows whose inputs changed, and React
 *  can slice a big deferred re-render between rows instead of running one long task. */
const MatrixRow = memo(function MatrixRow({
  m, r, vec, visCols, c0, cells, best, groupStart, rowH, density, sotaOnly, inset, narrow,
}: {
  m: Model; r: number; vec?: ScalingVector; visCols: Column[]; c0: number; cells: Map<string, CellInfo>; best: Map<string, number>; groupStart: Set<number>; rowH: number; density: 'comfortable' | 'compact'; sotaOnly: boolean; inset: string; narrow: boolean;
}) {
  const meta = [dayMonthYear(m.released), m.status !== 'released' ? m.status : '', m.pretrain ? 'new pre-train' : '', vec ? 'scaling vector' : ''].filter(Boolean).join(' · ');
  return (
    <tr className={m.status === 'announced' ? 'opacity-50' : ''} style={{ height: rowH }}>
      <th scope="row" data-r={r} className="mx-sticky sticky left-0 z-10 overflow-hidden border-b border-line-soft bg-ground p-0 text-left font-normal">
        <button
          type="button"
          onClick={() => openModel(m.id)}
          title={`${m.name}\n${m.aka?.length ? `${akaTitle(m.aka)}\n` : ''}${meta}${vec ? `\nScaling vector: ${vec.name}` : ''}`}
          className={`flex w-full items-center gap-2 pr-3 text-left ${inset} ${density === 'compact' ? 'py-1' : 'py-1.5 pointer-coarse:min-h-11'}`}
        >
          <LabMark group={m.labGroup} className="text-[13px]" />
          {/* Phones: the slim name column wraps the name onto two lines (comfortable rows) instead
              of cutting it off ("GPT-6.3 Ast…"); the date line goes (the year rows carry the year). */}
          <span className="min-w-0 flex-1">
            <span className={`block text-[14px] ${narrow && density === 'comfortable' ? 'line-clamp-2 leading-[18px] [overflow-wrap:anywhere]' : 'truncate leading-5'} ${m.tier === 'variant' ? 'text-ink-2' : 'font-medium text-ink'}`}>
              {m.name}
              <Aka list={m.aka} className="ml-1.5" />
            </span>
            {density === 'comfortable' && !narrow && <span className="block truncate text-[12px] leading-4 text-ink-3">{meta}</span>}
          </span>
        </button>
      </th>
      <td aria-hidden className="border-b border-line-soft" />
      {visCols.map((c, k) => {
        const ci = c0 + k;
        const cell = cells.get(`${m.id}|${c.key}`);
        const afterSat = c.bench.saturatedOn && m.released > c.bench.saturatedOn;
        const top = !!cell && best.get(c.key) === cell.value;
        return (
          <td
            key={c.key}
            data-r={r}
            data-c={ci}
            data-m={m.id}
            className={`t-mono relative border-b border-line-soft px-1.5 text-right tnum ${cell ? '' : 'mx-empty'} ${groupStart.has(ci) ? 'border-l border-l-line' : ''} ${afterSat ? 'opacity-60' : ''} ${sotaOnly && cell && !cell.sota ? 'opacity-25' : ''}`}
          >
            {cell && (
              <span className={top ? 'font-semibold text-ink' : 'text-ink-2'}>
                {cell.sota && <span className="mr-0.5 text-ink-3">★</span>}
                {fmtBench(cell.value, c.bench, true)}
                {(cell.rec.prov === 'lab' || cell.rec.tools) && <span className="ml-px font-normal text-ink-3">{cell.rec.prov === 'lab' ? 'L' : ''}{cell.rec.tools ? 't' : ''}</span>}
              </span>
            )}
          </td>
        );
      })}
      <td aria-hidden className="border-b border-line-soft" />
    </tr>
  );
});

function CellTooltip({ cols, cells, idx, models }: { cols: Column[]; cells: Map<string, CellInfo>; idx: ScoreIndex; models: Model[] }) {
  const h = useHover();
  if (!h) return null;
  const col = cols.find((c) => c.key === h.c);
  const cell = cells.get(`${h.m}|${h.c}`);
  const model = models.find((m) => m.id === h.m);
  if (!col || !cell || !model) return null;
  const below = h.y < 260;
  const left = Math.min(Math.max(h.x, 170), window.innerWidth - 170);
  const all = [...(idx.get(h.m)?.get(col.bench.id) ?? [])].sort((a, b) => b.v - a.v).slice(0, 6);
  return (
    <div
      className="t-small pointer-events-none fixed z-50 w-[320px] rounded-[8px] border border-line-2 bg-surface-2 px-3.5 py-3"
      style={{ left, top: below ? h.y + 44 : h.y - 8, transform: `translate(-50%, ${below ? '0' : '-100%'})` }}
    >
      <div className="text-ink-2">
        {col.bench.name}
        {col.sub ? ` · ${col.sub}` : ''}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between gap-3">
        <span className="font-semibold text-ink">
          {model.name}
          <Aka list={model.aka} className="ml-1.5" />
        </span>
        <span className="t-body font-semibold text-ink tnum">{fmtBench(cell.value, col.bench)}</span>
      </div>
      {cell.sota && <div className="text-ink-2">★ New state of the art at release</div>}
      <div className="mt-2 flex flex-col gap-1 border-t border-line pt-2">
        {all.map((r, i) => (
          <div key={i} className="flex items-start justify-between gap-3 text-[12px] leading-4">
            <span className="min-w-0 text-ink-2">
              {r.prov === 'independent' ? 'Independent' : 'Lab-reported'} · {r.source ?? r.src}
              {r.effort ? ` · ${r.effort}` : ''}
              {r.tools ? ' · tools' : ''}
              {r.x?.harness ? ` · ${r.x.harness}` : ''}
              {r.setting ? <span className="block truncate text-ink-3">{r.setting}</span> : null}
            </span>
            <span className="shrink-0 font-mono text-ink tnum">{fmtBench(r.v, col.bench)}</span>
          </div>
        ))}
        {cell.n > all.length && <div className="text-[12px] leading-4 text-ink-3">+{cell.n - all.length} more · open the model for every result</div>}
      </div>
    </div>
  );
}
