import { useCallback, useMemo, useState } from 'react';
import { EChart } from '../../charts/EChart.tsx';
import { ActiveFilters, DatePanel, MultiSelectList, type Option } from '../../components/filters/Filters.tsx';
import { ChartFrame, DataTableNE, FilterField, FiltersButton, FiltersSheet, MoreOnPhone, Section, SegmentedControl, sourcesHref, type ColumnNE } from '../../components/ne/index.ts';
import { ANY_DATE, countBy } from '../../lib/filters.ts';
import { dayMonthYear, monthYear } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { buildDriftModel, driftOption, yearsOut, type DriftRow } from './drift.ts';
import { DRIFT_EMPTY, filterDriftModel, matchDrift, type DriftFacet, type DriftFilter } from './filters.ts';
import { MILESTONE_META, type MilestoneKey } from './forecasts.ts';
import type { LagSummary } from './lag.ts';
import { MEDIAN_ORDER, medianMatrix, moveText, paceEstimate, type MedianRow } from './medians.ts';
import type { ForecastUpdate } from './types.ts';
import { compact, datePill, ExtLink, Missing, multiPill, NoMatches, useMedia } from './ui.tsx';

const COLUMN_LABEL: Record<MilestoneKey, string> = { ac: 'Automated coder', sar: 'Superhuman AI researcher', tedai: 'Top-expert-dominating AI', asi: 'Superintelligence' };

export function MediansSection({ updates, paceRaw, summary, now }: { updates: ForecastUpdate[]; paceRaw: unknown; summary: LagSummary; now: string }) {
  const matrix = useMemo(() => medianMatrix(updates, now), [updates, now]);
  const pace = useMemo(() => paceEstimate(paceRaw), [paceRaw]);

  const columns = useMemo<ColumnNE<MedianRow>[]>(
    () => [
      { key: 'who', label: 'Forecaster', rowHeader: true, render: (r) => r.forecaster, sort: (r) => r.forecaster },
      ...matrix.keys.map(
        (k): ColumnNE<MedianRow> => ({
          key: k,
          label: COLUMN_LABEL[k],
          sub: matrix.round[k] ? `as of ${dayMonthYear(matrix.round[k]!)}` : undefined,
          numeric: true,
          sort: (r) => r.cells[k]?.median ?? null,
          render: (r) => {
            const c = r.cells[k];
            if (!c) return <span className="text-ink-3">–</span>;
            // Exact days, as in the column header: "as of 16 Aug 2026", never a bare month.
            const sub = [c.since !== matrix.round[k] ? `as of ${dayMonthYear(c.since)}` : null, moveText(c.delta)].filter(Boolean).join(' · ');
            const title = `${r.forecaster}: ${MILESTONE_META[k].label} median ${monthYear(c.median)}${c.prev ? `, was ${monthYear(c.prev)}` : ''} (published ${dayMonthYear(c.published)})`;
            return (
              <span className="inline-flex flex-col items-end" title={title}>
                {c.url ? (
                  <a href={c.url} target="_blank" rel="noreferrer noopener" className="hit text-ink no-underline hover:underline hover:decoration-line-2 hover:underline-offset-2">
                    {monthYear(c.median)}
                  </a>
                ) : (
                  monthYear(c.median)
                )}
                {sub && <span className="text-[12px] leading-4 text-ink-3">{sub}</span>}
              </span>
            );
          },
        }),
      ),
    ],
    [matrix],
  );

  return (
    <div id="fc-medians" className="flex flex-col gap-12">
      <Section title="Authors’ own medians" lede="Each forecaster’s latest published median, and how far it moved since their previous one.">
        {matrix.rows.length === 0 ? (
          <Missing>No forecast updates yet: data/curated/ai2027-updates.yaml</Missing>
        ) : (
          <>
            <DataTableNE columns={columns} rows={matrix.rows} rowKey={(r) => r.forecaster} caption="Latest median per forecaster and milestone" minWidth={760} />
            {matrix.stale.length > 0 && <p className="t-small m-0 text-ink-3">Not shown, nothing new in the last year: {matrix.stale.join(', ')}. Their forecasts are in the history below.</p>}
          </>
        )}
      </Section>
      {/* Secondary on phones: folded behind one row to keep the page short. */}
      <MoreOnPhone title="More on the medians" sub={`How each published median moved${pace ? ', and the authors’ own pace estimate' : ''}`}>
      <div className="flex flex-wrap items-start gap-12">
        <div className="min-w-0 flex-[999_1_560px]">{updates.length > 0 && <DriftChart updates={updates} now={now} />}</div>
        {pace && (
          <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-3 rounded-[12px] border border-line bg-surface p-6">
            <span className="t-small text-ink-2">Authors’ pace estimate</span>
            <span className="t-heading text-ink">~{pace.latest.pacePct}% of AI 2027’s pace</span>
            {pace.latest.note && (
              <p className="t-small m-0 text-ink-2">
                {pace.latest.note} <span className="text-ink-3">({dayMonthYear(pace.latest.published)})</span>
              </p>
            )}
            {pace.newer.map((n) => (
              <p key={n.published} className="t-small m-0 text-ink-3">
                Since then ({dayMonthYear(n.published)}): {n.note ?? 'no new percentage.'}
              </p>
            ))}
            {summary.months != null && (
              <p className="t-small m-0 text-ink-2">
                Our proxy median reads {Math.abs(summary.months).toFixed(1)} months {summary.months < 0 ? 'ahead' : 'behind'}; the two use different yardsticks.
              </p>
            )}
            {pace.latest.url && (
              <a href={pace.latest.url} target="_blank" rel="noreferrer noopener" className="hit t-small mt-1 self-start font-medium text-ink underline decoration-line-2 underline-offset-2 hover:decoration-ink-3">
                Read the authors’ grading →
              </a>
            )}
          </aside>
        )}
      </div>
      </MoreOnPhone>
    </div>
  );
}

