import { useCallback, useMemo, useState } from 'react';
import { ChartFrame, DataTableNE, EmptyState, PageHeader, SegmentedControl, sourcesHref, Tag, type ColumnNE } from '../../components/ne/index.ts';
import { useCharts, useSummary } from '../../lib/data.ts';
import { dayMonthYear, monthYear } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { buildCapexModel, impliedFromGuidance, modeSeries, parseCommitments, qKey, qLabel, ttmStat, type CapexMode, type Commitment, type ModeCell } from './cbData.ts';
import { alpha, Callout, Callouts, Chart, esc, tipNote, tipRow, useNarrow } from './common.tsx';

type Mode = Extract<CapexMode, 'quarterly' | 'annualized'>;

const STATUS_TONE: Record<Commitment['status'], 'neutral' | 'good' | 'warn' | 'critical'> = { contracted: 'good', announced: 'neutral', revised: 'warn', cancelled: 'critical' };
/** Display names for commitment companies (the YAML uses lower-case ids). */
const LANE_NAME: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic', xai: 'xAI', google: 'Google', microsoft: 'Microsoft', meta: 'Meta', amazon: 'Amazon', oracle: 'Oracle', other: 'Other' };
const laneName = (c: string) => LANE_NAME[c] ?? c;

const fmtB = (b: number) => (b >= 1000 ? `$${(b / 1000).toFixed(b >= 10000 ? 0 : 1)}T` : b >= 100 ? `$${Math.round(b)}B` : `$${b.toFixed(1)}B`);
const qName = (q: number) => qLabel(q).replace("'", '20');
const live = (c: Commitment) => c.status !== 'cancelled' && !c.supersededBy;

interface QRow {
  q: number;
  cells: (ModeCell | null)[];
  total: number;
  ghost: boolean;
}

/**
 * Trends › Compute and spending: the five hyperscalers' capex per quarter (reported, plus quarters
 * implied by their own guidance, drawn hollow), and the largest compute commitments AI labs signed.
 */
