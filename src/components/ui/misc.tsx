import { useId, type ReactNode } from 'react';

/**
 * Hover/focus explainer. Enhances; never the only way to read a value. The default trigger is
 * an SVG "i" in a hairline circle (a text "i" at this size reads as "1"); pass `label` for
 * another short glyph ("?"). On touch it answers to a 44px hit box.
 */
export function InfoTip({ children, label, className = '', align = 'center' }: { children: ReactNode; label?: ReactNode; className?: string; align?: 'center' | 'left' | 'right' }) {
  const id = useId();
  const pos = align === 'left' ? 'left-0' : align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2';
  return (
    <span className={`group relative inline-flex align-middle ${className}`}>
      <button
        type="button"
        aria-label={label === '?' ? 'How to read this' : 'More information'}
        aria-describedby={id}
        className="hit inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-line-2 px-[3px] text-[11px] font-semibold leading-none text-ink-3 hover:text-ink"
      >
        {label ?? (
          <svg aria-hidden width="8" height="10" viewBox="0 0 8 10">
            <circle cx="4" cy="1.6" r="1.1" fill="currentColor" />
            <path d="M4 4.2V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        )}
      </button>
      <span
        id={id}
        role="tooltip"
        className={`t-small pointer-events-none absolute top-full z-30 mt-2 hidden w-[min(18rem,calc(100vw-2rem))] rounded-[8px] border border-line-2 bg-surface-2 px-3.5 py-3 text-left font-normal text-ink-2 group-focus-within:block group-hover:block ${pos}`}
      >
        {children}
      </span>
    </span>
  );
}
