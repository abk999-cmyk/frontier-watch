import { useSyncExternalStore, type ReactNode } from 'react';
import type { ActivePill } from '../../components/filters/Filters.tsx';
import { Button, EmptyState } from '../../components/ne/index.ts';
import { highlightParts, isDateActive, isRangeActive, summarizeDate, type DateFilterValue, type RangeValue } from '../../lib/filters.ts';
import { hostOf } from './text.ts';
import type { MilestoneStatus, PreconditionStatus } from './types.ts';

export { effectiveStatus } from './filters.ts';

/** True while the media query matches (re-renders on change). Renders one layout, not two hidden ones. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

// ── Status: icon + word, the colour only on the icon (state badges only) ────
export const MILESTONE_STATUS: Record<MilestoneStatus | 'future', { label: string; icon: string; color: string }> = {
  hit: { label: 'Hit', icon: '✓', color: 'var(--good)' },
  partial: { label: 'Partial', icon: '◐', color: 'var(--warn)' },
  'not-yet': { label: 'Not yet', icon: '○', color: 'var(--ink-3)' },
  missed: { label: 'Missed', icon: '✕', color: 'var(--critical)' },
  'n/a': { label: 'Not graded', icon: '·', color: 'var(--ink-3)' },
  future: { label: 'Upcoming', icon: '', color: 'var(--ink-3)' },
};

export const PRE_STATUS: Record<PreconditionStatus, { label: string; icon: string; color: string }> = {
  happened: { label: 'Happened', icon: '✓', color: 'var(--good)' },
  partial: { label: 'Partial', icon: '◐', color: 'var(--warn)' },
  'not-yet': { label: 'Not yet', icon: '○', color: 'var(--ink-3)' },
  unknown: { label: 'Unrated', icon: '?', color: 'var(--ink-3)' },
};

/** "✓ Hit" with the icon in its status colour and the word in ink-2. */
export function StatusText({ status, suffix }: { status: MilestoneStatus | 'future'; suffix?: ReactNode }) {
  const s = MILESTONE_STATUS[status];
  return (
    <span className="text-ink-2">
      {s.icon && (
        <span aria-hidden style={{ color: s.color }}>
          {s.icon}{' '}
        </span>
      )}
      {s.label}
      {suffix}
    </span>
  );
}

/** External link. `quiet` drops the underline until hover (for links inside dense rows). */
export function ExtLink({ href, children, className = '', quiet = false }: { href: string; children?: ReactNode; className?: string; quiet?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className={`hit decoration-line-2 underline-offset-2 hover:text-ink hover:underline hover:decoration-ink-3 ${quiet ? 'no-underline' : 'underline'} ${className}`}
    >
      {children ?? hostOf(href)}
    </a>
  );
}

/** Search hits get a neutral wash (lime is for "now" only). */
export function Hl({ text, q }: { text: string; q: string }) {
  if (!q.trim()) return <>{text}</>;
  return (
    <>
      {highlightParts(text, q).map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded-[3px] bg-line-2 px-px text-ink">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

/** Honest empty result, with the way back. */
export function NoMatches({ onClear, children = 'Nothing matches these filters.' }: { onClear: () => void; children?: ReactNode }) {
  return (
    <EmptyState
      title={children}
      minHeight={140}
      action={
        <Button size="sm" onClick={onClear}>
          Clear filters
        </Button>
      }
    />
  );
}

/** Curated data that isn't there yet: say which file, no fake action. */
export function Missing({ children }: { children: ReactNode }) {
  return (
    <EmptyState title="Nothing to show yet" minHeight={140}>
      {children}
    </EmptyState>
  );
}

// ── Active-filter pills (each clears itself) ────────────────────────────────
export const listSummary = (values: string[], nameOf: (v: string) => string, max = 2) =>
  values.length <= max ? values.map(nameOf).join(', ') : `${values.slice(0, max).map(nameOf).join(', ')} +${values.length - max}`;
export const multiPill = (key: string, label: string, values: string[], nameOf: (v: string) => string, onClear: () => void): ActivePill | null =>
  values.length ? { key, label: `${label}: ${listSummary(values, nameOf)}`, onClear } : null;
export const datePill = (key: string, label: string, v: DateFilterValue, onClear: () => void): ActivePill | null => (isDateActive(v) ? { key, label: `${label}: ${summarizeDate(v)}`, onClear } : null);
export const rangePill = (key: string, label: string, v: RangeValue, fmt: (n: number) => string, onClear: () => void): ActivePill | null => {
  if (!isRangeActive(v)) return null;
  const text = v.min === undefined ? `${label} ≤ ${fmt(v.max!)}` : v.max === undefined ? `${label} ≥ ${fmt(v.min)}` : `${label}: ${fmt(v.min)} to ${fmt(v.max)}`;
  return { key, label: text, onClear };
};
export const textPill = (key: string, q: string, onClear: () => void): ActivePill | null => (q.trim() ? { key, label: `“${q.trim()}”`, onClear } : null);
export const compact = (xs: (ActivePill | null | false | undefined)[]): ActivePill[] => xs.filter((x): x is ActivePill => !!x);
