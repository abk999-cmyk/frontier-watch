import { useCallback, useMemo, useState } from 'react';
import { ChartFrame, DataTableNE, EmptyState, PageHeader, SegmentedControl, sourcesHref, Tag, type ColumnNE } from '../../components/ne/index.ts';
import { useBreakthroughs, useSummary } from '../../lib/data.ts';
import { dayMonthYear, toTime } from '../../lib/format.ts';
import type { Tokens } from '../../lib/tokens.ts';
import { cumulativeAtLeast, parseBreakthroughs, tierName, type Breakthrough, type Domain } from './cbData.ts';
import { Callout, Callouts, Chart, esc, TextLink, timeAxis, tipRow, useNarrow } from './common.tsx';

type DomainPick = 'all' | Domain;

/** Tiers drawn as lines: "everything at or above this tier", strongest last (it sits lowest). */
const LINES = [
  { k: 0, label: 'All results' },
  { k: 2, label: 'Solid or better' },
  { k: 3, label: 'Major or better' },
  { k: 4, label: 'Breakthrough or better' },
] as const;
const inkOf = (t: Tokens, i: number) => [t.ink3, t.ink3, t.ink2, t.ink][i];
const widthOf = (i: number) => (i === 0 ? 1.5 : 2);
const VERIFIED = new Set(['formal-proof', 'peer-reviewed']);
const VERIF_LABEL: Record<Breakthrough['verification'], string> = {
  'formal-proof': 'formal proof',
  'peer-reviewed': 'peer-reviewed',
  'expert-endorsed': 'expert-endorsed',
  claimed: 'claimed',
  disputed: 'disputed',
};
const X_FROM = Date.UTC(2023, 0, 1);

/**
 * Trends › Science breakthroughs: a compact count of AI-assisted results in math and science by
 * significance tier over time. The full feed (sources, filters) lives in Log.
 */
