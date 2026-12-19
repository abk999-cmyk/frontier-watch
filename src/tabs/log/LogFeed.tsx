import { memo, useId, useState, type ReactNode } from 'react';
import { AsiMark, GlyphMark, LabMark, Tag } from '../../components/ne/index.ts';
import { ASI_STATUS } from '../../lib/asi.ts';
import { highlightParts } from '../../lib/filters.ts';
import { monthYear } from '../../lib/format.ts';
import { LAB_META, labVar } from '../../lib/labs.ts';
import { TIER_NAMES } from './discoveriesModel.ts';
import { groupByMonth, LAB_BY_KEY, type IndicatorRef } from './feedModel.ts';
import { KIND_LABEL, logDate, monthLong, type IndKey, type ListKey, type LogEntry } from './logModel.ts';
import { useWide } from './useWide.ts';
import { AUTONOMY_META, DOMAIN_LABEL, VERIF_META } from './meta.ts';

/** Row actions that narrow the feed (indicator, lab, field…): toggles that value's filter. */
export type OnFilter = (key: ListKey | IndKey, value: string) => void;

/**
 * The feed: hairline rows on the ground, grouped under month headers when sorted by date.
 * Each row is date · kind (+ lab marks) · title with a one-line summary; a tap expands it in
 * place (full summary, grades, indicators, links). Expanded content is only rendered on
 * demand, so the DOM stays small however long the list is.
 */
