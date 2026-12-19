import { useMemo, useState, type ReactNode } from 'react';
import type { AsiItem } from '../../../shared/types.ts';
import { DatePanel, MultiSelectList, RangePanel, ToggleFilter, type ActivePill, type DatePreset, type Option } from '../../components/filters/Filters.tsx';
import { AsiMark, FilterField, FiltersSheet, SegmentedControl, type FilterPreset } from '../../components/ne/index.ts';
import { ASI_STATUS } from '../../lib/asi.ts';
import { addMonths, ANY_DATE, isDateActive, isRangeActive, todayIso, type DateFilterValue } from '../../lib/filters.ts';
import { dayMonthYear } from '../../lib/format.ts';
import { LAB_META, labVar } from '../../lib/labs.ts';
import { AUTONOMIES, TIER_NAMES, UNKNOWN, VERIFICATIONS } from './discoveriesModel.ts';
import { histogramAxis, LAB_BY_KEY, LAB_DEFS, LAB_KIND_ORDER, monthHistogram, PHASE_LABEL, pickBin } from './feedModel.ts';
import { facetTotals, IND_KEYS, KIND_LABEL, KIND_ORDER, LIST_KEYS, logFacets, matchLog, SOURCE_LABEL, SOURCE_ORDER, type IndKey, type ListKey, type LogEntry, type LogFilters, type LogSort, type LogSource } from './logModel.ts';
import { AUTONOMY_META, DOMAIN_LABEL, VERIF_META } from './meta.ts';
import { MonthHistogram } from './MonthHistogram.tsx';

type Patch = (p: Partial<LogFilters>) => void;
type MultiKey = ListKey | IndKey;

const SORTS: { value: LogSort; label: string; title: string }[] = [
  { value: 'newest', label: 'Newest', title: 'Newest first' },
  { value: 'oldest', label: 'Oldest', title: 'Oldest first' },
  { value: 'delta', label: 'Biggest move', title: 'Countdown rises by points, then ASI status changes' },
  { value: 'significance', label: 'Significance', title: 'Breakthroughs by significance, highest first' },
];

/** Four date shortcuts (the kit's default nine make the sheet long on a phone). */
function datePresets(): DatePreset[] {
  const t = todayIso();
  const y = Number(t.slice(0, 4));
  return [
    { label: 'Last 3 months', value: { mode: 'after', from: addMonths(t, -3) } },
    { label: 'Last 12 months', value: { mode: 'after', from: addMonths(t, -12) } },
    { label: String(y), value: { mode: 'between', from: `${y}-01-01`, to: `${y}-12-31` } },
    { label: String(y - 1), value: { mode: 'between', from: `${y - 1}-01-01`, to: `${y - 1}-12-31` } },
  ];
}

/* ───────────────────────────── labels + pills ───────────────────────────── */

const PREFIX: Record<MultiKey, string> = {
  kinds: 'Types',
  labs: 'Labs',
  domains: 'Domains',
  fields: 'Fields',
  verifs: 'Verification',
  autonomies: 'Autonomy',
  orgs: 'Orgs',
  models: 'Models',
  tags: 'Tags',
  problems: 'Problems',
  hosts: 'Link domains',
  sources: 'Sources',
  indicators: 'Indicators',
  phases: 'Phases',
  statuses: 'Statuses',
  itypes: 'Indicator types',
};

export function valueLabel(k: MultiKey, v: string, items: AsiItem[]): string {
  switch (k) {
    case 'kinds':
      return KIND_LABEL[v as keyof typeof KIND_LABEL] ?? v;
    case 'labs':
      return LAB_BY_KEY.get(v)?.label ?? v;
    case 'domains':
      return DOMAIN_LABEL[v] ?? v;
    case 'verifs':
      return VERIF_META[v as keyof typeof VERIF_META]?.label ?? v;
    case 'autonomies':
      return AUTONOMY_META[v as keyof typeof AUTONOMY_META]?.label ?? v;
    case 'sources':
      return SOURCE_LABEL[v as LogSource] ?? v;
    case 'indicators': {
      const it = items.find((i) => String(i.id) === v);
      return `#${v} ${it?.keyword || it?.label || ''}`.trim();
    }
    case 'phases':
      return `Phase ${v}`;
    case 'statuses':
      return `In entry: ${ASI_STATUS[v as 'achieved' | 'partial']?.word ?? v}`;
    case 'itypes':
      return `Indicator type: ${v}`;
    case 'tags':
      return `#${v}`;
    default:
      return v;
  }
}

