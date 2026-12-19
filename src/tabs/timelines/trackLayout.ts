// Pure geometry for the scenario track: two lanes (what AI 2027 said, what reality did), one
// label row that never truncates or overlaps, and a NOW marker that keeps clear of the axis
// labels. No React, no DOM. Tested in trackLayout.test.ts.
import { effectiveStatus } from './filters.ts';
import { monthsBetween, type ProxyLag } from './lag.ts';
import type { Milestone, MilestoneStatus, Proxy } from './types.ts';

/** Reality-dot radius used for spacing (dots never sit closer than one diameter + 3px). */
export const NODE_R = 7;

/** Label row: horizontal gap between two labels in the same tier, and the widest a label gets. */
export const LABEL_GAP = 16;
export const LABEL_MAX = 232;

/** Vertical rhythm below the labels (px). */
export const LEAD = 40; // label row bottom → scenario rail (vertical drop, then a diagonal to the node)
export const BEND = 14; // where the leader bends, measured up from the rail
export const BAND = 76; // scenario rail → reality rail
export const AXIS = 32; // reality rail → bottom (axis + now label)

export interface Stop {
  m: Milestone;
  status: MilestoneStatus | 'future';
  /** Node x on the scenario rail. */
  x: number;
  /** Label centre (spread so labels never overlap); its leader runs from here to `x`. */
  cx: number;
  /** 0 = the tier nearest the rail, 1 = the tier above it. */
  tier: 0 | 1;
}

export interface RealityDot {
  p: Proxy;
  l: ProxyLag;
  /** Scenario date on the scenario rail. */
  sx: number;
  /** Reality (or projected, or today's) date on the reality rail, after dodging. */
  ex: number | null;
}

export interface Tick {
  x: number;
  label: string;
  /** False when its label would collide with the NOW label. */
  show: boolean;
}

export interface TrackLayout {
  width: number;
  start: string;
  end: string;
  x: (d: string) => number;
  stops: Stop[];
  /** Label width (both tiers). */
  labelW: number;
  dots: RealityDot[];
  ticks: Tick[];
  nowX: number;
  /** NOW label box on the axis row: [left, right] and which side of the line it sits. */
  nowLabel: { left: number; right: number; side: 'left' | 'right' };
}

/**
 * The milestones the track shows: every graded shared-timeline milestone, every shared one
 * already behind us, and the next `ahead` ungraded ones (ties on the cut-off date included).
 * The race and slowdown endings are left to the full list.
 */
export function selectMilestones(milestones: Milestone[], now: string, ahead = 3): Milestone[] {
  const shared = milestones.filter((m) => m.branch === 'shared').sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  const keep = new Set(shared.filter((m) => m.date <= now || m.status !== 'n/a'));
  const upcoming = shared.filter((m) => !keep.has(m) && m.date > now);
  const cut = upcoming[ahead - 1]?.date;
  for (const m of upcoming) if (cut && m.date <= cut) keep.add(m);
  return shared.filter((m) => keep.has(m));
}

/**
 * Order-preserving 1-D spread: positions as close as possible (least squares) to `targets`,
 * at least `min` apart, inside [lo, hi]. Pool-adjacent-violators on `t_i − i·min`.
 * `targets` must be sorted ascending.
 */
