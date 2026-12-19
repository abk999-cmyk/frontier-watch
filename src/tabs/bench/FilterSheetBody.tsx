import { useMemo, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { Effort } from '../../../shared/types.ts';
import { DateField, MultiSelectList, RangePanel, ToggleFilter, type Option } from '../../components/filters/Filters.tsx';
import { FilterField } from '../../components/ne/Filters.tsx';
import { SegmentedControl } from '../../components/ne/SegmentedControl.tsx';
import { SearchInput } from '../../components/filters/SearchInput.tsx';
import { Chip } from '../../components/ui/Chip.tsx';
import { countBy } from '../../lib/filters.ts';
import { LAB_GROUPS, LAB_META, labVar } from '../../lib/labs.ts';
import { Reveal } from './Reveal.tsx';
import { dateRange, MARKER_LABEL, PROV_LABEL, releasedPresets, sameDate, SORT_LABEL, TYPE_LABEL, type Filters, type LbRow, type Sort } from './model.ts';

const EFFORTS: ('max' | Effort)[] = ['max', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh'];

/**
 * Everything the old 17 always-visible controls did, inside the one Filters sheet: which
 * models (labs, release date, type, markers, specific models, results per model), which
 * number a cell shows (effort, source), ★-only, and the sort.
 */
export default function FilterSheetBody({
  f,
  setF,
  asOf,
  rows,
  ncols,
  showSort,
  showSearch = false,
  allScoresNote,
  columns,
}: {
  f: Filters;
  setF: Dispatch<SetStateAction<Filters>>;
  /** The data date (release shortcuts are relative to it). */
  asOf: string;
  /** Every model (facet counts come from the unfiltered list). */
  rows: LbRow[];
  /** Visible columns (the results-per-model range). */
  ncols: number;
  showSort: boolean;
  /** Phones: the model search sits at the top of the sheet. */
  showSearch?: boolean;
  /** Said under Effort/Source when switching them loads the full results. */
  allScoresNote?: string;
  /** Extra block (the matrix's Columns choices on phones). */
  columns?: ReactNode;
}) {
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const opts = useMemo(() => {
    const n = (fn: (r: LbRow) => boolean) => rows.filter(fn).length;
    const types: Option[] = [
      { value: 'tier:flagship', label: 'Flagships', group: 'Tier', count: n((r) => r.tier === 'flagship') },
      { value: 'tier:variant', label: 'Variants', group: 'Tier', count: n((r) => r.tier === 'variant') },
      { value: 'status:released', label: TYPE_LABEL['status:released'], group: 'Availability', count: n((r) => r.status === 'released') },
      { value: 'status:restricted', label: 'Restricted', group: 'Availability', count: n((r) => r.status === 'restricted') },
      { value: 'status:announced', label: 'Announced', group: 'Availability', count: n((r) => r.status === 'announced') },
      { value: 'weights:open', label: 'Open', group: 'Weights', count: n((r) => r.openWeights) },
      { value: 'weights:closed', label: 'Closed', group: 'Weights', count: n((r) => !r.openWeights) },
    ];
    const markers: Option[] = [
      { value: 'pretrain', label: MARKER_LABEL.pretrain, hint: 'Built on a freshly pre-trained base model', count: n((r) => r.pretrain) },
      { value: 'vector', label: MARKER_LABEL.vector, hint: 'Introduced a new way to turn compute into capability (e.g. RL test-time reasoning)', count: n((r) => !!r.vector) },
      { value: 'sota', label: `★ ${MARKER_LABEL.sota}`, hint: 'Beat every earlier model in a visible column' },
    ];
    const labOrder = (g: string) => LAB_GROUPS.indexOf(g as (typeof LAB_GROUPS)[number]);
    const models: Option[] = [...rows]
      .sort((a, b) => labOrder(a.labGroup) - labOrder(b.labGroup) || b.released.localeCompare(a.released))
      .map((r) => ({ value: r.id, label: r.name, color: labVar(r.labGroup), glyph: LAB_META[r.labGroup].glyph, group: LAB_META[r.labGroup].label, hint: r.released.slice(0, 7) }));
    return { types, markers, models, labCounts: countBy(rows, (r) => r.labGroup) };
  }, [rows]);

  return (
    <>
      {showSearch && (
        <FilterField label="Search">
          <SearchInput value={f.q} onChange={(q) => set('q', q)} placeholder="Search models" className="w-full" />
        </FilterField>
      )}
      <FilterField label="Labs">
        <div className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
          {LAB_GROUPS.map((g) => (
            <Chip key={g} active={f.labs.includes(g)} onClick={() => set('labs', toggle(f.labs, g))} lab={g}>
              {LAB_META[g].label}
              <span className="text-ink-3 tnum">{opts.labCounts.get(g) ?? 0}</span>
            </Chip>
          ))}
        </div>
      </FilterField>
      <FilterField label="Released">
        <div className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
          {releasedPresets(asOf).map((p) => (
            <Chip key={p.label} active={sameDate(f.released, p.value)} onClick={() => set('released', sameDate(f.released, p.value) ? { mode: 'any' } : p.value)}>
              {p.label}
            </Chip>
          ))}
        </div>
        <div className="t-small mt-3 flex flex-wrap gap-x-4 gap-y-2 text-ink-2">
          {(['from', 'to'] as const).map((k) => (
            <DateField
              key={k}
              label={k === 'from' ? 'On or after' : 'On or before'}
              value={(k === 'from' ? f.released.mode !== 'before' && f.released.from : f.released.mode !== 'after' && f.released.to) || null}
              onCommit={(v) => {
                const cur = f.released;
                const from = cur.mode === 'before' ? '' : (cur.from ?? '');
                const to = cur.mode === 'after' ? '' : (cur.to ?? '');
                set('released', k === 'from' ? dateRange(v ?? '', to) : dateRange(from, v ?? ''));
              }}
            />
          ))}
        </div>
      </FilterField>
      <FilterField label="Model type" hint="any of each kind">
        <div className="flex flex-col gap-3">
          {(['Tier', 'Availability', 'Weights'] as const).map((g) => (
            <div key={g} className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-3">
              <span className="t-small w-[88px] shrink-0 text-ink-3">{g}</span>
              {opts.types
                .filter((o) => o.group === g)
                .map((o) => (
                  <Chip key={o.value} active={f.types.includes(o.value)} onClick={() => set('types', toggle(f.types, o.value))}>
                    {o.label}
                    <span className="text-ink-3 tnum">{o.count}</span>
                  </Chip>
                ))}
            </div>
          ))}
        </div>
      </FilterField>
      <FilterField label="Markers" hint="any of">
        <div className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
          {opts.markers.map((o) => (
            <Chip key={o.value} active={f.markers.includes(o.value)} onClick={() => set('markers', toggle(f.markers, o.value))} title={o.hint}>
              {o.label}
              {o.count !== undefined && <span className="text-ink-3 tnum">{o.count}</span>}
            </Chip>
          ))}
        </div>
      </FilterField>
      <FilterField label="Effort" hint={allScoresNote}>
        <div className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
          {EFFORTS.map((e) => (
            <Chip key={e} active={f.effort === e} onClick={() => set('effort', e)}>
              {e === 'max' ? 'Best of any effort' : e}
            </Chip>
          ))}
        </div>
      </FilterField>
      <FilterField label="Source">
        <SegmentedControl
          label="Source"
          value={f.prov}
          onChange={(v) => set('prov', v)}
          options={(['any', 'independent', 'lab'] as const).map((v) => ({ value: v, label: PROV_LABEL[v], title: v === 'independent' ? 'Epoch AI and third-party leaderboards' : v === 'lab' ? 'Model cards and launch posts' : undefined }))}
        />
      </FilterField>
      <FilterField label="Results per model" hint={`of ${ncols} columns`}>
        <RangePanel domain={[0, Math.max(1, ncols)]} value={f.coverage} onChange={(v) => set('coverage', v)} />
      </FilterField>
      <FilterField label="Show">
        <ToggleFilter label="★ cells only (new states of the art)" value={f.sotaOnly} onChange={(v) => set('sotaOnly', v)} title="Fade every cell that wasn't a new state of the art at release" />
      </FilterField>
      {showSort && (
        <FilterField label="Sort">
          <div className="flex flex-wrap gap-2 pointer-coarse:gap-y-3">
            {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
              <Chip key={s} active={f.sort === s && !f.sortCol} onClick={() => setF((p) => ({ ...p, sort: s, sortCol: null }))}>
                {SORT_LABEL[s]}
              </Chip>
            ))}
          </div>
        </FilterField>
      )}
      {columns && <FilterField label="Columns">{columns}</FilterField>}
      <FilterField label="Specific models" hint={f.models.length ? `${f.models.length} picked` : undefined}>
        <Reveal label="Pick specific models…" open={f.models.length > 0}>
          <MultiSelectList options={opts.models} value={f.models} onChange={(v) => set('models', v)} searchable autoFocus={!f.models.length} />
        </Reveal>
      </FilterField>
    </>
  );
}

