import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from './Button.tsx';

const QUERY = '(max-width: 767px)';
const subscribe = (cb: () => void) => {
  const m = matchMedia(QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

/**
 * A secondary block that phones (< 768px) fold behind one row (title, one line, a Show button)
 * so the page stays short; opening it renders the block in place, with its own heading. Desktop
 * renders the block as is. Use it for supporting material, never for a page's main answer.
 */
export function MoreOnPhone({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children: ReactNode }) {
  const phone = useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);
  const [open, setOpen] = useState(false);
  if (!phone || open) return <>{children}</>;
  return (
    <div className="flex items-center justify-between gap-4 border-y border-line py-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="t-subhead text-ink">{title}</span>
        {sub && <span className="t-small text-ink-3">{sub}</span>}
      </div>
      <Button size="sm" onClick={() => setOpen(true)} aria-expanded={false}>
        Show
      </Button>
    </div>
  );
}
