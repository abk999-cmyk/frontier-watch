import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  addDays,
  addMonths,
  ANY_DATE,
  todayIso,
  type DateFilterValue,
  type DateMode,
  type RangeValue,
} from '../../lib/filters.ts';
import { dayMonthYear } from '../../lib/format.ts';
import { GlyphMark } from '../ne/LabMark.tsx';
import { Calendar } from './Calendar.tsx';
import { Popover } from './Popover.tsx';
export { SearchInput } from './SearchInput.tsx';

/* ───────────────────────────── Trigger pill ───────────────────────────── */

export function FilterButton({
  label,
  summary,
  active,
  children,
  width = 300,
  align = 'start',
  icon,
}: {
  label: string;
  summary?: ReactNode;
  active: boolean;
  children: (close: () => void) => ReactNode;
  width?: number;
  align?: 'start' | 'end';
  icon?: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`hit inline-flex h-9 max-w-[320px] items-center gap-1.5 rounded-[8px] border px-3 text-[13px] transition-colors duration-150 ${
          active ? 'border-ink text-ink' : 'border-line-2 bg-ground text-ink-2 hover:text-ink'
        } ${open ? 'text-ink' : ''}`}
      >
        {icon}
        <span className="shrink-0 font-medium">{label}</span>
        {summary && (
          <>
            <span className="text-ink-3">·</span>
            <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{summary}</span>
          </>
        )}
        <span aria-hidden className={`ml-0.5 text-[9px] text-ink-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} width={width} align={align}>
        {children(() => setOpen(false))}
      </Popover>
    </>
  );
}

/* ───────────────────────────── Multi-select ───────────────────────────── */

export interface Option {
  value: string;
  label: string;
  count?: number;
  /** A lab or status mark: `color` + `glyph` (lab shapes ● ◆ ▲ ■ ⬟ draw as SVG), or any node as `mark`. */
  color?: string;
  glyph?: string;
  mark?: ReactNode;
  group?: string;
  hint?: string;
}

/**
 * A checkbox list with an optional search box (shown by default past 8 options). `autoFocus`
 * (default true) focuses that box on mount, which suits a popover; a sheet hosting several
 * lists passes `autoFocus={false}` so opening it doesn't jump to one list.
 */
export function MultiSelectList({ options, value, onChange, searchable, autoFocus = true }: { options: Option[]; value: string[]; onChange: (v: string[]) => void; searchable?: boolean; autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => `${o.label} ${o.hint ?? ''} ${o.group ?? ''}`.toLowerCase().includes(s)) : options;
  }, [options, q]);
  const sel = new Set(value);
  const toggle = (v: string) => onChange(sel.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  let lastGroup: string | undefined;
  return (
    <div>
      {(searchable ?? options.length > 8) && (
        <input
          autoFocus={autoFocus}
          value={q}
          aria-label="Search options"
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search…"
          className="mb-2 h-9 w-full rounded-[8px] border border-line-2 bg-surface px-3 text-[13px] text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none pointer-coarse:h-11"
        />
      )}
      <div className="mb-1.5 flex items-center justify-between px-1 text-[12px] text-ink-3 pointer-coarse:mb-3">
        <span>{value.length ? `${value.length} selected` : 'Any'}</span>
        <span className="flex gap-2 pointer-coarse:gap-5">
          <button type="button" className="hit hover:text-ink" onClick={() => onChange([...new Set([...value, ...shown.map((o) => o.value)])])}>
            Select {q ? 'shown' : 'all'}
          </button>
          <button type="button" className="hit hover:text-ink" onClick={() => onChange(q ? value.filter((v) => !shown.some((o) => o.value === v)) : [])}>
            Clear
          </button>
        </span>
      </div>
      <div className="max-h-[300px] overflow-y-auto pr-1">
        {shown.map((o) => {
          const header = o.group && o.group !== lastGroup ? o.group : null;
          lastGroup = o.group;
          const checked = sel.has(o.value);
          return (
            <div key={o.value}>
              {header && <div className="mt-2 px-1 pb-1 text-[12px] text-ink-3">{header}</div>}
              <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-[6px] px-1.5 py-1 hover:bg-[var(--hover)] pointer-coarse:min-h-11">
                <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border text-[10px] ${checked ? 'border-ink bg-ink text-ground' : 'border-line-2'}`}>{checked ? '✓' : ''}</span>
                <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggle(o.value)} />
                {o.mark ?? (o.color && <span className="text-[13px] leading-none"><GlyphMark glyph={o.glyph ?? '●'} color={o.color} /></span>)}
                <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-ink">{o.label}</span>
                {o.hint && <span className="shrink-0 text-[12px] text-ink-3">{o.hint}</span>}
                {o.count !== undefined && <span className="shrink-0 font-mono text-[12px] text-ink-3 tnum">{o.count}</span>}
              </label>
            </div>
          );
        })}
        {!shown.length && <div className="px-1 py-3 text-center text-ink-3">No matches</div>}
      </div>
    </div>
  );
}

