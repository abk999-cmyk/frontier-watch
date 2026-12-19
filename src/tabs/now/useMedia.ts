import { useSyncExternalStore } from 'react';

const lists = new Map<string, MediaQueryList>();
const mql = (q: string) => {
  let m = lists.get(q);
  if (!m) lists.set(q, (m = window.matchMedia(q)));
  return m;
};

/** Live `matchMedia` result. Read synchronously on first render, so there's no layout flip. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = mql(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => mql(query).matches,
    () => false,
  );
}

/** The phone layout (< 768px, DESIGN.md's `md:` switch). */
export const PHONE = '(max-width: 767.98px)';
export const REDUCE_MOTION = '(prefers-reduced-motion: reduce)';
