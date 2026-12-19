import type { ReactNode } from 'react';

/**
 * A hero number: 13px label, Vital 40/44 value (28 on phones), 13px sub-line, optional source.
 * Give it `href` (e.g. "#trends") or `onClick` to make the whole vital a link.
 * Hero numbers use proportional figures; keep `tnum` for table columns.
 */
export function Vital({
  label,
  value,
  unit,
  sub,
  source,
  href,
  onClick,
  className = '',
}: {
  label: ReactNode;
  value: ReactNode;
  /** Quiet suffix after the value, e.g. "/ 50" or "mo". */
  unit?: ReactNode;
  sub?: ReactNode;
  source?: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <>
      <span className="t-small text-ink-2">{label}</span>
      <span className="t-vital text-ink">
        {value}
        {unit && <span className="font-medium text-ink-3"> {unit}</span>}
      </span>
      {sub && <span className="t-small text-ink-3">{sub}</span>}
      {source && <span className="t-mono mt-1 text-ink-3">{source}</span>}
    </>
  );
  const cls = `flex min-w-0 flex-col gap-1 text-left ${className}`;
  if (href)
    return (
      <a href={href} onClick={onClick} className={`${cls} group no-underline`}>
        {body}
      </a>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

/** Hairline grid for Vitals: 2 columns on phones; `cols={4}` puts four in a row from lg. */
export function VitalGrid({ cols = 2, children, className = '' }: { cols?: 2 | 4; children: ReactNode; className?: string }) {
  return (
    <div className={`ne-vitals ${className}`} data-cols={cols}>
      {children}
    </div>
  );
}
