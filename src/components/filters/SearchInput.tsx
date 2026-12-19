// Kept in its own module so light consumers (DataTableNE, page search boxes) don't pull the
// whole filter kit (calendar, popovers) into their chunk. Re-exported from Filters.tsx.

/** 40px search box (44px on touch) with a clear button. */
export function SearchInput({ value, onChange, placeholder = 'Search…', className = '' }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <label className={`relative inline-flex h-10 items-center pointer-coarse:h-11 ${className}`}>
      <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" className="pointer-events-none absolute left-3 text-ink-3">
        <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M9.5 9.5L13 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-[8px] pointer-coarse:h-11 border border-line-2 bg-surface pl-9 pr-8 text-[14px] text-ink placeholder:text-ink-3 focus:border-ink-3 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="hit absolute right-1 flex h-8 w-8 items-center justify-center text-[12px] text-ink-3 hover:text-ink">
          ✕
        </button>
      )}
    </label>
  );
}
