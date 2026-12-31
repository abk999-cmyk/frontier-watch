/**
 * The two small first-paint bundles (Night Edition):
 *   overview.json:    everything the Now page shows above the fold and below it (< 8 KB)
 *   leaderboard.json: every model × the headline benchmarks, so the Models leaderboard
 *                     renders without the ~1 MB scores.json
 *
 * Pure functions (no I/O) so they can be tested; scripts/build-data.ts calls them. The lag,
 * frontier and median logic is imported from the app, never duplicated.
 */
import type {
  AlanData, AsiStatus, Benchmark, ChangeEvent, EciPoint, EciStep, LabGroup, LeaderboardData, LeaderCell, MetrPoint, Model,
  OverviewData, ScoreRecord, WatchItem,
} from '../../shared/types.ts';
import { frontier } from '../../src/lib/fit.ts';
import { round1, yearFrac } from '../../src/lib/format.ts';
import { frontierDoubling } from '../../src/lib/frontierStats.ts';
import { LAB_META, LAB_NAME } from '../../src/lib/labs.ts';
import { indexScores } from '../../src/lib/scores.ts';
import { resolveCells, type Column } from '../../src/tabs/bench/columns.ts';
import { isPrincipal, latestMedians, MILESTONE_META, type MilestoneKey } from '../../src/tabs/timelines/forecasts.ts';
import { medianMatrix } from '../../src/tabs/timelines/medians.ts';
import { summarizeLag, type LagProxyInput } from '../../src/tabs/timelines/lag.ts';
import type { ForecastUpdate } from '../../src/tabs/timelines/types.ts';

/** The five lab groups shown on Now (everything else is "other" and stays out of the vitals). */
const MAIN: LabGroup[] = ['openai', 'anthropic', 'google', 'xai', 'china'];
/** Start of the frontier-by-lab window (the Now chart reads "2024 to today"). */
const FRONTIER_FROM = '2024-01-01';
/** "What changed" keeps the latest events of each kind up to these caps (8 in all), so one busy
 *  source (December's breakthroughs) can't crowd out the countdown or a release. */
const CHANGE_CAPS: Record<ChangeEvent['kind'], number> = { release: 3, breakthrough: 2, countdown: 1, asi: 1, forecast: 1 };

/**
 * The breakthroughs worth the home page: the most significant of the last 30 days (3 or higher),
 * independently checked results before bare claims, then newest. Dozens arrive a month, so "the two
 * newest" would hide a landmark behind whatever was posted last.
 */
export function topBreakthroughs<T extends Pick<Breakthroughish, 'date' | 'significance' | 'verification'>>(all: readonly T[], asOf: string, n: number): T[] {
  const from = new Date(Date.parse(asOf) - 30 * 864e5).toISOString().slice(0, 10);
  const major = all.filter((b) => b.significance >= 3 && b.date <= asOf);
  const recent = major.filter((b) => b.date >= from);
  const bare = (b: T) => Number(b.verification === 'claimed' || b.verification === 'disputed');
  return (recent.length ? [...recent].sort((a, b) => b.significance - a.significance || bare(a) - bare(b) || b.date.localeCompare(a.date)) : [...major].sort((a, b) => b.date.localeCompare(a.date))).slice(0, n);
}

