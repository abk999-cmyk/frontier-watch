import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActiveFilters, DatePanel, MultiSelectList, SearchInput, ToggleFilter, type DatePreset, type Option } from '../../components/filters/Filters.tsx';
import { FilterField, FiltersButton, FiltersSheet, Section, SegmentedControl } from '../../components/ne/index.ts';
import { ANY_DATE, countBy } from '../../lib/filters.ts';
import { dayMonth, dayMonthYear } from '../../lib/format.ts';
import type { Selection } from './DetailSheet.tsx';
import { effectiveStatus, filterMilestones, linkedProxies, TRACK_EMPTY, type TrackFacet, type TrackFilter } from './filters.ts';
import type { ProxyLag } from './lag.ts';
import { fmtLagShort, fmtScenarioDate, proxyLabel, shortTitle } from './text.ts';
import { AXIS, BAND, BEND, layoutTrack, LEAD, selectMilestones, type TrackLayout } from './trackLayout.ts';
import type { Ai2027, Branch, Milestone, Proxy } from './types.ts';
import { compact, datePill, Hl, MILESTONE_STATUS, Missing, multiPill, NoMatches, StatusText, textPill, useMedia } from './ui.tsx';

interface Props {
  ai2027: Ai2027 | null;
  proxies: Proxy[];
  lags: ProxyLag[];
  now: string;
  onOpen: (s: Selection) => void;
}

export function TrackSection({ ai2027, proxies, lags, now, onOpen }: Props) {
  const [view, setView] = useState<'track' | 'list'>('track');
  const wide = useMedia('(min-width: 1024px)');
  const milestones = ai2027?.milestones ?? [];
  if (!milestones.length)
    return (
      <Section id="fc-track" title="The scenario’s track">
        <Missing>Curated file missing: data/curated/ai2027.yaml</Missing>
      </Section>
    );
  return (
    <Section
      id="fc-track"
      title="The scenario’s track"
      lede={
        view === 'list'
          ? 'Every milestone in AI 2027, including the race and slowdown endings.'
          : wide
            ? 'Graded milestones and the next three ahead. Below the scenario, when reality reached each proxy. Point at a milestone or a dot to draw its line: leaning left means reality got there first.'
            : 'Graded milestones and the next three ahead, with the proxies that measure them.'
      }
      actions={
        <SegmentedControl
          label="Display"
          value={view}
          onChange={setView}
          options={[
            { value: 'track', label: 'Track' },
            { value: 'list', label: `All ${milestones.length} milestones` },
          ]}
        />
      }
    >
      {view === 'list' ? (
        <MilestoneList milestones={milestones} proxies={proxies} now={now} onOpen={onOpen} />
      ) : wide ? (
        <TrackCanvas milestones={milestones} proxies={proxies} lags={lags} now={now} onOpen={onOpen} />
      ) : (
        <TrackList milestones={milestones} proxies={proxies} lags={lags} now={now} onOpen={onOpen} />
      )}
    </Section>
  );
}

/** Upcoming milestone's projection, if a proxy measures it ("projected 16 Mar"). */
function projectionOf(m: Milestone, proxies: Proxy[], lags: ProxyLag[]): string | null {
  const i = proxies.findIndex((p, j) => (p.scenarioRef === m.id || m.proxy === p.id) && lags[j]?.kind === 'projected');
  return i >= 0 && lags[i].endDate ? lags[i].endDate : null;
}

// ── Desktop: two lanes on one time axis ─────────────────────────────────────
const TIER_GAP = 12;

function TrackCanvas({ milestones, proxies, lags, now, onOpen }: { milestones: Milestone[]; proxies: Proxy[]; lags: ProxyLag[]; now: string; onOpen: (s: Selection) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setWidth(el.clientWidth);
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setWidth(el.clientWidth));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const nowText = `Now · ${dayMonth(now)}`;
  const L = useMemo(() => (width > 0 ? layoutTrack({ milestones, proxies, lags, now, width, nowText }) : null), [milestones, proxies, lags, now, width, nowText]);

  // Label rows size to their tallest label (titles wrap, never truncate): measure, then place.
  // Measure again once web fonts settle, since wrapping can change.
  const labels = useRef<(HTMLElement | null)[]>([]);
  const [tierH, setTierH] = useState<[number, number]>([84, 84]);
  const [fonts, setFonts] = useState(0);
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && setFonts((n) => n + 1));
    return () => {
      live = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (!L) return;
    const h: [number, number] = [0, 0];
    L.stops.forEach((s, i) => {
      const el = labels.current[i];
      if (el) h[s.tier] = Math.max(h[s.tier], el.offsetHeight);
    });
    setTierH((cur) => (cur[0] === h[0] && cur[1] === h[1] ? cur : h));
  }, [L, fonts]);

  const [hover, setHover] = useState<{ kind: 'm' | 'p'; id: string } | null>(null);
  const hot = useMemo(() => {
    if (!hover) return null;
    if (hover.kind === 'p') return new Set([hover.id]);
    const m = milestones.find((x) => x.id === hover.id);
    return new Set(m ? linkedProxies(m, proxies).map((p) => p.id) : []);
  }, [hover, milestones, proxies]);

  return (
    <div ref={wrap} className="min-w-0">
      {L && <Canvas L={L} tierH={tierH} labels={labels} nowText={nowText} hover={hover} hot={hot} setHover={setHover} proxies={proxies} lags={lags} onOpen={onOpen} />}
    </div>
  );
}

