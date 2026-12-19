import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveFilters, MultiSelectList, RangePanel, SearchInput, type ActivePill, type Option } from '../../components/filters/Filters.tsx';
import { Button, EmptyState, FilterField, FiltersButton, FiltersSheet, SegmentedControl, TopBarSlot } from '../../components/ne/index.ts';
import { isRangeActive } from '../../lib/filters.ts';
import { setTab } from '../../lib/ui-state.ts';
import { applyFilter, EMPTY_FILTER, facet, groupItems, isFilterActive, pageGroups, sortItems, usesCap, type GroupKey, type Item, type RefFilter, type SortKey } from './filter.ts';
import { KIND_META, KINDS, SECTION_HINT, SECTION_LABEL, SECTION_TAB, SECTIONS, type Kind, type Origin, type Section } from './types.ts';
import { displayUrl, Hi } from './ui.tsx';

/** Rows before "Show more": 30 on phones (the list is the whole page there), 60 on desktop. */
const PAGE = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 767px)').matches ? 30 : 60;
/** Rows shown per group before its own "show all" (domains are many and small; sections are few and large). */
const PER_GROUP: Record<GroupKey, number> = { host: 8, section: 15, none: Infinity };
const NO_GROUPS: ReadonlySet<string> = new Set();
interface Paging {
  sig: string;
  n: number;
  groups: ReadonlySet<string>;
}
const ORIGIN_LABEL: Record<Origin, string> = { curated: 'Curated by hand (data/curated)', fetched: 'From a live feed' };
const fileGroup = (f: string) => (f.endsWith('.ts') ? 'Fetchers' : f.endsWith('.json') ? 'Fetched bundles' : 'Curated YAML');
const fmtUses = (n: number, cap: number) => (n >= cap ? `${cap}+` : String(n));

const PRESETS: { id: string; label: string; f: RefFilter }[] = [
  { id: 'live', label: 'From live feeds', f: { ...EMPTY_FILTER, origins: ['fetched'] } },
  { id: 'papers', label: 'Papers', f: { ...EMPTY_FILTER, kinds: ['paper'] } },
  { id: 'labs', label: 'Lab posts and model cards', f: { ...EMPTY_FILTER, kinds: ['lab'] } },
];
/** A preset is on when everything but the search box matches it. */
const presetOf = (f: RefFilter) => PRESETS.find((p) => JSON.stringify({ ...p.f, q: '' }) === JSON.stringify({ ...f, q: '' }))?.id ?? null;

interface Props {
  items: Item[];
  filter: RefFilter;
  setFilter: (f: RefFilter | ((f: RefFilter) => RefFilter)) => void;
}

/**
 * The search box is the page's front door: ⌘K lands here (the shell routes to Sources), so it
 * takes focus on arrival with a fine pointer (no keyboard popping up on phones), and ⌘K while
 * already here focuses and selects it. Esc in an empty box gives the keys back to the page.
 */
function useSearchFocus() {
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const focus = () => {
      const input = wrap.current?.querySelector('input');
      input?.focus({ preventScroll: true });
      input?.select();
    };
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) focus();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLInputElement;
    if (e.key === 'Escape' && t.tagName === 'INPUT' && !t.value) t.blur();
  };
  return { wrap, onKeyDown };
}

