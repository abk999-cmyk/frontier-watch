import type { ReactNode } from 'react';
import type { ChangeEvent, OverviewData } from '../../../shared/types.ts';
import { EmptyState, LabMark, Section } from '../../components/ne/index.ts';
import { openModel } from '../../lib/ui-state.ts';
import { changeSentence, KIND_LABEL, watchRow, when } from './copy.ts';

const linkCls = 'underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--ink-3)]';

/** Header link into another section ("Full log →"). */
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="hit t-small font-medium text-ink-2 hover:text-ink">
      {children}
    </a>
  );
}

/** "What changed" beside "Watch next": the latest dated events and the forecast dates coming up. */
export function Changes({ o }: { o: OverviewData }) {
  return (
    <div className="flex flex-wrap items-start gap-12">
      <Section id="changed" title="What changed" className="flex-[999_1_640px]" actions={<MoreLink href="#log">Full log →</MoreLink>}>
        {o.changes.length ? (
          <ol className="m-0 list-none p-0">
            {o.changes.map((c, i) => (
              <ChangeRow key={`${c.date}-${c.kind}-${i}`} c={c} asOf={o.asOf} />
            ))}
          </ol>
        ) : (
          <EmptyState title="No dated events yet">Run `npm run refresh` to rebuild overview.json.</EmptyState>
        )}
      </Section>
      <Section id="watch" title="Watch next" className="flex-[1_1_320px]" actions={<MoreLink href="#forecasts">Forecasts →</MoreLink>}>
        {o.watch.length ? (
          <ul className="m-0 list-none p-0">
            {o.watch.map((w) => {
              const r = watchRow(w);
              return (
                <li key={w.id} className="flex flex-col gap-1 border-t border-line py-4">
                  <span className="t-small text-ink-2">{r.label}</span>
                  <span className="t-subhead">{r.head}</span>
                  {r.note && <span className="t-small text-ink-3">{r.note}</span>}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No forecast dates">timelines data is missing from this build.</EmptyState>
        )}
      </Section>
    </div>
  );
}

function ChangeRow({ c, asOf }: { c: ChangeEvent; asOf: string }) {
  const date = when(c.date, asOf, c.precision);
  return (
    <li className="flex flex-col gap-0.5 border-t border-line py-3 md:grid md:grid-cols-[76px_120px_minmax(0,1fr)] md:items-baseline md:gap-4 md:py-4">
      <span className="t-small tnum text-ink-3 max-md:hidden">{date}</span>
      <span className="t-small flex items-center gap-1.5 text-ink-3 md:text-ink-2">
        <KindMark c={c} />
        <span>
          <span className="md:hidden">{date} · </span>
          {KIND_LABEL[c.kind]}
        </span>
      </span>
      <p className="m-0 text-pretty">
        <SentenceText c={c} />
      </p>
    </li>
  );
}

/** Lab mark (colour + shape) when the event has a lab; the countdown's own ring; else a quiet hollow dot. */
function KindMark({ c }: { c: ChangeEvent }) {
  if (c.kind === 'countdown')
    return (
      <svg aria-hidden viewBox="0 0 10 10" className="h-[0.8em] w-[0.8em] shrink-0">
        <circle cx="5" cy="5" r="4" fill="none" stroke="var(--signal)" strokeWidth="1.4" />
        <circle cx="5" cy="5" r="1.8" fill="var(--signal)" />
      </svg>
    );
  if (c.labGroup) return <LabMark group={c.labGroup} />;
  return (
    <svg aria-hidden viewBox="0 0 10 10" className="h-[0.75em] w-[0.75em] shrink-0">
      <circle cx="5" cy="5" r="3.6" fill="none" stroke="var(--ink-3)" strokeWidth="1.4" />
    </svg>
  );
}

function SentenceText({ c }: { c: ChangeEvent }) {
  const s = changeSentence(c);
  const target = (text: string, bold: boolean) => {
    const cls = `hit ${bold ? 'font-semibold' : ''} text-ink ${linkCls}`;
    if (c.modelId)
      return (
        <button type="button" onClick={() => openModel(c.modelId!)} className={`inline text-left ${cls}`}>
          {text}
        </button>
      );
    if (c.url)
      return (
        <a href={c.url} target="_blank" rel="noreferrer" className={cls}>
          {text}
        </a>
      );
    if (c.kind === 'forecast')
      return (
        <a href="#forecasts" className={cls}>
          {text}
        </a>
      );
    return <span className={bold ? 'font-semibold' : ''}>{text}</span>;
  };
  return (
    <>
      {s.pre}
      {s.bold != null ? target(s.bold, true) : s.main != null ? target(s.main, false) : null}
      {s.post}
      {s.detail && <span className="text-ink-2"> {s.detail}</span>}
    </>
  );
}
