/**
 * Words for the Now page, generated from overview.json: the headline, the lede, the vitals'
 * value formats and the "What changed" / "Watch next" sentences. Pure (no React, no DOM).
 */
import type { ChangeEvent, OverviewData, WatchItem } from '../../../shared/types.ts';
import { dayMonth, dayMonthYear, fixed1, monthYear } from '../../lib/format.ts';
import { LAB_META } from '../../lib/labs.ts';

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MINUS = '−';

/** "Friday 18 December 2026" */
export function longDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return `${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "December", or "December 2025" when it isn't the build year. */
export function monthName(iso: string, asOf: string): string {
  const m = MONTH[Number(iso.slice(5, 7)) - 1];
  return iso.slice(0, 4) === asOf.slice(0, 4) ? m : `${m} ${iso.slice(0, 4)}`;
}

/** "11 Dec" (or "Dec" for month precision), with the year when it isn't the build year. */
export function when(iso: string, asOf: string, precision: 'day' | 'month' = 'day'): string {
  const sameYear = iso.slice(0, 4) === asOf.slice(0, 4);
  if (precision === 'month') return sameYear ? monthYear(iso).slice(0, 3) : monthYear(iso);
  return sameYear ? dayMonth(iso) : dayMonthYear(iso);
}

/** Signed with a true minus: "−1.1", "+0.5". */
export function signed(n: number, digits = 1): string {
  const s = Math.abs(n).toFixed(digits);
  if (Number(s) === 0) return `±${s}`;
  return `${n < 0 ? MINUS : '+'}${s}`;
}

/** The lag vital: "−1.1 mo", or "≥ +4.6 mo" when it's a lower bound. */
export const fmtLag = (months: number, atLeast = false) => `${atLeast ? '≥ ' : ''}${signed(months)} mo`;

/** METR horizon in the mockup's style: "17 h", "4.5 h", "45 min", "3.2 d". */
export function fmtHorizon(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = min / 60;
  if (h < 10) return `${h.toFixed(1)} h`;
  if (h < 48) return `${Math.round(h)} h`;
  const d = h / 24;
  return `${d < 10 ? d.toFixed(1) : Math.round(d)} d`;
}

const about = (m: number) => (m < 1.5 ? 'about a month' : `about ${Math.round(m)} months`);

/** "about a month ahead of", "about 3 months behind", "roughly on pace with", "at least 5 months behind". */
export function lagPhrase(months: number, atLeast = false): string {
  const a = Math.abs(months);
  if (atLeast) return `at least ${Math.max(1, Math.round(a))} month${Math.round(a) === 1 ? '' : 's'} behind`;
  if (a < 0.5) return 'roughly on pace with';
  return `${about(a)} ${months < 0 ? 'ahead of' : 'behind'}`;
}

/** The lag vital's sub-line: lead words + the direction word (shown in ink). */
export function lagStatus(months: number, atLeast = false): { lead: string; word: string } {
  const a = Math.abs(months);
  if (atLeast) return { lead: 'Reality at least', word: 'behind' };
  if (a < 0.5) return { lead: 'Reality', word: 'on pace' };
  return { lead: a < 2 ? 'Reality slightly' : 'Reality', word: months < 0 ? 'ahead' : 'behind' };
}

/** Date the countdown first reached its current value (history keeps the first date of each value). */
export function countdownReached(agi: NonNullable<OverviewData['agi']>): string {
  const hit = agi.history.find(([, v]) => v === agi.value);
  return hit?.[0] ?? agi.lastUpdate;
}

/** The editorial headline. States facts only: the countdown value and whether the ECI frontier still rises. */
export function headline(o: OverviewData): string {
  const v = o.agi?.value;
  const rising = (o.vitals.eci?.delta12m ?? 0) > 0;
  if (v == null) return rising ? 'The curve keeps climbing.' : 'Where are we on the road to AGI?';
  if (v >= 100) return rising ? 'The countdown is done. The curve isn’t.' : 'The countdown is done.';
  return `The countdown is at ${v}%.${rising ? ' The curve keeps climbing.' : ''}`;
}

/** The lede under the headline: countdown, ECI leader and the AI 2027 lag, in two sentences. */
export function lede(o: OverviewData): string {
  const out: string[] = [];
  let since: string | null = null;
  if (o.agi) {
    since = countdownReached(o.agi);
    const m = monthName(since, o.asOf);
    out.push(
      o.agi.value >= 100
        ? `Dr Alan D. Thompson’s conservative AGI countdown reached 100% in ${m}.`
        : `Dr Alan D. Thompson’s conservative AGI countdown stands at ${o.agi.value}%, last moved in ${monthName(o.agi.lastUpdate, o.asOf)}.`,
    );
  }
  const e = o.vitals.eci;
  const eci = e ? (since && e.date >= since ? `Since then ${e.model} took the lead on Epoch’s Capabilities Index` : `${e.model} leads Epoch’s Capabilities Index at ${fixed1(e.value)}`) : null;
  const l = o.vitals.lag;
  const lag = l?.months != null ? `reality is running ${lagPhrase(l.months, l.atLeast)} the AI 2027 scenario` : null;
  if (eci && lag) out.push(`${eci}, and ${lag}.`);
  else if (eci) out.push(`${eci}.`);
  else if (lag) out.push(`${lag.charAt(0).toUpperCase()}${lag.slice(1)}.`);
  return out.join(' ');
}

/* ── What changed ─────────────────────────────────────────────────────────── */

export const KIND_LABEL: Record<ChangeEvent['kind'], string> = { release: 'Release', countdown: 'Countdown', asi: 'ASI evidence', breakthrough: 'Breakthrough', forecast: 'Forecast' };

/**
 * One event as a sentence: `pre` + **bold** + `post` in ink, then a quieter `detail`.
 * Without `bold`, `main` is the (long) headline itself. Unknown summary shapes fall back to
 * "**title**. summary", so a builder wording change never breaks the page.
 */
export interface Sentence {
  pre?: string;
  bold?: string;
  post?: string;
  main?: string;
  detail?: string;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const endsSentence = (s: string) => /[.!?…]$/.test(s);

export function changeSentence(c: ChangeEvent): Sentence {
  const s = c.summary?.trim() ?? '';
  switch (c.kind) {
    case 'release': {
      if (/^Takes the ECI lead at [\d.]+\.$/.test(s) || /^ECI [\d.]+, .+ best so far\.$/.test(s)) {
        return { bold: c.title, post: ` ${/^ECI/.test(s) ? `reaches ${s}` : lowerFirst(s)}` };
      }
      if (/^ECI [\d.]+\.$/.test(s)) return { bold: c.title, post: ` lands at ${s}` };
      if (s === 'No ECI score yet.') {
        const lab = c.labGroup && c.labGroup !== 'china' && c.labGroup !== 'other' ? LAB_META[c.labGroup].label : null;
        return lab ? { pre: `${lab} ships `, bold: c.title, post: `. ${s}` } : { bold: c.title, post: ` ships. ${s}` };
      }
      break;
    }
    case 'countdown': {
      const pct = /(\d+(?:\.\d+)?)\s*%/.exec(c.title)?.[1];
      if (pct) return { pre: 'Alan moves the AGI countdown to ', bold: `${pct}%`, post: '.', detail: s || undefined };
      break;
    }
    case 'forecast': {
      const m = /^AI 2027 proxy reached (.+)$/.exec(s);
      if (m) return { pre: 'AI 2027 proxy ', bold: c.title, post: ` reached ${m[1]}` };
      break;
    }
    case 'asi':
    case 'breakthrough':
      return { main: c.title, post: endsSentence(c.title) ? '' : '.', detail: s || undefined };
  }
  return { bold: c.title, post: endsSentence(c.title) ? '' : '.', detail: s || undefined };
}

/* ── Watch next ───────────────────────────────────────────────────────────── */

const lastName = (n: string) => n.trim().split(/\s+/).at(-1) ?? n;
/** "China wakes up (CCP centralizes…)" → "China wakes up". */
const shortLabel = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, '').trim();

export interface WatchRow {
  label: string;
  head: string;
  note: string;
}

export function watchRow(w: WatchItem): WatchRow {
  // "Automated coder · authors’ medians": a common noun reads lower-case after the dot.
  const source = /^Authors/.test(w.source) ? lowerFirst(w.source) : w.source;
  const name = shortLabel(w.label);
  switch (w.kind) {
    case 'projected':
      return {
        label: `${name} · ${source}`,
        head: w.date ? `Projected ${dayMonthYear(w.date)}` : 'Projected',
        note: w.scenarioDate && w.lagMonths != null ? `Scenario says ${monthYear(w.scenarioDate)}, so ${fmtLag(w.lagMonths)} ${w.lagMonths < 0 ? 'ahead' : 'behind'}` : '',
      };
    case 'medians': {
      const range = w.from && w.to ? (monthYear(w.from) === monthYear(w.to) ? monthYear(w.from) : `${monthYear(w.from)} to ${monthYear(w.to)}`) : '—';
      const who = Array.isArray(w.forecasters) ? w.forecasters.map(lastName) : [];
      const whoText = who.length > 2 ? `${who[0]} to ${who.at(-1)}` : who.join(' to ');
      return { label: `${name} · ${source}`, head: range, note: [whoText, w.published ? `as of ${dayMonthYear(w.published)}` : ''].filter(Boolean).join(', ') };
    }
    case 'overdue':
      return {
        label: `${name} · ${source}${w.scenarioDate ? `, ${monthYear(w.scenarioDate)}` : ''}`,
        head: 'Not yet',
        note: w.lagMonths != null ? `${w.atLeast ? 'At least ' : ''}${w.lagMonths.toFixed(1)} months late` : '',
      };
    case 'forecast':
      return {
        label: `${name} · ${source}`,
        head: w.date ? `Median ${monthYear(w.date)}` : '—',
        note: [typeof w.forecasters === 'number' ? `${w.forecasters} forecasters` : '', w.from && w.to ? `middle half ${monthYear(w.from)} to ${monthYear(w.to)}` : ''].filter(Boolean).join(' · '),
      };
  }
}