function Canvas({
  L,
  tierH,
  labels,
  nowText,
  hover,
  hot,
  setHover,
  proxies,
  lags,
  onOpen,
}: {
  L: TrackLayout;
  tierH: [number, number];
  labels: React.RefObject<(HTMLElement | null)[]>;
  nowText: string;
  hover: { kind: 'm' | 'p'; id: string } | null;
  hot: Set<string> | null;
  setHover: (h: { kind: 'm' | 'p'; id: string } | null) => void;
  proxies: Proxy[];
  lags: ProxyLag[];
  onOpen: (s: Selection) => void;
}) {
  const two = L.stops.some((s) => s.tier === 1);
  const h1 = two ? tierH[1] : 0;
  const bottom = [h1 + (two ? TIER_GAP : 0) + tierH[0], h1]; // label-row bottoms for tier 0 and tier 1
  const yS = bottom[0] + LEAD;
  const yR = yS + BAND;
  const H = yR + AXIS;
  const { width: W, nowX } = L;
  const left = 12;
  const right = W - 12;
  const lastProj = Math.max(nowX, ...L.dots.filter((d) => d.l?.kind === 'projected' && d.ex != null).map((d) => d.ex!));
  const tip = hover?.kind === 'p' ? L.dots.find((d) => d.p.id === hover.id) : undefined;

  return (
    <div className="relative" style={{ height: H }}>
      <svg width={W} height={H} className="pointer-events-none absolute inset-0 block overflow-visible" aria-hidden>
        {/* leaders: straight down from each label, bending to its date on the rail */}
        {L.stops.map((s) => {
          const on = hover?.kind === 'm' && hover.id === s.m.id;
          return <path key={s.m.id} d={`M${s.cx},${bottom[s.tier] + 2} V${yS - BEND} L${s.x},${yS - 6}`} fill="none" stroke={on ? 'var(--ink-2)' : 'var(--line)'} strokeWidth="1" />;
        })}
        {/* rails: solid behind us, dashed ahead */}
        <line x1={left} x2={nowX} y1={yS} y2={yS} stroke="var(--line-2)" strokeWidth="2" />
        <line x1={nowX} x2={right} y1={yS} y2={yS} stroke="var(--line-2)" strokeWidth="2" strokeDasharray="6 6" />
        <line x1={left} x2={nowX} y1={yR} y2={yR} stroke="var(--line-2)" strokeWidth="2" />
        {lastProj > nowX && <line x1={nowX} x2={lastProj} y1={yR} y2={yR} stroke="var(--line-2)" strokeWidth="2" strokeDasharray="6 6" />}
        {/* Proxy connectors (scenario date, top, to reality's date, bottom): only for the
            milestone or dot being pointed at. All of them at once cross into an unreadable web. */}
        {L.dots.map((d) =>
          d.ex == null || !hot?.has(d.p.id) ? null : (
            <g key={d.p.id}>
              <circle cx={d.sx} cy={yS} r="2.5" fill="var(--ink)" />
              <line x1={d.sx} y1={yS + 3} x2={d.ex} y2={yR - 6} stroke="var(--ink)" strokeWidth="1.5" strokeDasharray={d.l.kind === 'projected' ? '3 3' : undefined} />
            </g>
          ),
        )}
        {/* milestone nodes */}
        {L.stops.map((s) => (
          <circle key={s.m.id} cx={s.x} cy={yS} r="4.5" fill={s.status === 'future' || s.status === 'n/a' ? 'var(--ground)' : 'var(--ink-2)'} stroke="var(--ink-2)" strokeWidth="1.5" />
        ))}
        {/* year ticks */}
        {L.ticks.map((t) => (
          <g key={t.label}>
            <line x1={t.x} x2={t.x} y1={yR + 6} y2={yR + 12} stroke="var(--axis)" />
            {t.show && (
              <text x={t.x + 6} y={yR + 24} className="t-mono" fill="var(--ink-3)">
                {t.label}
              </text>
            )}
          </g>
        ))}
        {/* NOW */}
        <line x1={nowX} x2={nowX} y1={yS - 20} y2={H - 4} stroke="var(--signal)" strokeWidth="2" />
      </svg>

      <span className="t-small pointer-events-none absolute font-medium text-signal" style={{ left: L.nowLabel.left, top: yR + 9, width: L.nowLabel.right - L.nowLabel.left, textAlign: L.nowLabel.side === 'left' ? 'right' : 'left' }}>
        {nowText}
      </span>
      <span className="t-small pointer-events-none absolute text-ink-3" style={{ left, top: yS + 8 }}>
        AI 2027 said
      </span>
      <span className="t-small pointer-events-none absolute text-ink-3" style={{ left, top: yR - 28 }}>
        Reality
      </span>

      {/* labels: full titles, two alternating rows so they never overlap */}
      {L.stops.map((s, i) => {
        const proj = s.status === 'future' ? projectionOf(s.m, proxies, lags) : null;
        return (
          <button
            key={s.m.id}
            ref={(el) => {
              labels.current[i] = el;
            }}
            type="button"
            onClick={() => onOpen({ kind: 'm', id: s.m.id })}
            onMouseEnter={() => setHover({ kind: 'm', id: s.m.id })}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover({ kind: 'm', id: s.m.id })}
            onBlur={() => setHover(null)}
            className="absolute flex flex-col items-center gap-0.5 rounded-[8px] px-2 py-1.5 text-center transition-colors duration-150 hover:bg-[var(--hover)]"
            style={{ left: s.cx - L.labelW / 2, width: L.labelW, bottom: H - bottom[s.tier] }}
          >
            <span className="t-mono text-ink-3">{fmtScenarioDate(s.m.date, s.m.datePrecision)}</span>
            <span className="t-small font-medium text-ink [text-wrap:balance]">{shortTitle(s.m.title)}</span>
            <span className="t-small">
              <StatusText status={s.status} suffix={proj ? <> · <span className="whitespace-nowrap">projected {dayMonth(proj)}</span></> : undefined} />
            </span>
          </button>
        );
      })}

      {/* reality dots */}
      {L.dots.map((d) =>
        d.ex == null ? null : (
          <button
            key={d.p.id}
            type="button"
            aria-label={`${proxyLabel(d.p.name)}: ${fmtLagShort(d.l.months, d.l.atLeast)} months`}
            onClick={() => onOpen({ kind: 'p', id: d.p.id })}
            onMouseEnter={() => setHover({ kind: 'p', id: d.p.id })}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover({ kind: 'p', id: d.p.id })}
            onBlur={() => setHover(null)}
            className="absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
            style={{ left: d.ex, top: yR }}
          >
            <span
              aria-hidden
              className={`block h-[11px] w-[11px] rounded-full border-[1.5px] ${d.l.kind === 'reached' ? 'border-ink-2 bg-ink-2' : d.l.kind === 'projected' ? 'border-dashed border-ink-2 bg-ground' : 'border-ink-2 bg-ground'} ${hot?.has(d.p.id) ? 'scale-125' : ''} transition-transform duration-150`}
            />
            {d.l.kind === 'lower-bound' && (
              <span aria-hidden className="t-small absolute left-full top-1/2 -translate-y-1/2 pl-0.5 text-ink-2">
                →
              </span>
            )}
          </button>
        ),
      )}

      {tip && tip.ex != null && (
        <div
          role="tooltip"
          className="t-small pointer-events-none absolute z-10 w-[260px] rounded-[8px] border border-line-2 bg-surface-2 px-3.5 py-3 text-ink"
          style={{ left: Math.max(0, Math.min(W - 260, tip.ex - 130)), bottom: H - yR + 16 }}
        >
          <div className="font-semibold">{proxyLabel(tip.p.name)}</div>
          <div className="text-ink-2">
            Said {dayMonthYear(tip.p.scenarioDate)} · {tip.l.kind === 'projected' ? 'projected' : tip.l.kind === 'lower-bound' ? 'not yet, as of' : 'reality'} {tip.l.endDate ? dayMonthYear(tip.l.endDate) : '–'}
          </div>
          <div className="tnum mt-1 font-semibold">{fmtLagShort(tip.l.months, tip.l.atLeast)} months</div>
        </div>
      )}
    </div>
  );
}

