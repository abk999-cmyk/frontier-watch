import type { ReactNode } from 'react';

/**
 * Honest empty state: say what's missing and how to fix it ("No models match these filters",
 * "Curated file missing: data/curated/x.yaml"), with an optional action (e.g. Clear filters).
 */
export function EmptyState({ title, children, action, minHeight = 200, className = '' }: { title: ReactNode; children?: ReactNode; action?: ReactNode; minHeight?: number; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-line-2 px-6 py-8 text-center ${className}`} style={{ minHeight }}>
      <p className="t-small m-0 font-medium text-ink-2">{title}</p>
      {children && <div className="t-small max-w-md text-ink-3">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
