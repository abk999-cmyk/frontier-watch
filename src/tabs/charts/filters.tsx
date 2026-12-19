import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { EciPoint, LabGroup, MetrPoint, Model } from '../../../shared/types.ts';
import { FilterField, FiltersButton, FiltersSheet, SegmentedControl, TopBarSlot, type FilterPreset } from '../../components/ne/index.ts';
import { ActiveFilters, DatePanel, MultiSelectList, type DatePreset, type Option } from '../../components/filters/Filters.tsx';
import { Chip } from '../../components/ui/Chip.tsx';
import { useCore, useTrends } from '../../lib/data.ts';
import { addMonths, ANY_DATE, isDateActive, todayIso, type DateFilterValue } from '../../lib/filters.ts';
import { monthYear } from '../../lib/format.ts';
import { LAB_GROUPS, LAB_META, labVar } from '../../lib/labs.ts';
import {
  buildModelIndex,
  compact,
  datePill,
  inDate,
  inScope,
  isSelected,
  listSummary,
  optionRef,
  selectionOf,
  type ModelIndex,
  type ModelMode,
  type ModelRef,
  type Weights,
} from './filterModel.ts';

/** Every lab group the filters offer, "other" last. */
export const ALL_GROUPS: LabGroup[] = [...LAB_GROUPS, 'other'];

interface ChartFilters {
  labs: ReadonlySet<LabGroup>;
  /** Release-date window (calendar, before / after / between). */
  date: DateFilterValue;
  /** Selected model keys (registry id or `n:<name>`); empty = no model filter. */
  models: string[];
  modelMode: ModelMode;
  weights: Weights;
  labOn: (g: LabGroup) => boolean;
  /** Accepts an ISO date or epoch ms; undated points pass only when no date filter is set. */
  inRange: (d: string | number | undefined | null) => boolean;
  toggleLab: (g: LabGroup) => void;
  resetLabs: () => void;
  setDate: (d: DateFilterValue) => void;
  setModels: (m: string[]) => void;
  setModelMode: (m: ModelMode) => void;
  setWeights: (w: Weights) => void;
  clearAll: () => void;
  /** How many filters are on (for the Filters button badge). */
  activeCount: number;
}

const Ctx = createContext<ChartFilters | null>(null);

export interface ChartFiltersSeed {
  labs?: LabGroup[];
  date?: DateFilterValue;
  models?: string[];
  modelMode?: ModelMode;
  weights?: Weights;
}

