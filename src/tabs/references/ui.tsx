import { use, useEffect, useRef, useState, type ReactNode } from 'react';
import { load } from '../../lib/data.ts';
import { highlightParts } from '../../lib/filters.ts';
import type { RefsData } from './types.ts';

/** references.json, loaded once (call under <Suspense>). */
export const useRefs = () => use(load<RefsData>('references'));

/** Search hits get a neutral wash (lime is for "now" only). */
export function Hi({ text, q }: { text: string; q: string }) {
  if (!q.trim()) return <>{text}</>;
  return (
    <>
      {highlightParts(text, q).map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded-[3px] bg-line-2 px-px text-inherit">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'fail'>('idle');
  const t = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('fail');
    }
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setState('idle'), 1600);
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={`hit t-small inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] border px-3 font-medium transition-colors duration-150 ${state === 'done' ? 'border-ink text-ink' : 'border-line-2 text-ink-2 hover:text-ink'} ${className}`}
    >
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'fail' ? 'Select and copy' : label}</span>
    </button>
  );
}

export function Ext({ href, children, className = '' }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={`hit underline decoration-line-2 underline-offset-2 hover:text-ink hover:decoration-ink-3 ${className}`}>
      {children}
    </a>
  );
}

/** "https://www.example.com/a/b/" → "example.com/a/b" for compact display. */
export const displayUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "18 Dec 2026" from an ISO date or timestamp (UTC). */
export const fmtDay = (iso?: string) => {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
