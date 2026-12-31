// Data contract between the build pipeline (scripts/) and the app (src/).
// Every JSON file in public/data/ conforms to one of these shapes.

export type LabId = 'openai' | 'anthropic' | 'google' | 'xai' | 'deepseek' | 'alibaba' | 'moonshot' | 'zhipu';
export type LabGroup = 'openai' | 'anthropic' | 'google' | 'xai' | 'china' | 'other';
export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'promax' | 'unknown';
export const EFFORT_ORDER: Effort[] = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'promax'];

export type BenchGroup = 'hle' | 'swe' | 'agentic' | 'science' | 'math' | 'bio' | 'index';
export const BENCH_GROUP_ORDER: BenchGroup[] = ['hle', 'swe', 'agentic', 'science', 'math', 'bio', 'index'];
export type Unit = 'pct' | 'minutes' | 'usd' | 'points' | 'index';
export type Provenance = 'independent' | 'lab';

/** A lab's own name for a model, shown quietly beside its consumer name (data/curated/internal-names.yaml). */
export interface InternalName {
  name: string;
  /** internal = the lab's designation ("Model 7"); codename; pretrain = the base model underneath; preview = stealth test name. */
  kind: 'internal' | 'codename' | 'pretrain' | 'preview';
  /** confirmed = on the record from the lab; reported = credible press or leak; disputed = sources disagree on which model it is. */
  status: 'confirmed' | 'reported' | 'disputed';
  note?: string;
  source?: string;
  url: string;
}

export interface Model {
  id: string;
  name: string;
  /** Internal names, most useful first. */
  aka?: InternalName[];
  lab: LabId;
  labGroup: LabGroup;
  released: string;
  datePrecision?: 'day' | 'month';
  tier: 'flagship' | 'variant';
  variantOf?: string | null;
  status: 'released' | 'announced' | 'restricted';
  pretrain?: boolean | null;
  pretrainNote?: string | null;
  scalingVector?: string | null;
  trainingFlop?: number | null;
  params?: string | null;
  openWeights?: boolean | null;
  eci?: { value: number; low: number; high: number } | null;
  sources?: string[];
}

export interface ScalingVector {
  id: string;
  name: string;
  introducedBy: string;
  date: string;
  summary: string;
  url?: string | null;
}

export interface Benchmark {
  id: string;
  name: string;
  short: string;
  group: BenchGroup;
  version?: string | null;
  unit: Unit;
  higherIsBetter: boolean;
  ceiling: number | null;
  saturatedOn?: string | null;
  released?: string | null;
  url?: string | null;
  description?: string | null;
}

/** One score observation. Compact keys keep scores.json small. */
export interface ScoreRecord {
  m: string; // model id
  b: string; // benchmark id
  v: number; // value in the benchmark's unit
  prov: Provenance;
  src: 'epoch' | 'curated';
  tools?: boolean;
  effort?: Effort;
  setting?: string;
  date?: string;
  source?: string;
  url?: string;
  x?: { costUsd?: number; outputTokens?: number; costPerTask?: number; tokensPerTask?: number; harness?: string; ciLow?: number; ciHigh?: number };
}

export interface CoreData {
  generatedAt: string;
  models: Model[];
  benchmarks: Benchmark[];
  scalingVectors: ScalingVector[];
}

export interface ScoresData {
  records: ScoreRecord[];
}

/** Any Epoch model (not only registry models), for trend charts. */
export interface EciPoint {
  name: string;
  modelId?: string;
  org: string;
  labGroup: LabGroup;
  date: string;
  eci: number;
  low: number;
  high: number;
  open: boolean;
  flop?: number;
}

export interface MetrPoint {
  name: string;
  modelId?: string;
  labGroup: LabGroup;
  date: string;
  p50: number; // minutes
  p50Low?: number;
  p50High?: number;
  p80?: number;
  sota?: boolean;
}

/** Score-vs-effort / tokens / cost observations. */
export interface EffortPoint {
  base: string; // epoch base model string
  name: string; // display name
  modelId?: string;
  labGroup: LabGroup;
  date?: string; // model release date
  benchmark: string; // benchmark id
  effort: Effort | string;
  score: number; // pct
  costUsd?: number; // per task
  tokens?: number; // output tokens per task
}