export function MultiSelect({ label, options, value, onChange, width = 300, align, searchable }: { label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; width?: number; align?: 'start' | 'end'; searchable?: boolean }) {
  const summary = value.length === 0 ? undefined : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0] : `${value.length} selected`;
  return (
    <FilterButton label={label} summary={summary} active={value.length > 0} width={width} align={align}>
      {() => <MultiSelectList options={options} value={value} onChange={onChange} searchable={searchable} />}
    </FilterButton>
  );
}

/* ───────────────────────────── Date filter ───────────────────────────── */

export interface DatePreset {
  label: string;
  value: DateFilterValue;
}

function defaultDatePresets(): DatePreset[] {
  const t = todayIso();
  const y = Number(t.slice(0, 4));
  return [
    { label: 'Last 30 days', value: { mode: 'after', from: addDays(t, -30) } },
    { label: 'Last 3 months', value: { mode: 'after', from: addMonths(t, -3) } },
    { label: 'Last 6 months', value: { mode: 'after', from: addMonths(t, -6) } },
    { label: 'Last 12 months', value: { mode: 'after', from: addMonths(t, -12) } },
    { label: `This year (${y})`, value: { mode: 'between', from: `${y}-01-01`, to: `${y}-12-31` } },
    { label: String(y - 1), value: { mode: 'between', from: `${y - 1}-01-01`, to: `${y - 1}-12-31` } },
    { label: String(y - 2), value: { mode: 'between', from: `${y - 2}-01-01`, to: `${y - 2}-12-31` } },
    { label: 'Since o1 (Sep 2024)', value: { mode: 'after', from: '2024-09-12' } },
    { label: 'Since GPT-4 (Mar 2023)', value: { mode: 'after', from: '2023-03-14' } },
  ];
}

const DATE_MODES: { value: DateMode; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'before', label: 'Before' },
  { value: 'after', label: 'After' },
  { value: 'between', label: 'Between' },
];

const PHONE_QUERY = '(max-width: 767px)';
const subscribePhone = (cb: () => void) => {
  const m = matchMedia(PHONE_QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
/** Phones (< 768px) get a one-month calendar even for a range. */
const usePhone = () => useSyncExternalStore(subscribePhone, () => matchMedia(PHONE_QUERY).matches, () => false);

const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const isoOf = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
/** A typed date in the site's style ("18 Dec 2026", "18 December 2026", "Dec 18, 2026") or ISO → ISO, else null. */
export function parseDay(text: string): string | null {
  const s = text.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return isoOf(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2}) ([a-z]{3})[a-z]* (\d{4})$/);
  if (m && MON3.includes(m[2])) return isoOf(+m[3], MON3.indexOf(m[2]) + 1, +m[1]);
  m = s.match(/^([a-z]{3})[a-z]* (\d{1,2}) (\d{4})$/);
  if (m && MON3.includes(m[1])) return isoOf(+m[3], MON3.indexOf(m[1]) + 1, +m[2]);
  return null;
}

/**
 * A typed date in the site's own style ("18 Dec 2026"), instead of the browser's native
 * mm/dd/yyyy field. Commits on Enter or blur (an emptied field commits null); an unreadable
 * date is flagged, not applied.
 */