export function spread(targets: number[], min: number, lo: number, hi: number): number[] {
  const n = targets.length;
  if (!n) return [];
  const blocks: { sum: number; n: number }[] = [];
  for (let i = 0; i < n; i++) {
    blocks.push({ sum: targets[i] - i * min, n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  }
  const upper = hi - (n - 1) * min;
  const out: number[] = [];
  let i = 0;
  for (const b of blocks) {
    const q = Math.max(lo, Math.min(upper, b.sum / b.n));
    for (let k = 0; k < b.n; k++, i++) out.push(q + i * min);
  }
  return out;
}

/** Approximate rendered widths (Geist Mono 12 ≈ 7.2px/char, Geist 13 ≈ 7px/char). */
const monoW = (s: string) => s.length * 7.2;
const smallW = (s: string) => s.length * 7;

/** "Now · 18 Dec": right of the line only when there's no room on its left. */
export function placeNowLabel(nowX: number, text: string, width: number): TrackLayout['nowLabel'] {
  const w = smallW(text);
  if (nowX - 8 - w >= 0) return { left: nowX - 8 - w, right: nowX - 8, side: 'left' };
  return { left: nowX + 8, right: Math.min(width, nowX + 8 + w), side: 'right' };
}

/** Year ticks (1 Jan) inside the domain; a label that would touch the NOW label is hidden. */
export function yearTicks(start: string, end: string, x: (d: string) => number, now: TrackLayout['nowLabel']): Tick[] {
  const out: Tick[] = [];
  for (let y = Number(start.slice(0, 4)) + 1; `${y}-01-01` <= end; y++) {
    const tx = x(`${y}-01-01`);
    const label = String(y);
    const a = tx + 6;
    const b = a + monoW(label);
    out.push({ x: tx, label, show: b + 6 <= now.left || a - 6 >= now.right });
  }
  return out;
}

const addMonths = (d: string, n: number) => {
  const [y, m] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 10);
};

export function layoutTrack(args: { milestones: Milestone[]; proxies: Proxy[]; lags: ProxyLag[]; now: string; width: number; nowText: string }): TrackLayout {
  const { milestones, proxies, lags, now, width, nowText } = args;
  const shown = selectMilestones(milestones, now);

  // Domain: every shown milestone, every proxy end, and today, with a month either side.
  const dates = [now, ...shown.map((m) => m.date)];
  proxies.forEach((p, i) => {
    dates.push(p.scenarioDate.slice(0, 10));
    if (lags[i]?.endDate) dates.push(lags[i].endDate!);
  });
  dates.sort();
  const start = addMonths(dates[0], -1);
  const end = addMonths(dates[dates.length - 1], 1);
  const span = Math.max(1, monthsBetween(start, end));
  const pad = 12;
  const x = (d: string) => pad + (Math.max(0, Math.min(span, monthsBetween(start, d))) / span) * (width - 2 * pad);

  // Labels: one slot per stop, alternating tiers, so each label can be two slots wide while
  // a tier-1 leader still drops through the gap between its tier-0 neighbours.
  const n = shown.length;
  const slot = Math.max(40, Math.min((LABEL_MAX + LABEL_GAP) / 2, (width + LABEL_GAP) / (n + 1)));
  const labelW = n > 1 ? 2 * slot - LABEL_GAP : Math.min(LABEL_MAX, width);
  const half = labelW / 2;
  const xs = shown.map((m) => x(m.date));
  const cxs = n > 1 ? spread(xs, slot, half, width - half) : xs.map((v) => Math.max(half, Math.min(width - half, v)));
  const stops: Stop[] = shown.map((m, i) => ({ m, status: effectiveStatus(m, now), x: xs[i], cx: cxs[i], tier: n > 1 ? ((i % 2) as 0 | 1) : 0 }));

  const dots: RealityDot[] = proxies.map((p, i) => ({ p, l: lags[i], sx: x(p.scenarioDate), ex: lags[i]?.endDate ? x(lags[i].endDate!) : null }));
  dodgeOnRail(dots.filter((d) => d.ex != null));

  const nowX = x(now);
  const nowLabel = placeNowLabel(nowX, nowText, width);
  return { width, start, end, x, stops, labelW, dots, ticks: yearTicks(start, end, x, nowLabel), nowX, nowLabel };
}

/**
 * 1-D dodge along the reality rail: nodes closer than one diameter are spread sideways, each
 * cluster centred on the mean of its true positions, so dots never leave the rail. The true
 * date stays in the label and tooltip; the offset is at most a few node widths.
 */
export function dodgeOnRail(nodes: { ex: number | null }[]) {
  const MIN = NODE_R * 2 + 3;
  const items = nodes.map((n) => ({ n, t: n.ex as number })).sort((a, b) => a.t - b.t);
  let i = 0;
  while (i < items.length) {
    // Grow a cluster while the next node would overlap the packed run.
    let j = i;
    while (j + 1 < items.length && items[j + 1].t - items[i].t < (j + 1 - i + 1) * MIN) j++;
    const k = j - i + 1;
    const mean = items.slice(i, j + 1).reduce((a, it) => a + it.t, 0) / k;
    for (let q = 0; q < k; q++) items[i + q].n.ex = mean + (q - (k - 1) / 2) * MIN;
    i = j + 1;
  }
  // Clusters may now touch their neighbours; one left-to-right pass keeps the minimum gap.
  for (let q = 1; q < items.length; q++) {
    const prev = items[q - 1].n.ex as number;
    if ((items[q].n.ex as number) - prev < MIN) items[q].n.ex = prev + MIN;
  }
}