/** "Before 1 Dec 2026", "After 1 Dec 2026", "1 Nov 2026 – 30 Nov 2026" (Night Edition dates). */
export function dateLabel(d: DateFilterValue): string {
  if (!isDateActive(d)) return 'Any time';
  if (d.mode === 'before') return `Before ${dayMonthYear(d.to!)}`;
  if (d.mode === 'after') return `Since ${dayMonthYear(d.from!)}`;
  if (d.from && d.to) return `${dayMonthYear(d.from)} – ${dayMonthYear(d.to)}`;
  return d.from ? `Since ${dayMonthYear(d.from)}` : `Until ${dayMonthYear(d.to!)}`;
}

const sigLabel = (r: { min?: number; max?: number }) => {
  const lo = r.min ?? 0;
  const hi = r.max ?? 5;
  if (lo === hi) return `Significance ${lo} · ${TIER_NAMES[lo]}`;
  if (hi === 5) return `Significance ≥ ${lo} · ${TIER_NAMES[lo]}+`;
  return `Significance ${lo}–${hi}`;
};

/** One removable pill per active filter (a facet with more than three values collapses to one). */
export function filterPills(f: LogFilters, patch: Patch, toggle: (k: MultiKey, v: string) => void, items: AsiItem[], pctDomain: [number, number]): ActivePill[] {
  const out: ActivePill[] = [];
  if (f.q.trim()) out.push({ key: 'q', label: `“${f.q.trim()}”`, onClear: () => patch({ q: '' }) });
  if (isDateActive(f.date)) out.push({ key: 'date', label: dateLabel(f.date), onClear: () => patch({ date: ANY_DATE }) });
  if (f.moved) out.push({ key: 'moved', label: 'Moved the needle', onClear: () => patch({ moved: false }) });
  if (isRangeActive(f.sig)) out.push({ key: 'sig', label: sigLabel(f.sig), onClear: () => patch({ sig: {} }) });
  if (isRangeActive(f.pct)) out.push({ key: 'pct', label: `Countdown ${f.pct.min ?? pctDomain[0]}–${f.pct.max ?? pctDomain[1]}%`, onClear: () => patch({ pct: {} }) });
  if (f.hasProblem) out.push({ key: 'hasProblem', label: 'Has a named problem', onClear: () => patch({ hasProblem: false }) });
  if (f.hasLinks) out.push({ key: 'hasLinks', label: 'Has links', onClear: () => patch({ hasLinks: false }) });
  for (const k of [...LIST_KEYS, ...IND_KEYS]) {
    const vals = f[k];
    if (vals.length > 3) out.push({ key: k, label: `${PREFIX[k]}: ${vals.length}`, onClear: () => patch({ [k]: [] }) });
    else for (const v of vals) out.push({ key: `${k}:${v}`, label: valueLabel(k, v, items), onClear: () => toggle(k, v) });
  }
  return out;
}

/* ───────────────────────────── the sheet ───────────────────────────── */

