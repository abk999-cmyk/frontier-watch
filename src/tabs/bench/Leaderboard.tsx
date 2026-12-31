import { Suspense, useCallback, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { LeaderboardData, Unit } from '../../../shared/types.ts';
import { ActiveFilters, type ActivePill } from '../../components/filters/Filters.tsx';
import { Aka } from '../../components/ne/Aka.tsx';
import { Button, Tag } from '../../components/ne/Button.tsx';
import { EmptyState } from '../../components/ne/EmptyState.tsx';
import { LabMark } from '../../components/ne/LabMark.tsx';
import { SourceLine } from '../../components/ne/Page.tsx';
import { InfoTip } from '../../components/ui/misc.tsx';
import { akaLabel, primaryAka } from '../../lib/aka.ts';
import { useCore, useScores } from '../../lib/data.ts';
import { dayMonth, dayMonthYear, fmtValue, monthYear } from '../../lib/format.ts';
import { openModel, sourcesHref } from '../../lib/ui-state.ts';
import { resolveCells, type Column } from './columns.ts';
import { HEADLINE_HELP, HOW_TO_READ, SHORT } from './help.ts';
import { scoreIndex } from './hooks.ts';
import { bestInView, chunkLabel, filterRows, labLine, needsAllScores, nextChunk, niceDomain, orderRows, PAGE, ranking, type CellAt, type Filters, type LbBench, type LbRow, type ViewCell } from './model.ts';

type Bench = LbBench & { i: number };

export interface LeaderboardProps {
  lb: LeaderboardData;
  asOf: string;
  f: Filters;
  setF: Dispatch<SetStateAction<Filters>>;
  /** Headline benchmark ids hidden with the Columns control. */
  hidden: string[];
  pills: ActivePill[];
  onClearAll: () => void;
  wide: boolean;
  rankBy: string;
  setRankBy: (id: string) => void;
  presetLabel: string | null;
  onStats: (s: { count: number; cols: number }) => void;
}

const lightCell: CellAt = (r, i) => r.scores[i];

/**
 * The default Models view. Reads leaderboard.json only; switching Effort or Source (which the
 * precomputed cells can't answer) loads core + scores and recomputes the eight columns with
 * the matrix's own cell logic, showing the light numbers meanwhile.
 */
export function Leaderboard(p: LeaderboardProps) {
  if (!needsAllScores(p.f)) return <Body {...p} cell={lightCell} />;
  return (
    <Suspense fallback={<Body {...p} cell={lightCell} loading />}>
      <FullCells lb={p.lb} effort={p.f.effort} prov={p.f.prov}>
        {(cell) => <Body {...p} cell={cell} />}
      </FullCells>
    </Suspense>
  );
}

function FullCells({ lb, effort, prov, children }: { lb: LeaderboardData; effort: Filters['effort']; prov: Filters['prov']; children: (cell: CellAt) => ReactNode }) {
  const core = useCore();
  const { records } = useScores();
  const cells = useMemo(() => {
    const byId = new Map(core.benchmarks.map((b) => [b.id, b]));
    const cols: Column[] = lb.benchmarks.flatMap((b) => {
      const cb = byId.get(b.id);
      return cb ? [{ key: b.id, bench: cb, label: b.name, group: cb.group, filter: b.tools !== undefined ? { tools: b.tools } : {} }] : [];
    });
    return resolveCells(core.models, cols, scoreIndex(records), { effort, prov }).cells;
  }, [core, records, lb.benchmarks, effort, prov]);
  const cell = useCallback<CellAt>(
    (r, i) => {
      const c = cells.get(`${r.id}|${lb.benchmarks[i].id}`);
      return c ? { v: Math.round(c.value * 10) / 10, lab: c.rec.prov === 'lab', sota: c.sota } : null;
    },
    [cells, lb.benchmarks],
  );
  return <>{children(cell)}</>;
}

/** "95.8" for percentages (the header says %), "174.7" for the index, "3.2h" for time. */
export const fmtCell = (v: number, unit: Unit) => (unit === 'pct' ? v.toFixed(1) : fmtValue(v, unit));

/** "18 Dec" this year, "14 Mar 2023" before, "Mar 2023" for month-precision dates. */
export const relDate = (r: Pick<LbRow, 'released' | 'datePrecision'>, asOf: string) =>
  r.datePrecision === 'month' ? monthYear(r.released) : r.released.slice(0, 4) === asOf.slice(0, 4) ? dayMonth(r.released) : dayMonthYear(r.released);

function Body({ lb, asOf, f, setF, hidden, pills, onClearAll, wide, rankBy, setRankBy, presetLabel, onStats, cell, loading = false }: LeaderboardProps & { cell: CellAt; loading?: boolean }) {
  const all: Bench[] = useMemo(() => lb.benchmarks.map((b, i) => ({ ...b, i })), [lb.benchmarks]);
  const vis = useMemo(() => all.filter((b) => !hidden.includes(b.id)), [all, hidden]);
  const vcell = useCallback<CellAt>((r, k) => cell(r, vis[k].i), [cell, vis]);
  const eciAt = all.findIndex((b) => b.id === 'eci');

  const rows = useMemo(() => filterRows(lb.models, f, vis.length, vcell), [lb.models, f, vis.length, vcell]);
  const sorted = useMemo(() => orderRows(rows, f, vis.map((b) => ({ key: b.id, higherIsBetter: b.higherIsBetter })), vcell, (r) => (eciAt < 0 ? undefined : cell(r, eciAt)?.v)), [rows, f, vis, vcell, cell, eciAt]);
  const best = useMemo(() => bestInView(rows, vis, vcell), [rows, vis, vcell]);

  useEffect(() => onStats({ count: rows.length, cols: vis.length }), [onStats, rows.length, vis.length]);

  // Pagination resets whenever what's in view changes.
  const pageKey = `${JSON.stringify(f)}|${hidden.join()}|${rankBy}|${wide}`;
  const [pg, setPg] = useState({ key: pageKey, n: PAGE });
  const shown = pg.key === pageKey ? pg.n : PAGE;
  const more = (n: number) => setPg({ key: pageKey, n: shown + n });

  if (!rows.length)
    return (
      <>
        <PillsRow pills={pills} onClearAll={onClearAll} count={0} total={lb.models.length} />
        <EmptyState
          title="No models match these filters"
          action={
            <Button size="sm" onClick={onClearAll}>
              Clear filters
            </Button>
          }
        >
          Try another preset, or remove a filter above.
        </EmptyState>
      </>
    );

  if (!wide) {
    const i = Math.max(0, all.findIndex((b) => b.id === rankBy));
    return <PhoneRanking rows={rows} bench={all[i]} rankBy={all[i].id} setRankBy={setRankBy} all={all} cell={cell} asOf={asOf} presetLabel={presetLabel} shown={shown} more={more} pills={pills} onClearAll={onClearAll} total={lb.models.length} />;
  }

  const byDate = !f.sortCol && (f.sort === 'newest' || f.sort === 'oldest') ? f.sort : null;
  const chunk = nextChunk(sorted, shown, !!byDate);
  const page = sorted.slice(0, shown);
  const sat = vis.filter((b) => b.saturated);

  return (
    <>
      <PillsRow pills={pills} onClearAll={onClearAll} count={rows.length} total={lb.models.length} showing={sorted.length > shown ? shown : undefined} loading={loading}>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-ink-3">
          <span>
            <span className="font-semibold text-ink">Bold</span> = best in view
          </span>
          <span>★ = new state of the art at release</span>
          <span>L = lab-reported; otherwise independent</span>
          <span>– = no published result</span>
        </span>
      </PillsRow>

      {/* relative: contains the cells' sr-only text, which would otherwise widen the page.
          From lg the table fits the column, so the wrapper stops being a scroll box and the
          header row sticks under the site header as the page scrolls (theme.css, data-sticky="page"). */}
      <div className="relative -mt-2 overflow-x-auto lg:overflow-x-visible">
        <table className="ne-table min-w-[940px] table-fixed text-[14px] leading-5" data-clickable>
          <caption className="sr-only">Models and their headline benchmark scores. Select a row for the model sheet.</caption>
          <thead data-sticky="page">
            <tr>
              <th scope="col" className="w-[22%] text-left">
                <span className="inline-flex items-center gap-1.5">
                  Model · released
                  <InfoTip align="left" label="?">
                    {HOW_TO_READ}
                  </InfoTip>
                </span>
              </th>
              {vis.map((b, k) => {
                const on = f.sortCol === b.id;
                return (
                  // Names may wrap at a hyphen on narrow desktops ("Terminal-/Bench") instead of colliding.
                  <th key={b.id} scope="col" className="text-right" style={{ width: `${78 / vis.length}%`, whiteSpace: 'normal', paddingLeft: 6 }} aria-sort={on ? 'descending' : 'none'}>
                    <span className="inline-flex flex-col items-end">
                      <button
                        type="button"
                        onClick={() => setF((p) => ({ ...p, sortCol: p.sortCol === b.id ? null : b.id }))}
                        title={on ? 'Back to the default order' : `Sort by ${b.name}, best first`}
                        className={`hit font-medium hover:text-ink ${b.saturated ? 'text-ink-3' : 'text-ink'}`}
                      >
                        {on && <span aria-hidden className="mr-1 text-ink-2">↓</span>}
                        {b.name}
                      </button>
                      <span className="inline-flex flex-wrap items-center justify-end gap-1 text-[12px] font-normal leading-4 text-ink-3">
                        {b.detail}
                        <InfoTip align={k >= vis.length - 2 ? 'right' : 'center'}>{HEADLINE_HELP[b.id] ?? `${b.name} · ${b.detail}`}</InfoTip>
                      </span>
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {page.map((r) => (
              <tr key={r.id} onClick={() => openModel(r.id)}>
                <th scope="row" className="text-left font-normal">
                  <ModelName r={r} asOf={asOf} hasScores={r.scores.some(Boolean)} />
                </th>
                {vis.map((b, k) => (
                  <td key={b.id} className="text-right">
                    <ValueCell c={vcell(r, k)} b={b} best={best[k]} fade={f.sotaOnly} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="t-small flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-ink-3">
        {chunk ? <Button onClick={() => more(chunk.count)}>{chunkLabel(chunk, byDate, asOf)}</Button> : <span>All {rows.length} shown.</span>}
        <span className="max-w-[720px]">
          {sat.map((b) => {
            const vals = rows.map((r) => cell(r, b.i)?.v).filter((v): v is number => v !== undefined);
            return vals.length > 1 ? `${b.name} is saturated: models here score ${Math.floor(Math.min(...vals))}–${Math.ceil(Math.max(...vals))}%, so it sits last and greyed. ` : '';
          })}
          Select a row for the model sheet: every score, its sources, pre-train notes and scaling vectors.
        </span>
      </div>
      <SourceLine href={sourcesHref({ section: 'models' })}>Epoch AI Benchmarking Hub (CC-BY), third-party leaderboards and lab model cards</SourceLine>
    </>
  );
}

function PillsRow({ pills, onClearAll, count, total, showing, loading, children }: { pills: ActivePill[]; onClearAll: () => void; count: number; total: number; showing?: number; loading?: boolean; children?: ReactNode }) {
  return (
    <div className="t-small flex flex-wrap items-center gap-x-4 gap-y-2">
      <ActiveFilters pills={pills} onClearAll={onClearAll} count={count} total={total} noun={`models${showing ? ` · showing ${showing}` : ''}`} />
      {loading && <span className="shimmer rounded-[4px] px-1.5 text-ink-3">Loading every result…</span>}
      {children && <span className="ml-auto">{children}</span>}
    </div>
  );
}

export function ModelName({ r, asOf, hasScores }: { r: LbRow; asOf: string; hasScores: boolean }) {
  // One meta line, never a wrapped stack of tags: the first tag shows, the rest fold into "+N"
  // (named in its tooltip and for screen readers).
  const tags = [r.status !== 'released' ? r.status : '', r.pretrain ? 'new pre-train' : '', r.vector ? 'scaling vector' : '', hasScores ? '' : 'no results yet'].filter(Boolean);
  return (
    <span className="flex items-start gap-2.5">
      <LabMark group={r.labGroup} className="mt-[5px] text-[13px]" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <button type="button" onClick={() => openModel(r.id)} className="text-left font-medium text-ink">
          {r.name}
          <Aka list={r.aka} className="ml-2" />
        </button>
        <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12px] leading-4 text-ink-3">
          <span className="min-w-0 overflow-hidden text-ellipsis">
            {labLine(r)} · {relDate(r, asOf)}
          </span>
          {tags.length > 0 && <Tag>{tags[0]}</Tag>}
          {tags.length > 1 && (
            <span title={tags.slice(1).join(' · ')} className="shrink-0">
              <Tag>
                <span aria-hidden>+{tags.length - 1}</span>
                <span className="sr-only">{tags.slice(1).join(', ')}</span>
              </Tag>
            </span>
          )}
        </span>
      </span>
    </span>
  );
}

function ValueCell({ c, b, best, fade }: { c: ViewCell; b: Bench; best?: number; fade: boolean }) {
  if (!c)
    return (
      <span className="text-ink-3">
        –<span className="sr-only">no result</span>
      </span>
    );
  const top = !b.saturated && best !== undefined && c.v === best;
  const bar = b.unit === 'pct' && !b.saturated;
  return (
    <span className={`inline-flex flex-col items-end gap-1.5 ${fade && !c.sota ? 'opacity-30' : ''}`}>
      <span className={`tnum ${b.saturated ? 'text-ink-3' : 'text-ink'} ${top ? 'font-semibold' : ''}`}>
        {c.sota && (
          <span className="mr-1 text-[12px] text-ink-3" title="New state of the art at release">
            ★
          </span>
        )}
        {fmtCell(c.v, b.unit)}
        {c.lab && (
          <span className="ml-0.5 text-[12px] font-normal text-ink-3" title="Lab-reported">
            L
          </span>
        )}
      </span>
      {bar && (
        <span aria-hidden className="block h-[3px] w-14 rounded-full bg-line">
          <span className={`block h-full rounded-full ${top ? 'bg-ink' : 'bg-ink-3/55'}`} style={{ width: `${Math.max(2, Math.min(100, c.v))}%` }} />
        </span>
      )}
    </span>
  );
}

// ── Phone: one benchmark at a time, ranked (Models-phone mockup) ─────────────
function PhoneRanking({
  rows, bench, rankBy, setRankBy, all, cell, asOf, presetLabel, shown, more, pills, onClearAll, total,
}: {
  rows: LbRow[]; bench: Bench; rankBy: string; setRankBy: (id: string) => void; all: Bench[]; cell: CellAt; asOf: string; presetLabel: string | null; shown: number; more: (n: number) => void; pills: ActivePill[]; onClearAll: () => void; total: number;
}) {
  const ranked = useMemo(() => ranking(rows, bench.i, bench.higherIsBetter, cell), [rows, bench, cell]);
  const [lo, hi] = useMemo(() => niceDomain(ranked.map((x) => x.c.v), bench.unit), [ranked, bench.unit]);
  const chunk = nextChunk(ranked.map((x) => x.r), shown, false);
  const short = SHORT[bench.id] ?? bench.name;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="t-small text-ink-2">Rank by</span>
        <div role="group" aria-label="Rank by" className="no-scrollbar hit-room -mx-5 flex gap-2 overflow-x-auto px-5">
          {all.map((b) => {
            const on = b.id === rankBy;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={on}
                onClick={() => setRankBy(b.id)}
                className={`hit t-small h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 transition-colors duration-150 ${on ? 'border-ink bg-ink font-semibold text-ground' : 'border-line-2 text-ink'}`}
              >
                {SHORT[b.id] ?? b.name}
              </button>
            );
          })}
        </div>
      </div>
      {pills.length > 0 && <ActiveFilters pills={pills} onClearAll={onClearAll} />}

      <div>
        <div className="grid grid-cols-[22px_minmax(0,1fr)_84px_56px] items-center gap-2 pb-1 text-[12px] leading-4 text-ink-3">
          <span />
          <span className="truncate">
            {presetLabel ?? `${rows.length} of ${total} models`} · {ranked.length} scored
          </span>
          <span className="flex justify-between font-mono">
            <span>{lo}</span>
            <span>{hi}</span>
          </span>
          <span className="truncate text-right">{short}</span>
        </div>
        {ranked.length ? (
          <ol className="m-0 list-none p-0">
            {ranked.slice(0, shown).map(({ r, c }, k) => {
              const t = Math.max(0, Math.min(1, (c.v - lo) / (hi - lo || 1)));
              const aka = primaryAka(r.aka);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => openModel(r.id)} className="grid min-h-[54px] w-full grid-cols-[22px_minmax(0,1fr)_84px_56px] items-center gap-2 border-b border-line-soft py-1.5 text-left active:bg-[var(--hover)]">
                    <span className="t-small text-ink-3 tnum">{k + 1}</span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[15px] font-medium leading-5 text-ink">{r.name}</span>
                      <span className="truncate text-[12px] leading-4 text-ink-3">
                        {/* The name column is ~150px here, so an internal name replaces the lab word on the
                            meta line (the mark and the model's name already say which lab it is). */}
                        <LabMark group={r.labGroup} />{' '}
                        {aka ? (
                          <>
                            <span className="sr-only">, also known as </span>
                            {akaLabel(aka)}
                          </>
                        ) : (
                          labLine(r)
                        )}{' '}
                        · {relDate(r, asOf)}
                      </span>
                    </span>
                    <span aria-hidden className="relative h-5">
                      <span className="absolute inset-x-0 top-[9px] h-0.5 rounded-full bg-line" />
                      <span className="absolute top-[5px] text-[13px] leading-none" style={{ left: `calc(${t * 100}% - ${t * 10}px)` }}>
                        <LabMark group={r.labGroup} />
                      </span>
                    </span>
                    <span className="text-right text-[15px] font-semibold leading-5 text-ink tnum">
                      {fmtCell(c.v, bench.unit)}
                      {c.lab && <span className="ml-0.5 text-[12px] font-normal text-ink-3">L</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState title={`No ${short} results among these models`} minHeight={140}>
            Pick another benchmark above, or widen the filters.
          </EmptyState>
        )}
      </div>
      {chunk && (
        <Button onClick={() => more(chunk.count)} className="w-full">
          {chunkLabel(chunk, null, asOf)}
        </Button>
      )}
      <p className="t-small m-0 text-ink-3">L = lab-reported; otherwise an independent run. Tap a model for every score and its sources.</p>
    </div>
  );
}