export interface TrendsData {
  eci: EciPoint[];
  metr: MetrPoint[];
  effort: EffortPoint[];
  frontierByBenchmark: Record<string, { date: string; v: number; m: string }[]>;
}

export interface AgiData {
  value: number;
  lastUpdate: string;
  fetchedAt: string;
  history: { date: string; value: number; summary: string }[];
  log: { date: string; kind: 'pct' | 'info'; value?: number; title: string; summary: string; links: { label: string; url: string }[] }[];
}

export type AsiStatus = 'achieved' | 'partial' | 'none';
export interface AsiItem {
  id: number;
  phase: 1 | 2 | 3;
  label: string;
  keyword?: string;
  type: string;
  status: AsiStatus;
  lastUpdated?: string;
  links: string[];
  notes?: string;
}
export interface AsiData {
  fetchedAt: string;
  items: AsiItem[];
  /** status transitions for the replay scrubber */
  events: { date: string; ids: number[]; achieved: boolean }[];
  log: { date: string; ids: { id: number; status: AsiStatus }[]; title: string; summary: string; links: { label: string; url: string }[] }[];
  discoveries: { n: number; model: string; discovery: string; org: string; date: string; url?: string }[];
}

export interface AlanData {
  agi: AgiData;
  asi: AsiData;
}

/* ── First-paint bundles (Night Edition) ────────────────────────────────────
   Small precomputed files so the shell and the Now / Models pages render without the big
   bundles. Built at the end of scripts/build-data.ts. */

/** public/data/summary.json: the shell's only data (the header's "Data as of"). */
export interface SummaryData {
  generatedAt: string;
  /** Build date, YYYY-MM-DD. */
  asOf: string;
}

/** Step series point: [date YYYY-MM-DD, ECI, model name]. */
export type EciStep = [date: string, eci: number, name: string];

export type ChangeKind = 'release' | 'countdown' | 'asi' | 'breakthrough' | 'forecast';

/** One "What changed" event. */
export interface ChangeEvent {
  date: string;
  /** 'month' when the source only gives a month (Alan's logs): show "Dec", not "1 Dec". */
  precision: 'day' | 'month';
  kind: ChangeKind;
  /** The bold part (a model, a result, a milestone). */
  title: string;
  /** One plain sentence of context. */
  summary?: string;
  url?: string;
  labGroup?: LabGroup;
  modelId?: string;
}

export type WatchKind = 'projected' | 'medians' | 'overdue' | 'forecast';

/** One "Watch next" item: an upcoming or overdue date from the forecasts. */
export interface WatchItem {
  id: string;
  kind: WatchKind;
  /** "Superhuman coder", "Automated coder", "Longevity escape velocity"… */
  label: string;
  /** "AI 2027", "Authors' medians", "Metaculus"… */
  source: string;
  /** projected: the projected date. forecast: the median. */
  date?: string;
  /** medians / forecast: the range (earliest and latest median, or the interquartile range). */
  from?: string;
  to?: string;
  /** projected / overdue: the scenario's date. */
  scenarioDate?: string;
  /** projected / overdue: months behind (+) or ahead (−) of the scenario. */
  lagMonths?: number;
  /** overdue: lagMonths is a lower bound (the event hasn't happened yet). */
  atLeast?: boolean;
  /** medians: who; forecast: number of forecasters. */
  forecasters?: string[] | number;
  /** medians: when the latest of those medians was published. */
  published?: string;
  url?: string;
}