export function LogFiltersSheet({
  open,
  onClose,
  entries,
  items,
  f,
  patch,
  sort,
  onSort,
  presets,
  preset,
  onPreset,
  activeCount,
  onClearAll,
  resultCount,
  pctDomain,
}: {
  open: boolean;
  onClose: () => void;
  entries: LogEntry[];
  items: AsiItem[];
  f: LogFilters;
  patch: Patch;
  sort: LogSort;
  onSort: (s: LogSort) => void;
  presets: FilterPreset[];
  preset: string | null;
  onPreset: (id: string) => void;
  activeCount: number;
  onClearAll: () => void;
  resultCount: number;
  pctDomain: [number, number];
}) {
  return (
    <FiltersSheet
      open={open}
      onClose={onClose}
      presets={presets}
      preset={preset}
      onPreset={onPreset}
      activeCount={activeCount}
      onClearAll={onClearAll}
      resultLabel={`Show ${resultCount.toLocaleString()} ${resultCount === 1 ? 'entry' : 'entries'}`}
    >
      {/* Mounted only while the sheet is open, so facet counts cost nothing otherwise. */}
      <SheetBody entries={entries} items={items} f={f} patch={patch} sort={sort} onSort={onSort} pctDomain={pctDomain} />
    </FiltersSheet>
  );
}

const totalsCache = new WeakMap<LogEntry[], ReturnType<typeof facetTotals>>();
const totalsOf = (entries: LogEntry[]) => {
  let t = totalsCache.get(entries);
  if (!t) totalsCache.set(entries, (t = facetTotals(entries)));
  return t;
};