export function RefList({ items, filter, setFilter }: Props) {
  const [sort, setSort] = useState<SortKey>('used');
  const [group, setGroup] = useState<GroupKey>('host');
  const [sheet, setSheet] = useState(false);
  const search = useSearchFocus();
  const f = useDeferredValue(filter);
  const stale = f !== filter;

  const filtered = useMemo(() => applyFilter(items, f), [items, f]);
  const groups = useMemo(() => groupItems(sortItems(filtered, sort), group, sort, f.sections), [filtered, sort, group, f.sections]);

  // Paging (row budget + individually expanded groups) resets whenever the query changes:
  // keyed by a signature of the query instead of a reset effect.
  const sig = JSON.stringify([f, sort, group]);
  const [lim, setLim] = useState<Paging>({ sig, n: PAGE, groups: NO_GROUPS });
  const cur = lim.sig === sig ? lim : { sig, n: PAGE, groups: NO_GROUPS };
  const page = useMemo(() => pageGroups(groups, cur.n, PER_GROUP[group], cur.groups), [groups, cur.n, cur.groups, group]);

  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const toggleOpen = useCallback(
    (url: string) =>
      setOpen((s) => {
        const n = new Set(s);
        if (n.has(url)) n.delete(url);
        else n.add(url);
        return n;
      }),
    [],
  );

  // ── facet options (other filters applied); built only while the sheet is open ──
  const cap = useMemo(() => usesCap(items), [items]);
  const opts = useMemo(() => {
    if (!sheet) return null;
    const sec = facet(items, f, 'sections');
    const kin = facet(items, f, 'kinds');
    const hos = facet(items, f, 'hosts');
    const fil = facet(items, f, 'files');
    const ori = facet(items, f, 'origins');
    const allFiles = [...new Set(items.flatMap((i) => i.files))];
    const order = ['Curated YAML', 'Fetched bundles', 'Fetchers'];
    return {
      sections: SECTIONS.map((s): Option => ({ value: s, label: SECTION_LABEL[s], hint: undefined, count: sec.get(s) ?? 0 })),
      kinds: KINDS.map((k): Option => ({ value: k, label: KIND_META[k].label, count: kin.get(k) ?? 0 })),
      hosts: [...new Set([...hos.keys(), ...f.hosts])].sort((a, b) => (hos.get(b) ?? 0) - (hos.get(a) ?? 0) || a.localeCompare(b)).map((h): Option => ({ value: h, label: h, count: hos.get(h) ?? 0 })),
      files: allFiles
        .sort((a, b) => order.indexOf(fileGroup(a)) - order.indexOf(fileGroup(b)) || (fil.get(b) ?? 0) - (fil.get(a) ?? 0) || a.localeCompare(b))
        .map((x): Option => ({ value: x, label: x, count: fil.get(x) ?? 0, group: fileGroup(x) })),
      origins: (['curated', 'fetched'] as Origin[]).map((o): Option => ({ value: o, label: ORIGIN_LABEL[o], count: ori.get(o) ?? 0 })),
    };
  }, [items, f, sheet]);

  // ── active pills (each clears itself) ──
  const set = <K extends keyof RefFilter>(k: K, v: RefFilter[K]) => setFilter((x) => ({ ...x, [k]: v }));
  const pills: ActivePill[] = [];
  const listPills = <K extends 'sections' | 'kinds' | 'hosts' | 'files' | 'origins'>(k: K, name: string, fmt: (v: string) => string = (v) => v) => {
    for (const v of filter[k] as string[]) pills.push({ key: `${k}:${v}`, label: `${name}: ${fmt(v)}`, onClear: () => set(k, (filter[k] as string[]).filter((x) => x !== v) as RefFilter[K]) });
  };
  listPills('sections', 'Section', (v) => SECTION_LABEL[v as Section] ?? v);
  listPills('kinds', 'Kind', (v) => KIND_META[v as Kind]?.short ?? v);
  listPills('hosts', 'Domain');
  listPills('files', 'File');
  listPills('origins', 'Origin', (v) => (v === 'curated' ? 'curated' : 'live feed'));
  if (isRangeActive(filter.uses)) pills.push({ key: 'uses', label: `Cited ${fmtUses(filter.uses.min ?? 1, cap)}–${fmtUses(filter.uses.max ?? cap, cap)}×`, onClear: () => set('uses', {}) });
  const searchPill: ActivePill[] = filter.q.trim() ? [{ key: 'q', label: `“${filter.q.trim()}”`, onClear: () => set('q', '') }] : [];
  const clearAll = () => setFilter(EMPTY_FILTER);
  const preset = presetOf(filter);

  const filtersButton = (size: 'md' | 'sm') => <FiltersButton size={size} count={pills.length} onClick={() => setSheet(true)} expanded={sheet} />;

  return (
    <div id="ref-list" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div ref={search.wrap} onKeyDown={search.onKeyDown} className="min-w-0 flex-[1_1_320px] md:max-w-[560px]">
          <SearchInput value={filter.q} onChange={(q) => set('q', q)} placeholder={`Search ${items.length.toLocaleString()} sources: title, URL, domain or usage`} className="w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
          <span className="max-md:hidden">{filtersButton('md')}</span>
          <SegmentedControl
            label="Group by"
            value={group}
            onChange={setGroup}
            options={[
              { value: 'host', label: 'By domain' },
              { value: 'section', label: 'By section' },
              { value: 'none', label: 'Flat' },
            ]}
          />
        </div>
      </div>
      <TopBarSlot>{filtersButton('sm')}</TopBarSlot>
      <ActiveFilters pills={[...searchPill, ...pills]} onClearAll={clearAll} count={filtered.length} total={items.length} noun="sources" />

      {filtered.length === 0 ? (
        <EmptyState
          title="No sources match these filters"
          action={
            isFilterActive(filter) ? (
              <Button size="sm" onClick={clearAll}>
                Clear filters
              </Button>
            ) : undefined
          }
        >
          Try a shorter search, or widen the section, kind or domain filters.
        </EmptyState>
      ) : (
        <div className={`transition-opacity duration-150 ${stale ? 'opacity-60' : ''}`}>
          {page.groups.map((g) => (
            <section key={g.key} className="mb-8 min-w-0 last:mb-0">
              {group !== 'none' && (
                <GroupHeader
                  group={group}
                  label={g.label}
                  rows={g.total}
                  count={g.count}
                  onlyThis={group === 'host' && !(filter.hosts.length === 1 && filter.hosts[0] === g.key) ? () => set('hosts', [g.key]) : undefined}
                />
              )}
              <ul className="m-0 list-none p-0">
                {g.rows.map((r) => (
                  <Row key={r.url} r={r} q={f.q} open={open.has(r.url)} onToggle={toggleOpen} showHost={group !== 'host'} />
                ))}
              </ul>
              {g.rows.length < g.total && (
                <button
                  type="button"
                  onClick={() => setLim({ sig, n: cur.n + (g.total - g.rows.length), groups: new Set([...cur.groups, g.key]) })}
                  className="hit t-small mt-1 h-9 text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink"
                >
                  Show all {g.total.toLocaleString()} from {group === 'section' ? SECTION_LABEL[g.key as Section] : g.label}
                </button>
              )}
            </section>
          ))}
          <div className="t-small mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <span className="mr-auto text-ink-3">
              Showing <span className="tnum text-ink">{page.shown.toLocaleString()}</span> of <span className="tnum">{page.total.toLocaleString()}</span>
              {group !== 'none' && (
                <>
                  {' '}
                  in <span className="tnum">{page.groups.length.toLocaleString()}</span> of <span className="tnum">{groups.length.toLocaleString()}</span> groups
                </>
              )}
            </span>
            {page.more && (
              <>
                <Button size="sm" onClick={() => setLim({ sig, n: cur.n + PAGE, groups: cur.groups })}>
                  Show more
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setLim({ sig, n: page.total, groups: new Set(groups.map((x) => x.key)) })}>
                  Show all {page.total.toLocaleString()}
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      <FiltersSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Filter sources"
        presets={PRESETS}
        preset={preset}
        onPreset={(id) => setFilter((x) => (presetOf(x) === id ? { ...EMPTY_FILTER, q: x.q } : { ...PRESETS.find((p) => p.id === id)!.f, q: x.q }))}
        activeCount={pills.length}
        onClearAll={() => setFilter((x) => ({ ...EMPTY_FILTER, q: x.q }))}
        resultLabel={`Show ${filtered.length.toLocaleString()} sources`}
      >
        <FilterField label="Sort">
          <SegmentedControl
            label="Sort"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'used', label: 'Most cited' },
              { value: 'az', label: 'Title A–Z' },
              { value: 'host', label: 'Domain A–Z' },
            ]}
          />
        </FilterField>
        {opts && (
          <>
            <FilterField label="Domain" hint={`${opts.hosts.length.toLocaleString()} domains`}>
              <MultiSelectList options={opts.hosts} value={filter.hosts} onChange={(v) => set('hosts', v)} searchable autoFocus={false} />
            </FilterField>
            <FilterField label="Used on">
              <MultiSelectList options={opts.sections} value={filter.sections} onChange={(v) => set('sections', v as Section[])} autoFocus={false} />
            </FilterField>
            <FilterField label="Kind">
              <MultiSelectList options={opts.kinds} value={filter.kinds} onChange={(v) => set('kinds', v as Kind[])} autoFocus={false} />
            </FilterField>
            <FilterField label="Origin">
              <MultiSelectList options={opts.origins} value={filter.origins} onChange={(v) => set('origins', v as Origin[])} autoFocus={false} />
            </FilterField>
            <FilterField label="Times cited">
              <RangePanel domain={[1, cap]} value={filter.uses} onChange={(v) => set('uses', v)} format={(n) => fmtUses(n, cap)} />
            </FilterField>
            <FilterField label="File" hint="where the link is written down">
              <MultiSelectList options={opts.files} value={filter.files} onChange={(v) => set('files', v)} autoFocus={false} />
            </FilterField>
          </>
        )}
      </FiltersSheet>
    </div>
  );
}