/** public/data/overview.json: everything the Now page needs for first paint (< 8 KB). */
export interface OverviewData {
  generatedAt: string;
  /** Build date (YYYY-MM-DD); also the "now" used for the AI 2027 lag. */
  asOf: string;
  vitals: {
    /** Frontier Epoch Capabilities Index: the highest ECI any model has. */
    eci: {
      value: number;
      low: number;
      high: number;
      model: string;
      modelId?: string;
      labGroup: LabGroup;
      date: string;
      /** Frontier change over the last 12 months, and where it stood then. */
      delta12m: number | null;
      before?: { value: number; model: string; date: string };
    } | null;
    /** METR 50% time horizon of the best model, with the doubling time fitted since 2024. */
    metr: {
      minutes: number;
      model: string;
      modelId?: string;
      labGroup: LabGroup;
      date: string;
      doublingMonths: number | null;
      /** Frontier points the doubling fit used. */
      fitPoints: number;
    } | null;
    /** AI 2027 lag: weighted median over the proxies (same math as src/tabs/timelines/lag.ts). */
    lag: { months: number | null; atLeast: boolean; counted: number; total: number; reached: number } | null;
    asi: { achieved: number; partial: number; none: number; total: number };
  };
  /** Alan D. Thompson's AGI countdown; history keeps the first date each value was reached. */
  agi: { value: number; lastUpdate: string; history: [date: string, value: number][] } | null;
  /** The 50 ASI checklist items. `label` is the short keyword ("Math proof"); the full wording is in alan.json. */
  asi: { id: number; label: string; status: AsiStatus; phase: 1 | 2 | 3 }[];
  /** Best-so-far ECI per lab as a step series (first point carries the pre-window best forward). */
  frontierByLab: Partial<Record<LabGroup, EciStep[]>>;
  /** Current best ECI model per lab, highest first. */
  leaders: { labGroup: LabGroup; name: string; aka?: Pick<InternalName, 'name' | 'kind' | 'status'>[]; modelId?: string; eci: number; date: string; open: boolean }[];
  /** Latest dated events, newest first: up to 3 releases, the 2 most significant breakthroughs of the last 30 days, and the
   *  latest countdown move, ASI-evidence entry and AI 2027 change (8 in all). */
  changes: ChangeEvent[];
  /** Upcoming and overdue forecast dates. */
  watch: WatchItem[];
}

/** One leaderboard cell: the model's best score (highest across effort levels). */
export interface LeaderCell {
  v: number;
  /** Lab-reported (otherwise an independent run). */
  lab?: true;
  /** A new state of the art when released: beat every model released before it on this column
   *  (all registry models, same-day releases compete together). */
  sota?: true;
}

/** public/data/leaderboard.json: the Models leaderboard without the ~1 MB scores.json. */
export interface LeaderboardData {
  generatedAt: string;
  totals: { models: number; benchmarks: number; results: number; independentShare: number };
  /** The headline benchmarks, in column order. */
  benchmarks: {
    id: string;
    /** Column title ("FrontierMath"). */
    name: string;
    /** Column sub-label ("Tier 4 · %", "saturated"). */
    detail: string;
    unit: Unit;
    higherIsBetter: boolean;
    saturated: boolean;
    /** Only results with (true) or without (false) tools count; undefined = any. */
    tools?: boolean;
  }[];
  /** Every registry model (flagships and variants), newest first. `scores` is aligned with `benchmarks`. */
  models: {
    id: string;
    name: string;
    /** Internal names without their evidence (the model sheet has that), most useful first. */
    aka?: Pick<InternalName, 'name' | 'kind' | 'status'>[];
    lab: LabId;
    labGroup: LabGroup;
    released: string;
    datePrecision?: 'day' | 'month';
    tier: Model['tier'];
    status: Model['status'];
    pretrain: boolean;
    openWeights: boolean;
    /** Introduced a new scaling vector (details in core.json's scalingVectors). */
    vector?: true;
    scores: (LeaderCell | null)[];
  }[];
}

/**
 * public/data/breakthroughs.json: the curated AI-assisted results in math and science
 * (data/curated/breakthroughs.yaml), with only the fields Log and Trends › Science read.
 * Empty optional fields are omitted.
 */
export interface BreakthroughRow {
  id: string;
  date: string;
  datePrecision?: 'day' | 'month' | 'year';
  title: string;
  domain: 'math' | 'science';
  field?: string;
  system?: string;
  model?: string;
  modelId?: string;
  org?: string;
  /** 0–5 (5 = landmark). */
  significance: number;
  verification: 'formal-proof' | 'peer-reviewed' | 'expert-endorsed' | 'claimed' | 'disputed';
  autonomy?: 'tool' | 'collaborative' | 'autonomous';
  problem?: string;
  tags?: string[];
  /** Row number in Alan's discoveries table (alan.json → asi.discoveries) for the same result. */
  alanRef?: number;
  summary?: string;
  url: string;
}
export interface BreakthroughsData {
  generatedAt: string;
  breakthroughs: BreakthroughRow[];
}