function SheetBody({ entries, items, f, patch, sort, onSort, pctDomain }: { entries: LogEntry[]; items: AsiItem[]; f: LogFilters; patch: Patch; sort: LogSort; onSort: (s: LogSort) => void; pctDomain: [number, number] }) {
  const facets = useMemo(() => logFacets(entries, f), [entries, f]);
  const totals = totalsOf(entries);
  const marks = useMemo(() => new Set(entries.map((e) => e.date).filter(Boolean)), [entries]);
  const minYear = useMemo(() => {
    const lo = entries.reduce((m, e) => (e.date && e.date < m ? e.date : m), '9999');
    return lo === '9999' ? 2016 : Number(lo.slice(0, 4));
  }, [entries]);
  const axis = useMemo(() => histogramAxis(entries.map((e) => e.date), 60), [entries]);
  const dates = useMemo(datePresets, []);
  // Bars count every filter except the date itself.
  const hist = useMemo(() => (axis ? monthHistogram(entries.filter((e) => e.date && matchLog(e, f, 'date')), axis) : null), [entries, f, axis]);
  const fieldDomain = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entries) if (e.disc?.field) m.set(e.disc.field, e.disc.domain ?? UNKNOWN);
    return m;
  }, [entries]);

  const cnt = (k: MultiKey, v: string) => facets[k].get(v) ?? 0;
  const simple = (k: ListKey): Option[] => totals[k].map(([v]) => ({ value: v, label: valueLabel(k, v, items), count: cnt(k, v) }));
  const has = (k: ListKey, v: string) => totals[k].some(([x]) => x === v);

  const kindOpts: Option[] = KIND_ORDER.map((k) => ({ value: k, label: KIND_LABEL[k], count: cnt('kinds', k) }));
  const labOpts: Option[] = LAB_DEFS.filter((d) => has('labs', d.key))
    .sort((a, b) => LAB_KIND_ORDER.indexOf(a.kind) - LAB_KIND_ORDER.indexOf(b.kind) || LAB_DEFS.indexOf(a) - LAB_DEFS.indexOf(b))
    .map((d) => ({ value: d.key, label: d.label, count: cnt('labs', d.key), group: d.kind, ...(d.group !== 'other' ? { color: labVar(d.group), glyph: LAB_META[d.group].glyph } : {}) }));
  const domainOpts: Option[] = ['math', 'science', UNKNOWN].filter((v) => has('domains', v)).map((v) => ({ value: v, label: DOMAIN_LABEL[v], count: cnt('domains', v) }));
  const fieldOpts: Option[] = totals.fields
    .map(([v]) => ({ value: v, label: v, count: cnt('fields', v), group: DOMAIN_LABEL[fieldDomain.get(v) ?? UNKNOWN] }))
    .sort((a, b) => a.group.localeCompare(b.group) || b.count - a.count || a.label.localeCompare(b.label));
  const verifOpts: Option[] = [...VERIFICATIONS, UNKNOWN].filter((v) => has('verifs', v)).map((v) => ({ value: v, label: VERIF_META[v as keyof typeof VERIF_META].label, count: cnt('verifs', v) }));
  const autonomyOpts: Option[] = [...AUTONOMIES, UNKNOWN].filter((v) => has('autonomies', v)).map((v) => ({ value: v, label: AUTONOMY_META[v as keyof typeof AUTONOMY_META].label, count: cnt('autonomies', v) }));
  const sourceOpts: Option[] = SOURCE_ORDER.map((s) => ({ value: s, label: SOURCE_LABEL[s], count: cnt('sources', s) }));
  const indicatorOpts: Option[] = [...items]
    .sort((a, b) => a.phase - b.phase || a.id - b.id)
    .map((i) => ({ value: String(i.id), label: `#${i.id} ${i.keyword || i.label}`, count: cnt('indicators', String(i.id)), group: `Phase ${i.phase} · ${PHASE_LABEL[i.phase]}`, mark: <AsiMark status={i.status} className="text-[13px]" />, hint: ASI_STATUS[i.status].word }));
  const phaseOpts: Option[] = [1, 2, 3].map((p) => ({ value: String(p), label: `${p} · ${PHASE_LABEL[p]}`, count: cnt('phases', String(p)) }));
  const statusOpts: Option[] = (['achieved', 'partial'] as const).map((s) => ({ value: s, label: ASI_STATUS[s].label, count: cnt('statuses', s), mark: <AsiMark status={s} className="text-[13px]" /> }));
  const itypeOpts: Option[] = [...new Set(items.map((i) => i.type).filter(Boolean))].sort().map((t) => ({ value: t, label: t, count: cnt('itypes', t) }));

  const list = (k: MultiKey) => ({ value: f[k], onChange: (v: string[]) => patch({ [k]: v } as Partial<LogFilters>) });
  const count = (n: number) => <span className="t-mono text-ink-3 tnum">{n}</span>;

  return (
    <>
      <FilterField label="Sort">
        <SegmentedControl label="Sort" size="sm" value={sort} onChange={onSort} options={SORTS} />
      </FilterField>

      <FilterField label="Type">
        <MultiSelectList options={kindOpts} autoFocus={false} {...list('kinds')} />
        <div className="mt-2">
          <ToggleFilter value={f.moved} onChange={(v) => patch({ moved: v })} title="The countdown rose, or an ASI indicator got its first evidence or became achieved" label={<>Moved the needle {count(facets.moved)}</>} />
        </div>
      </FilterField>

      <FilterField label="Date" hint="Alan logs by month">
        <DatePanel value={f.date} onChange={(v) => patch({ date: v })} marks={marks} minYear={minYear} presets={dates} />
        {hist && (
          <div className="mt-4">
            <MonthHistogram bins={hist.bins} earlier={hist.earlier} date={f.date} onPick={(bin, extend) => patch({ date: pickBin(f.date, bin, extend) })} />
          </div>
        )}
      </FilterField>

      <FilterField label="Lab" hint="Named, or credited for the result">
        <MultiSelectList options={labOpts} autoFocus={false} {...list('labs')} />
      </FilterField>

      <Group title="Breakthroughs" note="These filters hide countdown and ASI entries.">
        <FilterField label="Significance" hint={`${TIER_NAMES[f.sig.min ?? 0]} → ${TIER_NAMES[f.sig.max ?? 5]}`}>
          <RangePanel domain={[0, 5]} value={f.sig} onChange={(v) => patch({ sig: v })} />
          <p className="t-small m-0 mt-2 text-ink-3">
            {TIER_NAMES.map((n, i) => `${i} ${n}`).join(' · ')}
          </p>
        </FilterField>
        <FilterField label="Verification">
          <MultiSelectList options={verifOpts} autoFocus={false} {...list('verifs')} />
        </FilterField>
        <FilterField label="Autonomy">
          <MultiSelectList options={autonomyOpts} autoFocus={false} {...list('autonomies')} />
        </FilterField>
        <FilterField label="Domain">
          <MultiSelectList options={domainOpts} autoFocus={false} {...list('domains')} />
        </FilterField>
        <FilterField label="Field">
          <ListDisclosure options={fieldOpts} {...list('fields')} />
        </FilterField>
        <FilterField label="Org">
          <ListDisclosure options={simple('orgs')} {...list('orgs')} />
        </FilterField>
        <FilterField label="Model or system">
          <ListDisclosure options={simple('models')} {...list('models')} />
        </FilterField>
        <FilterField label="Named problem">
          <ToggleFilter value={f.hasProblem} onChange={(v) => patch({ hasProblem: v })} label={<>Has a named problem {count(facets.hasProblem)}</>} />
          <div className="mt-2">
            <ListDisclosure options={simple('problems')} {...list('problems')} />
          </div>
        </FilterField>
        <FilterField label="Tags">
          <ListDisclosure options={simple('tags')} {...list('tags')} />
        </FilterField>
      </Group>

      <Group title="ASI evidence" note="Phase, status and type must match the same indicator.">
        <FilterField label="Indicator" hint="Or tap one in the checklist">
          <ListDisclosure options={indicatorOpts} {...list('indicators')} />
        </FilterField>
        <FilterField label="Phase">
          <MultiSelectList options={phaseOpts} autoFocus={false} {...list('phases')} />
        </FilterField>
        <FilterField label="Status in the entry">
          <MultiSelectList options={statusOpts} autoFocus={false} {...list('statuses')} />
        </FilterField>
        <FilterField label="Indicator type">
          <MultiSelectList options={itypeOpts} autoFocus={false} {...list('itypes')} />
        </FilterField>
      </Group>

      <Group title="Countdown">
        <FilterField label="Countdown reading" hint="Only countdown entries have one">
          <RangePanel domain={pctDomain} value={f.pct} onChange={(v) => patch({ pct: v })} format={(n) => `${n}%`} />
        </FilterField>
      </Group>

      <Group title="Sources and links">
        <FilterField label="Source">
          <MultiSelectList options={sourceOpts} autoFocus={false} {...list('sources')} />
        </FilterField>
        <FilterField label="Link domain">
          <ListDisclosure options={simple('hosts')} {...list('hosts')} />
          <div className="mt-2">
            <ToggleFilter value={f.hasLinks} onChange={(v) => patch({ hasLinks: v })} label={<>Has links {count(facets.hasLinks)}</>} />
          </div>
        </FilterField>
      </Group>
    </>
  );
}