// ── Phones and tablets: the same stops as a vertical list ───────────────────
function TrackList({ milestones, proxies, lags, now, onOpen }: { milestones: Milestone[]; proxies: Proxy[]; lags: ProxyLag[]; now: string; onOpen: (s: Selection) => void }) {
  const stops = useMemo(() => selectMilestones(milestones, now), [milestones, now]);
  const nowAt = stops.findIndex((m) => m.date > now);
  const nowRow = (
    <li key="now" className="relative grid grid-cols-[76px_20px_minmax(0,1fr)] items-center gap-x-3 py-2">
      <span className="t-mono text-signal">{dayMonth(now)}</span>
      <span aria-hidden className="relative z-[1] mx-auto h-[2px] w-5 bg-signal" />
      <span className="t-small font-medium text-signal">Now</span>
    </li>
  );
  return (
    <ol className="relative m-0 list-none p-0">
      <span aria-hidden className="absolute bottom-3 top-3 w-px bg-line-2" style={{ left: 76 + 12 + 10 }} />
      {stops.map((m, i) => {
        const status = effectiveStatus(m, now);
        const linked = linkedProxies(m, proxies)
          .map((p) => ({ p, l: lags[proxies.indexOf(p)] }))
          .filter((x) => x.l?.months != null);
        const proj = status === 'future' ? projectionOf(m, proxies, lags) : null;
        return (
          <Fragment key={m.id}>
            {i === nowAt && nowRow}
            <li className="relative grid grid-cols-[76px_20px_minmax(0,1fr)] gap-x-3 py-2.5">
              <span className="t-mono pt-0.5 text-ink-3">{fmtScenarioDate(m.date, m.datePrecision)}</span>
              <span aria-hidden className="relative z-[1] mx-auto mt-1.5 h-[9px] w-[9px] rounded-full border-[1.5px] border-ink-2" style={{ background: status === 'future' || status === 'n/a' ? 'var(--ground)' : 'var(--ink-2)' }} />
              <button type="button" onClick={() => onOpen({ kind: 'm', id: m.id })} className="flex min-h-11 min-w-0 flex-col items-start text-left">
                <span className="font-medium text-ink">{shortTitle(m.title)}</span>
                <span className="t-small">
                  <StatusText status={status} suffix={proj ? ` · projected ${dayMonth(proj)}` : undefined} />
                </span>
                {linked.length > 0 && (
                  <span className="t-small text-ink-3">
                    {linked
                      .slice(0, 2)
                      .map((x) => `${proxyLabel(x.p.name)} ${fmtLagShort(x.l.months, x.l.atLeast)} mo`)
                      .join(' · ')}
                  </span>
                )}
              </button>
            </li>
          </Fragment>
        );
      })}
      {nowAt === -1 && nowRow}
    </ol>
  );
}

