import { useSyncExternalStore } from 'react';

// Theme store (dark / light). Lives in the initial bundle (the header's toggle uses it), so it
// stays tiny; chart colours resolved from CSS live in tokens.ts, which only charts load.

export type Theme = 'dark' | 'light';
const KEY = 'fw-theme';
const listeners = new Set<() => void>();

function readStored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

/** Ground colour per theme, for the browser chrome (<meta name="theme-color">). */
const GROUND: Record<Theme, string> = { dark: '#0c0e12', light: '#f7f7f5' };
function apply(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', GROUND[t]);
}

let current: Theme = typeof document !== 'undefined' ? readStored() : 'dark';
if (typeof document !== 'undefined') apply(current);

export function setTheme(t: Theme) {
  current = t;
  apply(t);
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => current,
    () => 'dark',
  );
}
