import { useCallback, useMemo, useState } from 'react';
import { ActiveFilters, MultiSelectList, RangePanel, SearchInput, type Option } from '../../components/filters/Filters.tsx';
import { Button, FilterField, FiltersButton, FiltersSheet, PageHeader, Section, SegmentedControl, TopBarSlot, Vital, VitalGrid } from '../../components/ne/index.ts';
import { countBy } from '../../lib/filters.ts';
import { dayMonth, dayMonthYear, monthYear } from '../../lib/format.ts';
import type { Selection } from './DetailSheet.tsx';
import { filterProxies, lagDomain, PROXY_EMPTY, proxyActive, proxyMetric, type ProxyFacet, type ProxyFilter } from './filters.ts';
import type { LagSummary } from './lag.ts';
import { gradeCounts, headline, lagBar, lagPct, lagSpan, lagTicks, nextTest, scoreRows, type ScoreRow } from './scorecard.ts';
import { fmtLagShort, hostOf, metricLabel } from './text.ts';
import type { Milestone, Proxy } from './types.ts';
import { compact, ExtLink, Hl, Missing, multiPill, NoMatches, rangePill, textPill, useMedia } from './ui.tsx';

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Hero: the one-glance answer ─────────────────────────────────────────────
export function Hero({ summary, milestones, proxies, published, now }: { summary: LagSummary; milestones: Milestone[]; proxies: Proxy[]; published: string | null; now: string }) {
  const g = gradeCounts(milestones, now);
  const next = nextTest(proxies, summary.lags, now);
  const when = published ? `${MONTH[Number(published.slice(5, 7)) - 1]} ${published.slice(0, 4)}` : null;
  const n = summary.total;
  const reachedSub = [summary.projected && `${summary.projected} projected`, summary.lowerBound && `${summary.lowerBound} overdue`, summary.excluded && `${summary.excluded} not due yet`].filter(Boolean).join(' · ') || 'all observed';
  return (
    <div className="flex flex-col gap-6 md:gap-8">
      <PageHeader
        title={headline(summary)}
        lede={
          <span className="t-lede block">
            AI 2027 (AI Futures Project{when ? `, ${when}` : ''}) is a month-by-month scenario. {cap(NUM[n] ?? String(n))} measurable {n === 1 ? 'proxy compares' : 'proxies compare'} what it said with what happened; the headline is their weighted median.
          </span>
        }
      />
      <VitalGrid cols={4}>
        <Vital label="Median lag" value={fmtLagShort(summary.months, summary.atLeast)} unit="mo" sub="negative means ahead" />
        <Vital label="Proxies reached" value={summary.reached} unit={`/ ${summary.total}`} sub={reachedSub} />
        <Vital label="Milestones graded" value={g.graded} unit={`/ ${g.total}`} sub={`${g.hit} hit · ${g.partial} partial · ${g.notYet} not yet · ${g.missed} missed`} />
        {next ? <Vital label="Next big test" value={monthYear(next.date)} sub={`${next.label}, projected ${dayMonth(next.date)}`} /> : <Vital label="Next big test" value="–" sub="no projection on file" />}
      </VitalGrid>
    </div>
  );
}

