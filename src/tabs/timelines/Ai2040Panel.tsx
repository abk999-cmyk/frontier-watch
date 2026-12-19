import { Fragment, useCallback, useMemo, useState } from 'react';
import { ActiveFilters, MultiSelectList, RangePanel, SearchInput, type Option } from '../../components/filters/Filters.tsx';
import { Button, Chip, FilterField, FiltersButton, FiltersSheet, Tag } from '../../components/ne/index.ts';
import { countBy, inRange, textMatch } from '../../lib/filters.ts';
import { dayMonthYear, fmtUsd } from '../../lib/format.ts';
import { ai2040Active, AI2040_EMPTY, filterAi2040, FORK_YEAR, stagedPlanId, type Ai2040Filter, type StageMatch } from './filters.ts';
import type { Ai2040, Metric, Plan, PreconditionStatus } from './types.ts';
import { compact, ExtLink, Hl, Missing, multiPill, NoMatches, PRE_STATUS, rangePill, textPill } from './ui.tsx';

const PRE_ORDER: PreconditionStatus[] = ['happened', 'partial', 'not-yet', 'unknown'];

/** AI 2040 is a proposal, not a forecast: one collapsed row until asked for. */
export function Ai2040Section({ data, open, onToggle }: { data: Ai2040 | null; open: boolean; onToggle: () => void }) {
  return (
    <section id="fc-ai2040" aria-labelledby="fc-ai2040-h" className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-line py-5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="fc-ai2040-h" className="t-subhead m-0 text-ink">
            AI 2040: a proposed path, and which preconditions exist today
          </h2>
          <span className="t-small text-ink-3">
            {data ? `${data.stages.length} stages${data.statusAsOf ? `, status as of ${dayMonthYear(data.statusAsOf)}` : ''}` : 'Curated file missing: data/curated/ai2040.yaml'}
          </span>
        </div>
        {data && (
          <Button onClick={onToggle} aria-expanded={open} aria-controls="fc-ai2040-body">
            {open ? 'Close AI 2040' : 'Open AI 2040'}
          </Button>
        )}
      </div>
      {open && data && (
        <div id="fc-ai2040-body">
          <Ai2040Body data={data} />
        </div>
      )}
    </section>
  );
}

function Ai2040Body({ data }: { data: Ai2040 }) {
  const all = data.stages.flatMap((s) => s.preconditions);
  const c = countBy(all, (p) => p.status);
  return (
    <div className="flex flex-wrap items-start gap-12">
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">{data.stages.length ? <Path data={data} /> : <Missing>data/curated/ai2040.yaml has no stages.</Missing>}</div>
      <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
        <Tag className="self-start">Proposed path, not a prediction</Tag>
        {data.framing && <p className="t-small m-0 text-ink-2">{data.framing}</p>}
        {all.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="t-small text-ink-2">All {all.length} preconditions</span>
            <span className="t-small text-ink">
              {PRE_ORDER.filter((k) => c.get(k)).map((k, i) => (
                <Fragment key={k}>
                  {i > 0 && ' · '}
                  <span aria-hidden style={{ color: PRE_STATUS[k].color }}>
                    {PRE_STATUS[k].icon}
                  </span>{' '}
                  {c.get(k)} {PRE_STATUS[k].label.toLowerCase()}
                </Fragment>
              ))}
            </span>
          </div>
        )}
        {data.metrics.length > 0 && <Figures metrics={data.metrics} />}
        {data.source && (
          <p className="t-small m-0 text-ink-3">
            Source: <ExtLink href={data.source} /> (AI Futures Project{data.published ? `, ${dayMonthYear(data.published)}` : ''}). Preconditions graded here against public evidence.
          </p>
        )}
      </aside>
    </div>
  );
}

