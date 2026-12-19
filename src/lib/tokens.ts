import type { LabGroup } from '../../shared/types.ts';

export { setTheme, useTheme, type Theme } from './theme.ts';
import { useTheme, type Theme } from './theme.ts';

/**
 * Resolved Night Edition colours for canvas/WebGL renderers (ECharts, three.js), which can't
 * read CSS variables.
 */
export interface Tokens {
  theme: Theme;
  ground: string;
  surface: string;
  surface2: string;
  line: string;
  line2: string;
  lineSoft: string;
  ink: string;
  ink2: string;
  ink3: string;
  /** Lime: means "now" (the current frontier, today's marker) and nothing else. */
  signal: string;
  grid: string;
  axis: string;
  good: string;
  warn: string;
  serious: string;
  critical: string;
  lab: Record<LabGroup, string>;
  font: string;
  mono: string;
  /** Chart type sizes: ticks and axis names are Mono 12, tooltips and legends Small 13. */
  size: { tick: number; label: number };
}

/** Resolve CSS custom properties into concrete colours. */
export function readTokens(theme: Theme): Tokens {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const ink = v('--ink');
  const ink2 = v('--ink-2');
  const ink3 = v('--ink-3');
  const signal = v('--signal');
  return {
    theme,
    ground: v('--ground'),
    surface: v('--surface'),
    surface2: v('--surface-2'),
    line: v('--line'),
    line2: v('--line-2'),
    lineSoft: v('--line-soft'),
    ink,
    ink2,
    ink3,
    signal,
    grid: v('--grid'),
    axis: v('--axis'),
    good: v('--good'),
    warn: v('--warn'),
    serious: v('--serious'),
    critical: v('--critical'),
    lab: {
      openai: v('--lab-openai'),
      anthropic: v('--lab-anthropic'),
      google: v('--lab-google'),
      xai: v('--lab-xai'),
      china: v('--lab-china'),
      other: v('--lab-other'),
    },
    font: "'Geist Variable', system-ui, sans-serif",
    mono: "'Geist Mono Variable', ui-monospace, monospace",
    size: { tick: 12, label: 13 },
  };
}

const tokenCache = new Map<Theme, Tokens>();

/** Stable per theme, so chart effects only re-run when the theme actually flips. */
export function useTokens(): Tokens {
  const theme = useTheme();
  let t = tokenCache.get(theme);
  if (!t) tokenCache.set(theme, (t = readTokens(theme)));
  return t;
}
