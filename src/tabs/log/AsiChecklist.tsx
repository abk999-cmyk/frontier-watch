import { useMemo, useState } from 'react';
import type { AsiItem, AsiStatus } from '../../../shared/types.ts';
import { AsiMark, Tag } from '../../components/ne/index.ts';
import { ASI_STATUS, ASI_STATUS_ORDER } from '../../lib/asi.ts';
import { hostOf } from '../../lib/filters.ts';
import { dayMonthYear } from '../../lib/format.ts';
import { asiScore } from './asiStatus.ts';
import { PHASE_LABEL } from './feedModel.ts';

const wideScreen = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 768px)').matches;

/**
 * Alan's 50 ASI indicators as a compact list grouped by phase: a status mark (form + colour, the
 * shared mapping of src/lib/asi.ts, as on Now's ring) and the status word on every row. A row toggles the feed's indicator filter (its
 * evidence). Phases start open on desktop and collapsed on phones to keep the page short.
 * `asOf` replays the statuses to the date filter's upper end.
 */
export function AsiChecklist({ items, statuses, asOf, selected, onPick, evidence }: { items: AsiItem[]; statuses: Map<number, AsiStatus>; asOf: string | null; selected: string[]; onPick: (id: string) => void; evidence: Map<number, number> }) {
  const [open, setOpen] = useState<Record<number, boolean>>(() => {
    const w = wideScreen();
    return { 1: w, 2: w, 3: w };
  });
  const phases = useMemo(
    () =>
      ([1, 2, 3] as const).map((p) => {
        const its = items.filter((i) => i.phase === p).sort((a, b) => a.id - b.id);
        const c = { achieved: 0, partial: 0, none: 0 } as Record<AsiStatus, number>;
        for (const i of its) c[statuses.get(i.id) ?? i.status]++;
        return { p, its, c };
      }),
    [items, statuses],
  );
  const total = { achieved: 0, partial: 0, none: 0 } as Record<AsiStatus, number>;
  for (const s of statuses.values()) total[s]++;
  const sel = new Set(selected);

  if (!items.length) return <p className="t-small m-0 text-ink-3">The ASI checklist is missing from alan.json. Run `npm run refresh`.</p>;

  return (
    <div className="flex flex-col">
      <p className="t-small m-0 pb-3 text-ink-2">
        {asOf && <span className="text-ink">As of {dayMonthYear(asOf)}: </span>}
        {ASI_STATUS_ORDER.map((s, i) => (
          <span key={s} className="whitespace-nowrap">
            {i > 0 && ' · '}
            <AsiMark status={s} className="mr-1 align-[-1px]" />
            <span className="text-ink tnum">{total[s]}</span> {ASI_STATUS[s].word}
          </span>
        ))}
      </p>
      {phases.map(({ p, its, c }) => (
        <div key={p} className="border-t border-line">
          <button type="button" aria-expanded={open[p]} onClick={() => setOpen((o) => ({ ...o, [p]: !o[p] }))} className="flex min-h-11 w-full items-center gap-3 py-2 text-left">
            <span className="t-small min-w-0 flex-1 font-medium text-ink">
              {p} · {PHASE_LABEL[p]}
            </span>
            <span className="t-small shrink-0 text-ink-3 tnum">
              {c.achieved} achieved · {c.partial} partial
            </span>
            <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className={`shrink-0 text-ink-3 transition-transform duration-150 ${open[p] ? 'rotate-180' : ''}`}>
              <path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {open[p] && (
            <ul className="m-0 list-none p-0 pb-3">
              {its.map((i) => {
                const st = statuses.get(i.id) ?? i.status;
                const s = ASI_STATUS[st];
                const on = sel.has(String(i.id));
                const n = evidence.get(i.id) ?? 0;
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => onPick(String(i.id))}
                      title={`${i.label}. ${n} ${n === 1 ? 'entry' : 'entries'} of evidence in the log.`}
                      className={`-mx-2 flex min-h-11 w-[calc(100%+16px)] items-center gap-2.5 rounded-[6px] px-2 text-left transition-colors duration-150 md:min-h-9 ${on ? 'bg-line' : 'hover:bg-[var(--hover)]'}`}
                    >
                      <span aria-hidden className="flex w-3 shrink-0 justify-center text-[13px] leading-4">
                        <AsiMark status={st} />
                      </span>
                      <span className="t-mono w-5 shrink-0 text-right text-ink-3 tnum">{i.id}</span>
                      <span className="t-small min-w-0 flex-1 truncate text-ink">{i.keyword || i.label}</span>
                      <span className="t-small shrink-0 text-ink-3">{s.word}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
      <p className="t-small m-0 border-t border-line pt-3 text-ink-3">
        Score {asiScore(statuses).toFixed(0)}%: achieved counts 1, partial ½, out of 50. Our calculation; Alan publishes the counts only.
      </p>
    </div>
  );
}

/** The selected indicator, above the feed when the feed is filtered to exactly one. */
export function IndicatorNote({ item, status, count }: { item: AsiItem; status: AsiStatus; count: number }) {
  const s = ASI_STATUS[status];
  return (
    <div className="flex flex-col gap-2 border-b border-line pb-4">
      <p className="t-small m-0 text-ink-3">
        ASI indicator {item.id} · phase {item.phase}, {PHASE_LABEL[item.phase]}
        {item.type ? ` · ${item.type}` : ''}
      </p>
      <h2 className="t-subhead m-0 text-ink">{item.label}</h2>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Tag>
          <AsiMark status={status} label={s.word} className="gap-1" />
        </Tag>
        <span className="t-small text-ink-3">
          {count} {count === 1 ? 'entry' : 'entries'} of evidence
          {item.lastUpdated ? ` · last updated ${item.lastUpdated}` : ''}
        </span>
      </div>
      {item.notes && <p className="t-small m-0 max-w-[72ch] text-ink-2">{item.notes}</p>}
      {item.links.length > 0 && (
        <ul className="t-small m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
          {item.links.slice(0, 6).map((u) => (
            <li key={u} className="min-w-0 max-w-full">
              <a href={u} target="_blank" rel="noreferrer" title={u} className="inline-flex max-w-full gap-1 text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
                <span className="truncate">{hostOf(u) || u}</span>
                <span aria-hidden className="text-ink-3">
                  ↗
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