/** One decimal, half away from zero on the decimal digits (178.85 → 178.9), as the app displays it. */
const r1 = round1;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** First sentence, or a word-boundary cut at `max` characters. */
export function clip(s: string | null | undefined, max = 140): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  const first = /^(.{20,}?[.!?])(\s|$)/.exec(t)?.[1] ?? t;
  if (first.length <= max) return first;
  const cut = first.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[,;:\s]+$/, '')}…`;
}

/** Best-effort lab from free text (an org, a system or a headline). */
export function guessLab(text: string | null | undefined): LabGroup | undefined {
  const s = (text ?? '').toLowerCase();
  if (/openai|\bgpt|chatgpt|\bcodex\b|\bo[134]\b/.test(s)) return 'openai';
  if (/anthropic|claude/.test(s)) return 'anthropic';
  if (/google|deepmind|gemini|alpha(evolve|proof|fold|geometry)/.test(s)) return 'google';
  if (/\bxai\b|\bgrok/.test(s)) return 'xai';
  if (/deepseek|qwen|alibaba|kimi|moonshot|\bglm|zhipu|minimax|bytedance/.test(s)) return 'china';
  return undefined;
}

/** Month-precision sources (Alan's logs) store dates as YYYY-MM-01. */
const monthPrecision = (d: string) => (/-01$/.test(d) ? 'month' : 'day');

export interface Breakthroughish {
  id: string;
  date: string;
  title: string;
  significance: number;
  verification?: string | null;
  field?: string | null;
  org?: string | null;
  system?: string | null;
  model?: string | null;
  modelId?: string | null;
  url: string;
}

export interface OverviewInput {
  generatedAt: string;
  asOf: string;
  models: Model[];
  eci: EciPoint[];
  metr: MetrPoint[];
  alan?: AlanData | null;
  breakthroughs: Breakthroughish[];
  proxies: (LagProxyInput & { name: string })[];
  updates: ForecastUpdate[];
  lev?: { forecasts?: { metaculus?: { url?: string; communityMedian?: { median?: string; q1?: string; q3?: string; forecasters?: number } } } } | null;
}

export function buildOverview(i: OverviewInput): OverviewData {
  const { asOf } = i;
  const t = (p: { date: string }) => Date.parse(p.date);
  const modelById = new Map(i.models.map((m) => [m.id, m]));

  // ── Vitals ──
  const eciFront = frontier(i.eci, t, (p) => p.eci);
  const top = eciFront.at(-1);
  const cutoff = `${Number(asOf.slice(0, 4)) - 1}${asOf.slice(4)}`;
  const before = [...eciFront].reverse().find((p) => p.date <= cutoff);
  const eciVital: OverviewData['vitals']['eci'] = top
    ? {
        value: r1(top.eci),
        low: r1(top.low),
        high: r1(top.high),
        model: top.name,
        modelId: top.modelId,
        labGroup: top.labGroup,
        date: top.date,
        delta12m: before ? r1(top.eci - before.eci) : null,
        before: before ? { value: r1(before.eci), model: before.name, date: before.date } : undefined,
      }
    : null;

  const metrFront = frontier(i.metr, (p) => yearFrac(p.date), (p) => p.p50);
  const mTop = metrFront.at(-1);
  // The same fit (window and maths) as Trends' METR callout, so the site states one doubling time.
  const doubling = frontierDoubling(metrFront, (p) => p.p50);
  const metrVital: OverviewData['vitals']['metr'] = mTop
    ? {
        minutes: r1(mTop.p50),
        model: mTop.name,
        modelId: mTop.modelId,
        labGroup: mTop.labGroup,
        date: mTop.date,
        doublingMonths: doubling ? r1(doubling.months) : null,
        fitPoints: doubling?.used.length ?? 0,
      }
    : null;

  const lag = summarizeLag(i.proxies, asOf);
  const items = i.alan?.asi.items ?? [];
  const count = (s: AsiStatus) => items.filter((x) => x.status === s).length;

  // ── AGI countdown: keep the first date each value was reached ──
  const agiHist: [string, number][] = [];
  for (const h of [...(i.alan?.agi.history ?? [])].sort((a, b) => a.date.localeCompare(b.date))) {
    if (agiHist.at(-1)?.[1] !== h.value) agiHist.push([h.date, h.value]);
  }

  // ── Frontier by lab (step series) and current leaders ──
  const frontierByLab: OverviewData['frontierByLab'] = {};
  const leaders: OverviewData['leaders'] = [];
  for (const g of MAIN) {
    const steps = frontier(i.eci.filter((p) => p.labGroup === g), t, (p) => p.eci);
    if (!steps.length) continue;
    const prior = [...steps].reverse().find((p) => p.date < FRONTIER_FROM);
    const inWindow = steps.filter((p) => p.date >= FRONTIER_FROM);
    const series: EciStep[] = [...(prior ? [[FRONTIER_FROM, r1(prior.eci), prior.name] as EciStep] : []), ...inWindow.map((p): EciStep => [p.date, r1(p.eci), p.name])];
    if (series.length) frontierByLab[g] = series;
    const best = steps.at(-1)!;
    leaders.push({ labGroup: g, name: best.name, ...akaOf(best.modelId ? modelById.get(best.modelId) : undefined), modelId: best.modelId, eci: r1(best.eci), date: best.date, open: best.open });
  }
  leaders.sort((a, b) => b.eci - a.eci);

  // ── What changed ──
  const changes: ChangeEvent[] = [];
  const leadSetters = new Set(eciFront.map((p) => p.modelId).filter(Boolean));
  const labBest = new Set(MAIN.flatMap((g) => frontier(i.eci.filter((p) => p.labGroup === g), t, (p) => p.eci).map((p) => p.modelId)).filter(Boolean));
  const eciOf = new Map<string, number>();
  for (const p of i.eci) if (p.modelId && !(eciOf.get(p.modelId)! >= p.eci)) eciOf.set(p.modelId, p.eci);
  for (const m of i.models) {
    if (m.tier !== 'flagship' || m.status === 'announced' || m.released > asOf) continue;
    const e = eciOf.get(m.id);
    const lab = m.labGroup === 'china' ? LAB_NAME[m.lab] : LAB_META[m.labGroup].label;
    const summary =
      e === undefined ? 'No ECI score yet.' : leadSetters.has(m.id) ? `Takes the ECI lead at ${r1(e)}.` : labBest.has(m.id) ? `ECI ${r1(e)}, ${lab}’s best so far.` : `ECI ${r1(e)}.`;
    changes.push({ date: m.released, precision: m.datePrecision ?? 'day', kind: 'release', title: m.name, summary, url: m.sources?.[0], labGroup: m.labGroup, modelId: m.id });
  }
  for (const l of i.alan?.agi.log ?? []) {
    if (l.kind !== 'pct' || l.value == null) continue;
    changes.push({ date: l.date, precision: monthPrecision(l.date), kind: 'countdown', title: `AGI countdown ${l.value}%`, summary: clip(l.title), url: l.links[0]?.url, labGroup: guessLab(l.title) });
  }
  const itemById = new Map(items.map((x) => [x.id, x]));
  for (const l of i.alan?.asi.log ?? []) {
    const names = l.ids.map((x) => itemById.get(x.id)?.keyword ?? `#${x.id}`);
    changes.push({ date: l.date, precision: monthPrecision(l.date), kind: 'asi', title: clip(l.title, 120), summary: `ASI checklist: ${names.join(', ')}.`, url: l.links[0]?.url, labGroup: guessLab(l.title) });
  }
  for (const b of topBreakthroughs(i.breakthroughs, asOf, CHANGE_CAPS.breakthrough)) {
    const lab = (b.modelId && modelById.get(b.modelId)?.labGroup) || guessLab(`${b.org ?? ''} ${b.system ?? ''} ${b.model ?? ''}`);
    changes.push({ date: b.date, precision: 'day', kind: 'breakthrough', title: clip(b.title, 120), summary: b.field ? clip(`${b.field.charAt(0).toUpperCase()}${b.field.slice(1)}.`) : undefined, url: b.url, labGroup: lab });
  }
  for (const l of lag.lags) {
    const p = i.proxies.find((x) => x.id === l.id);
    if (!p || l.kind !== 'reached' || l.months == null || !p.realityDate) continue;
    const m = Math.abs(l.months);
    changes.push({
      date: p.realityDate.slice(0, 10),
      precision: 'day',
      kind: 'forecast',
      title: p.name,
      summary: `AI 2027 proxy reached ${m < 0.05 ? 'on schedule' : `${r1(m)} months ${l.months < 0 ? 'ahead of' : 'behind'} the scenario`}.`,
    });
  }
  const byPublished = new Map<string, typeof i.updates>();
  for (const u of i.updates) byPublished.set(u.published, [...(byPublished.get(u.published) ?? []), u]);
  for (const [date, us] of byPublished) {
    const who = [...new Set(us.map((u) => u.forecaster))];
    if (!who.some(isPrincipal)) continue;
    changes.push({ date, precision: 'day', kind: 'forecast', title: 'AI 2027 authors update their forecasts', summary: `New medians from ${who.slice(0, 3).join(', ')}${who.length > 3 ? ` and ${who.length - 3} more` : ''}.`, url: us.find((u) => u.url)?.url ?? undefined });
  }
  const KIND_RANK: Record<ChangeEvent['kind'], number> = { release: 0, countdown: 1, breakthrough: 2, asi: 3, forecast: 4 };
  changes.sort((a, b) => b.date.localeCompare(a.date) || KIND_RANK[a.kind] - KIND_RANK[b.kind]);
  const taken: Record<string, number> = {};
  const latest = changes.filter((c) => (taken[c.kind] = (taken[c.kind] ?? 0) + 1) <= CHANGE_CAPS[c.kind]);

  // ── Watch next ──
  const watch: WatchItem[] = [];
  for (const l of lag.lags) {
    const p = i.proxies.find((x) => x.id === l.id)!;
    if (l.kind === 'projected' && l.months != null && p.projectedDate)
      watch.push({ id: p.id, kind: 'projected', label: p.name, source: 'AI 2027', date: p.projectedDate.slice(0, 10), scenarioDate: p.scenarioDate.slice(0, 10), lagMonths: r1(l.months) });
  }
  // "As of" is the forecast round the medians come from (restatements don't move it), so Now matches the Forecasts table.
  const rounds = medianMatrix(i.updates, asOf).round;
  for (const key of ['ac', 'sar'] as MilestoneKey[]) {
    const ms = latestMedians(i.updates, key).filter((u) => isPrincipal(u.forecaster));
    if (!ms.length) continue;
    const sorted = [...ms].sort((a, b) => a.median.localeCompare(b.median));
    watch.push({
      id: `${key}-medians`,
      kind: 'medians',
      label: MILESTONE_META[key].label,
      source: 'Authors’ medians',
      from: sorted[0].median,
      to: sorted.at(-1)!.median,
      forecasters: sorted.map((u) => u.forecaster),
      published: rounds[key] ?? ms.map((u) => u.published).sort().at(-1),
      url: ms.find((u) => u.url)?.url ?? undefined,
    });
  }
  for (const l of lag.lags) {
    const p = i.proxies.find((x) => x.id === l.id)!;
    if (l.kind === 'lower-bound' && l.months != null)
      watch.push({ id: p.id, kind: 'overdue', label: p.name, source: 'AI 2027', scenarioDate: p.scenarioDate.slice(0, 10), lagMonths: r1(l.months), atLeast: true });
  }
  const lev = i.lev?.forecasts?.metaculus;
  if (lev?.communityMedian?.median)
    watch.push({
      id: 'lev',
      kind: 'forecast',
      label: 'Longevity escape velocity',
      source: 'Metaculus',
      date: lev.communityMedian.median,
      from: lev.communityMedian.q1,
      to: lev.communityMedian.q3,
      forecasters: lev.communityMedian.forecasters,
      url: lev.url,
    });

  return {
    generatedAt: i.generatedAt,
    asOf,
    vitals: {
      eci: eciVital,
      metr: metrVital,
      lag: lag.total ? { months: lag.months == null ? null : r2(lag.months), atLeast: lag.atLeast, counted: lag.counted, total: lag.total, reached: lag.reached } : null,
      asi: { achieved: count('achieved'), partial: count('partial'), none: count('none'), total: items.length },
    },
    agi: i.alan ? { value: i.alan.agi.value, lastUpdate: i.alan.agi.lastUpdate, history: agiHist } : null,
    // Keywords carry line-wrap hyphens from the source table ("Post- money"): rejoin them.
    asi: items.map((x) => ({ id: x.id, label: (x.keyword || x.label).replace(/(\w)- (?=\w)/g, '$1-'), status: x.status, phase: x.phase })),
    frontierByLab,
    leaders,
    changes: latest,
    watch,
  };
}

