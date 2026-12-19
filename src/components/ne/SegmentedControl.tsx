import type { ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string;
}

/**
 * Night Edition segmented control: a ground-coloured track with a hairline, the active segment
 * filled with `line` (#232831). No sliding thumb, no animation library. Use it for mutually
 * exclusive views (Leaderboard | Full matrix, ECI | METR, Chart | Table).
 *
 * A control wider than its column scrolls sideways inside its own wrapper. On touch screens each
 * segment answers to a 44px-tall hit box (`hit`), and the wrapper leaves room for it (`hit-room`)
 * so the scroller doesn't clip it.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  label,
  className = '',
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  /** md: 32px segments (page controls). sm: 26px (the Chart | Table toggle). Both tap at 44px on touch. */
  size?: 'sm' | 'md';
  /** Accessible name for the group. */
  label?: string;
  className?: string;
}) {
  const seg = size === 'sm' ? 'h-[26px] px-2.5' : 'h-8 px-3.5';
  return (
    <div className={`hit-room inline-flex max-w-full shrink-0 overflow-x-auto ${className}`}>
      <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 items-center rounded-[10px] border border-line bg-ground p-[3px]">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              title={o.title}
              onClick={() => onChange(o.value)}
              className={`hit t-small whitespace-nowrap rounded-[7px] font-medium transition-colors duration-150 ${seg} ${active ? 'bg-line text-ink' : 'text-ink-2 hover:text-ink'}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
