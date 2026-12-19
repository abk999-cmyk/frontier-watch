import { Section } from '../../components/ne/index.ts';
import { setTab } from '../../lib/ui-state.ts';
import { SECTION_LABEL, SECTION_TAB, type Feed } from './types.ts';
import { displayUrl, Ext, fmtDay } from './ui.tsx';

/** One hairline row per live provider: what each endpoint feeds, its licence, and when it was last pulled. */
export function FeedsPanel({ feeds }: { feeds: Feed[] }) {
  const endpoints = feeds.reduce((n, f) => n + f.endpoints.length, 0);
  return (
    <Section
      id="src-feeds"
      title="Live feeds"
      lede={`${endpoints} endpoints from ${feeds.length} providers, re-fetched on every refresh. If a fetch fails, the last good copy stays; everything else here is curated by hand.`}
    >
      {feeds.length === 0 ? (
        <p className="t-small m-0 text-ink-3">No live feeds found. Check scripts/fetch/*.ts and run npm run build:refs.</p>
      ) : (
        <ul className="m-0 list-none border-t border-line-2 p-0">
          {feeds.map((f) => (
            <li key={f.id} className="grid grid-cols-1 gap-x-12 gap-y-4 border-b border-line py-6 last:border-b-0 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="t-small text-ink-3">{f.org}</span>
                <Ext href={f.homepage} className="font-semibold text-ink">
                  {f.name}
                </Ext>
                <span className="t-small text-ink-2">
                  {f.licenseUrl ? <Ext href={f.licenseUrl}>{f.license}</Ext> : f.license} · fetched {fmtDay(f.lastFetched)}
                </span>
                <span className="t-mono break-all text-ink-3">{f.fetcher}</span>
                {f.note && <p className="t-small m-0 mt-1 text-ink-3">{f.note}</p>}
              </div>
              <ul className="m-0 flex min-w-0 list-none flex-col gap-4 p-0">
                {f.endpoints.map((e) => (
                  <li key={e.url} className="flex min-w-0 flex-col gap-1">
                    <span className="t-small font-medium text-ink">
                      {e.label} <span className="t-mono font-normal text-ink-3">{e.format}</span>
                    </span>
                    <a href={e.url} target="_blank" rel="noreferrer noopener" className="hit t-mono break-all text-ink-3 no-underline hover:text-ink">
                      {displayUrl(e.url)} ↗
                    </a>
                    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                      {e.powers.map((p, i) => (
                        <li key={i} className="t-small text-ink-2">
                          <button type="button" onClick={() => setTab(SECTION_TAB[p.section])} className="hit mr-1.5 font-medium text-ink hover:underline hover:decoration-line-2 hover:underline-offset-2">
                            {SECTION_LABEL[p.section]}
                          </button>
                          {p.what}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