export function DateField({ label, value, onCommit, className = '' }: { label: ReactNode; value?: string | null; onCommit: (iso: string | null) => void; className?: string }) {
  const shown = value ? dayMonthYear(value) : '';
  const [text, setText] = useState(shown);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(shown);
    setBad(false);
  }, [shown]);
  const commit = () => {
    if (text === shown) return setBad(false);
    if (!text.trim()) {
      setBad(false);
      return onCommit(null);
    }
    const iso = parseDay(text);
    if (iso) onCommit(iso);
    setBad(!iso);
  };
  return (
    <label className={`flex items-center gap-1.5 ${className}`}>
      {label}
      <input
        type="text"
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        value={text}
        placeholder="Any date"
        aria-invalid={bad || undefined}
        title={bad ? 'Type a date like 18 Dec 2026' : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        className={`h-8 w-[118px] min-w-0 rounded-[6px] border bg-surface px-2 text-[13px] text-ink tnum placeholder:text-ink-3 focus:outline-none pointer-coarse:h-11 ${bad ? 'border-[var(--critical)]' : 'border-line-2 focus:border-ink-3'}`}
      />
    </label>
  );
}

export function DatePanel({ value, onChange, marks, presets = defaultDatePresets(), minYear }: { value: DateFilterValue; onChange: (v: DateFilterValue) => void; marks?: Set<string>; presets?: DatePreset[]; minYear?: number }) {
  const [mode, setMode] = useState<DateMode>(value.mode === 'any' ? 'between' : value.mode);
  const phone = usePhone();
  const pick = (iso: string) => {
    if (mode === 'before') onChange({ mode, to: iso });
    else if (mode === 'after') onChange({ mode, from: iso });
    else if (mode === 'between') {
      // First click sets the start, second sets the end (order-independent).
      if (value.mode !== 'between' || !value.from || (value.from && value.to)) onChange({ mode, from: iso, to: undefined });
      else onChange(iso < value.from ? { mode, from: iso, to: value.from } : { mode, from: value.from, to: iso });
    }
  };
  const setField = (k: 'from' | 'to', v: string | null) => {
    const m = mode === 'any' ? 'between' : mode;
    const next: DateFilterValue = { ...(value.mode === m ? value : { mode: m }), mode: m, [k]: v ?? undefined };
    // A typed range keeps its ends in order.
    if (next.from && next.to && next.from > next.to) [next.from, next.to] = [next.to, next.from];
    onChange(next);
  };
  const cur = value.mode === mode ? value : { mode };
  // Container query, not a viewport breakpoint: in a 440px FiltersSheet (or any box under
  // 480px) the presets wrap above the calendar so two months still fit side by side.
  return (
    <div className="@container">
      <div className="flex flex-col gap-3 @min-[480px]:flex-row">
        <div className="flex shrink-0 flex-row flex-wrap gap-1 @min-[480px]:w-[150px] @min-[480px]:flex-col pointer-coarse:gap-x-2 pointer-coarse:gap-y-4">
          {presets.map((p) => (
            <button key={p.label} type="button" onClick={() => (onChange(p.value), setMode(p.value.mode))} className="hit rounded-[6px] px-2 py-1 text-left text-[13px] text-ink-2 hover:bg-[var(--hover)] hover:text-ink">
              {p.label}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-3 inline-flex rounded-[10px] border border-line bg-ground p-[3px] pointer-coarse:mb-4">
            {DATE_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => {
                  setMode(m.value);
                  if (m.value === 'any') onChange(ANY_DATE);
                }}
                className={`hit h-[26px] rounded-[7px] px-2.5 text-[13px] font-medium ${mode === m.value ? 'bg-line text-ink' : 'text-ink-2 hover:text-ink'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {mode !== 'any' && (
            <>
              <Calendar range={mode === 'between'} from={mode === 'before' ? cur.to : cur.from} to={mode === 'between' ? cur.to : undefined} onPick={pick} marks={marks} minYear={minYear} months={mode === 'between' && !phone ? 2 : 1} />
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-ink-3">
                {mode !== 'before' && <DateField label={mode === 'between' ? 'From' : 'On/after'} value={cur.from} onCommit={(v) => setField('from', v)} />}
                {mode !== 'after' && <DateField label={mode === 'between' ? 'To' : 'On/before'} value={cur.to} onCommit={(v) => setField('to', v)} />}
                {marks && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1 w-1 rounded-full bg-ink-2" /> has entries
                  </span>
                )}
              </div>
            </>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => onChange(ANY_DATE)} className="hit h-9 rounded-[8px] border border-line-2 px-3 text-[13px] font-medium text-ink-2 hover:text-ink">
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Numeric range ───────────────────────────── */

export function RangePanel({ domain, value, onChange, step = 1, format = String }: { domain: [number, number]; value: RangeValue; onChange: (v: RangeValue) => void; step?: number; format?: (n: number) => string }) {
  const [lo, hi] = domain;
  const a = value.min ?? lo;
  const b = value.max ?? hi;
  const pct = (n: number) => ((n - lo) / (hi - lo || 1)) * 100;
  const set = (min: number, max: number) => onChange({ min: min <= lo ? undefined : min, max: max >= hi ? undefined : max });
  return (
    <div className="px-1 pt-1">
      <div className="relative h-6 pointer-coarse:h-11">
        {/* The drawn track spans the thumbs' travel (half a thumb in from each end: 16px thumbs, 44px on touch). */}
        <div aria-hidden className="absolute inset-y-0 left-2 right-2 pointer-coarse:left-[22px] pointer-coarse:right-[22px]">
          <div className="absolute top-1/2 h-0.5 w-full -translate-y-1/2 rounded-full bg-line-2" />
          <div className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-ink" style={{ left: `${pct(a)}%`, width: `${pct(b) - pct(a)}%` }} />
        </div>
        {[a, b].map((v, i) => (
          <input
            key={i}
            type="range"
            min={lo}
            max={hi}
            step={step}
            value={v}
            aria-label={i ? 'Maximum' : 'Minimum'}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (i === 0) set(Math.min(n, b), b);
              else set(a, Math.max(n, a));
            }}
            className="range-thumb pointer-events-none absolute inset-0 w-full appearance-none bg-transparent"
          />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[13px]">
        <input type="number" value={a} step={step} min={lo} max={hi} onChange={(e) => set(Number(e.target.value), b)} className="w-24 rounded-[6px] border border-line-2 bg-surface px-2 py-1 text-ink tnum pointer-coarse:h-11" aria-label="Minimum value" />
        <span className="text-ink-3">
          {format(a)} – {format(b)}
        </span>
        <input type="number" value={b} step={step} min={lo} max={hi} onChange={(e) => set(a, Number(e.target.value))} className="w-24 rounded-[6px] border border-line-2 bg-surface px-2 py-1 text-right text-ink tnum pointer-coarse:h-11" aria-label="Maximum value" />
      </div>
    </div>
  );
}

/* ───────────────────────────── Toggle + search ───────────────────────────── */

export function ToggleFilter({ label, value, onChange, title }: { label: ReactNode; value: boolean; onChange: (v: boolean) => void; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={value}
      title={title}
      onClick={() => onChange(!value)}
      className={`hit inline-flex h-9 items-center gap-2 rounded-[8px] border px-3 text-[13px] transition-colors duration-150 ${value ? 'border-ink text-ink' : 'border-line-2 text-ink-2 hover:text-ink'}`}
    >
      <span aria-hidden className={`flex h-4 w-[26px] items-center rounded-full p-0.5 transition-colors duration-150 ${value ? 'bg-ink' : 'bg-line-2'}`}>
        <span className={`h-3 w-3 rounded-full transition-transform duration-150 ${value ? 'translate-x-2.5 bg-ground' : 'bg-ink-3'}`} />
      </span>
      {label}
    </button>
  );
}

/* ───────────────────────────── Active pills ───────────────────────────── */

export interface ActivePill {
  key: string;
  label: ReactNode;
  onClear: () => void;
}

export function ActiveFilters({ pills, onClearAll, count, total, noun = 'results' }: { pills: ActivePill[]; onClearAll: () => void; count?: number; total?: number; noun?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] pointer-coarse:gap-y-4">
      {pills.map((p) => (
        <button key={p.key} type="button" onClick={p.onClear} className="hit group inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-surface-2 pl-2.5 pr-2 text-ink-2 hover:text-ink" title="Remove filter">
          {p.label}
          <span aria-hidden className="text-[14px] leading-none text-ink-3 group-hover:text-ink">×</span>
          <span className="sr-only">Remove filter</span>
        </button>
      ))}
      {count !== undefined && (
        <span className="ml-1 text-ink-2">
          <span className="text-ink tnum">{count.toLocaleString()}</span>
          {total !== undefined && count !== total && <span> of {total.toLocaleString()}</span>} {noun}
        </span>
      )}
      {pills.length > 1 && (
        <button type="button" onClick={onClearAll} className="hit ml-1 text-ink-3 underline decoration-line-2 underline-offset-2 hover:text-ink">
          Clear all
        </button>
      )}
    </div>
  );
}