/** A titled group of filter fields, set off by a stronger rule. */
function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="mt-2 border-t border-line-2 pt-5">
      <h3 className="t-small m-0 font-semibold text-ink">{title}</h3>
      {note && <p className="t-small m-0 text-ink-3">{note}</p>}
      <div className="mt-3 flex flex-col">{children}</div>
    </div>
  );
}

/**
 * Long option lists (fields, orgs, models, tags, link domains, indicators) stay folded behind
 * a summary row until asked for, so the sheet stays short and its DOM small; opening one
 * mounts the searchable list.
 */
function ListDisclosure({ options, value, onChange }: { options: Option[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const summary = value.length === 0 ? 'Any' : value.length === 1 ? (options.find((o) => o.value === value[0])?.label ?? value[0]) : `${value.length} selected`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 w-full items-center justify-between gap-3 rounded-[8px] border px-3 text-left t-small transition-colors duration-150 hover:bg-[var(--hover)] ${value.length ? 'border-ink text-ink' : 'border-line-2 text-ink-2'}`}
      >
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{summary}</span>
        <span className="t-small shrink-0 text-ink-3 tnum">{options.length} options</span>
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className={`shrink-0 text-ink-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}>
          <path d="M2.5 4.5L6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="mt-2">
          <MultiSelectList options={options} value={value} onChange={onChange} searchable />
        </div>
      )}
    </div>
  );
}