function Path({ data }: { data: Ai2040 }) {
  const { stages, plans } = data;
  const [f, setF] = useState<Ai2040Filter>(AI2040_EMPTY);
  const [open, setOpen] = useState(false);
  const set = useCallback(<K extends keyof Ai2040Filter>(k: K, v: Ai2040Filter[K]) => setF((prev) => ({ ...prev, [k]: v })), []);
  const clear = useCallback(() => setF(AI2040_EMPTY), []);
  const view = useMemo(() => filterAi2040(stages, plans, f), [stages, plans, f]);
  const years = useMemo<[number, number]>(() => [stages[0].year, Math.max(stages[stages.length - 1].year, stages[0].year + 1)], [stages]);

  const statusOpts = useMemo<Option[]>(() => {
    const q = f.q.trim();
    const pool = view.shown.flatMap((m) => m.stage.preconditions.filter((p) => !q || textMatch(`${p.text} ${p.evidence ?? ''}`, q) || m.titleHit));
    const n = countBy(pool, (p) => p.status);
    const present = new Set(stages.flatMap((s) => s.preconditions.map((p) => p.status)));
    return PRE_ORDER.filter((k) => present.has(k)).map((k) => ({ value: k, label: PRE_STATUS[k].label, count: n.get(k) ?? 0, glyph: PRE_STATUS[k].icon, color: PRE_STATUS[k].color }));
  }, [view, f.q, stages]);
  const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? id;
  const pills = compact([
    textPill('q', f.q, () => set('q', '')),
    multiPill('statuses', 'Status', f.statuses, (k) => PRE_STATUS[k as PreconditionStatus]?.label ?? k, () => set('statuses', [])),
    rangePill('years', 'Years', f.years, String, () => set('years', {})),
    multiPill('plans', 'Plan', f.plans, planName, () => set('plans', [])),
  ]);
  const filtering = !!f.q.trim() || f.statuses.length > 0;
  const shownFork = plans.length > 0 && inRange(FORK_YEAR, f.years) && !view.shown.some((m) => m.stage.year === FORK_YEAR);
  const forkAt = shownFork ? view.shown.findIndex((m) => m.stage.year > FORK_YEAR) : -2;
  const staged = plans.find((p) => p.id === stagedPlanId(plans));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={f.q} onChange={(v) => set('q', v)} placeholder="Search stages and preconditions…" className="w-full sm:w-[320px]" />
        <div className="sm:ml-auto">
          <FiltersButton count={pills.filter((p) => p.key !== 'q').length} onClick={() => setOpen(true)} expanded={open} />
        </div>
      </div>
      {ai2040Active(f) && <ActiveFilters pills={pills} onClearAll={clear} count={view.matchedCount} total={stages.length} noun="stages" />}
      {ai2040Active(f) && view.matchedCount === 0 ? (
        <NoMatches onClear={clear}>No stage matches these filters.</NoMatches>
      ) : (
        <ol className="m-0 list-none border-t border-line-2 p-0">
          {view.shown.map((m, i) => (
            <Fragment key={`${m.stage.year}-${m.stage.title}`}>
              {i === forkAt && <ForkRow plans={plans} />}
              <StageRow m={m} q={f.q} filtering={filtering} fork={m.stage.year === FORK_YEAR && plans.length > 0 ? plans : null} />
            </Fragment>
          ))}
          {forkAt === -1 && <ForkRow plans={plans} />}
          {view.afterForkHidden && staged && (
            <li className="t-small border-b border-line py-4 text-ink-3">
              Stages after {FORK_YEAR} follow Plan {staged.id} ({staged.name}), which isn’t in the plan filter.
            </li>
          )}
        </ol>
      )}
      <FiltersSheet open={open} onClose={() => setOpen(false)} title="Filter AI 2040" activeCount={pills.length} onClearAll={clear} resultLabel={`Show ${view.matchedCount} ${view.matchedCount === 1 ? 'stage' : 'stages'}`}>
        <FilterField label="Precondition status">
          <MultiSelectList options={statusOpts} value={f.statuses} onChange={(v) => set('statuses', v)} autoFocus={false} />
        </FilterField>
        <FilterField label="Years">
          <RangePanel domain={years} step={1} value={f.years} onChange={(v) => set('years', v)} />
        </FilterField>
        {plans.length > 0 && (
          <FilterField label="Plan" hint={`the stages after ${FORK_YEAR} follow Plan ${staged?.id ?? 'A'}`}>
            <MultiSelectList options={plans.map((p) => ({ value: p.id, label: `${p.id.length <= 2 ? `${p.id} · ` : ''}${p.name}`, hint: p.subtitle ?? undefined }))} value={f.plans} onChange={(v) => set('plans', v)} autoFocus={false} />
          </FilterField>
        )}
      </FiltersSheet>
    </>
  );
}

