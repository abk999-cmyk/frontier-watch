import type { ReactNode } from 'react';
import { Chip } from '../ui/Chip.tsx';
import { Button } from './Button.tsx';
import type { P } from './icons.tsx';
import { Sheet } from './Sheet.tsx';

/**
 * The one "Filters" button a view gets (instead of a row of always-visible controls), with a
 * badge counting active filters. `size="sm"` is the 36px phone version for <TopBarSlot> (a 44px
 * hit box on touch, like every control).
 */
export function FiltersButton({ count = 0, onClick, label = 'Filters', size = 'md', expanded }: { count?: number; onClick: () => void; label?: string; size?: 'md' | 'sm'; expanded?: boolean }) {
  const sm = size === 'sm';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      className={`hit inline-flex shrink-0 items-center gap-2 rounded-[8px] border border-line-2 bg-ground font-medium text-ink transition-colors duration-150 hover:bg-surface ${sm ? 'h-9 px-3 text-[13px]' : 'h-10 px-3.5 text-[14px]'}`}
    >
      <FilterIcon />
      {label}
      {count > 0 && (
        <span className={`flex items-center justify-center rounded-full bg-ink px-1.5 font-semibold text-ground tnum ${sm ? 'h-[18px] min-w-[18px] text-[11px]' : 'h-5 min-w-5 text-[12px]'}`}>
          {count}
          <span className="sr-only"> active</span>
        </span>
      )}
    </button>
  );
}

export interface FilterPreset {
  id: string;
  label: string;
}

/**
 * The filters sheet: preset chips on top, then the view's filters as <FilterField> blocks, then
 * "Clear all" and a primary "Show N results" that closes it. Side sheet on desktop, bottom
 * sheet on phones. Put the inline filter-kit panels inside (MultiSelectList, DatePanel,
 * RangePanel, ToggleFilter, SearchInput from components/filters/Filters.tsx), not the popover
 * triggers.
 */
export function FiltersSheet({
  open,
  onClose,
  title = 'Filters',
  presets,
  preset,
  onPreset,
  activeCount = 0,
  onClearAll,
  resultLabel = 'Done',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  presets?: FilterPreset[];
  /** The active preset id, if the current filters equal one. */
  preset?: string | null;
  onPreset?: (id: string) => void;
  activeCount?: number;
  onClearAll?: () => void;
  /** Primary button text, e.g. "Show 23 models". */
  resultLabel?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          {onClearAll && (
            <Button variant="ghost" onClick={onClearAll} disabled={!activeCount} className="-ml-4">
              Clear all
            </Button>
          )}
          <Button variant="primary" onClick={onClose} className="ml-auto">
            {resultLabel}
          </Button>
        </>
      }
    >
      {presets && presets.length > 0 && (
        <div role="group" aria-label="Presets" className="flex flex-wrap gap-2 pb-4 pointer-coarse:gap-y-3">
          {presets.map((p) => (
            <Chip key={p.id} active={preset === p.id} onClick={() => onPreset?.(p.id)}>
              {p.label}
            </Chip>
          ))}
        </div>
      )}
      <div className="flex flex-col">{children}</div>
    </Sheet>
  );
}

/** One labelled filter block inside a FiltersSheet, separated by a hairline. */
export function FilterField({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-t-0 first:pt-0">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="t-small m-0 font-medium text-ink">{label}</h3>
        {hint && <span className="t-small text-ink-3">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export function FilterIcon({ size = 14, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden className={className}>
      <path d="M1 3h12M3 7h8M5 11h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