/** Page-level lab / release-date / model / open-weights filters for every model-based Trends chart. `initial` seeds them (deep links, tests). */
export function ChartFiltersProvider({ children, initial }: { children: ReactNode; initial?: ChartFiltersSeed }) {
  const [labs, setLabs] = useState<ReadonlySet<LabGroup>>(() => new Set(initial?.labs?.length ? initial.labs : ALL_GROUPS));
  const [date, setDate] = useState<DateFilterValue>(initial?.date ?? ANY_DATE);
  const [models, setModels] = useState<string[]>(initial?.models ?? []);
  const [modelMode, setModelMode] = useState<ModelMode>(initial?.modelMode ?? 'highlight');
  const [weights, setWeights] = useState<Weights>(initial?.weights ?? 'all');

  const toggleLab = useCallback(
    (g: LabGroup) =>
      setLabs((prev) => {
        const next = new Set(prev);
        if (next.has(g)) next.delete(g);
        else next.add(g);
        // Never allow an empty selection: toggling the last lab off restores all.
        return next.size ? next : new Set(ALL_GROUPS);
      }),
    [],
  );
  const resetLabs = useCallback(() => setLabs(new Set(ALL_GROUPS)), []);
  const clearAll = useCallback(() => {
    setLabs(new Set(ALL_GROUPS));
    setDate(ANY_DATE);
    setModels([]);
    setWeights('all');
  }, []);

  const value = useMemo<ChartFilters>(
    () => ({
      labs,
      date,
      models,
      modelMode,
      weights,
      labOn: (g) => labs.has(g),
      inRange: (d) => inDate(d, date),
      toggleLab,
      resetLabs,
      setDate,
      setModels,
      setModelMode,
      setWeights,
      clearAll,
      activeCount: Number(labs.size !== ALL_GROUPS.length) + Number(isDateActive(date)) + Number(models.length > 0) + Number(weights !== 'all'),
    }),
    [labs, date, models, modelMode, weights, toggleLab, resetLabs, clearAll],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChartFilters(): ChartFilters {
  const v = useContext(Ctx);
  if (!v) throw new Error('useChartFilters must be used inside <ChartFiltersProvider>');
  return v;
}

// One index per data bundle, shared by every chart (the hooks return stable objects).
let indexCache: { models: Model[]; eci: EciPoint[]; metr: MetrPoint[]; idx: ModelIndex } | null = null;
function modelIndexOf(models: Model[], eci: EciPoint[], metr: MetrPoint[]): ModelIndex {
  if (indexCache?.models !== models || indexCache.eci !== eci || indexCache.metr !== metr) indexCache = { models, eci, metr, idx: buildModelIndex(models, eci, metr) };
  return indexCache.idx;
}

type ScopedRef = ModelRef & { g: LabGroup; date?: string | number | null };

export interface ModelScope {
  idx: ModelIndex;
  /** Passes labs + release date + open weights + (in "show only" mode) the model selection. */
  keep: (p: ScopedRef) => boolean;
  /** Is this point one of the picked models? (false when nothing is picked) */
  picked: (p: ModelRef) => boolean;
  /** Models are picked and the mode is "highlight": draw the rest faded. */
  highlight: boolean;
  /** Models are picked (either mode). */
  anyPicked: boolean;
  mode: ModelMode;
}

/** Data-aware view of the page filters; call under <Suspense>. */
export function useModelScope(): ModelScope {
  const core = useCore();
  const trends = useTrends();
  const f = useChartFilters();
  const idx = modelIndexOf(core.models, trends.eci, trends.metr);
  const sel = useMemo(() => selectionOf(f.models, idx), [f.models, idx]);
  return useMemo(() => {
    const state = { labs: f.labs, date: f.date, weights: f.weights, mode: f.modelMode, sel };
    return {
      idx,
      keep: (p: ScopedRef) => inScope(p, state, idx),
      picked: (p: ModelRef) => isSelected(p, sel),
      highlight: f.modelMode === 'highlight' && sel.size > 0,
      anyPicked: sel.size > 0,
      mode: f.modelMode,
    };
  }, [f.labs, f.date, f.weights, f.modelMode, sel, idx]);
}

const WEIGHT_OPTS: { value: Weights; label: string }[] = [
  { value: 'all', label: 'Open and closed' },
  { value: 'open', label: 'Open weights' },
  { value: 'closed', label: 'Closed' },
];

/** Release-window presets, anchored on today. */
function releasePresets(): DatePreset[] {
  const t = todayIso();
  return [
    { label: 'Last 6 months', value: { mode: 'after', from: addMonths(t, -6) } },
    { label: 'Last 12 months', value: { mode: 'after', from: addMonths(t, -12) } },
    { label: 'Since 2025', value: { mode: 'after', from: '2025-01-01' } },
    { label: 'Since 2024', value: { mode: 'after', from: '2024-01-01' } },
    { label: 'Before 2025', value: { mode: 'before', to: '2024-12-31' } },
  ];
}

const PRESETS: FilterPreset[] = [
  { id: 'all', label: 'All models' },
  { id: '12m', label: 'Last 12 months' },
  { id: 'open', label: 'Open weights' },
];

/** How many models (registry ∪ Epoch ∪ METR) the page filters let through. */
function useInView() {
  const { idx, keep } = useModelScope();
  return useMemo(() => ({ n: idx.options.filter((o) => keep(optionRef(o))).length, total: idx.options.length }), [idx, keep]);
}

/**
 * The page's one Filters button (desktop: in the controls row; phones: in the top bar) and its
 * sheet: labs, release date, open weights, and a model picker that highlights or isolates models.
 */
export function TrendsFilters() {
  const f = useChartFilters();
  const { idx } = useModelScope();
  const trends = useTrends();
  const view = useInView();
  const [open, setOpen] = useState(false);
  const presets = useMemo(releasePresets, []);
  const marks = useMemo(() => new Set(idx.options.map((o) => o.date).filter((d): d is string => !!d)), [idx]);
  const minYear = useMemo(() => Math.min(2019, ...trends.eci.map((p) => Number(p.date.slice(0, 4)))), [trends.eci]);

  // Model options: everything the lab / date / weights filters let through, plus anything already picked.
  const modelOptions = useMemo<Option[]>(() => {
    const state = { labs: f.labs, date: f.date, weights: f.weights, mode: 'highlight' as const, sel: selectionOf([], idx) };
    const picked = new Set(f.models);
    return idx.options
      .filter((o) => picked.has(o.key) || inScope(optionRef(o), state, idx))
      .map((o) => ({ value: o.key, label: o.label, color: labVar(o.g), glyph: LAB_META[o.g].glyph, group: LAB_META[o.g].label, hint: o.date ? monthYear(o.date) : undefined }));
  }, [idx, f.labs, f.date, f.weights, f.models]);

  const allLabs = f.labs.size === ALL_GROUPS.length;
  const twelve = addMonths(todayIso(), -12);
  const preset =
    f.activeCount === 0
      ? 'all'
      : f.activeCount === 1 && f.date.mode === 'after' && f.date.from === twelve
        ? '12m'
        : f.activeCount === 1 && f.weights === 'open'
          ? 'open'
          : null;
  const onPreset = (id: string) => {
    f.clearAll();
    if (id === '12m') f.setDate({ mode: 'after', from: twelve });
    if (id === 'open') f.setWeights('open');
  };

  const button = (size: 'md' | 'sm') => <FiltersButton size={size} count={f.activeCount} onClick={() => setOpen(true)} expanded={open} />;
  return (
    <>
      <span className="max-md:hidden">{button('md')}</span>
      <TopBarSlot>{button('sm')}</TopBarSlot>
      <FiltersSheet
        open={open}
        onClose={() => setOpen(false)}
        presets={PRESETS}
        preset={preset}
        onPreset={onPreset}
        activeCount={f.activeCount}
        onClearAll={f.clearAll}
        resultLabel={`Show ${view.n} models`}
      >
        <FilterField label="Labs" hint={allLabs ? 'All' : `${f.labs.size} of ${ALL_GROUPS.length}`}>
          <div className="flex flex-wrap gap-2">
            {ALL_GROUPS.map((g) => (
              <Chip key={g} active={f.labOn(g)} onClick={() => f.toggleLab(g)} color={labVar(g)} glyph={LAB_META[g].glyph}>
                {LAB_META[g].label}
              </Chip>
            ))}
          </div>
        </FilterField>
        <FilterField label="Released">
          <DatePanel value={f.date} onChange={f.setDate} marks={marks} presets={presets} minYear={minYear} />
        </FilterField>
        <FilterField label="Weights">
          <SegmentedControl<Weights> label="Weights" value={f.weights} onChange={f.setWeights} options={WEIGHT_OPTS} />
        </FilterField>
        <FilterField label="Models" hint={f.models.length ? `${f.models.length} picked` : 'Every model Epoch or METR rates'}>
          <div className="mb-3">
            <SegmentedControl<ModelMode>
              size="sm"
              label="Picked models are"
              value={f.modelMode}
              onChange={f.setModelMode}
              options={[
                { value: 'highlight', label: 'Highlight picks', title: 'Keep every point; name and emphasise the picked models' },
                { value: 'only', label: 'Show only picks', title: 'Drop every other model from the charts' },
              ]}
            />
          </div>
          <MultiSelectList options={modelOptions} value={f.models} onChange={f.setModels} searchable autoFocus={false} />
        </FilterField>
      </FiltersSheet>
    </>
  );
}

/** Active-filter pills under the controls, each clearable, with "N of M models". Renders nothing when no filter is on. */
export function TrendsFilterPills() {
  const f = useChartFilters();
  const { idx } = useModelScope();
  const view = useInView();
  const byKey = useMemo(() => new Map(idx.options.map((o) => [o.key, o])), [idx]);
  const nameOf = useCallback((k: string) => byKey.get(k)?.label ?? k.replace(/^n:/, ''), [byKey]);
  if (!f.activeCount) return null;
  const pills = compact([
    f.labs.size !== ALL_GROUPS.length && { key: 'labs', label: `Labs: ${listSummary([...f.labs], (g) => LAB_META[g as LabGroup].label, 3)}`, onClear: f.resetLabs },
    datePill('date', 'Released', f.date, () => f.setDate(ANY_DATE)),
    f.models.length > 0 && { key: 'models', label: `${f.modelMode === 'only' ? 'Only' : 'Highlight'}: ${listSummary(f.models, nameOf)}`, onClear: () => f.setModels([]) },
    f.weights !== 'all' && { key: 'weights', label: WEIGHT_OPTS.find((w) => w.value === f.weights)!.label, onClear: () => f.setWeights('all') },
  ]);
  return <ActiveFilters pills={pills} onClearAll={f.clearAll} count={view.n} total={view.total} noun="models" />;
}
