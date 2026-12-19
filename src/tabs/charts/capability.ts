// Pure logic for the Trends › Capability chart (no React, no DOM): per-lab frontiers, the
// "what moved" callouts under the chart, and the event rail. Tested in capability.test.ts.

import type { LabGroup } from '../../../shared/types.ts';
import { frontier } from '../../lib/fit.ts';
import { LAB_GROUPS } from '../../lib/labs.ts';

/** One plotted observation: a model's score on the chosen measure. */
export interface CapPoint {
  key: string;
  /** Release date, epoch ms. */
  t: number;
  y: number;
  lo?: number;
  hi?: number;
  name: string;
  modelId?: string;
  g: LabGroup;
  /** ISO release date. */
  date: string;
  org?: string;
  /** Open weights, when the source says (Epoch does). */
  open?: boolean;
}

const DAY = 864e5;
export const MONTH_MS = 30.4375 * DAY;
export const YEAR_MS = 365.25 * DAY;

/** Best-so-far steps of every named lab group (never "other"), keyed by group, in date order. */
export function labFrontiers(pts: CapPoint[], higherIsBetter = true): Map<LabGroup, CapPoint[]> {
  const out = new Map<LabGroup, CapPoint[]>();
  for (const g of LAB_GROUPS) {
    const f = frontier(
      pts.filter((p) => p.g === g),
      (p) => p.t,
      (p) => p.y,
      higherIsBetter,
    );
    if (f.length) out.set(g, f);
  }
  return out;
}

/** The frontier step in force at time `t` (the last step on or before it), or null before the first. */
export function stepAt(front: CapPoint[], t: number): CapPoint | null {
  let cur: CapPoint | null = null;
  for (const p of front) {
    if (p.t > t) break;
    cur = p;
  }
  return cur;
}

/** How far the frontier moved over the window ending at `now`: the step in force at the start vs the latest step. */
export function frontierChange(front: CapPoint[], now: number, windowMs = YEAR_MS): { from: CapPoint; to: CapPoint } | null {
  const to = stepAt(front, now);
  if (!to) return null;
  const from = stepAt(front, now - windowMs) ?? front[0];
  return { from, to };
}

// Lead changes and doubling times live in src/lib/frontierStats.ts (shared with Now).

/** Lab groups that held the overall lead at any moment in [since, now]: the leader at `since` plus every step after it. */
export function leadersSince(front: CapPoint[], since: number, now = Infinity): LabGroup[] {
  const out: LabGroup[] = [];
  const add = (g: LabGroup) => !out.includes(g) && out.push(g);
  const first = stepAt(front, since);
  if (first) add(first.g);
  for (const p of front) if (p.t > since && p.t <= now) add(p.g);
  return out;
}

export interface LabLag {
  /** The group's best model. */
  best: CapPoint;
  /** The first overall frontier step at or above that score; null if the group itself set it. */
  reachedBy: CapPoint | null;
  /** Months between the frontier getting there and the group getting there (0 when it leads). */
  months: number;
}

/**
 * How far a lab group trails the frontier, Epoch's "capability lag" way: take the group's best
 * score, find when the overall frontier first reached it, and measure the gap in time.
 */
export function labLag(front: CapPoint[], pts: CapPoint[], g: LabGroup, higherIsBetter = true): LabLag | null {
  const mine = pts.filter((p) => p.g === g);
  if (!mine.length || !front.length) return null;
  const better = (a: number, b: number) => (higherIsBetter ? a > b : a < b);
  const best = mine.reduce((b, p) => (better(p.y, b.y) || (p.y === b.y && p.t < b.t) ? p : b));
  const reached = front.find((p) => (higherIsBetter ? p.y >= best.y : p.y <= best.y)) ?? null;
  if (!reached || reached.g === g || reached.t >= best.t) return { best, reachedBy: null, months: 0 };
  return { best, reachedBy: reached, months: (best.t - reached.t) / MONTH_MS };
}

/** Within this many units (points, ECI…) of the frontier counts as level; on log scales, within this ratio. */
export const LEVEL_TOLERANCE = { linear: 1, log: 1.1 };