// ── Proxy by proxy ──────────────────────────────────────────────────────────
const STATUS_OPTS: Option[] = [
  { value: 'reached', label: 'Reached' },
  { value: 'not-yet', label: 'Not reached yet' },
];
const PRESETS = [
  { id: 'ahead', label: 'Ahead of the scenario', f: { ...PROXY_EMPTY, lag: { max: 0 } } },
  { id: 'behind', label: 'Behind the scenario', f: { ...PROXY_EMPTY, lag: { min: 0 } } },
];
const sameFilter = (a: ProxyFilter, b: ProxyFilter) => JSON.stringify(a) === JSON.stringify(b);
/** Phones list this many proxies before "Show all" (the page is long there). */
const PHONE_ROWS = 8;
const fmtMo = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} mo`;

export function ProxySection({ proxies, summary, onOpen }: { proxies: Proxy[]; summary: LagSummary; onOpen: (s: Selection) => void }) {
  const [view, setView] = useState<'chart' | 'notes'>('chart');
  const [f, setF] = useState<ProxyFilter>(PROXY_EMPTY);
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const phone = useMedia('(max-width: 767px)');
  const set = useCallback(<K extends keyof ProxyFilter>(k: K, v: ProxyFilter[K]) => setF((prev) => ({ ...prev, [k]: v })), []);
  const clear = useCallback(() => setF(PROXY_EMPTY), []);

  const all = useMemo(() => scoreRows(proxies, summary.lags), [proxies, summary.lags]);
  const rows = useMemo(() => filterProxies(all, f), [all, f]);
  const capped = phone && !showAll && rows.length > PHONE_ROWS + 2;
  const shown = capped ? rows.slice(0, PHONE_ROWS) : rows;
  const span = useMemo(() => lagSpan(summary.lags.map((l) => l.months)), [summary.lags]);

  const facets = useMemo(() => {
    const counts = (skip: ProxyFacet, key: (r: ScoreRow) => string) => countBy(filterProxies(all, f, skip), key);
    const sc = counts('statuses', (r) => r.p.status);
    const wc = counts('weights', (r) => String(r.p.weight));
    const mc = counts('metrics', (r) => proxyMetric(r.p));
    const weights = [...new Set(all.map((r) => r.p.weight))].sort((a, b) => b - a);
    const metrics = [...new Set(all.map((r) => proxyMetric(r.p)))];
    return {
      statuses: STATUS_OPTS.map((o) => ({ ...o, count: sc.get(o.value) ?? 0 })),
      weights: weights.map((w): Option => ({ value: String(w), label: w >= 1 ? 'Full weight' : `Counts ${w === 0.5 ? 'half' : w}`, count: wc.get(String(w)) ?? 0 })),
      metrics: metrics.map((m): Option => ({ value: m, label: m === 'unspecified' ? 'Unspecified' : metricLabel(m), count: mc.get(m) ?? 0 })).sort((a, b) => a.label.localeCompare(b.label)),
      lag: lagDomain(all.map((r) => r.l.months)),
    };
  }, [all, f]);
  const labelOf = (opts: Option[]) => (v: string) => opts.find((o) => o.value === v)?.label ?? v;
  const pills = compact([
    textPill('q', f.q, () => set('q', '')),
    multiPill('statuses', 'Status', f.statuses, labelOf(facets.statuses), () => set('statuses', [])),
    multiPill('weights', 'Weight', f.weights, labelOf(facets.weights), () => set('weights', [])),
    rangePill('lag', 'Lag', f.lag, fmtMo, () => set('lag', {})),
    multiPill('metrics', 'Metric', f.metrics, labelOf(facets.metrics), () => set('metrics', [])),
  ]);
  const active = proxyActive(f);
  const preset = PRESETS.find((p) => sameFilter(p.f, f))?.id ?? null;

  if (!proxies.length)
    return (
      <Section id="fc-proxies" title="Proxy by proxy">
        <Missing>Curated file missing or empty: data/curated/ai2027-proxies.yaml</Missing>
      </Section>
    );

  const button = (size: 'md' | 'sm') => <FiltersButton size={size} count={pills.length} onClick={() => setOpen(true)} expanded={open} />;
  return (
    <Section
      id="fc-proxies"
      title="Proxy by proxy"
      lede="Months between the scenario’s date and reality’s, most ahead first. The coloured line marks today’s median."
      actions={
        <>
          <span className="max-md:hidden">{button('md')}</span>
          <SegmentedControl
            label="Display"
            value={view}
            onChange={setView}
            options={[
              { value: 'chart', label: 'Chart' },
              { value: 'notes', label: 'Notes' },
            ]}
          />
        </>
      }
    >
      <TopBarSlot>{button('sm')}</TopBarSlot>
      {active && <ActiveFilters pills={pills} onClearAll={clear} count={rows.length} total={all.length} noun="proxies" />}
      {rows.length === 0 ? (
        <NoMatches onClear={clear}>No proxy matches these filters.</NoMatches>
      ) : view === 'chart' ? (
        <ProxyStrip rows={shown} span={span} median={summary.months} q={f.q} onOpen={onOpen} />
      ) : (
        <ProxyNotes rows={shown} q={f.q} onOpen={onOpen} />
      )}
      {capped && (
        <Button onClick={() => setShowAll(true)} className="w-full">
          Show all {rows.length} proxies
        </Button>
      )}
      <p className="t-small m-0 text-ink-3">
        Solid bar: reached. Dashed: projected. Arrow: not reached yet, so the lag can only grow. Thin bars count half in the median. Reality dates link to their evidence; scenario dates come from ai-2027.com and the authors’ own grading.
      </p>
      <FiltersSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Filter proxies"
        presets={PRESETS}
        preset={preset}
        onPreset={(id) => setF(id === preset ? PROXY_EMPTY : PRESETS.find((p) => p.id === id)!.f)}
        activeCount={pills.length}
        onClearAll={clear}
        resultLabel={`Show ${rows.length} ${rows.length === 1 ? 'proxy' : 'proxies'}`}
      >
        <FilterField label="Search">
          <SearchInput value={f.q} onChange={(v) => set('q', v)} placeholder="Proxies, notes, sources…" className="w-full" />
        </FilterField>
        <FilterField label="Lag" hint="months, negative = ahead">
          <RangePanel domain={facets.lag} step={1} value={f.lag} onChange={(v) => set('lag', v)} format={fmtMo} />
        </FilterField>
        <FilterField label="Status">
          <MultiSelectList options={facets.statuses} value={f.statuses} onChange={(v) => set('statuses', v)} autoFocus={false} />
        </FilterField>
        <FilterField label="Weight in the median">
          <MultiSelectList options={facets.weights} value={f.weights} onChange={(v) => set('weights', v)} autoFocus={false} />
        </FilterField>
        <FilterField label="Metric">
          <MultiSelectList options={facets.metrics} value={f.metrics} onChange={(v) => set('metrics', v)} autoFocus={false} />
        </FilterField>
      </FiltersSheet>
    </Section>
  );
}

const GRID = 'md:grid-cols-[minmax(0,28fr)_minmax(0,12fr)_minmax(0,18fr)_minmax(0,7fr)_minmax(0,35fr)]';

function Axis({ span, className = '' }: { span: number; className?: string }) {
  return (
    <div aria-hidden className={`relative h-10 ${className}`}>
      <span className="t-small absolute left-0 top-0 text-ink-2">← ahead of scenario</span>
      <span className="t-small absolute right-0 top-0 text-ink-2">behind →</span>
      {lagTicks(span).map((v) => (
        <span key={v} className="t-mono absolute bottom-0 -translate-x-1/2 text-ink-3" style={{ left: `${lagPct(v, span)}%` }}>
          {v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0'}
        </span>
      ))}
    </div>
  );
}

function Bar({ r, span, median }: { r: ScoreRow; span: number; median: number | null }) {
  const m = r.l.months;
  const b = m != null ? lagBar(m, span) : null;
  const h = r.half ? 'h-1.5' : 'h-2.5';
  return (
    <div className="relative h-6 md:h-11" role="img" aria-label={m == null ? 'not counted yet' : `${fmtLagShort(m, r.l.atLeast)} months${r.l.kind === 'projected' ? ', projected' : r.l.kind === 'lower-bound' ? ', still growing' : ''}`}>
      <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-line-2" />
      {median != null && <span aria-hidden className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-signal" style={{ left: `${lagPct(median, span)}%` }} />}
      {b && (
        <span
          aria-hidden
          className={`absolute top-1/2 -translate-y-1/2 rounded-[2px] ${h} ${r.l.kind === 'projected' ? 'border-[1.5px] border-dashed border-ink-2' : 'bg-ink-2'}`}
          style={{ left: `${b.left}%`, width: `max(2px, ${b.width}%)` }}
        />
      )}
      {b && r.l.kind === 'lower-bound' && (
        <span aria-hidden className="t-small absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-1 text-ink-2" style={{ left: `${b.left + b.width}%` }}>
          → still rising
        </span>
      )}
    </div>
  );
}

function RealityCell({ r }: { r: ScoreRow }) {
  const text = r.l.kind === 'projected' ? `projected ${dayMonthYear(r.l.endDate!)}` : r.p.realityDate ? dayMonthYear(r.p.realityDate) : 'not yet';
  return r.evidence ? (
    <ExtLink href={r.evidence} quiet className="text-ink-2">
      {text}
      <span className="sr-only"> (evidence: {hostOf(r.evidence)})</span>
      <span aria-hidden className="text-ink-3"> ↗</span>
    </ExtLink>
  ) : (
    <span className="text-ink-2">{text}</span>
  );
}

function ProxyStrip({ rows, span, median, q, onOpen }: { rows: ScoreRow[]; span: number; median: number | null; q: string; onOpen: (s: Selection) => void }) {
  return (
    <div className="min-w-0">
      {/* Header: column labels on desktop, just the axis on phones. */}
      <div className={`grid grid-cols-1 gap-x-3 border-b border-line-2 pb-2.5 ${GRID} md:items-end`}>
        <span className="t-small font-medium text-ink-2 max-md:hidden">Proxy</span>
        <span className="t-small font-medium text-ink-2 max-md:hidden">AI 2027 said</span>
        <span className="t-small font-medium text-ink-2 max-md:hidden">Reality</span>
        <span className="t-small text-right font-medium text-ink-2 max-md:hidden">Lag</span>
        <Axis span={span} />
      </div>
      <ol className="m-0 list-none p-0">
        {rows.map((r) => (
          <li key={r.p.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line-soft py-3 text-[14px] leading-5 last:border-b-0 md:min-h-11 md:py-1 ${GRID}`}>
            <button type="button" onClick={() => onOpen({ kind: 'p', id: r.p.id })} className="hit min-w-0 py-1 text-left font-medium text-ink hover:underline hover:decoration-line-2 hover:underline-offset-2">
              <Hl text={r.label} q={q} />
              {r.half && <span className="text-[12px] font-normal text-ink-3"> · half weight</span>}
            </button>
            <span className="tnum text-ink-2 max-md:hidden">{dayMonthYear(r.p.scenarioDate)}</span>
            <span className="tnum min-w-0 max-md:hidden">
              <RealityCell r={r} />
            </span>
            <span className="tnum text-right font-semibold text-ink">{fmtLagShort(r.l.months, r.l.atLeast)}</span>
            <div className="col-span-2 md:col-span-1">
              <Bar r={r} span={span} median={median} />
            </div>
            <span className="tnum t-small col-span-2 text-ink-3 md:hidden">
              Said {dayMonthYear(r.p.scenarioDate)} · reality <RealityCell r={r} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ProxyNotes({ rows, q, onOpen }: { rows: ScoreRow[]; q: string; onOpen: (s: Selection) => void }) {
  return (
    <ol className="m-0 list-none border-t border-line-2 p-0">
      {rows.map((r) => (
        <li key={r.p.id} className="flex flex-col gap-1.5 border-b border-line py-4 last:border-b-0">
          <div className="flex items-baseline justify-between gap-4">
            <button type="button" onClick={() => onOpen({ kind: 'p', id: r.p.id })} className="hit min-w-0 text-left font-medium text-ink hover:underline hover:decoration-line-2 hover:underline-offset-2">
              <Hl text={r.label} q={q} />
            </button>
            <span className="tnum shrink-0 font-semibold text-ink">{fmtLagShort(r.l.months, r.l.atLeast)} mo</span>
          </div>
          <p className="t-small m-0 text-ink-3">
            AI 2027 said {dayMonthYear(r.p.scenarioDate)} · reality <RealityCell r={r} />
            {r.half ? ' · counts half' : ''}
          </p>
          {r.p.realityRef && (
            <p className="t-small m-0 max-w-[880px] text-ink-2">
              <Hl text={r.p.realityRef} q={q} />
            </p>
          )}
          {(r.p.projectionNote || r.p.note) && (
            <p className="t-small m-0 max-w-[880px] text-ink-3">
              <Hl text={[r.p.projectionNote, r.p.note].filter(Boolean).join(' ')} q={q} />
            </p>
          )}
          {!!r.p.sources?.length && (
            <p className="t-small m-0 flex flex-wrap gap-x-3 text-ink-3">
              {r.p.sources.map((s) => (
                <ExtLink key={s} href={s} />
              ))}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