// ── How the medians moved ───────────────────────────────────────────────────
function DriftChart({ updates, now }: { updates: ForecastUpdate[]; now: string }) {
  const full = useMemo(() => buildDriftModel(updates), [updates]);
  const [key, setKey] = useState<MilestoneKey>(() => (full.keys.includes('ac') ? 'ac' : (full.keys[0] ?? 'ac')));
  const [f, setF] = useState<DriftFilter>(DRIFT_EMPTY);
  const [open, setOpen] = useState(false);
  const set = useCallback(<K extends keyof DriftFilter>(k: K, v: DriftFilter[K]) => setF((prev) => ({ ...prev, [k]: v })), []);
  const clear = useCallback(() => setF(DRIFT_EMPTY), []);

  const model = useMemo(() => filterDriftModel(full, f), [full, f]);
  const pts = useMemo(() => model.charted.filter((r) => r.key === key), [model, key]);
  const narrow = useMedia('(max-width: 639px)');
  const option = useCallback((t: Tokens) => driftOption(model, key, t, now, narrow), [model, key, now, narrow]);
  const other = full.rows.length - full.charted.length;

  const facets = useMemo(() => {
    const inKey = (r: DriftRow) => r.key === key;
    const counts = (skip: DriftFacet, by: (r: DriftRow) => string) => countBy(full.rows.filter((r) => inKey(r) && matchDrift(r, f, skip)), by);
    const fc = counts('forecasters', (r) => r.forecaster);
    const names = [...new Set(full.charted.filter(inKey).map((r) => r.forecaster))];
    return {
      forecasters: names.map((n): Option => ({ value: n, label: n, count: fc.get(n) ?? 0, glyph: full.marks.get(n)?.glyph, color: 'var(--ink-2)' })),
      marks: new Set(full.rows.map((r) => r.published)),
    };
  }, [full, f, key]);
  const pills = compact([multiPill('forecasters', 'Forecaster', f.forecasters, (v) => v, () => set('forecasters', [])), datePill('published', 'Published', f.published, () => set('published', ANY_DATE))]);

  const columns = useMemo<ColumnNE<DriftRow>[]>(
    () => [
      { key: 'who', label: 'Forecaster', rowHeader: true, render: (r) => r.forecaster, sort: (r) => r.forecaster },
      { key: 'pub', label: 'Published', numeric: true, render: (r) => dayMonthYear(r.published), sort: (r) => r.published },
      { key: 'median', label: 'Median', numeric: true, render: (r) => monthYear(r.median), sort: (r) => r.median },
      { key: 'out', label: 'Years out', numeric: true, render: (r) => yearsOut(r).toFixed(1), sort: (r) => yearsOut(r) },
      { key: 'src', label: 'Source', render: (r) => (r.url ? <ExtLink href={r.url} className="text-ink-2" /> : <span className="text-ink-3">–</span>) },
    ],
    [],
  );

  return (
    <>
    <ChartFrame
      title="How the medians moved"
      lede="Each point is one published median: when it was published (across) and the date it named (up). The dotted diagonal is “the median is today”."
      actions={
        <>
          <FiltersButton count={pills.length} onClick={() => setOpen(true)} expanded={open} />
          <SegmentedControl size="sm" label="Milestone" value={key} onChange={setKey} options={MEDIAN_ORDER.filter((k) => full.keys.includes(k)).map((k) => ({ value: k, label: MILESTONE_META[k].short, title: MILESTONE_META[k].label }))} />
        </>
      }
      table={() => <DataTableNE columns={columns} rows={pts} rowKey={(r, i) => `${r.forecaster}-${r.published}-${i}`} caption={`${MILESTONE_META[key].label} medians`} initialSort={{ key: 'pub', dir: 'desc' }} dense minWidth={560} />}
      source={
        <>
          the authors’ posts on blog.aifutures.org, LessWrong and ai-2027.com{other > 0 ? `; ${other} older updates on other milestones aren’t charted` : ''}
        </>
      }
      sourceHref={sourcesHref({ section: 'forecasts' })}
    >
      {pills.length > 0 && (
        <div className="mb-3">
          <ActiveFilters pills={pills} onClearAll={clear} count={pts.length} noun="updates" />
        </div>
      )}
      {pts.length === 0 ? <NoMatches onClear={clear}>No {MILESTONE_META[key].label.toLowerCase()} update matches these filters.</NoMatches> : <EChart option={option} height={360} ariaLabel={`${MILESTONE_META[key].label}: published medians by forecaster over time`} />}
    </ChartFrame>
      <FiltersSheet open={open} onClose={() => setOpen(false)} title="Filter forecast updates" activeCount={pills.length} onClearAll={clear} resultLabel={`Show ${pts.length} ${pts.length === 1 ? 'update' : 'updates'}`}>
        <FilterField label="Forecaster">
          <MultiSelectList options={facets.forecasters} value={f.forecasters} onChange={(v) => set('forecasters', v)} autoFocus={false} />
        </FilterField>
        <FilterField label="Published">
          <DatePanel value={f.published} onChange={(v) => set('published', v)} marks={facets.marks} minYear={2025} />
        </FilterField>
      </FiltersSheet>
    </>
  );
}