/**
 * Headline benchmarks for the Models leaderboard, in column order (from the Models mockup).
 * Terminal-Bench uses its latest version; HLE counts runs without tools only.
 */
export const HEADLINE: { id: string; name?: string; detail: string; tools?: boolean }[] = [
  { id: 'eci', name: 'ECI', detail: 'Epoch index' },
  { id: 'frontiermath-t4-v2', name: 'FrontierMath', detail: 'Tier 4 · %' },
  { id: 'arc-agi-2', name: 'ARC-AGI-2', detail: '%' },
  { id: 'arc-agi-3', name: 'ARC-AGI-3', detail: '%' },
  { id: 'swe-bench-pro-public', name: 'SWE-bench Pro', detail: 'public · %' },
  { id: 'terminal-bench-4.1', name: 'Terminal-Bench', detail: '4.1 · %' },
  { id: 'hle', name: 'HLE', detail: 'no tools · %', tools: false },
  { id: 'gpqa-diamond', name: 'GPQA Diamond', detail: 'saturated' },
];

/** Internal names without their evidence, omitted when there are none. */
const akaOf = (m: Model | undefined) => (m?.aka?.length ? { aka: m.aka.map(({ name, kind, status }) => ({ name, kind, status })) } : {});

export function buildLeaderboard(
  generatedAt: string,
  models: Model[],
  benchmarks: Benchmark[],
  records: ScoreRecord[],
  warn: (where: string, message: string) => void = () => {},
): LeaderboardData {
  const benchById = new Map(benchmarks.map((b) => [b.id, b]));
  const cols = HEADLINE.flatMap((h) => {
    const b = benchById.get(h.id);
    if (!b) {
      warn(h.id, 'headline benchmark is not in the registry');
      return [];
    }
    return [{ h, b }];
  });
  // The same cell logic as the full matrix (src/tabs/bench/columns.ts): best record per cell
  // (HLE without tools), and ★ = a new state of the art at release among every registry model.
  const columns: Column[] = cols.map(({ h, b }) => ({ key: b.id, bench: b, label: h.name ?? b.name, group: b.group, filter: h.tools !== undefined ? { tools: h.tools } : {} }));
  const { cells } = resolveCells(models, columns, indexScores(records), {});
  const rows =[...models].sort((a, b) => b.released.localeCompare(a.released) || a.name.localeCompare(b.name));
  const indep = records.filter((r) => r.prov === 'independent').length;
  return {
    generatedAt,
    totals: { models: models.length, benchmarks: benchmarks.length, results: records.length, independentShare: records.length ? Math.round((indep / records.length) * 1000) / 1000 : 0 },
    benchmarks: cols.map(({ h, b }) => ({
      id: b.id,
      name: h.name ?? b.name,
      detail: h.detail,
      unit: b.unit,
      higherIsBetter: b.higherIsBetter,
      saturated: !!b.saturatedOn,
      ...(h.tools !== undefined ? { tools: h.tools } : {}),
    })),
    models: rows.map((m) => ({
      id: m.id,
      name: m.name,
      ...akaOf(m),
      lab: m.lab,
      labGroup: m.labGroup,
      released: m.released,
      ...(m.datePrecision ? { datePrecision: m.datePrecision } : {}),
      tier: m.tier,
      status: m.status,
      pretrain: !!m.pretrain,
      openWeights: !!m.openWeights,
      ...(m.scalingVector ? { vector: true as const } : {}),
      scores: columns.map((c): LeaderCell | null => {
        const cell = cells.get(`${m.id}|${c.key}`);
        if (!cell) return null;
        const out: LeaderCell = { v: r1(cell.value) };
        if (cell.rec.prov === 'lab') out.lab = true;
        if (cell.sota) out.sota = true;
        return out;
      }),
    })),
  };
}