/**
 * How far a lab group's best score sits from the current frontier, for the "Level" callout:
 * `gap` is in the measure's units (linear) or a ratio ≥ 1 (log scale), and `level` says whether
 * it is within the tolerance. Always measured in the "better" direction, so it is never negative.
 */
export function levelGap(front: CapPoint[], best: CapPoint, opts: { higherIsBetter?: boolean; log?: boolean } = {}): { leader: CapPoint; gap: number; level: boolean } | null {
  const leader = front.at(-1);
  if (!leader) return null;
  const hib = opts.higherIsBetter ?? true;
  const [hi, lo] = hib ? [leader.y, best.y] : [best.y, leader.y];
  if (opts.log) {
    const gap = lo > 0 ? Math.max(1, hi / lo) : Infinity;
    return { leader, gap, level: gap <= LEVEL_TOLERANCE.log };
  }
  const gap = Math.max(0, hi - lo);
  return { leader, gap, level: gap <= LEVEL_TOLERANCE.linear };
}

/** "OpenAI and Anthropic", "OpenAI, Anthropic and Google". */
export function joinAnd(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? '';
  return `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
}

// ── Direct labels ───────────────────────────────────────────────────────────

/** "Nice" linear axis bounds and step for about `count` intervals (1 · 2 · 2.5 · 5 × 10ⁿ steps). */
export function niceScale(lo: number, hi: number, count = 5): { min: number; max: number; step: number } {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, step };
}

/**
 * Nudge label positions (pixels, any order) apart so neighbours sit at least `gap` apart inside
 * [lo, hi], moving each crowded group as little as possible: overlapping labels merge into a
 * cluster centred on their anchors, repeatedly, until nothing overlaps. Returns input order.
 */
export function spreadPositions(px: number[], gap: number, lo: number, hi: number): number[] {
  const n = px.length;
  if (!n) return [];
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));
  const order = px.map((_, i) => i).sort((a, b) => px[a] - px[b]);
  let clusters = order.map((i) => ({ members: [i], sum: px[i], start: px[i] }));
  const place = (c: { members: number[]; sum: number; start: number }) => {
    const k = c.members.length;
    c.start = clamp(c.sum / k - (gap * (k - 1)) / 2, lo, hi - gap * (k - 1));
  };
  for (let merged = true; merged; ) {
    merged = false;
    clusters.forEach(place);
    const next: typeof clusters = [];
    for (const c of clusters) {
      const prev = next[next.length - 1];
      if (prev && prev.start + gap * prev.members.length > c.start + 1e-9) {
        prev.members.push(...c.members);
        prev.sum += c.sum;
        merged = true;
      } else next.push(c);
    }
    clusters = next;
  }
  const out: number[] = new Array(n);
  for (const c of clusters) {
    place(c);
    c.members.forEach((i, k) => (out[i] = c.start + k * gap));
  }
  return out;
}

// ── Event rail ──────────────────────────────────────────────────────────────

export interface RailEvent {
  t: number;
  kind: 'pretrain' | 'vector';
  name: string;
  detail?: string;
}

/**
 * Pre-train and scaling-vector events become markers on a thin rail under the x-axis (never
 * lines through the plot). Events closer than `minGapMs` on the same lane are merged into one
 * marker that lists them all, so a busy month doesn't pile up glyphs.
 */
export function railMarkers(events: RailEvent[], minGapMs: number): { t: number; kind: RailEvent['kind']; items: RailEvent[] }[] {
  const out: { t: number; kind: RailEvent['kind']; items: RailEvent[] }[] = [];
  for (const kind of ['pretrain', 'vector'] as const) {
    const lane = events.filter((e) => e.kind === kind && Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
    let cur: { t: number; kind: RailEvent['kind']; items: RailEvent[] } | null = null;
    for (const e of lane) {
      if (cur && e.t - cur.items[cur.items.length - 1].t < minGapMs) cur.items.push(e);
      else out.push((cur = { t: e.t, kind, items: [e] }));
    }
  }
  for (const m of out) m.t = m.items.reduce((s, e) => s + e.t, 0) / m.items.length;
  return out;
}
