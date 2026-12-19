import type { ReactNode } from 'react';
import { Sheet } from '../../components/ne/index.ts';
import { dayMonthYear } from '../../lib/format.ts';
import { linkedProxies } from './filters.ts';
import { fmtLag, type ProxyLag } from './lag.ts';
import { fmtClaim, fmtScenarioDate, hostOf, metricLabel, proxyLabel } from './text.ts';
import type { Branch, Milestone, Proxy } from './types.ts';
import { effectiveStatus, ExtLink, StatusText } from './ui.tsx';

export type Selection = { kind: 'm' | 'p'; id: string };

const BRANCH_LABEL: Record<Branch, string> = { shared: 'Shared timeline', race: 'Race ending', slowdown: 'Slowdown ending' };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-t-0 first:pt-0">
      <h3 className="t-small m-0 mb-1.5 font-medium text-ink">{title}</h3>
      <div className="t-small text-ink-2">{children}</div>
    </section>
  );
}

const lagWords = (l: ProxyLag) =>
  l.kind === 'projected' ? 'projected' : l.kind === 'lower-bound' ? 'not reached yet, so the lag keeps growing' : l.kind === 'excluded' ? `not counted (${l.reason})` : l.months! < 0 ? 'ahead of the scenario' : 'behind the scenario';

/** One sheet for both kinds of detail: a scenario milestone or a measurable proxy. */
export function DetailSheet({ sel, onClose, onOpen, milestones, proxies, lags, now }: { sel: Selection | null; onClose: () => void; onOpen: (s: Selection) => void; milestones: Milestone[]; proxies: Proxy[]; lags: ProxyLag[]; now: string }) {
  const m = sel?.kind === 'm' ? milestones.find((x) => x.id === sel.id) : undefined;
  const pi = sel?.kind === 'p' ? proxies.findIndex((x) => x.id === sel.id) : -1;
  const p = pi >= 0 ? proxies[pi] : undefined;
  const l = pi >= 0 ? lags[pi] : undefined;
  const linked = m ? linkedProxies(m, proxies).map((x) => ({ x, l: lags[proxies.indexOf(x)] })) : [];
  const ref = p?.scenarioRef ? milestones.find((x) => x.id === p.scenarioRef) : undefined;

  return (
    <Sheet
      open={!!(m || p)}
      onClose={onClose}
      width={520}
      eyebrow={m ? `${BRANCH_LABEL[m.branch]} · ${fmtScenarioDate(m.date, m.datePrecision)}` : p ? `Proxy${p.weight < 1 ? ' · counts half' : ''}` : undefined}
      title={m?.title ?? (p ? proxyLabel(p.name) : undefined)}
    >
      {m && (
        <div className="flex flex-col pb-4">
          <Block title="Grade">
            <StatusText status={effectiveStatus(m, now)} />
            {m.statusNote && <p className="m-0 mt-1.5">{m.statusNote}</p>}
            {m.evidenceUrl && (
              <p className="m-0 mt-1.5">
                Evidence: <ExtLink href={m.evidenceUrl} />
              </p>
            )}
          </Block>
          {m.summary && (
            <Block title="What the scenario says">
              <p className="m-0">{m.summary}</p>
            </Block>
          )}
          {!!m.claims?.length && (
            <Block title="Numbers in the scenario">
              <table className="w-full">
                <tbody>
                  {m.claims.map((c, i) => (
                    <tr key={i} className="border-t border-line-soft align-top first:border-t-0">
                      <td className="py-1.5 pr-3 text-ink-3">{metricLabel(c.metric)}</td>
                      <td className="tnum whitespace-nowrap py-1.5 pr-3 text-right font-medium text-ink">{fmtClaim(c.metric, c.value)}</td>
                      <td className="py-1.5 text-ink-3">{c.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Block>
          )}
          {linked.length > 0 && (
            <Block title="Measured by">
              <ul className="m-0 list-none p-0">
                {linked.map(({ x, l: ll }) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => onOpen({ kind: 'p', id: x.id })} className="-mx-2 flex min-h-11 w-[calc(100%+16px)] items-center justify-between gap-3 rounded-[8px] px-2 text-left hover:bg-[var(--hover)]">
                      <span className="text-ink">{proxyLabel(x.name)}</span>
                      <span className="tnum shrink-0 text-ink-2">{fmtLag(ll?.months ?? null, ll?.atLeast)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </div>
      )}
      {p && l && (
        <div className="flex flex-col pb-4">
          <div className="flex flex-col gap-1 pb-4">
            <span className="t-vital text-ink">{fmtLag(l.months, l.atLeast)}</span>
            <span className="t-small text-ink-3">{lagWords(l)}</span>
          </div>
          <Block title="Dates">
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
              <dt className="text-ink-3">AI 2027 said</dt>
              <dd className="tnum m-0 text-ink">{dayMonthYear(p.scenarioDate)}</dd>
              {p.realityDate && (
                <>
                  <dt className="text-ink-3">Reality</dt>
                  <dd className="tnum m-0 text-ink">{dayMonthYear(p.realityDate)}</dd>
                </>
              )}
              {p.projectedDate && (
                <>
                  <dt className="text-ink-3">Projected</dt>
                  <dd className="tnum m-0 text-ink">{dayMonthYear(p.projectedDate)}</dd>
                </>
              )}
              {ref && (
                <>
                  <dt className="text-ink-3">Scenario section</dt>
                  <dd className="m-0">
                    <button type="button" className="text-left text-ink underline decoration-line-2 underline-offset-2" onClick={() => onOpen({ kind: 'm', id: ref.id })}>
                      {ref.title}
                    </button>
                  </dd>
                </>
              )}
            </dl>
          </Block>
          {p.realityRef && (
            <Block title="What happened">
              <p className="m-0">{p.realityRef}</p>
            </Block>
          )}
          {p.projectionNote && (
            <Block title="Projection">
              <p className="m-0">{p.projectionNote}</p>
            </Block>
          )}
          {p.note && (
            <Block title="Caveats">
              <p className="m-0">{p.note}</p>
            </Block>
          )}
          {!!p.sources?.length && (
            <Block title="Sources">
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {p.sources.map((s) => (
                  <li key={s} className="min-w-0 truncate">
                    <ExtLink href={s} className="text-ink">
                      {hostOf(s)}
                    </ExtLink>{' '}
                    <span className="text-ink-3">{s.replace(/^https?:\/\/[^/]+/, '')}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </div>
      )}
    </Sheet>
  );
}