function GroupHeader({ group, label, rows, count, onlyThis }: { group: GroupKey; label: string; rows: number; count: number; onlyThis?: () => void }) {
  const section = group === 'section' ? (label as Section) : null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line-2 pb-2.5">
      <h3 className="t-small m-0 font-semibold text-ink">{section ? SECTION_LABEL[section] : label}</h3>
      <span className="t-small text-ink-3">
        {section ? `${SECTION_HINT[section]} · ` : ''}
        {rows.toLocaleString()} source{rows === 1 ? '' : 's'} · {count.toLocaleString()} citation{count === 1 ? '' : 's'}
      </span>
      <span className="t-small ml-auto flex items-center gap-4 pointer-coarse:gap-6">
        {onlyThis && (
          <button type="button" onClick={onlyThis} className="hit text-ink-3 hover:text-ink">
            Only this domain
          </button>
        )}
        {group === 'host' && (
          <a href={`https://${label}`} target="_blank" rel="noreferrer noopener" className="hit text-ink-3 no-underline hover:text-ink">
            Visit ↗
          </a>
        )}
        {section && (
          <button type="button" onClick={() => setTab(SECTION_TAB[section])} className="hit text-ink-3 hover:text-ink">
            Open {SECTION_LABEL[section] === 'Model registry' ? 'Models' : SECTION_LABEL[section]} →
          </button>
        )}
      </span>
    </div>
  );
}

