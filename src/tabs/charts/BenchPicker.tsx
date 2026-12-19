import { useMemo, useState } from 'react';
import { FilterButton } from '../../components/filters/Filters.tsx';
import { SearchInput } from '../../components/filters/SearchInput.tsx';
import { textMatch } from '../../lib/filters.ts';

export interface PickOption {
  value: string;
  label: string;
  /** Options sharing a group render under one quiet header. */
  group?: string;
  hint?: string;
}

/** Searchable single choice (benchmarks): the filter kit's trigger opening a grouped, type-to-find list. */
export function BenchPicker({ label, value, onChange, options, align = 'start' }: { label: string; value: string; onChange: (v: string) => void; options: PickOption[]; align?: 'start' | 'end' }) {
  const cur = options.find((o) => o.value === value);
  return (
    <FilterButton label={label} summary={cur?.label ?? 'Pick one'} active={false} width={340} align={align}>
      {(close) => (
        <PickList
          options={options}
          value={value}
          onPick={(v) => {
            onChange(v);
            close();
          }}
        />
      )}
    </FilterButton>
  );
}

function PickList({ options, value, onPick }: { options: PickOption[]; value: string; onPick: (v: string) => void }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => options.filter((o) => textMatch(`${o.label} ${o.group ?? ''} ${o.hint ?? ''} ${o.value}`, q)), [options, q]);
  let lastGroup: string | undefined;
  return (
    <div className="flex flex-col gap-2">
      <SearchInput value={q} onChange={setQ} placeholder="Search benchmarks" className="w-full" />
      <div role="listbox" aria-label="Benchmarks" className="max-h-[320px] overflow-y-auto pr-1">
        {shown.map((o) => {
          const header = o.group && o.group !== lastGroup ? o.group : null;
          lastGroup = o.group;
          const on = o.value === value;
          return (
            <div key={o.value}>
              {header && <div className="t-small px-1.5 pb-1 pt-2 text-ink-3">{header}</div>}
              <button
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => onPick(o.value)}
                className={`t-small flex min-h-9 w-full items-center justify-between gap-3 rounded-[6px] px-1.5 text-left hover:bg-[var(--hover)] ${on ? 'font-medium text-ink' : 'text-ink-2'}`}
              >
                <span className="min-w-0 truncate">{o.label}</span>
                {o.hint && <span className="t-mono shrink-0 text-ink-3">{o.hint}</span>}
              </button>
            </div>
          );
        })}
        {!shown.length && <p className="t-small m-0 px-1.5 py-3 text-center text-ink-3">No benchmark matches “{q.trim()}”.</p>}
      </div>
    </div>
  );
}