export default function BreakthroughsPanel() {
  const data = useBreakthroughs();
  const summary = useSummary();
  const narrow = useNarrow();
  const all = useMemo(() => parseBreakthroughs(data?.breakthroughs), [data]);
  const [domain, setDomain] = useState<DomainPick>('all');
  const items = useMemo(() => (domain === 'all' ? all : all.filter((b) => b.domain === domain)), [all, domain]);
  const nowT = toTime(summary.asOf) || Date.now();

  // Cumulative step series from Jan 2023; anything earlier is carried in as the starting count.
  const lines = useMemo(
    () =>
      LINES.map((l) => {
        const s = cumulativeAtLeast(items, l.k, nowT);
        const before = s.filter(([t]) => t < X_FROM).length;
        const data: [number, number][] = [[X_FROM, before], ...s.filter(([t]) => t >= X_FROM)];
        return { ...l, data, total: s.length ? s[s.length - 1][1] : 0 };
      }).filter((l) => l.total > 0),
    [items, nowT],
  );

  const option = useCallback(
    (t: Tokens) => ({
      grid: { left: 44, right: narrow ? 40 : 188, top: 20, bottom: 28 },
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'line' },
        formatter: (ps: any) => {
          const list = Array.isArray(ps) ? ps : [ps];
          const tm = Number(list[0]?.axisValue);
          if (!Number.isFinite(tm)) return '';
          const at = (data: [number, number][]) => data.reduce((n, [x, v]) => (x <= tm ? v : n), 0);
          return `<div style="font-weight:600;color:${t.ink}">${esc(dayMonthYear(new Date(tm).toISOString().slice(0, 10)))}</div>` + lines.map((l, i) => tipRow(t, inkOf(t, i), l.label, String(at(l.data)))).join('');
        },
      },
      xAxis: timeAxis(narrow, [X_FROM, nowT]),
      yAxis: { type: 'value', splitNumber: narrow ? 4 : 5, minInterval: 1, axisLine: { show: false } },
      series: lines.map((l, i) => ({
        type: 'line',
        name: l.label,
        step: 'end',
        symbol: 'none',
        lineStyle: { color: inkOf(t, i), width: widthOf(i) },
        // Direct labels: the count and the tier at each line end.
        endLabel: { show: true, formatter: narrow ? `${l.total}` : `{v|${l.total}} {n|${l.label}}`, distance: 8, rich: { v: { color: t.ink, fontWeight: 600, fontFamily: t.font, fontSize: t.size.label }, n: { color: t.ink2, fontFamily: t.font, fontSize: t.size.label } }, color: t.ink, fontSize: t.size.label },
        labelLayout: { moveOverlap: 'shiftY' },
        data: l.data,
      })),
    }),
    [lines, narrow, nowT],
  );

  const year = Number(summary.asOf.slice(0, 4));
  const inYear = (y: number) => items.filter((b) => b.date.startsWith(String(y)));
  const thisYear = inYear(year);
  const lastYear = inYear(year - 1);
  const majorThisYear = thisYear.filter((b) => b.significance >= 3).length;
  const verifiedShare = items.length ? items.filter((b) => VERIFIED.has(b.verification)).length / items.length : 0;
  const latestMajor = [...items].reverse().find((b) => b.significance >= 3);

  const rows = useMemo(() => [...items].reverse(), [items]);
  const columns = useMemo<ColumnNE<Breakthrough>[]>(
    () => [
      { key: 'd', label: 'Date', sort: (b) => b.t, text: (b) => dayMonthYear(b.date), render: (b) => dayMonthYear(b.date) },
      {
        key: 't',
        label: 'Result',
        rowHeader: true,
        sort: (b) => b.title,
        text: (b) => `${b.title} ${b.system ?? ''} ${b.org ?? ''}`,
        render: (b) => (
          <span className="flex flex-col">
            {b.url ? (
              <a href={b.url} target="_blank" rel="noreferrer" className="text-ink underline decoration-line-2 underline-offset-2 hover:decoration-ink">
                {b.title}
              </a>
            ) : (
              b.title
            )}
            {(b.system || b.org) && <span className="text-[12px] leading-4 text-ink-3">{[b.system, b.org].filter(Boolean).join(' · ')}</span>}
          </span>
        ),
      },
      { key: 'f', label: 'Field', sort: (b) => b.field ?? b.domain, render: (b) => b.field ?? b.domain },
      { key: 's', label: 'Tier', sort: (b) => b.significance, text: (b) => tierName(b.significance), render: (b) => `${b.significance} · ${tierName(b.significance)}` },
      { key: 'v', label: 'Verification', sort: (b) => b.verification, render: (b) => <Tag tone={b.verification === 'disputed' ? 'critical' : VERIFIED.has(b.verification) ? 'good' : 'neutral'}>{VERIF_LABEL[b.verification]}</Tag> },
    ],
    [],
  );

  const head = (
    <PageHeader
      title="Science breakthroughs"
      lede={
        <>
          Results in math and science where AI did real work, logged with a significance tier from rediscovery to Nobel-level. Each line counts everything at or above a tier. The full feed is in <TextLink href="#log">Log</TextLink>.
        </>
      }
    />
  );
  if (!all.length)
    return (
      <div className="flex flex-col gap-6">
        {head}
        <EmptyState title="No breakthroughs logged yet">Curated file missing: data/curated/breakthroughs.yaml.</EmptyState>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {head}
      <ChartFrame
        actions={
          <SegmentedControl<DomainPick>
            label="Domain"
            value={domain}
            onChange={setDomain}
            options={[
              { value: 'all', label: 'Math and science' },
              { value: 'math', label: 'Math' },
              { value: 'science', label: 'Science' },
            ]}
          />
        }
        table={() => <DataTableNE caption="Breakthroughs, newest first" rows={rows} rowKey={(b) => b.id} columns={columns} dense searchable maxHeight={520} minWidth={720} />}
        source={<>Curated breakthroughs log ({all.length} entries, each with its primary source).</>}
        sourceHref={sourcesHref({ section: 'trends' })}
      >
        {lines.length ? <Chart option={option} height={narrow ? 300 : 400} ariaLabel="Cumulative count of AI-assisted results at or above each significance tier" /> : <EmptyState title="Nothing logged in this domain yet" />}
        {narrow && lines.length > 0 && (
          <p className="t-small m-0 mt-2 text-ink-3">Lines from top: {lines.map((l) => `${l.label.toLowerCase()} (${l.total})`).join(', ')}.</p>
        )}
      </ChartFrame>

      <Callouts>
        <Callout value={String(thisYear.length)}>
          results logged in {year} so far, against {lastYear.length} in all of {year - 1}.
        </Callout>
        <Callout value={String(majorThisYear)}>
          of this year’s are Major or better{latestMajor ? `; the latest is “${latestMajor.title}” (${dayMonthYear(latestMajor.date)})` : ''}.
        </Callout>
        <Callout value={`${Math.round(verifiedShare * 100)}%`}>verified by peer review or a formal proof. The rest are expert-endorsed, claimed or disputed.</Callout>
      </Callouts>
    </div>
  );
}