const USAGE_PREVIEW = 12;

const Row = memo(function Row({ r, q, open, onToggle, showHost }: { r: Item; q: string; open: boolean; onToggle: (url: string) => void; showHost: boolean }) {
  const [all, setAll] = useState(false);
  const bySection = SECTIONS.map((s) => {
    const us = r.usedIn.filter((u) => u.section === s);
    return { s, n: us.reduce((k, u) => k + (u.n ?? 1), 0) };
  }).filter((x) => x.n);
  const shown = all ? r.usedIn : r.usedIn.slice(0, USAGE_PREVIEW);
  const path = displayUrl(r.url).slice(r.host.length) || '/';
  const live = r.origins.includes('fetched');
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-line-soft py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        {/* Touch: the title link stretches over the title and meta lines (a 44px+ target in a
            two-line row); the uses toggle sits above it with its own 44px hit box. */}
        <div className="relative flex min-w-0 flex-col gap-1">
          <a href={r.url} target="_blank" rel="noreferrer noopener" className="line-clamp-2 font-medium text-ink no-underline hover:underline hover:decoration-line-2 hover:underline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:inset-0 pointer-coarse:after:content-['']">
            <Hi text={r.title} q={q} />
          </a>
          <div className="t-small flex min-w-0 flex-wrap items-center gap-x-2 text-ink-3">
            <span title={KIND_META[r.kind].hint}>{KIND_META[r.kind].short}</span>
            {live && (
              <span className="inline-flex items-center gap-1.5" title={r.origins.length > 1 ? 'Curated, and also found in a live feed' : 'Comes from a live feed'}>
                <span aria-hidden>·</span>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" />
                live
              </span>
            )}
            {/* Phones, grouped by domain and not searching: the path is secondary, and dropping it keeps rows to two lines. */}
            <span aria-hidden className={!showHost && !q.trim() ? 'max-sm:hidden' : ''}>·</span>
            <span className={`t-mono min-w-0 max-w-full truncate sm:max-w-[min(440px,50%)] ${!showHost && !q.trim() ? 'max-sm:hidden' : ''}`} title={r.url}>
              <Hi text={showHost ? displayUrl(r.url) : path} q={q} />
            </span>
            <span aria-hidden>·</span>
            <button type="button" aria-expanded={open} onClick={() => onToggle(r.url)} className="hit inline-flex min-h-6 items-center gap-1 text-ink-2 hover:text-ink">
              {bySection.map((x) => `${SECTION_LABEL[x.s]} ${x.n.toLocaleString()}`).join(' · ')}
              <span aria-hidden className={`inline-block transition-transform duration-150 ${open ? 'rotate-180' : ''}`}>
                ▾
              </span>
              <span className="sr-only">{open ? 'Hide uses' : 'Show uses'}</span>
            </button>
            {r.grouped && <span>· folded from {r.grouped.toLocaleString()} URLs</span>}
          </div>
        </div>
        {open && (
          <div className="mt-2 border-l-2 border-line pl-3">
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {shown.map((u, i) => (
                <li key={i} className="t-small grid grid-cols-1 gap-x-3 sm:grid-cols-[112px_minmax(0,1fr)]">
                  <span className="text-ink-3">{SECTION_LABEL[u.section]}</span>
                  <span className="min-w-0 text-ink-2">
                    <Hi text={u.context} q={q} />
                    {u.n ? <span className="tnum text-ink-3"> ×{u.n}</span> : null}
                    <span className="t-mono ml-2 break-all text-ink-3">{u.file}</span>
                  </span>
                </li>
              ))}
            </ul>
            {r.usedIn.length > USAGE_PREVIEW && (
              <button type="button" onClick={() => setAll((a) => !a)} className="hit t-small mt-2 text-ink-3 underline decoration-line-2 underline-offset-2 hover:text-ink">
                {all ? 'Show fewer' : `Show all ${r.usedIn.length} uses`}
              </button>
            )}
          </div>
        )}
      </div>
      <span className="t-mono tnum pt-1 text-ink" title={`${r.count.toLocaleString()} citations`}>
        {r.count.toLocaleString()}×
      </span>
    </li>
  );
});