export default function SpendingPanel() {
  const charts = useCharts();
  const summary = useSummary();
  const narrow = useNarrow();
  const model = useMemo(() => buildCapexModel(charts?.capex), [charts]);
  const implied = useMemo(() => (model ? impliedFromGuidance(model) : new Map()), [model]);
  const commitments = useMemo(() => parseCommitments(charts?.commitments), [charts]);
  const [mode, setMode] = useState<Mode>('quarterly');

  // One row per quarter: every company's value in the mode, summed. Quarters missing a company are
  // kept (the tooltip says so) unless no company has data.
  const rows = useMemo<QRow[]>(() => {
    if (!model) return [];
    let q1 = model.last;
    for (const m of implied.values()) for (const q of m.keys()) q1 = Math.max(q1, q);
    const q0 = model.first;
    const per = model.companies.map((c) => modeSeries(q0, q1, model.actual.get(c), implied.get(c), mode, false));
    const out: QRow[] = [];
    for (let i = 0; i <= q1 - q0; i++) {
      const cells = per.map((s) => s[i]);
      const have = cells.filter((x): x is ModeCell => !!x);
      // A guided quarter only counts once every company has a value, so a total never undercounts.
      if (!have.length || (have.some((x) => x.ghost) && have.length < model.companies.length)) continue;
      out.push({ q: q0 + i, cells, total: have.reduce((s, x) => s + x.v, 0), ghost: have.some((x) => x.ghost) });
    }
    return out;
  }, [model, implied, mode]);

  const ttm = useMemo(() => (model ? ttmStat(model, false) : null), [model]);
  const liveDeals = useMemo(() => commitments.filter(live), [commitments]);
  const largest = useMemo(() => [...liveDeals].filter((c) => c.usdBillions != null).sort((a, b) => b.usdBillions! - a.usdBillions! || b.t - a.t), [liveDeals]);
  const lastSolid = rows.findLastIndex((r) => !r.ghost);
  const peakGhost = rows.reduce((b, r, i) => (r.ghost && (b < 0 || r.total > rows[b].total) ? i : b), -1);

  const option = useCallback(
    (t: Tokens) => ({
      grid: { left: 56, right: 16, top: 28, bottom: 28 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: alpha(t.ink, 0.04) } },
        confine: true,
        formatter: (ps: any) => {
          const r = rows[(Array.isArray(ps) ? ps[0] : ps)?.dataIndex];
          if (!r || !model) return '';
          let html = `<div style="font-weight:600;color:${t.ink}">${esc(qName(r.q))}</div><div style="color:${t.ink2};margin-bottom:4px">${mode === 'quarterly' ? 'Capex in the quarter' : 'Trailing four quarters'} · <span style="color:${t.ink};font-weight:600">${esc(fmtB(r.total))}</span></div>`;
          model.companies.forEach((c, i) => {
            const cell = r.cells[i];
            html += tipRow(t, cell ? (cell.ghost ? t.ink3 : t.ink2) : t.line2, cell?.ghost ? `${c} (guided)` : c, cell ? fmtB(cell.v) : 'no data', { dashed: !!cell?.ghost, muted: !cell });
          });
          if (r.ghost) html += tipNote(t, 'Hollow = implied by the company’s own full-year guidance, not yet reported.');
          return html;
        },
      },
      xAxis: {
        type: 'category',
        data: rows.map((r) => qKey(r.q)),
        axisTick: { show: false },
        axisLabel: { interval: (i: number) => rows[i].q % 4 === 0 && (!narrow || (rows[i].q / 4) % 2 === 0), formatter: (v: string) => v.slice(0, 4) },
      },
      yAxis: { type: 'value', splitNumber: narrow ? 4 : 5, axisLine: { show: false }, axisLabel: { formatter: (v: number) => (v === 0 ? '0' : `$${v}B`) } },
      series: [
        {
          type: 'bar',
          name: 'Capex',
          barCategoryGap: '28%',
          data: rows.map((r, i) => ({
            value: r.total,
            itemStyle: r.ghost ? { color: 'transparent', borderColor: t.ink3, borderWidth: 1, borderType: [3, 3] } : { color: i === lastSolid ? t.ink2 : alpha(t.ink2, 0.45), borderRadius: [2, 2, 0, 0] },
            label:
              i === lastSolid || i === peakGhost
                ? { show: true, position: 'top', distance: 6, formatter: `${r.ghost ? '≈' : ''}${fmtB(r.total)}`, color: t.ink2, fontFamily: t.mono, fontSize: t.size.tick }
                : undefined,
          })),
        },
      ],
    }),
    [rows, model, mode, narrow, lastSolid, peakGhost],
  );

  const capexCols = useMemo<ColumnNE<QRow>[]>(
    () =>
      model
        ? [
            { key: 'q', label: 'Quarter', rowHeader: true, sort: (r) => r.q, text: (r) => qName(r.q), render: (r) => qName(r.q) },
            ...model.companies.map(
              (c, i): ColumnNE<QRow> => ({
                key: c,
                label: c,
                numeric: true,
                sort: (r) => r.cells[i]?.v ?? null,
                render: (r) => {
                  const x = r.cells[i];
                  return x ? <span className={x.ghost ? 'text-ink-3' : ''}>{`${x.ghost ? '≈' : ''}${x.v.toFixed(1)}`}</span> : <span className="text-ink-3">—</span>;
                },
              }),
            ),
            { key: 'total', label: 'Total, $B', numeric: true, sort: (r) => r.total, render: (r) => <span className={r.ghost ? 'text-ink-3' : 'font-semibold'}>{`${r.ghost ? '≈' : ''}${r.total.toFixed(1)}`}</span> },
          ]
        : [],
    [model],
  );
  const commitCols = useMemo<ColumnNE<Commitment>[]>(
    () => [
      { key: 'd', label: 'Date', sort: (c) => c.t, text: (c) => dayMonthYear(c.date), render: (c) => dayMonthYear(c.date) },
      { key: 'co', label: 'Company', sort: (c) => laneName(c.company), render: (c) => laneName(c.company) },
      {
        key: 't',
        label: 'Commitment',
        rowHeader: true,
        sort: (c) => c.title,
        text: (c) => `${c.title} ${c.counterparties.join(' ')}`,
        render: (c) => (
          <span className="flex flex-col">
            {c.url ? (
              <a href={c.url} target="_blank" rel="noreferrer" className="text-ink underline decoration-line-2 underline-offset-2 hover:decoration-ink">
                {c.title}
              </a>
            ) : (
              c.title
            )}
            {c.counterparties.length > 0 && <span className="text-[12px] leading-4 text-ink-3">with {c.counterparties.join(', ')}</span>}
          </span>
        ),
      },
      { key: 'usd', label: '$B', numeric: true, sort: (c) => c.usdBillions, render: (c) => (c.usdBillions != null ? c.usdBillions.toLocaleString('en-US') : '—') },
      { key: 'gw', label: 'GW', numeric: true, sort: (c) => c.gigawatts, render: (c) => (c.gigawatts != null ? c.gigawatts : '—') },
      { key: 's', label: 'Status', sort: (c) => c.status, render: (c) => <Tag tone={STATUS_TONE[c.status]}>{c.supersededBy ? 'superseded' : c.status}</Tag> },
    ],
    [],
  );

  const head = <PageHeader title="Compute and spending" lede="What Microsoft, Alphabet, Amazon, Meta and Oracle spend on data centres each quarter, and the compute deals AI labs have signed." />;
  if (!model && !commitments.length)
    return (
      <div className="flex flex-col gap-6">
        {head}
        <EmptyState title="No spending data yet">Curated files missing: data/curated/capex.yaml and data/curated/spending-commitments.yaml.</EmptyState>
      </div>
    );

  const year = summary.asOf.slice(0, 4);
  // The latest guidance per company for a period overlapping this calendar year, summed at midpoints.
  const guided = (() => {
    if (!model) return null;
    const y = Number(year);
    const by = new Map<string, (typeof model.guidance)[number]>();
    for (const g of model.guidance) {
      if (g.mid == null || !g.quarters?.some((q) => Math.floor(q / 4) === y)) continue;
      const prev = by.get(g.company);
      if (!prev || (g.issued ?? '') >= (prev.issued ?? '')) by.set(g.company, g);
    }
    if (by.size < 2) return null;
    const gs = [...by.values()];
    return { total: gs.reduce((a, g) => a + g.mid!, 0), n: gs.length, fiscal: gs.some((g) => /fy|fiscal/i.test(g.period)) };
  })();
  const dealTotal = liveDeals.reduce((s, c) => s + (c.usdBillions ?? 0), 0);
  const firstDeal = liveDeals.length ? liveDeals.reduce((a, c) => (c.date < a ? c.date : a), liveDeals[0].date) : null;
  const top = largest.slice(0, 6);

  return (
    <div className="flex flex-col gap-6">
      {head}
      {model ? (
        <ChartFrame
          actions={
            <SegmentedControl<Mode>
              label="Capex view"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'quarterly', label: 'Per quarter', title: 'Capex in each calendar quarter' },
                { value: 'annualized', label: 'Trailing year', title: 'Sum of the last four quarters' },
              ]}
            />
          }
          table={() => (
            <div className="flex flex-col gap-8">
              <DataTableNE caption="Capex by company and quarter, $B" rows={[...rows].reverse()} rowKey={(r) => String(r.q)} columns={capexCols} dense maxHeight={440} minWidth={640} />
              {commitments.length > 0 && <DataTableNE caption="Compute commitments" rows={[...commitments].reverse()} rowKey={(c) => c.id} columns={commitCols} dense searchable maxHeight={480} minWidth={720} />}
            </div>
          )}
          source={<>Company filings (purchases of property and equipment, cash basis) and capex guidance; commitments curated from announcements.</>}
          sourceHref={sourcesHref({ section: 'trends' })}
        >
          <Chart option={option} height={narrow ? 300 : 400} ariaLabel={`Hyperscaler capex ${mode === 'quarterly' ? 'per quarter' : 'over the trailing four quarters'}, reported and guided`} />
          <p className="t-small m-0 mt-2 text-ink-3">Hollow bars are implied by each company’s own full-year guidance, not yet reported. Excludes finance leases.</p>
        </ChartFrame>
      ) : (
        <EmptyState title="No capex data yet">Curated file missing: data/curated/capex.yaml.</EmptyState>
      )}

      <Callouts>
        {ttm && (
          <Callout value={fmtB(ttm.total)}>
            of capex in the four quarters to {qName(ttm.endQ)}
            {ttm.yoy != null ? `, ${ttm.yoy >= 0 ? 'up' : 'down'} ${Math.abs(ttm.yoy * 100).toFixed(0)}% on the year before` : ''}.
          </Callout>
        )}
        {dealTotal > 0 && (
          <Callout value={fmtB(dealTotal)}>
            in compute commitments still standing: {liveDeals.length} deals since {firstDeal ? monthYear(firstDeal) : year}, announced or contracted.
          </Callout>
        )}
        {guided && (
          <Callout value={`~${fmtB(guided.total)}`}>
            guided for {year} by {guided.n === 5 ? 'all five' : guided.n} companies’ own outlooks{guided.fiscal ? ' (fiscal years where that is how they guide)' : ''}.
          </Callout>
        )}
      </Callouts>

      {top.length > 0 && (
        <section aria-labelledby="deals-h" className="flex flex-col gap-3">
          <h2 id="deals-h" className="t-subhead m-0">
            Largest compute commitments
          </h2>
          <ul className="m-0 list-none p-0">
            {top.map((c) => (
              <li key={c.id} className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 border-t border-line py-3 sm:grid-cols-[120px_1fr_auto]">
                <span className="t-small text-ink-3 max-sm:col-span-2">
                  {dayMonthYear(c.date)} · {laneName(c.company)}
                </span>
                <span className="min-w-0">
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noreferrer" className="text-ink hover:underline">
                      {c.title}
                    </a>
                  ) : (
                    c.title
                  )}
                  {c.counterparties.length > 0 && <span className="t-small block text-ink-3">with {c.counterparties.join(', ')}</span>}
                </span>
                <span className="flex items-center gap-2 justify-self-end">
                  <span className="font-semibold tnum">{fmtB(c.usdBillions!)}</span>
                  <Tag tone={STATUS_TONE[c.status]}>{c.status}</Tag>
                </span>
              </li>
            ))}
          </ul>
          <p className="t-small m-0 text-ink-3">
            {commitments.length} commitments in all, with revisions and cancellations, in the Table view above. Live deals only here; one deal replacing another counts once.
          </p>
        </section>
      )}
    </div>
  );
}