// ── All milestones: the full, filterable list ───────────────────────────────
const BRANCHES: { value: Branch; label: string }[] = [
  { value: 'shared', label: 'Shared timeline' },
  { value: 'race', label: 'Race ending' },
  { value: 'slowdown', label: 'Slowdown ending' },
];
const STATUS_ORDER = ['hit', 'partial', 'not-yet', 'missed', 'future', 'n/a'] as const;

function MilestoneList({ milestones, proxies, now, onOpen }: { milestones: Milestone[]; proxies: Proxy[]; now: string; onOpen: (s: Selection) => void }) {
  const [f, setF] = useState<TrackFilter>(TRACK_EMPTY);
  const [open, setOpen] = useState(false);
  const set = useCallback(<K extends keyof TrackFilter>(k: K, v: TrackFilter[K]) => setF((prev) => ({ ...prev, [k]: v })), []);
  const clear = useCallback(() => setF(TRACK_EMPTY), []);
  const ctx = useMemo(() => ({ now, proxies }), [now, proxies]);
  const sorted = useMemo(() => [...milestones].sort((a, b) => a.date.localeCompare(b.date)), [milestones]);
  const rows = useMemo(() => filterMilestones(sorted, f, ctx), [sorted, f, ctx]);

  const facets = useMemo(() => {
    const counts = (skip: TrackFacet, key: (m: Milestone) => string) => countBy(filterMilestones(sorted, f, ctx, skip), key);
    const bc = counts('branches', (m) => m.branch);
    const sc = counts('statuses', (m) => effectiveStatus(m, now));
    return {
      branches: BRANCHES.map((b): Option => ({ ...b, count: bc.get(b.value) ?? 0 })),
      statuses: STATUS_ORDER.filter((s) => sorted.some((m) => effectiveStatus(m, now) === s)).map((s): Option => ({ value: s, label: MILESTONE_STATUS[s].label, glyph: MILESTONE_STATUS[s].icon || '·', color: MILESTONE_STATUS[s].color, count: sc.get(s) ?? 0 })),
      marks: new Set(sorted.map((m) => m.date)),
    };
  }, [sorted, f, ctx, now]);
  const presets = useMemo<DatePreset[]>(
    () => [
      { label: 'Behind us', value: { mode: 'before', to: now } },
      { label: 'Still ahead', value: { mode: 'after', from: now } },
      { label: '2027', value: { mode: 'between', from: '2027-01-01', to: '2027-12-31' } },
      { label: '2028 and later', value: { mode: 'after', from: '2028-01-01' } },
    ],
    [now],
  );
  const labelOf = (opts: Option[]) => (v: string) => opts.find((o) => o.value === v)?.label ?? v;
  const pills = compact([
    textPill('q', f.q, () => set('q', '')),
    multiPill('branches', 'Branch', f.branches, labelOf(facets.branches), () => set('branches', [])),
    multiPill('statuses', 'Status', f.statuses, labelOf(facets.statuses), () => set('statuses', [])),
    datePill('date', 'Date', f.date, () => set('date', ANY_DATE)),
    f.hasProxy && { key: 'hasProxy', label: 'Measured by a proxy', onClear: () => set('hasProxy', false) },
  ]);
  const groups = BRANCHES.map((b) => ({ ...b, rows: rows.filter((m) => m.branch === b.value) })).filter((g) => g.rows.length);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={f.q} onChange={(v) => set('q', v)} placeholder="Search milestones…" className="w-full sm:w-[320px]" />
        <div className="sm:ml-auto">
          <FiltersButton count={pills.filter((p) => p.key !== 'q').length} onClick={() => setOpen(true)} expanded={open} />
        </div>
      </div>
      <ActiveFilters pills={pills} onClearAll={clear} count={rows.length} total={milestones.length} noun="milestones" />
      {rows.length === 0 ? (
        <NoMatches onClear={clear}>No milestone matches these filters.</NoMatches>
      ) : (
        groups.map((g) => (
          <section key={g.value} className="min-w-0">
            <h3 className="t-small m-0 border-b border-line-2 pb-2 font-medium text-ink-2">
              {g.label} <span className="font-normal text-ink-3">· {g.rows.length}</span>
            </h3>
            <ol className="m-0 list-none p-0">
              {g.rows.map((m) => (
                <li key={m.id} className="border-b border-line-soft last:border-b-0">
                  <button type="button" onClick={() => onOpen({ kind: 'm', id: m.id })} className="grid min-h-11 w-full grid-cols-[88px_minmax(0,1fr)] items-baseline gap-x-4 gap-y-0.5 py-2.5 text-left hover:bg-[var(--hover)] sm:grid-cols-[104px_minmax(0,1fr)_auto]">
                    <span className="t-mono text-ink-3">{fmtScenarioDate(m.date, m.datePrecision)}</span>
                    <span className="min-w-0 text-ink">
                      <Hl text={shortTitle(m.title)} q={f.q} />
                    </span>
                    <span className="t-small col-start-2 sm:col-start-3 sm:text-right">
                      <StatusText status={effectiveStatus(m, now)} />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
      <FiltersSheet open={open} onClose={() => setOpen(false)} title="Filter milestones" activeCount={pills.length} onClearAll={clear} resultLabel={`Show ${rows.length} ${rows.length === 1 ? 'milestone' : 'milestones'}`}>
        <FilterField label="Branch">
          <MultiSelectList options={facets.branches} value={f.branches} onChange={(v) => set('branches', v)} autoFocus={false} />
        </FilterField>
        <FilterField label="Grade">
          <MultiSelectList options={facets.statuses} value={f.statuses} onChange={(v) => set('statuses', v)} autoFocus={false} />
        </FilterField>
        <FilterField label="Scenario date">
          <DatePanel value={f.date} onChange={(v) => set('date', v)} marks={facets.marks} presets={presets} minYear={2025} />
        </FilterField>
        <FilterField label="Evidence">
          <ToggleFilter label="Measured by a proxy" value={f.hasProxy} onChange={(v) => set('hasProxy', v)} />
        </FilterField>
      </FiltersSheet>
    </div>
  );
}
