import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useInView } from '../../lib/perf.ts';

/**
 * Gate for WebGL scenes: mounts the scene (and downloads three.js) only once it's near the
 * viewport, and hands it `active` so its render loop pauses while scrolled away or while the
 * browser tab is hidden. Until then the cheap `fallback` holds the space.
 */
export function Lazy3D({ height, fallback, children, className = '' }: { height: number | string; fallback: ReactNode; children: (active: boolean) => ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { near, visible } = useInView(ref, '250px');
  // Once near, wait for an idle slice before mounting, so several scenes on one page
  // don't all compile shaders in the same frame as the tab's first paint.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!near || ready) return;
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(() => setReady(true), 120);
    return () => clearTimeout(t);
  }, [near, ready]);
  return (
    <div ref={ref} className={className} style={{ height }}>
      {ready ? <Suspense fallback={fallback}>{children(visible)}</Suspense> : fallback}
    </div>
  );
}
