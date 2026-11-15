import { useEffect, useState, type RefObject } from 'react';

/**
 * Coarse device tier. "Low power" = touch-first device, few cores, little memory or Data Saver.
 * Used to pick cheaper rendering (lower pixel ratio, no post-processing, SVG instead of WebGL).
 */
export const LOW_POWER: boolean = (() => {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || !!nav.connection?.saveData;
})();

export const REDUCED_MOTION: boolean = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

/** Pixel-ratio cap for WebGL canvases. */
export const DPR: [number, number] = LOW_POWER ? [1, 1.25] : [1, 1.75];

/**
 * Viewport visibility for an element.
 * - `near`: latches true the first time it's within `margin` (use to lazy-mount heavy content).
 * - `visible`: live; use to pause render loops while scrolled away or while the tab is hidden.
 */
export function useInView(ref: RefObject<Element | null>, margin = '300px') {
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState === 'visible');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        setVisible(e.isIntersecting);
        if (e.isIntersecting) setNear(true);
      },
      { rootMargin: margin },
    );
    io.observe(el);
    const onVis = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [ref, margin]);
  return { near, visible: visible && pageVisible };
}
