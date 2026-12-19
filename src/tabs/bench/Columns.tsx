import { useRef, useState, type ReactNode } from 'react';
import { MultiSelectList } from '../../components/filters/Filters.tsx';
import { Popover } from '../../components/filters/Popover.tsx';
import { buttonClass } from '../../components/ne/Button.tsx';
import type { LbBench } from './model.ts';

/** "Columns · headline 8": a desktop toolbar button with the column choices in a popover. */
export function ColumnsButton({ summary, children, width = 340 }: { summary: ReactNode; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={ref} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={buttonClass('secondary', 'md')}>
        Columns · {summary}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} width={width} align="end">
        {children}
      </Popover>
    </>
  );
}

/** The leaderboard's eight headline columns, each one switchable (at least one stays). */
export function HeadlineColumnsPanel({ benches, hidden, setHidden }: { benches: LbBench[]; hidden: string[]; setHidden: (ids: string[]) => void }) {
  const shown = benches.filter((b) => !hidden.includes(b.id)).map((b) => b.id);
  return (
    <div>
      <h3 className="t-small m-0 mb-2 font-medium text-ink">Headline benchmarks</h3>
      <MultiSelectList
        options={benches.map((b) => ({ value: b.id, label: b.name, hint: b.detail }))}
        value={shown}
        onChange={(v) => v.length && setHidden(benches.filter((b) => !v.includes(b.id)).map((b) => b.id))}
        searchable={false}
      />
      <p className="t-small m-0 mt-2 text-ink-3">Every other benchmark is in the full matrix.</p>
    </div>
  );
}
