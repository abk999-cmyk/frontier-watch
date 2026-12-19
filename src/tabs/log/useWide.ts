import { useSyncExternalStore } from 'react';

// One shared matchMedia listener for "is this the desktop layout (md, ≥ 768px)?", so feed rows
// render only the layout in use instead of both a phone and a desktop copy hidden with CSS.
const QUERY = '(min-width: 768px)';
const mql = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null;
const subscribe = (cb: () => void) => {
  mql?.addEventListener('change', cb);
  return () => mql?.removeEventListener('change', cb);
};
const get = () => mql?.matches ?? true;

export const useWide = () => useSyncExternalStore(subscribe, get, () => true);