function StageRow({ m, q, filtering, fork }: { m: StageMatch; q: string; filtering: boolean; fork: Plan[] | null }) {
  const s = m.stage;
  const [show, setShow] = useState(false);
  const n = s.preconditions.length;
  const happened = s.preconditions.filter((p) => p.status === 'happened').length;
  const partial = s.preconditions.filter((p) => p.status === 'partial').length;
  const collapsed = !m.matched && !show;
  return (
    <li className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 border-b border-line py-5 sm:grid-cols-[72px_minmax(0,1fr)]">
      <span className="t-subhead tnum text-ink">{s.year}</span>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="t-body m-0 font-semibold text-ink">
            {s.url ? (
              <ExtLink href={s.url} quiet>
                <Hl text={s.title} q={q} />
              </ExtLink>
            ) : (
              <Hl text={s.title} q={q} />
            )}
          </h3>
          {n > 0 && (
            <span className="t-small text-ink-3">
              {happened} of {n} happened{partial ? ` · ${partial} partial` : ''}
            </span>
          )}
        </div>
        {collapsed ? (
          <button type="button" onClick={() => setShow(true)} className="t-small self-start text-ink-3 underline decoration-line-2 underline-offset-2 hover:text-ink">
            No matches in this stage. Show it
          </button>
        ) : (
          <>
            {s.summary && (
              <p className="t-small m-0 text-ink-2">
                <Hl text={s.summary} q={q} />
              </p>
            )}
            {fork && <ForkPicker plans={fork} />}
            {n > 0 && (
              <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
                {s.preconditions.map((p, i) => {
                  const st = PRE_STATUS[p.status];
                  const dim = filtering && !m.hits[i];
                  return (
                    <li key={i} className={`t-small grid grid-cols-[16px_minmax(0,1fr)] gap-x-2 ${dim ? 'opacity-50' : ''}`}>
                      <span aria-label={st.label} title={st.label} style={{ color: st.color }}>
                        {st.icon}
                      </span>
                      <span className="min-w-0">
                        <span className={p.status === 'not-yet' ? 'text-ink-2' : 'text-ink'}>
                          <Hl text={p.text} q={q} />
                        </span>
                        {(p.evidence || p.url) && (
                          <details className="group mt-0.5">
                            <summary className="cursor-pointer list-none text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
                              <span aria-hidden className="inline-block transition-transform duration-150 group-open:rotate-90">›</span> Evidence
                            </summary>
                            <p className="m-0 mt-1 text-ink-3">
                              {p.evidence && <Hl text={p.evidence} q={q} />}
                              {p.url && (
                                <>
                                  {p.evidence ? ' ' : ''}
                                  <ExtLink href={p.url} className="text-ink-2" />
                                </>
                              )}
                            </p>
                          </details>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {s.branchPoints.length > 0 && (
              <p className="t-small m-0 text-ink-3">
                Off-ramps explored: {s.branchPoints.join(' · ')}
              </p>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function ForkPicker({ plans }: { plans: Plan[] }) {
  const staged = stagedPlanId(plans);
  const [sel, setSel] = useState(staged);
  const cur = plans.find((p) => p.id === sel);
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-line p-4">
      <span className="t-small text-ink-2">The fork: five plans</span>
      <div role="group" aria-label="Plans" className="flex flex-wrap gap-2">
        {plans.map((p) => (
          <Chip key={p.id} active={p.id === sel} onClick={() => setSel(p.id)} title={p.subtitle ?? undefined}>
            {p.id.length <= 2 ? `${p.id} · ` : ''}
            {p.name}
          </Chip>
        ))}
      </div>
      {cur && (
        <p className="t-small m-0 text-ink-2">
          <span className="font-medium text-ink">
            {cur.name}
            {cur.subtitle ? ` (${cur.subtitle})` : ''}.
          </span>{' '}
          {cur.summary}
          {cur.url && (
            <>
              {' '}
              <ExtLink href={cur.url}>Explore</ExtLink>
            </>
          )}
          {cur.id === staged ? <span className="text-ink-3"> The stages here follow this plan.</span> : null}
        </p>
      )}
    </div>
  );
}

function ForkRow({ plans }: { plans: Plan[] }) {
  return (
    <li className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 border-b border-line py-5 sm:grid-cols-[72px_minmax(0,1fr)]">
      <span className="t-subhead tnum text-ink">{FORK_YEAR}</span>
      <ForkPicker plans={plans} />
    </li>
  );
}

// ── Plan A's own figures (what the scenario depicts, not measurements) ──────
function Figures({ metrics }: { metrics: Metric[] }) {
  const groups = new Map<string, Metric[]>();
  for (const m of metrics) groups.set(m.name, [...(groups.get(m.name) ?? []), m]);
  const list = [...groups].map(([name, pts]) => ({ name, pts: [...pts].sort((a, b) => a.year - b.year), note: pts.find((p) => p.note)?.note ?? null }));
  return (
    <div className="flex flex-col gap-2">
      <span className="t-small text-ink-2">Plan A’s own figures</span>
      <table className="ne-table" data-dense>
        <thead>
          <tr>
            <th scope="col" className="text-left">
              Figure
            </th>
            <th scope="col" className="text-right">
              {list[0]?.pts[0]?.year}
            </th>
            <th scope="col" className="text-right">
              {list[0]?.pts[list[0].pts.length - 1]?.year}
            </th>
          </tr>
        </thead>
        <tbody className="t-small">
          {list.map((g) => {
            const a = g.pts[0];
            const b = g.pts[g.pts.length - 1];
            return (
              <tr key={g.name} title={g.note ?? undefined}>
                <th scope="row" className="text-left font-normal text-ink-2">
                  {g.name}
                </th>
                <td className="tnum whitespace-nowrap text-right text-ink-2">{fmtMetric(a)}</td>
                <td className="tnum whitespace-nowrap text-right text-ink">{fmtMetric(b)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="t-small m-0 text-ink-3">What the scenario depicts under Plan A, not measurements.</p>
    </div>
  );
}

function fmtMetric(m: Metric): string {
  const u = m.unit?.trim() ?? '';
  if (/^pct$|^%$/i.test(u)) return `${fmtNum(m.value)}%`;
  if (/^usd(\d{4})?$/i.test(u)) return fmtUsd(m.value).replace(/\.0(?=[kMBT]$)/, '');
  if (/^x\b/i.test(u)) return `${fmtNum(m.value)}×`;
  return `${fmtNum(m.value)}${u ? ` ${u}` : ''}`;
}

function fmtNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toFixed(1)}T`;
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(0)}k`;
  return Number.isInteger(v) ? v.toLocaleString() : v.toFixed(a < 10 ? 2 : 1);
}