export function LogFeed({ entries, grouped, q, counts, nowId, onFilter }: { entries: LogEntry[]; grouped: boolean; q: string; counts: Map<string, { n: number; moved: number }>; nowId: string | null; onFilter: OnFilter }) {
  if (!grouped) {
    return (
      <ol className="m-0 list-none border-b border-line p-0">
        {entries.map((e) => (
          <LogRow key={e.id} e={e} q={q} withYear now={e.id === nowId} onFilter={onFilter} />
        ))}
      </ol>
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {groupByMonth(entries).map((g) => {
        const c = counts.get(g.month);
        const n = c?.n ?? g.entries.length;
        return (
          <section key={g.month || 'undated'} aria-label={monthLong(g.month)}>
            <h2 className="t-small m-0 flex items-baseline justify-between gap-3 pb-2 font-medium text-ink">
              {monthLong(g.month)}
              <span className="font-normal text-ink-3 tnum">
                {n} {n === 1 ? 'entry' : 'entries'}
                {c?.moved ? ` · ${c.moved} moved the needle` : ''}
              </span>
            </h2>
            <ol className="m-0 list-none border-b border-line p-0">
              {g.entries.map((e) => (
                <LogRow key={e.id} e={e} q={q} withYear={false} now={e.id === nowId} onFilter={onFilter} />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/* ───────────────────────────── row ───────────────────────────── */

const LogRow = memo(function LogRow({ e, q, withYear, now, onFilter }: { e: LogEntry; q: string; withYear: boolean; now: boolean; onFilter: OnFilter }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wide = useWide();
  const date = logDate(e, withYear);
  const kind = KIND_LABEL[e.kind];
  const also = e.kinds.filter((k) => k !== e.kind).map((k) => KIND_LABEL[k]);
  return (
    <li className="border-t border-line [contain-intrinsic-size:auto_152px] md:[contain-intrinsic-size:auto_128px] [content-visibility:auto]">
      <article className="grid grid-cols-1 gap-x-4 py-3 md:grid-cols-[76px_136px_minmax(0,1fr)] md:py-4">
        {/* Desktop: date and kind columns. Phones: one meta line above the title. Only one is rendered. */}
        {wide && (
          <>
            <div className="t-small text-ink-3 tnum">{date}</div>
            <div className="t-small text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <Marks e={e} now={now} />
                {kind}
              </span>
              {also.length > 0 && <span className="block text-ink-3">+ {also.join(', ')}</span>}
            </div>
          </>
        )}
        <div className="min-w-0">
          <button type="button" aria-expanded={open} aria-controls={open && e.summary ? id : undefined} onClick={() => setOpen((o) => !o)} className="group flex w-full items-start gap-3 text-left">
            <span className="min-w-0 flex-1">
              {!wide && (
                <span className="t-small mb-1 flex flex-wrap items-center gap-x-1.5 text-ink-3">
                  <Marks e={e} now={now} />
                  <span className="tnum">{date}</span> · {kind}
                  {also.length > 0 && ` + ${also.join(', ')}`}
                </span>
              )}
              <span className="t-body block font-medium text-ink decoration-line-2 underline-offset-[3px] group-hover:underline">
                <Hl text={e.title} q={q} />
              </span>
              {!open && e.summary && (
                <span className="t-small mt-0.5 block truncate text-ink-2">
                  <Hl text={e.summary} q={q} />
                </span>
              )}
            </span>
            <Chevron open={open} />
          </button>
          {open && e.summary && (
            <p id={id} className="t-small m-0 mt-1 max-w-[72ch] whitespace-pre-line text-ink-2">
              <Hl text={e.summary} q={q} />
            </p>
          )}
          <Tags e={e} now={now} open={open} wide={wide} />
          {open && <Details e={e} q={q} onFilter={onFilter} />}
        </div>
      </article>
    </li>
  );
});

/* ───────────────────────────── marks + tags ───────────────────────────── */

/** Kind mark (the countdown ring; lime only for today's reading) plus colour-and-shape lab marks. */
function Marks({ e, now }: { e: LogEntry; now: boolean }) {
  if (e.kind !== 'countdown' && !e.groups.length) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {e.kind === 'countdown' && <CountdownMark now={now} />}
      {e.groups.slice(0, 3).map((g) => (
        <LabMark key={g} group={g} />
      ))}
    </span>
  );
}

function CountdownMark({ now }: { now: boolean }) {
  const c = now ? 'var(--signal)' : 'var(--ink-3)';
  return (
    <svg aria-hidden viewBox="0 0 10 10" className="inline-block h-[0.75em] w-[0.75em] shrink-0">
      <circle cx="5" cy="5" r="4.2" fill="none" stroke={c} strokeWidth="1.3" />
      <circle cx="5" cy="5" r="1.9" fill={c} />
    </svg>
  );
}

function Tags({ e, now, open, wide }: { e: LogEntry; now: boolean; open: boolean; wide: boolean }) {
  const d = e.disc;
  const out: ReactNode[] = [];
  if (e.kind === 'countdown' && e.pct !== null) out.push(<CountdownTag key="pct" e={e} now={now} />);
  if (d?.significance != null) out.push(<SigTag key="sig" s={d.significance} />);
  if (d?.verification) {
    const v = VERIF_META[d.verification];
    out.push(
      <span key="ver" title={v.hint}>
        <Tag tone={v.tone}>{v.label}</Tag>
      </span>,
    );
  }
  // Expanded rows list every indicator as a filter button below, so the tags skip them.
  if (!open) {
    e.indicators.slice(0, 2).forEach((i) => out.push(<IndicatorTag key={`i${i.id}`} i={i} />));
    if (e.indicators.length > 2) out.push(<Tag key="more">+{e.indicators.length - 2} indicators</Tag>);
  }
  if (wide && d && (d.field || d.domain)) {
    out.push(
      <span key="field" className="text-[12px] leading-4 text-ink-3">
        {[d.domain ? DOMAIN_LABEL[d.domain] : null, d.field].filter(Boolean).join(' · ')}
      </span>,
    );
  }
  if (!out.length) return null;
  return <div className="mt-2 flex flex-wrap items-center gap-1.5">{out}</div>;
}

function CountdownTag({ e, now }: { e: LogEntry; now: boolean }) {
  const dot = now ? <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> : null;
  if (e.delta === null)
    return (
      <Tag>
        {dot}first reading · {e.pct}%
      </Tag>
    );
  if (e.delta > 0)
    return (
      <Tag>
        {dot}
        <span className="text-ink">
          <span aria-hidden>▲</span> {e.prevPct} → {e.pct}%<span className="sr-only">, up {e.delta} points</span>
        </span>
      </Tag>
    );
  if (e.delta < 0)
    return (
      <Tag>
        {dot}
        <span className="text-ink">
          <span aria-hidden>▼</span> {e.prevPct} → {e.pct}%<span className="sr-only">, down {-e.delta} points</span>
        </span>
      </Tag>
    );
  return (
    <Tag>
      {dot}held at {e.pct}%
    </Tag>
  );
}

/** Significance 0–5: five small bars (ink up to the grade) and the tier's name. */
function SigTag({ s }: { s: number }) {
  const n = Math.max(0, Math.min(5, Math.round(s)));
  return (
    <span title={`Significance ${s} of 5: ${TIER_NAMES[n]}`}>
      <Tag>
        <svg role="img" aria-label={`Significance ${s} of 5:`} viewBox="0 0 23 12" className="h-3 w-[23px] shrink-0">
          <path className="fill-ink" d={SIG_BARS.slice(0, n).join('')} />
          <path className="fill-line-2" d={SIG_BARS.slice(n).join('')} />
        </svg>
        {TIER_NAMES[n]}
      </Tag>
    </span>
  );
}
/** Five rising bars, 3 units wide with 2 between, as path segments (one SVG, two paths). */
const SIG_BARS = [1, 2, 3, 4, 5].map((i) => `M${(i - 1) * 5} 12V${(10 - i * 1.8).toFixed(1)}h3V12Z`);

const CHANGE: Record<string, string> = { first: 'first evidence', achieved: 'now achieved' };

function IndicatorTag({ i }: { i: IndicatorRef }) {
  const s = ASI_STATUS[i.status];
  return (
    <span title={`ASI indicator ${i.id}: ${i.label} (${s.word})`} className="min-w-0 max-w-full">
      <Tag className="max-w-full">
        <AsiMark status={i.status} />
        <span className="sr-only">{s.word}:</span>
        <span className="min-w-0 truncate">
          #{i.id} {i.keyword}
        </span>
        {i.change && <span className="text-ink">· {CHANGE[i.change]}</span>}
      </Tag>
    </span>
  );
}

/* ───────────────────────────── expanded ───────────────────────────── */

// Touch: every control in an expanded row answers to a 44px hit box (`hit`), and the wrapped
// lists that hold them open up (gap-y-6) so neighbouring boxes don't overlap.
const quietBtn = 'hit text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink';

function Details({ e, q, onFilter }: { e: LogEntry; q: string; onFilter: OnFilter }) {
  const d = e.disc;
  const meta: [string, ReactNode][] = [];
  if (d) {
    if (d.field) {
      meta.push([
        'Field',
        <button type="button" className={quietBtn} onClick={() => onFilter('fields', d.field!)}>
          {d.field}
        </button>,
      ]);
    }
    if (d.orgs.length)
      meta.push([
        d.orgs.length > 1 ? 'Orgs' : 'Org',
        <span className="inline-flex flex-wrap gap-x-3 pointer-coarse:gap-y-6">
          {d.orgs.map((o) => (
            <button key={o} type="button" className={quietBtn} onClick={() => onFilter('orgs', o)}>
              <Hl text={o} q={q} />
            </button>
          ))}
        </span>,
      ]);
    if (d.models.length) meta.push(['Model', <span className="text-ink-2">{d.models.join(', ')}</span>]);
    if (d.autonomy) meta.push(['Autonomy', <span className="text-ink-2" title={AUTONOMY_META[d.autonomy].hint}>{AUTONOMY_META[d.autonomy].label}</span>]);
    if (d.problem)
      meta.push([
        'Problem',
        <button type="button" className={quietBtn} onClick={() => onFilter('problems', d.problem!)}>
          {d.problem}
        </button>,
      ]);
    if (d.tags.length)
      meta.push([
        'Tags',
        <span className="inline-flex flex-wrap gap-x-3 pointer-coarse:gap-y-6">
          {d.tags.map((t) => (
            <button key={t} type="button" className={quietBtn} onClick={() => onFilter('tags', t)}>
              #{t}
            </button>
          ))}
        </span>,
      ]);
  }
  const otherLabs = e.labs.map((k) => LAB_BY_KEY.get(k)).filter((x) => !!x);
  return (
    <div className="mt-3 flex flex-col gap-3 pointer-coarse:gap-6">
      {meta.length > 0 && (
        <dl className="t-small m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 pointer-coarse:gap-y-6">
          {meta.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="m-0 min-w-0">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {e.alanLog && (
        <p className="t-small m-0 text-ink-3">
          Also in Alan’s ASI evidence log, {monthYear(e.alanLog.date)}: <span className="text-ink-2">{e.alanLog.title}</span>
        </p>
      )}
      {d && d.alan.length > 0 && (
        <p className="t-small m-0 text-ink-3">
          In Alan’s discoveries list:{' '}
          {d.alan.map((r, i) => (
            <span key={r.n} className="text-ink-2">
              {i > 0 && '; '}#{r.n} {r.discovery}
              {r.model ? ` (${r.model}${r.org ? `, ${r.org}` : ''})` : ''}
            </span>
          ))}
        </p>
      )}
      {e.indicators.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-4">
          <span className="t-small mr-1 text-ink-3">ASI indicators</span>
          {e.indicators.map((i) => (
            <button key={i.id} type="button" onClick={() => onFilter('indicators', String(i.id))} title={`Show all evidence for indicator ${i.id}`} className="hit inline-flex h-7 max-w-full items-center gap-1 rounded-[6px] border border-line-2 px-2 text-[12px] leading-4 text-ink-2 hover:text-ink">
              <AsiMark status={i.status} />
              <span className="sr-only">{ASI_STATUS[i.status].word}:</span>
              <span className="truncate">
                #{i.id} {i.keyword}
              </span>
              {i.change && <span className="text-ink">· {CHANGE[i.change]}</span>}
            </button>
          ))}
        </div>
      )}
      {otherLabs.length > 0 && (
        <div className="t-small flex flex-wrap items-center gap-x-3 gap-y-1 pointer-coarse:gap-y-6">
          <span className="text-ink-3">Labs</span>
          {otherLabs.map((l) => (
            <button key={l!.key} type="button" onClick={() => onFilter('labs', l!.key)} title={`Only entries naming ${l!.label}`} className={`inline-flex items-center gap-1.5 ${quietBtn}`}>
              {l!.group !== 'other' && <GlyphMark glyph={LAB_META[l!.group].glyph} color={labVar(l!.group)} />}
              {l!.label}
            </button>
          ))}
        </div>
      )}
      {e.links.length > 0 && (
        <ul className="t-small m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 pointer-coarse:gap-y-6">
          {e.links.map((l, i) => (
            <li key={`${l.url}-${i}`} className="min-w-0 max-w-full">
              <a href={l.url} target="_blank" rel="noreferrer" title={l.url} className="hit inline-flex max-w-full items-baseline gap-1.5 text-ink-2 hover:text-ink">
                {l.host && <span className="shrink-0 text-ink-3">{l.host}</span>}
                <span className="min-w-0 truncate underline decoration-line-2 underline-offset-2">{l.label}</span>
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

/* ───────────────────────────── bits ───────────────────────────── */

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className={`mt-1.5 shrink-0 text-ink-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}>
      <path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Search hits, marked with a quiet line fill (not the signal colour). */
function Hl({ text, q }: { text: string; q: string }) {
  if (!q.trim() || !text) return <>{text}</>;
  return (
    <>
      {highlightParts(text, q).map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded-[2px] bg-line px-px text-ink">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}
