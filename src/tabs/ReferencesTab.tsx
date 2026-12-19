import { useEffect, useMemo, useRef, useState } from 'react';
import { MoreOnPhone, Page, PageHeader } from '../components/ne/index.ts';
import { ErrorBoundary } from '../components/ui/basic.tsx';
import { CitePanel } from './references/CitePanel.tsx';
import { FeedsPanel } from './references/FeedsPanel.tsx';
import { fromQuery, prepare, toQuery, type RefFilter } from './references/filter.ts';
import { RefList } from './references/RefList.tsx';
import { fmtDay, useRefs } from './references/ui.tsx';

// Sources: "Where does each number come from?" A search-first utility page (⌘K lands here with
// the search focused), then the live feeds and the attribution text.

/** Filters survive reloads and can be linked to: #sources?host=arxiv.org&kind=paper (old #references links redirect). */
const readHashQuery = () => (typeof location === 'undefined' ? '' : (location.hash.split('?')[1] ?? ''));
const hashOf = (f: RefFilter) => {
  const qs = toQuery(f);
  return `#sources${qs ? `?${qs}` : ''}`;
};

export default function ReferencesTab() {
  const data = useRefs();
  const items = useMemo(() => prepare(data.refs ?? []), [data.refs]);
  const [filter, setFilter] = useState<RefFilter>(() => fromQuery(readHashQuery()));

  useEffect(() => {
    if (!location.hash.startsWith('#sources')) return;
    const next = hashOf(filter);
    if (location.hash !== next) history.replaceState(history.state, '', next);
  }, [filter]);

  // Back/Forward, an edited hash, or the Sources link while already here (setTab sends a
  // hashchange): read the filters from the URL again. ⌘K while here leaves the URL alone (the
  // shell skips it) and RefList focuses the search box.
  const current = useRef(filter);
  current.current = filter;
  useEffect(() => {
    const onNav = () => {
      if (!location.hash.startsWith('#sources')) return;
      const next = fromQuery(readHashQuery());
      if (hashOf(next) !== hashOf(current.current)) setFilter(next);
    };
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => {
      window.removeEventListener('popstate', onNav);
      window.removeEventListener('hashchange', onNav);
    };
  }, []);

  const s = data.stats;
  const latestFetch = data.feeds.map((f) => f.lastFetched ?? '').sort().at(-1);
  const rows = s.scoreRows.independent + s.scoreRows.lab;
  const indepPct = rows ? Math.round((s.scoreRows.independent / rows) * 100) : 0;

  return (
    <Page>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Sources"
          lede={
            <>
              Where every number comes from: {s.total.toLocaleString()} sources on {s.hosts.toLocaleString()} domains, cited {s.citations.toLocaleString()} times.
              {rows > 0 && ` Independent measurements are kept apart from lab-reported ones (${indepPct}% of score rows are independent).`} {data.feeds.length} live feeds were last fetched{' '}
              {fmtDay(latestFetch)}; everything else is curated with a primary source per fact.
            </>
          }
        />
        <ErrorBoundary label="Source list">
          <RefList items={items} filter={filter} setFilter={setFilter} />
        </ErrorBoundary>
      </div>
      {/* Phones: the list is the page; the feeds and the citation text fold behind a row each. */}
      <ErrorBoundary label="Live feeds">
        <MoreOnPhone title="Live feeds" sub={`${data.feeds.length} providers, last fetched ${fmtDay(latestFetch)}`}>
          <FeedsPanel feeds={data.feeds} />
        </MoreOnPhone>
      </ErrorBoundary>
      <ErrorBoundary label="Citations">
        <MoreOnPhone title="Cite this data" sub="Attribution text for the republished datasets">
          <CitePanel citations={data.citations} generatedAt={data.generatedAt} />
        </MoreOnPhone>
      </ErrorBoundary>
    </Page>
  );
}
